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
1. Pasang Node.js 16+, lalu jalankan `node mt5-bridge.js`. Konsol mencetak **kunci EA**; kunci tersimpan di `bridge-keys.json` (sudah di `.gitignore`).
2. MT5: salin `SMC_Bridge.mq5` ke `MQL5/Experts`, compile (F7).
3. MT5: Tools > Options > Expert Advisors > centang *Allow WebRequest* dan tambah `http://127.0.0.1:8765`.
4. Pasang EA di satu chart. Isi `BridgeKey` dengan kunci EA, dan `SymbolList` **persis** seperti nama di Market Watch (mis. `XAUUSDm`).
5. Di aplikasi (menu advanced) isi **MT5 Bridge URL** `http://127.0.0.1:8765`. Badge `MT5 ● live` menandakan tersambung.
6. Nama simbol broker tidak standar? Isi kolom map: `XAU/USD=GOLD,EUR/USD=EURUSDm`.

Catatan: candle H4/D1 mengikuti batas waktu server broker (sama dengan chart MT5). Waktu dikirim dalam UTC.

### Dari HP lewat Wi-Fi
`HOST=0.0.0.0 node mt5-bridge.js` lalu buka alamat yang dicetak konsol (`http://IP-PC:8765/?k=KUNCI_BACA`). Aplikasi dari GitHub Pages (https) tidak bisa memanggil bridge http di LAN, jadi pakai alamat itu. Mode ini tanpa service worker/PWA (butuh https).

### Keamanan
- Bridge hanya menerima origin: GitHub Pages aplikasi ini, localhost, dan origin bridge sendiri. Tambah lewat `ALLOW_ORIGINS=https://a.com,https://b.com`.
- Jangan commit `bridge-keys.json`. Jika pernah ter-commit, hapus dari riwayat dan hapus filenya agar kunci baru dibuat.
