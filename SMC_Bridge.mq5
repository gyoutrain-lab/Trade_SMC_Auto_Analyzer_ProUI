//+------------------------------------------------------------------+
//| SMC_Bridge.mq5  ·  r2                                             |
//| Mengirim HARGA (tick + candle M1..D1) ke mt5-bridge.js            |
//| TIDAK membuka/mengubah/menutup order, TIDAK membaca akun/saldo.   |
//| Wajib: Tools > Options > Expert Advisors > Allow WebRequest       |
//|        tambah URL yang sama dengan input BridgeUrl.               |
//+------------------------------------------------------------------+
#property copyright "SMC Auto Analyzer"
#property version   "2.00"
#property description "Price-only feeder for SMC Auto Analyzer (mt5-bridge.js)"

input string BridgeUrl  = "http://127.0.0.1:8765"; // sama persis dengan URL di daftar WebRequest
input string BridgeKey  = "";                      // 'Kunci EA (BridgeKey)' dari jendela bridge
input string SymbolList = "XAUUSD,EURUSD";         // nama persis di Market Watch, pisah koma. Kosong = simbol chart
input int    HistBars   = 600;                     // bar riwayat per TF saat kirim penuh (min 500 untuk aplikasi)
input int    TimerMs    = 200;                     // interval kirim tick (ms)
input int    CandleSec  = 3;                       // interval kirim 3 bar terbaru tiap TF (detik)
input int    FullSec    = 300;                     // kirim ulang riwayat penuh tiap n detik (penyembuhan)

ENUM_TIMEFRAMES TFS[6] = {PERIOD_M1, PERIOD_M5, PERIOD_M15, PERIOD_H1, PERIOD_H4, PERIOD_D1};
string          TFN[6] = {"M1", "M5", "M15", "H1", "H4", "D1"};

string   g_sym[];
int      g_n = 0;
long     g_lastMsc[];
double   g_lastBid[];
string   g_url = "";
bool     g_needFull = true;
datetime g_lastFull = 0, g_lastCandle = 0, g_retryAt = 0, g_lastComment = 0;
int      g_fail = 0;
long     g_sent = 0;
string   g_status = "mulai...";

//+------------------------------------------------------------------+
long UtcOffsetSec()
  {
   long d = (long)(TimeTradeServer() - TimeGMT());
   return (long)(MathRound((double)d / 900.0) * 900.0);   // bulatkan ke 15 menit
  }

//+------------------------------------------------------------------+
void ParseSymbols()
  {
   string raw = SymbolList;
   StringReplace(raw, ";", ",");
   StringReplace(raw, " ", "");
   string parts[];
   int k = 0;
   if(StringLen(raw) > 0)
      k = StringSplit(raw, (ushort)',', parts);
   if(k <= 0)
     {
      ArrayResize(parts, 1);
      parts[0] = _Symbol;
      k = 1;
     }
   ArrayResize(g_sym, 0);
   for(int i = 0; i < k; i++)
     {
      string s = parts[i];
      if(StringLen(s) == 0)
         continue;
      if(!SymbolSelect(s, true))
        {
         Print("SMC_Bridge: simbol tidak ada di broker ini, dilewati: ", s,
               "  (cek ejaan persis di Market Watch, mis. XAUUSDm)");
         continue;
        }
      int m = ArraySize(g_sym);
      ArrayResize(g_sym, m + 1);
      g_sym[m] = s;
     }
   g_n = ArraySize(g_sym);
   ArrayResize(g_lastMsc, g_n);
   ArrayResize(g_lastBid, g_n);
   ArrayInitialize(g_lastMsc, 0);
   ArrayInitialize(g_lastBid, 0.0);
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   g_url = BridgeUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);
   ParseSymbols();
   if(StringLen(BridgeKey) == 0)
      g_status = "BridgeKey KOSONG (isi di tab Inputs)";
   else if(g_n == 0)
      g_status = "tidak ada simbol valid";
   if(!EventSetMillisecondTimer(MathMax(50, TimerMs)))
     {
      Print("SMC_Bridge: timer gagal dibuat");
      return INIT_FAILED;
     }
   Print("SMC_Bridge aktif. URL=", g_url, " simbol=", g_n, " ; pastikan URL ada di Tools>Options>Expert Advisors>Allow WebRequest");
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

void OnTick() {}

//+------------------------------------------------------------------+
string BarsJson(const string s, const ENUM_TIMEFRAMES tf, const int count, const long off, const int digits)
  {
   MqlRates r[];
   ArraySetAsSeries(r, false);                       // urut lama -> baru
   int got = CopyRates(s, tf, 0, count, r);
   if(got <= 0)
      return "";
   string o = "";
   for(int i = 0; i < got; i++)
     {
      if(i > 0)
         o += ",";
      o += "[" + IntegerToString(((long)r[i].time - off) * 1000) + "," +
           DoubleToString(r[i].open, digits) + "," + DoubleToString(r[i].high, digits) + "," +
           DoubleToString(r[i].low, digits) + "," + DoubleToString(r[i].close, digits) + "," +
           IntegerToString((long)r[i].tick_volume) + "]";
     }
   return o;
  }

// candle semua TF untuk satu simbol; kembalikan "" bila ada TF belum siap
string CandlesJson(const string s, const int count, const long off, bool &complete)
  {
   int digits = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
   string o = "";
   complete = true;
   for(int t = 0; t < 6; t++)
     {
      string b = BarsJson(s, TFS[t], count, off, digits);
      if(StringLen(b) == 0)
        {
         complete = false;
         continue;
        }
      if(StringLen(o) > 0)
         o += ",";
      o += "{\"s\":\"" + s + "\",\"tf\":\"" + TFN[t] + "\",\"bars\":[" + b + "]}";
     }
   return o;
  }

