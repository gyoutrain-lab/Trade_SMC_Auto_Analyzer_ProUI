//+------------------------------------------------------------------+
//|                                                   SMC_Bridge.mq5 |
//|  SMC Auto Analyzer <-> MT5 : kirim HARGA SAJA (tick + candle)    |
//|  Tidak membuka/mengubah/menutup order, tidak membaca saldo/akun. |
//+------------------------------------------------------------------+
#property copyright   "SMC Auto Analyzer"
#property link        "https://gyoutrain-lab.github.io/Trade_SMC_Auto_Analyzer_ProUI/"
#property version     "2.00"
#property description "Kirim tick + candle (M1,M5,M15,H1,H4,D1) ke mt5-bridge.js di PC ini. Hanya data harga."

input string BridgeKey   = "";                        // Kunci EA: salin dari jendela mt5-bridge.js
input string SymbolList  = "";                        // Nama simbol PERSIS seperti Market Watch, pisah koma. Kosong = simbol chart ini
input string BridgeUrl   = "http://127.0.0.1:8765";   // Harus sama dengan URL di Tools > Options > Expert Advisors
input int    HistoryBars = 1000;                      // Jumlah candle riwayat per timeframe (min 100)
input int    TimerMs     = 250;                       // Interval kirim tick (ms)

#define NTF 6
ENUM_TIMEFRAMES TFS[NTF] = {PERIOD_M1, PERIOD_M5, PERIOD_M15, PERIOD_H1, PERIOD_H4, PERIOD_D1};
string          TFN[NTF] = {"M1", "M5", "M15", "H1", "H4", "D1"};

string   g_sym[];          // simbol aktif
long     g_lastMsc[];      // time_msc tick terakhir yang sudah dikirim
bool     g_full[];         // [simbol*NTF + tf] riwayat penuh sudah dikirim?
int      g_n        = 0;
string   g_url      = "";
ulong    g_nextBars = 0;   // kapan kirim update candle berikutnya
ulong    g_nextSync = 0;   // kapan sinkron ulang riwayat penuh
ulong    g_retryAt  = 0;   // jeda setelah gagal
ulong    g_nextUi   = 0;
bool     g_wasFail  = false;
int      g_okCnt    = 0;
long     g_tickCnt  = 0;
string   g_err      = "";
string   g_lastOk   = "";
string   g_lastLog  = "";

