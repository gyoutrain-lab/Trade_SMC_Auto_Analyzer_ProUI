//+------------------------------------------------------------------+
//| SMC_Bridge.mq5 - kirim tick + candle MT5 ke bridge lokal          |
//| HANYA DATA HARGA. EA ini tidak membuka, mengubah, atau menutup    |
//| order, dan tidak membaca saldo/akun.                              |
//+------------------------------------------------------------------+
#property copyright "SMC Auto Analyzer"
#property version   "1.00"
#property description "Mengirim tick dan candle (M1..D1) ke mt5-bridge.js lewat WebRequest. Tanpa fungsi trading."

input string BridgeUrl     = "http://127.0.0.1:8765/ingest";              // alamat bridge
input string BridgeKey     = "PASTE_KUNCI_DARI_BRIDGE";                  // dari konsol bridge / bridge-keys.json
input string SymbolList    = "EURJPY,XAUUSD,EURUSD,GBPUSD,USDJPY";       // pisahkan koma, tulis PERSIS seperti di Market Watch broker
input int    HistoryBars   = 500;                                         // jumlah candle per timeframe
input int    PushMs        = 500;                                         // interval kirim (ms)
input int    ResyncSec     = 120;                                         // kirim ulang penuh tiap N detik (penyembuh drift)

#define NTF 6
ENUM_TIMEFRAMES TFS[NTF] = {PERIOD_M1, PERIOD_M5, PERIOD_M15, PERIOD_H1, PERIOD_H4, PERIOD_D1};
string          TFN[NTF] = {"M1", "M5", "M15", "H1", "H4", "D1"};

string   g_sym[];
int      g_n = 0;
datetime g_lastBar[];
datetime g_lastFull[];
long     g_lastMsc[];
int      g_okCount = 0, g_failCount = 0;
string   g_status = "";

//+------------------------------------------------------------------+
long ServerOffsetSec()
  {
   // selisih jam server broker terhadap UTC, dibulatkan ke 15 menit
   double d = (double)(TimeTradeServer() - TimeGMT());
   return (long)(MathRound(d / 900.0) * 900.0);
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   string parts[];
   int cnt = StringSplit(SymbolList, ',', parts);
   if(cnt <= 0)
     {
      Print("SymbolList kosong.");
      return INIT_PARAMETERS_INCORRECT;
     }
   ArrayResize(g_sym, cnt);
   g_n = 0;
   for(int i = 0; i < cnt; i++)
     {
      string s = parts[i];
      StringTrimLeft(s);
      StringTrimRight(s);
      if(s == "")
         continue;
      if(!SymbolSelect(s, true))
        {
         Print("Simbol tidak ditemukan di broker: ", s, " (lewati). Cek nama persis di Market Watch.");
         continue;
        }
      g_sym[g_n] = s;
      g_n++;
     }
   if(g_n == 0)
     {
      Print("Tidak ada simbol valid.");
      return INIT_PARAMETERS_INCORRECT;
     }
   ArrayResize(g_sym, g_n);
   ArrayResize(g_lastBar, g_n * NTF);
   ArrayResize(g_lastFull, g_n * NTF);
   ArrayResize(g_lastMsc, g_n);
   for(int j = 0; j < g_n * NTF; j++)
     {
      g_lastBar[j] = 0;
      g_lastFull[j] = 0;
     }
   for(int j = 0; j < g_n; j++)
      g_lastMsc[j] = 0;
   EventSetMillisecondTimer(MathMax(100, PushMs));
   Print("SMC_Bridge aktif untuk ", g_n, " simbol -> ", BridgeUrl);
   return INIT_SUCCEEDED;
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

//+------------------------------------------------------------------+
string BarsJson(const string s, const ENUM_TIMEFRAMES tf, const string tfn, const long off)
  {
   MqlRates r[];
   ArraySetAsSeries(r, false);
   int n = CopyRates(s, tf, 0, HistoryBars, r);
   if(n < 50)
      return "";
   int dg = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
   string o = "{\"s\":\"" + s + "\",\"tf\":\"" + tfn + "\",\"bars\":[";
   for(int i = 0; i < n; i++)
     {
      if(i > 0)
         o += ",";
      o += "[" + IntegerToString(((long)r[i].time - off) * 1000) + "," +
           DoubleToString(r[i].open, dg) + "," + DoubleToString(r[i].high, dg) + "," +
           DoubleToString(r[i].low, dg) + "," + DoubleToString(r[i].close, dg) + "," +
           IntegerToString(r[i].tick_volume) + "]";
     }
   o += "]}";
   return o;
  }

//+------------------------------------------------------------------+
bool Post(const string ticks, const string candles, const long off)
  {
   string body = "{\"off\":" + IntegerToString(off) + ",\"ticks\":[" + ticks + "],\"candles\":[" + candles + "]}";
   char data[], res[];
   string rh;
   int len = StringToCharArray(body, data, 0, StringLen(body), CP_UTF8);
   ArrayResize(data, len);
   string headers = "Content-Type: application/json\r\nX-Bridge-Key: " + BridgeKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", BridgeUrl, headers, 4000, data, res, rh);
   if(code == -1)
     {
      int e = GetLastError();
      g_failCount++;
      if(e == 4014)
         g_status = "WebRequest DIBLOKIR: tambahkan " + BridgeUrl + " di Tools > Options > Expert Advisors > Allow WebRequest";
      else
         g_status = "WebRequest gagal, error " + IntegerToString(e) + " (bridge sudah jalan?)";
      return false;
     }
   if(code != 200)
     {
      g_failCount++;
      g_status = "Bridge menolak (HTTP " + IntegerToString(code) + "). Cek BridgeKey.";
      return false;
     }
   g_okCount++;
   g_status = "OK";
   return true;
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   long off = ServerOffsetSec();
   string ticks = "", candles = "";
   datetime nowSrv = TimeTradeServer();

   for(int i = 0; i < g_n; i++)
     {
      string s = g_sym[i];
      MqlTick tk;
      if(SymbolInfoTick(s, tk))
        {
         if(tk.time_msc != g_lastMsc[i] && tk.bid > 0)
           {
            g_lastMsc[i] = tk.time_msc;
            int dg = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
            if(ticks != "")
               ticks += ",";
            ticks += "{\"s\":\"" + s + "\",\"b\":" + DoubleToString(tk.bid, dg) + ",\"a\":" + DoubleToString(tk.ask, dg) +
                     ",\"t\":" + IntegerToString(tk.time_msc - off * 1000) + "}";
           }
        }

      for(int k = 0; k < NTF; k++)
        {
         int ix = i * NTF + k;
         datetime bt = iTime(s, TFS[k], 0);
         if(bt == 0)
            continue;
         bool need = (bt != g_lastBar[ix]) || (nowSrv - g_lastFull[ix] >= ResyncSec);
         if(!need)
            continue;
         string js = BarsJson(s, TFS[k], TFN[k], off);
         if(js == "")
            continue;      // riwayat belum siap, coba lagi di timer berikutnya
         if(candles != "")
            candles += ",";
         candles += js;
         g_lastBar[ix] = bt;
         g_lastFull[ix] = nowSrv;
         if(StringLen(candles) > 250000)
           {
            Post("", candles, off);   // kirim bertahap agar paket tidak terlalu besar
            candles = "";
           }
        }
     }

   if(ticks != "" || candles != "")
      Post(ticks, candles, off);

   Comment("SMC_Bridge | ", g_n, " simbol | OK ", g_okCount, " / gagal ", g_failCount, " | ", g_status);
  }
//+------------------------------------------------------------------+
