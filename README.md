# SMC Auto Analyzer Pro UI

Analisis SMC multi-aset (BOS/CHoCH, OB, FVG, sweep, CRT) per timeframe. Berjalan di browser, tanpa server.

## Sumber data
| Sumber | Dipakai untuk | Setup |
|---|---|---|
| **MT5 Bridge** (disarankan) | semua simbol di broker Anda, harga sama dengan chart MT5 | lihat di bawah |
| Binance/Bybit/OKX | emas/perak/crypto (proksi XAUUSDT dll) | otomatis |
| Kraken/Yahoo | FX, saham, indeks | otomatis; `feed-proxy.js` (Cloudflare Worker) bila diblokir |
| Twelve Data | cadangan | opsional, isi API key |

Mode **Smart** memakai MT5 lebih dulu bila URL bridge diisi dan simbolnya ada, lalu otomatis jatuh ke feed lain. Mode **MT5 only** tidak punya fallback.

## Setup MT5 Bridge (hanya data harga, tanpa order/akun)
**Panduan langkah demi langkah ada di dalam aplikasi:** klik tombol **🔌 MT5** di header (atau menu ⋯ > *MT5 Bridge setup*). Isi URL/key/map simbol di sana, klik **Tes koneksi**, lalu **Simpan & pakai**.

Ringkasannya:
1. Pasang Node.js LTS. Taruh `mt5-bridge.js` di satu folder, jalankan `node mt5-bridge.js` (jendela jangan ditutup). Salin **Kunci EA** yang tercetak.
2. MT5: File > Open Data Folder > MQL5 > Experts, taruh `SMC_Bridge.mq5`, buka di MetaEditor (F4), compile (F7).
3. MT5: Tools > Options > Expert Advisors > *Allow WebRequest* > tambah `http://127.0.0.1:8765`. Aktifkan tombol Algo Trading.
4. Seret EA ke satu chart. Inputs: `BridgeKey` = kunci EA, `SymbolList` = nama persis di Market Watch (mis. `XAUUSDm`). Tab Common: Allow Algo Trading.
5. Di aplikasi: tombol 🔌 MT5 > URL `http://127.0.0.1:8765` > Tes koneksi > Simpan & pakai. Badge `MT5 ● live` di header menandakan tersambung.
6. Nama simbol broker tidak standar? Isi kolom *Map simbol*: `XAU/USD=GOLD,EUR/USD=EURUSDm`.

Catatan: candle H4/D1 mengikuti batas waktu server broker (sama dengan chart MT5). Waktu dikirim dalam UTC.

### Dari HP lewat Wi-Fi
`HOST=0.0.0.0 node mt5-bridge.js` lalu buka alamat yang dicetak konsol (`http://IP-PC:8765/?k=KUNCI_BACA`). Aplikasi dari GitHub Pages (https) tidak bisa memanggil bridge http di LAN, jadi pakai alamat itu. Mode ini tanpa service worker/PWA (butuh https).

### Keamanan
- Bridge hanya menerima origin: GitHub Pages aplikasi ini, localhost, dan origin bridge sendiri. Tambah lewat `ALLOW_ORIGINS=https://a.com,https://b.com`.
- Jangan commit `bridge-keys.json`. Jika pernah ter-commit, hapus dari riwayat dan hapus filenya agar kunci baru dibuat.