//+------------------------------------------------------------------+
bool SafeName(const string s)
  {
   int n = StringLen(s);
   if(n < 1 || n > 40) return(false);
   for(int i = 0; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      bool ok = (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
                c == '.' || c == '_' || c == '#' || c == '@' || c == '&' || c == '$' ||
                c == '!' || c == '%' || c == '+' || c == '-';
      if(!ok) return(false);
     }
   return(true);
  }
//+------------------------------------------------------------------+
int IndexOf(const string s)
  {
   for(int i = 0; i < g_n; i++)
      if(g_sym[i] == s) return(i);
   return(-1);
  }
//+------------------------------------------------------------------+
void ResetFull()
  {
   int total = g_n * NTF;
   for(int i = 0; i < total; i++) g_full[i] = false;
  }
//+------------------------------------------------------------------+
// selisih waktu server - UTC (detik), dibulatkan ke 15 menit
long ServerOffset(long &wobbleSec)
  {
   long raw = (long)(TimeTradeServer() - TimeGMT());
   long rounded = (long)MathRound((double)raw / 900.0) * 900;
   wobbleSec = raw - rounded;
   return(rounded);
  }
//+------------------------------------------------------------------+
int OnInit()
  {
   g_url = BridgeUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);

   string key = BridgeKey;
   StringTrimLeft(key);
   StringTrimRight(key);
   if(StringLen(key) == 0)
     {
      Print("SMC_Bridge: BridgeKey kosong. Salin 'Kunci EA (BridgeKey)' dari jendela mt5-bridge.js ke tab Inputs.");
      Comment("SMC_Bridge | BridgeKey KOSONG - isi di tab Inputs");
      return(INIT_PARAMETERS_INCORRECT);
     }
   if(StringLen(g_url) < 8)
     {
      Print("SMC_Bridge: BridgeUrl tidak valid.");
      return(INIT_PARAMETERS_INCORRECT);
     }

   string raw = SymbolList;
   StringTrimLeft(raw);
   StringTrimRight(raw);
   if(StringLen(raw) == 0) raw = _Symbol;
   StringReplace(raw, ";", ",");
   StringReplace(raw, "\r", ",");
   StringReplace(raw, "\n", ",");

   string parts[];
   int cnt = StringSplit(raw, (ushort)',', parts);
   for(int i = 0; i < cnt; i++)
     {
      string s = parts[i];
      StringTrimLeft(s);
      StringTrimRight(s);
      if(StringLen(s) == 0) continue;
      if(!SafeName(s))
        {
         PrintFormat("SMC_Bridge: nama simbol '%s' dilewati (karakter tidak didukung).", s);
         continue;
        }
      if(IndexOf(s) >= 0) continue;
      if(!SymbolSelect(s, true))
        {
         PrintFormat("SMC_Bridge: simbol '%s' TIDAK ADA di server broker. Cek penulisan persis di Market Watch (huruf besar/kecil, akhiran m/.a/.r).", s);
         continue;
        }
      ArrayResize(g_sym, g_n + 1);
      g_sym[g_n] = s;
      g_n++;
     }
   if(g_n == 0)
     {
      Print("SMC_Bridge: tidak ada simbol valid di SymbolList.");
      Comment("SMC_Bridge | tidak ada simbol valid - cek SymbolList");
      return(INIT_PARAMETERS_INCORRECT);
     }

   ArrayResize(g_lastMsc, g_n);
   ArrayInitialize(g_lastMsc, 0);
   ArrayResize(g_full, g_n * NTF);
   ResetFull();

   ulong now = GetTickCount64();
   g_nextBars = now;
   g_nextSync = now + 20000;   // sinkron ulang awal (riwayat broker kadang belum lengkap saat start)
   g_retryAt  = 0;

   if(!EventSetMillisecondTimer(MathMax(50, TimerMs)))
     {
      Print("SMC_Bridge: gagal membuat timer.");
      return(INIT_FAILED);
     }
   PrintFormat("SMC_Bridge: %d simbol -> %s (hanya data harga).", g_n, g_url);
   Comment("SMC_Bridge | " + IntegerToString(g_n) + " simbol | menghubungkan...");
   return(INIT_SUCCEEDED);
  }
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }
//+------------------------------------------------------------------+
// tambahkan tick baru simbol i ke 'out'; kembalikan jumlah tick
int GatherTicks(const int i, const long off, string &out)
  {
   string s = g_sym[i];
   int dg = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
   int added = 0;
   MqlTick arr[];

   if(g_lastMsc[i] > 0)
     {
      int c = CopyTicksRange(s, arr, COPY_TICKS_INFO, (ulong)(g_lastMsc[i] + 1), 0);
      if(c > 0)
        {
         int from = (c > 300) ? c - 300 : 0;
         for(int k = from; k < c; k++)
           {
            if(arr[k].bid <= 0) continue;
            double ask = (arr[k].ask > 0) ? arr[k].ask : arr[k].bid;
            if(StringLen(out) > 0) out += ",";
            out += "{\"s\":\"" + s + "\",\"b\":" + DoubleToString(arr[k].bid, dg) +
                   ",\"a\":" + DoubleToString(ask, dg) +
                   ",\"t\":" + IntegerToString((long)arr[k].time_msc - off * 1000) + "}";
            added++;
           }
         g_lastMsc[i] = (long)arr[c - 1].time_msc;
        }
     }
   if(added == 0)
     {
      MqlTick t;
      if(SymbolInfoTick(s, t) && t.bid > 0 && (long)t.time_msc != g_lastMsc[i])
        {
         double ask2 = (t.ask > 0) ? t.ask : t.bid;
         if(StringLen(out) > 0) out += ",";
         out += "{\"s\":\"" + s + "\",\"b\":" + DoubleToString(t.bid, dg) +
                ",\"a\":" + DoubleToString(ask2, dg) +
                ",\"t\":" + IntegerToString((long)t.time_msc - off * 1000) + "}";
         g_lastMsc[i] = (long)t.time_msc;
         added++;
        }
     }
   return(added);
  }
//+------------------------------------------------------------------+
// JSON candle satu simbol/TF. ready=false bila riwayat belum siap.
string BarsJson(const int i, const int tfi, const int count, const bool full, const long off, bool &ready)
  {
   MqlRates r[];
   ArraySetAsSeries(r, false);                 // indeks 0 = paling lama
   int c = CopyRates(g_sym[i], TFS[tfi], 0, count, r);
   ready = (c > 0);
   if(c <= 0) return("");
   if(full && c < 30) { ready = false; return(""); }

   int dg = (int)SymbolInfoInteger(g_sym[i], SYMBOL_DIGITS);
   string s = "{\"s\":\"" + g_sym[i] + "\",\"tf\":\"" + TFN[tfi] + "\"";
   if(full) s += ",\"full\":true";
   s += ",\"d\":[";
   for(int k = 0; k < c; k++)
     {
      if(k > 0) s += ",";
      s += "[" + IntegerToString(((long)r[k].time - off) * 1000) + "," +
           DoubleToString(r[k].open, dg) + "," + DoubleToString(r[k].high, dg) + "," +
           DoubleToString(r[k].low, dg) + "," + DoubleToString(r[k].close, dg) + "," +
           IntegerToString((long)r[k].tick_volume) + "]";
     }
   s += "]}";
   return(s);
  }