string TicksJson(const long off)
  {
   string o = "";
   for(int i = 0; i < g_n; i++)
     {
      MqlTick tk;
      if(!SymbolInfoTick(g_sym[i], tk))
         continue;
      if(!(tk.bid > 0))
         continue;
      if(tk.time_msc == g_lastMsc[i] && tk.bid == g_lastBid[i])
         continue;
      g_lastMsc[i] = tk.time_msc;
      g_lastBid[i] = tk.bid;
      int digits = (int)SymbolInfoInteger(g_sym[i], SYMBOL_DIGITS);
      double ask = (tk.ask > 0 ? tk.ask : tk.bid);
      if(StringLen(o) > 0)
         o += ",";
      o += "{\"s\":\"" + g_sym[i] + "\",\"b\":" + DoubleToString(tk.bid, digits) +
           ",\"a\":" + DoubleToString(ask, digits) +
           ",\"t\":" + IntegerToString(tk.time_msc - off * 1000) + "}";
     }
   return o;
  }

//+------------------------------------------------------------------+
// 1 = sukses, 0 = gagal. wantFull diisi true bila bridge minta riwayat penuh
int Post(const string body, bool &wantFull)
  {
   char data[], res[];
   string rh;
   int n = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(n > 0)
      ArrayResize(data, n - 1);                      // buang null terminator
   string hdr = "Content-Type: application/json\r\nX-Bridge-Key: " + BridgeKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/ingest", hdr, 3000, data, res, rh);
   if(code == -1)
     {
      int e = GetLastError();
      if(e == 4014)
         g_status = "URL BELUM DIIZINKAN: tambahkan " + g_url + " di Tools>Options>Expert Advisors";
      else
         g_status = "bridge tidak terjangkau (err " + IntegerToString(e) + ") - jalankan start-bridge.bat";
      return 0;
     }
   if(code == 401)
     {
      g_status = "BridgeKey SALAH (salin ulang dari jendela bridge)";
      return 0;
     }
   if(code != 200)
     {
      g_status = "bridge membalas HTTP " + IntegerToString(code);
      return 0;
     }
   string reply = CharArrayToString(res, 0, WHOLE_ARRAY, CP_UTF8);
   if(StringFind(reply, "\"full\":true") >= 0)
      wantFull = true;
   return 1;
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   if(g_n == 0 || StringLen(BridgeKey) == 0)
     {
      ShowStatus();
      return;
     }
   datetime now = TimeLocal();
   if(now < g_retryAt)
     {
      ShowStatus();
      return;
     }

   long off = UtcOffsetSec();
   bool full = g_needFull || (now - g_lastFull >= FullSec);
   bool cand = full || (now - g_lastCandle >= CandleSec);
   bool ok = true, wantFull = false;

   if(full)
     {
      bool allComplete = true;
      for(int i = 0; i < g_n && ok; i++)
        {
         bool comp = true;
         string cj = CandlesJson(g_sym[i], HistBars, off, comp);
         if(!comp)
            allComplete = false;
         if(StringLen(cj) == 0)
            continue;
         string body = "{\"off\":" + IntegerToString(off) + ",\"candles\":[" + cj + "]}";
         ok = (Post(body, wantFull) == 1);
        }
      if(ok)
        {
         g_lastFull = now;
         g_lastCandle = now;
         g_needFull = !allComplete;                  // riwayat belum lengkap -> coba lagi (terminal masih mengunduh)
         if(!allComplete)
            g_lastFull = now - FullSec + 3;          // ulangi dalam ~3 dtk
        }
     }
   else
      if(cand)
        {
         string cj = "";
         for(int i = 0; i < g_n; i++)
           {
            bool comp = true;
            string one = CandlesJson(g_sym[i], 3, off, comp);
            if(StringLen(one) == 0)
               continue;
            if(StringLen(cj) > 0)
               cj += ",";
            cj += one;
           }
         string tj = TicksJson(off);
         string body = "{\"off\":" + IntegerToString(off) + ",\"ticks\":[" + tj + "],\"candles\":[" + cj + "]}";
         ok = (Post(body, wantFull) == 1);
         if(ok)
            g_lastCandle = now;
        }
      else
        {
         string tj = TicksJson(off);
         if(StringLen(tj) > 0)
           {
            string body = "{\"off\":" + IntegerToString(off) + ",\"ticks\":[" + tj + "]}";
            ok = (Post(body, wantFull) == 1);
           }
        }

   if(ok)
     {
      g_fail = 0;
      g_sent++;
      g_status = "OK";
      if(wantFull)
         g_needFull = true;
     }
   else
     {
      g_fail++;
      g_needFull = true;                              // bridge mungkin baru restart: kirim riwayat penuh saat pulih
      g_retryAt = now + MathMin(15, 2 * g_fail);
     }
   ShowStatus();
  }

void ShowStatus()
  {
   datetime now = TimeLocal();
   if(now == g_lastComment)
      return;
   g_lastComment = now;
   Comment("SMC_Bridge | ", g_n, " simbol | ", g_status, " | kirim ", g_sent, " | ", TimeToString(now, TIME_SECONDS));
  }
//+------------------------------------------------------------------+
