# SMC Auto Analyzer — MT5 Bridge

Aplikasi analisis SMC berbasis browser (`index.html`) yang bisa memakai **harga langsung dari MetaTrader 5 Anda**: candle M1–D1 dan tick real-time, tanpa API key dan tanpa batas kuota.

> **Hanya data harga.** EA tidak membuka, mengubah, atau menutup order, dan tidak membaca saldo atau akun.

```
MT5 (EA SMC_Bridge.mq5) ──POST /ingest──▶ mt5-bridge.js (Node) ◀──HTTP + WebSocket── Browser (index.html)
```

## Isi repo

| File | Fungsi |
|---|---|
| `index.html` | Aplikasi (satu file, siap deploy) |
| `mt5-bridge.js` | Server lokal tanpa dependensi (butuh Node.js 16+) |
| `SMC_Bridge.mq5` | Expert Advisor MT5 yang mengirim tick dan candle |
| `start-bridge.bat` | Launcher Windows: menjalankan bridge dan langsung membuka aplikasi di PC ini |
| `start-bridge-hp.bat` | Sama, tetapi mode LAN agar bisa dibuka dari HP |

## Persiapan

- Windows dengan MetaTrader 5 yang sudah login ke akun broker (demo juga boleh)
- [Node.js](https://nodejs.org) versi LTS
- Folder kerja, misalnya `C:\smc`, berisi `mt5-bridge.js` (dan `index.html` bila ingin aplikasi disajikan dari bridge)

## Pemasangan (4 langkah)

### 1. Jalankan bridge

```
cd C:\smc
node mt5-bridge.js
```

Jendela ini **harus tetap terbuka** selama dipakai. Ia mencetak **Kunci EA (BridgeKey)**; salin untuk langkah 3. Kunci disimpan di `mt5-bridge.keys.json` sehingga tidak berubah tiap kali dijalankan.

### 2. Pasang EA

1. Salin `SMC_Bridge.mq5` ke `MQL5\Experts` (MT5: *File → Open Data Folder*).
2. Buka MetaEditor, kompilasi dengan **F7**. Hasil yang benar: `0 errors`.
3. Di MT5: *Tools → Options → Expert Advisors* → centang **Allow WebRequest for listed URL** → **Add** `http://127.0.0.1:8765`.
4. Pastikan tombol **Algo Trading** di toolbar aktif.

### 3. Pasang EA ke chart

Seret **SMC_Bridge** ke satu chart mana saja, lalu isi tab *Inputs*:

| Input | Isi |
|---|---|
| `BridgeKey` | Kunci EA dari jendela bridge |
| `SymbolList` | Nama simbol **persis** seperti di Market Watch, pisah koma. Contoh: `XAUUSDm,EURUSDm,GBPUSDm`. Kosong = simbol chart ini |
| `BridgeUrl` | Biarkan `http://127.0.0.1:8765` |
| `HistoryBars` | Candle riwayat per timeframe (default 1000) |
| `TimerMs` | Interval kirim tick, ms (default 250; turunkan ke 100 untuk lebih rapat) |

Berhasil bila pojok kiri atas chart menampilkan `SMC_Bridge | n simbol | OK …` dengan angka `tick` yang terus naik.

### 4. Hubungkan aplikasi

Buka aplikasi, klik **🔌 MT5** → **Isi otomatis** → **Tes koneksi** → **Simpan & pakai**. Tulisan sumber di kanan atas chart harus diawali `MT5 · …`.

Pilih **MT5 saja** di dialog bila tidak ingin aplikasi berpindah diam-diam ke feed cadangan saat bridge mati.

## Pemakaian harian (2 klik)

Setelah pemasangan langkah 1-4 selesai sekali:

1. Buka MT5 (EA tetap menempel di chart, tidak perlu dipasang ulang).
2. Klik dua kali **`start-bridge.bat`** di folder `C:\smc`. Bridge menyala dan aplikasi terbuka sendiri di `http://127.0.0.1:8765/`.

Syaratnya `index.html` berada di folder yang sama dengan `mt5-bridge.js` (opsi B di bawah). URL dan key tersimpan di browser, jadi tidak perlu diisi ulang. Jendela hitam bridge jangan ditutup.

**Cek berhasil:** badge **MT5 ● live**, teks sumber diawali `MT5 · ...`, dan pada scorecard baris *Sumber harga = MT5 broker* berwarna hijau.

## Cara membuka aplikasi

**A. Dari GitHub Pages / hosting (https)** — jalan untuk browser di PC yang sama dengan bridge. Chrome dan Edge mengizinkan halaman https memanggil `http://127.0.0.1`. Brave perlu mematikan Shields untuk situs itu. **Bila `index.html` di-host di domain Anda sendiri** (Netlify, Cloudflare Pages, dll.), tambahkan domain itu ke `ALLOW_ORIGINS`, kalau tidak bridge menolak (`origin`). Membuka `index.html` langsung sebagai file (`file://`) juga tidak disarankan; pakai opsi B.

**B. Dari bridge sendiri (paling kompatibel)** — taruh `index.html` di folder yang sama dengan `mt5-bridge.js`, lalu buka `http://127.0.0.1:8765/`.

**C. Dari HP (satu Wi-Fi)** — jalankan bridge dalam mode LAN:

```
set HOST=0.0.0.0&&node mt5-bridge.js        (Windows cmd)
HOST=0.0.0.0 node mt5-bridge.js             (Linux / macOS)
```

Bridge mencetak alamat seperti `http://192.168.x.x:8765/?k=<ReadKey>`. Buka alamat itu di browser HP; URL dan key terisi otomatis. Izinkan Node.js di Windows Firewall bila diminta. HP **tidak** bisa memakai `127.0.0.1`.

### HP langkah demi langkah

MT5 versi HP tidak bisa menjalankan EA, jadi **PC tetap harus menyala** dengan MT5 dan bridge berjalan. HP hanya menjadi layar.

1. Pasang EA di PC (langkah 1-3 di atas).
2. Tutup jendela bridge yang lama, lalu klik dua kali **`start-bridge-hp.bat`**.
3. Catat alamat `http://192.168.x.x:8765/?k=...` yang tercetak di jendela.
4. Bila Windows Firewall bertanya, pilih **Allow** untuk Node.js (jaringan Private).
5. Di browser HP yang terhubung ke **Wi-Fi yang sama**, ketik alamat itu persis. URL dan key terisi otomatis.
6. Klik **🔌 MT5 → Tes koneksi → Simpan & pakai**, lalu cek badge **MT5 ● live**.

Catatan: mode ini tidak bisa dipasang sebagai PWA (ikon layar utama). Alamat IP PC bisa berubah; bila HP tidak tersambung lagi, baca alamat baru di jendela bridge. Jangan membuka aplikasi dari GitHub Pages atau hosting https untuk mode ini.

## Variabel lingkungan bridge (opsional)

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `8765` | Bila diubah, ubah juga `BridgeUrl` di EA, daftar WebRequest MT5, dan kolom URL di aplikasi |
| `HOST` | `127.0.0.1` | `0.0.0.0` untuk akses dari HP/LAN |
| `BRIDGE_KEY` | acak, tersimpan | Kunci untuk EA |
| `READ_KEY` | acak, tersimpan | Kunci baca untuk akses LAN/HP |
| `ALLOW_ORIGINS` | `https://gyoutrain-lab.github.io` | Origin halaman aplikasi yang boleh memanggil bridge (pisah koma). Ganti bila aplikasi di-host di domain lain |
| `APP_FILE` | `index.html` | File aplikasi yang disajikan di `/` |

## Bila MT5 tidak tersambung: feed cadangan dan Kalibrasi broker

Dalam mode *Smart*, aplikasi pindah ke feed gratis (Kraken/Yahoo) saat bridge mati. Feed itu adalah venue lain, bukan harga broker Anda. Pada perbandingan EURUSD, selisihnya sekitar **5-9 pip** pada harga terakhir, high, dan dasar dip. Karena itu teks sumber di kiri bawah chart berwarna **oranye** ("belum dikalibrasi") saat memakai feed tersebut.

Bila terpaksa memakai feed gratis:

1. Lihat harga sekarang di MT5 (PC atau HP).
2. Ketik di kolom **Harga MT5 sekarang** di sebelah tombol Analyze, lalu klik **Kalibrasi broker**. Semua candle digeser ke harga broker. Berlaku 8 jam; kosongkan kolom lalu klik untuk reset.
3. Pakai hasilnya hanya sebagai **bias arah dan area kunci**. Level entry dan SL dicek ulang di MT5. Kalibrasi menyamakan level harga, bukan kedalaman wick.

Aplikasi juga memfilter lonjakan palsu pada candle yang sedang berjalan dan menolak tick liar, supaya tidak muncul candle raksasa akibat print buruk dari feed gratis. Filter ini tidak aktif untuk data MT5.

## Memakai hasil dengan aman (broker lokal, mis. Finex)

1. Pastikan badge **MT5 ● live**. Bila oranye, kalibrasi dulu atau jangan eksekusi.
2. Ambil dari aplikasi: bias, zona OB/FVG, level likuiditas. Gambar garis horizontal di level itu di MT5, jangan menyalin angka mentah.
3. Beri buffer SL minimal sebesar spread nyata. Cek spread di Market Watch pada jam Anda trading.
4. Hindari entry saat rollover (sekitar 22:00 UTC) dan di sekitar berita besar. Spread melebar dan feed paling tidak rapi.
5. Bila muncul **DATA ANOMALI** atau **NO TRADE**, tunggu candle berikutnya dan cek MT5. Centang **Wajib MT5** di pengaturan bila ingin entry ditahan otomatis saat sumber bukan MT5.
6. Cek nama simbol broker Anda di Market Watch (mis. akhiran `m`) sebelum mengisi `SymbolList`.
7. Uji di akun demo dulu. Aplikasi ini alat bantu analisis, bukan saran finansial dan bukan jaminan arah harga.

## Pemecahan masalah

| Gejala | Penyebab dan solusi |
|---|---|
| **`MT5 ✗ bridge tidak terjangkau`** | Browser tidak bisa menyambung sama sekali. (1) Jendela `node mt5-bridge.js` tertutup: jalankan lagi. (2) Buka `http://127.0.0.1:8765/health` di browser yang sama; harus muncul `"ok":true`. (3) Di HP, `127.0.0.1` tidak berlaku: pakai mode LAN. (4) Browser memblokir https→http lokal: buka aplikasi dari `http://127.0.0.1:8765/`. (5) Port atau URL di kolom MT5 berbeda dari yang tercetak di bridge |
| `401` / "read key" / "origin" | Bridge hidup tetapi menolak. Dari HP/LAN pakai alamat berisi `?k=`. Dari domain lain, tambahkan ke `ALLOW_ORIGINS` |
| "EA belum mengirim data" | Bridge benar, masalahnya di MT5. Cek kunci EA, daftar WebRequest, tombol Algo Trading, dan tab *Experts* |
| Pojok chart: `URL belum diizinkan` | URL belum ada di *Tools → Options → Expert Advisors*. Tambahkan persis sama dengan `BridgeUrl` |
| Pojok chart: `BridgeKey salah` | Salin ulang Kunci EA dari jendela bridge |
| Log MT5: `simbol '…' TIDAK ADA` | Nama di `SymbolList` tidak persis seperti Market Watch (huruf besar/kecil, akhiran `m`, `.a`, `.r`) |
| Simbol tidak ditemukan di aplikasi | Isi pemetaan manual di dialog MT5, format `XAU/USD=XAUUSDm` |
| Candle tidak bergerak di M1 | Badge MT5 harus `● live` (bukan `○ polling`); sumber di chart harus diawali `MT5 ·`; pojok chart harus `OK` dengan `tick` naik. Pasar tutup berarti memang tidak ada tick |
| Beberapa menit riwayat kosong di awal | Normal: EA memuat riwayat bertahap, sinkron ulang otomatis sekitar 20 detik setelah start |
| `Port 8765 sudah dipakai` | Ada bridge lama yang masih jalan. Tutup, atau jalankan dengan `PORT=8766` |

Bridge restart tidak perlu memasang ulang EA: EA mengirim ulang riwayat secara otomatis.

## Keamanan

- Bridge **hanya membuka data harga**; tidak ada endpoint order atau akun.
- Secara bawaan bridge hanya menerima koneksi dari PC yang sama (`127.0.0.1`). Akses LAN memerlukan Read key.
- `/ingest` (jalur EA) selalu memerlukan `BridgeKey`.
- **Jangan commit `mt5-bridge.keys.json` ke repo publik.** Tambahkan ke `.gitignore`:

  ```
  mt5-bridge.keys.json
  ```

## Batasan

- Waktu candle dikonversi dari waktu server broker ke UTC memakai offset saat ini. Saat broker berpindah jam musim panas, candle lama sebelum pergantian itu bisa bergeser 1 jam.
- Candle H4 dan D1 mengikuti batas waktu broker, bukan 00:00 UTC.
- Timeframe yang disediakan: M1, M5, M15, H1, H4, D1.
- Volume yang dikirim adalah `tick_volume`.

## Referensi endpoint bridge

| Endpoint | Keterangan |
|---|---|
| `GET /health` | Status: `ingestAgeMs`, `clockSkewMs`, jumlah simbol dan klien |
| `GET /symbols` | Daftar simbol dan timeframe yang tersedia |
| `GET /candles?symbol=X&tf=M5&n=500` | Candle `[t(ms UTC), o, h, l, c, v]` urut naik, plus `bid`, `ask`, `ageMs` |
| `GET /tick?symbol=X` | Tick terakhir |
| `WS /ws` | Stream `{"type":"tick","s","b","a","t"}` |
| `GET /` | Menyajikan `index.html` |
| `POST /ingest` | Khusus EA (header `X-Key: <BridgeKey>`) |