//+------------------------------------------------------------------+
int Post(const string body, string &resp)
  {
   char data[];
   char res[];
   string rh;
   int n = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(n > 0) ArrayResize(data, n - 1);          // buang terminator nol
   string hdr = "Content-Type: application/json\r\nX-Key: " + BridgeKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/ingest", hdr, 3000, data, res, rh);
   if(code == -1)
     {
      int e = GetLastError();
      if(e == 4060 || e == 4014)
         g_err = "URL belum diizinkan: Tools>Options>Expert Advisors>Add new URL: " + g_url;
      else
         g_err = "bridge tidak terjangkau (err " + IntegerToString(e) + "), cek jendela node mt5-bridge.js";
      resp = "";
      return(-1);
     }
   resp = CharArrayToString(res, 0, WHOLE_ARRAY, CP_UTF8);
   if(code == 401)       g_err = "BridgeKey salah (cocokkan dengan jendela bridge)";
   else if(code != 200)  g_err = "bridge membalas HTTP " + IntegerToString(code);
   return(code);
  }
//+------------------------------------------------------------------+
void UpdateUi(const ulong now)
  {
   if(now < g_nextUi) return;
   g_nextUi = now + 1000;
   if(StringLen(g_err) > 0)
      Comment("SMC_Bridge | " + IntegerToString(g_n) + " simbol | ERROR: " + g_err);
   else
      Comment("SMC_Bridge | " + IntegerToString(g_n) + " simbol | OK " + g_lastOk +
              " | tick " + IntegerToString(g_tickCnt));
  }
//+------------------------------------------------------------------+
void OnTimer()
  {
   ulong now = GetTickCount64();
   if(now < g_retryAt) { UpdateUi(now); return; }

   long wobble = 0;
   long off = ServerOffset(wobble);

   string ticks = "";
   int nt = 0;
   for(int i = 0; i < g_n; i++) nt += GatherTicks(i, off, ticks);

   string bars = "";
   if(now >= g_nextBars)
     {
      g_nextBars = now + 1000;
      if(now >= g_nextSync) { ResetFull(); g_nextSync = now + 600000; }   // koreksi riwayat tiap 10 menit
      int budget = 3;                                                     // batasi kiriman riwayat penuh per detik
      for(int i = 0; i < g_n; i++)
         for(int t = 0; t < NTF; t++)
           {
            int idx = i * NTF + t;
            bool ready = false;
            string js = "";
            if(!g_full[idx])
              {
               if(budget <= 0) continue;
               js = BarsJson(i, t, MathMax(100, HistoryBars), true, off, ready);
               if(ready) { g_full[idx] = true; budget--; }
              }
            else
               js = BarsJson(i, t, 3, false, off, ready);
            if(StringLen(js) == 0) continue;
            if(StringLen(bars) > 0) bars += ",";
            bars += js;
           }
     }

   if(nt == 0 && StringLen(bars) == 0) { UpdateUi(now); return; }

   string body = "{\"gmt\":" + IntegerToString((long)TimeGMT() * 1000) +
                 ",\"off\":" + IntegerToString(off) +
                 ",\"skew\":" + IntegerToString(wobble * 1000) +
                 ",\"ticks\":[" + ticks + "],\"bars\":[" + bars + "]}";

   string resp = "";
   int code = Post(body, resp);
   if(code == 200)
     {
      if(g_wasFail || StringFind(resp, "\"resync\":true") >= 0) { ResetFull(); g_nextBars = 0; }
      g_wasFail = false;
      g_err = "";
      g_lastLog = "";
      g_okCnt++;
      g_tickCnt += nt;
      g_lastOk = TimeToString(TimeLocal(), TIME_SECONDS);
     }
   else
     {
      g_wasFail = true;                               // bridge mungkin restart: kirim ulang riwayat saat pulih
      g_retryAt = now + 2000;
      if(StringLen(g_err) > 0 && g_err != g_lastLog) { g_lastLog = g_err; PrintFormat("SMC_Bridge: %s", g_err); }
     }
   UpdateUi(now);
  }
//+------------------------------------------------------------------+
void OnTick() { }   // semua kerja lewat timer (tetap jalan saat pasar tutup)
//+------------------------------------------------------------------+
