# SMC Analyzer + MT5 (Finex) + Capital Plan: Panduan Pasang, Update, dan Pakai

Versi paket: **index r54** · **mt5-bridge 1.2** · **SMC_Bridge r3** · **smc_account v1.30**

```
MT5 (login Finex)
  |-- EA SMC_Bridge  --> harga: tick dan candle semua simbol Market Watch ---\
  |-- EA smc_account --> akun: saldo, ekuitas, posisi, riwayat trade --------+--> mt5-bridge.js (Node) --> http://127.0.0.1:8765/
                                                                             |      |- portfolio-<akun>.json (rekaman di disk)
                                                                             |      '- index.html (Analyzer + Capital Plan)
```
Semua komponen **hanya membaca**. Tidak ada kode yang membuka, mengubah, atau menutup order. Eksekusi tetap manual di MT5.

## 1. Isi paket

| File | Fungsi |
|---|---|
| `index.html` | Aplikasi: Analyzer, screener, Pro Scalping/Swing, Credibility Gate, Capital Plan |
| `mt5-bridge.js` | Server lokal 1.2 (Node.js 16+), menyimpan rekaman portofolio |
| `SMC_Bridge.mq5` | EA harga (r3), mengikuti Market Watch |
| `smc_account.mq5` | EA akun (v1.30), mengirim akun, posisi, dan riwayat |
| `Update_SMC.bat` + `update.ps1` | Pemasang/pembaru sekali klik (dengan cadangan) |
| `Mulai_SMC.bat` | Dipakai tiap hari: nyalakan bridge dan buka aplikasi |

## 2. Update dari versi lama

### Cara cepat
1. Ekstrak zip ke folder biasa (jangan dari dalam zip).
2. Klik dua kali **`Update_SMC.bat`**. Skrip ini:
   - mendeteksi folder SMC Anda (`D:\SMC`, lalu `C:\smc`; bila tidak ada, instalasi baru di `C:\smc`),
   - menawarkan menghentikan bridge lama,
   - **mencadangkan file lama** ke `backup\tanggal-jam`,
   - menyalin file baru; `mt5-bridge.keys.json` (kunci Anda) dan `portfolio-*.json` **tidak disentuh**,
   - menyalin kedua EA ke semua folder data MT5 dan mencoba mengompilasinya dengan MetaEditor,
   - menyalakan bridge dan membuka aplikasi.
3. Lanjutkan di MT5 (bagian 3). Bagian ini tidak bisa otomatis.

### Cara manual
1. Di jendela cmd bridge tekan **Ctrl+C**.
2. Salin dan timpa ke `D:\SMC`: `index.html`, `mt5-bridge.js`, `SMC_Bridge.mq5`, `smc_account.mq5`. Jangan hapus `mt5-bridge.keys.json`.
3. `cd /d D:\SMC` lalu `node mt5-bridge.js`. Jendela harus menampilkan **versi 1.2** dan kunci yang sama.
4. Salin kedua `.mq5` ke MT5 (*File > Open Data Folder > MQL5 > Experts*), tekan F4, buka tiap file, tekan **F7**: harus 0 errors.

## 3. Pasang EA di MT5

1. *Tools > Options > Expert Advisors*: centang **Allow WebRequest for listed URL**, tambahkan `http://127.0.0.1:8765` (sekali saja). Tombol **Algo Trading** hijau.
2. **Copot EA lama** dari chart: klik kanan chart > *Expert Advisors > Remove*.
3. Ctrl+N > klik kanan *Expert Advisors > Refresh*.
4. Seret **SMC_Bridge** ke satu chart dan **smc_account** ke chart lain (satu chart satu EA). Tab **Common**: centang *Allow Algo Trading*.

**Inputs SMC_Bridge**

| Input | Isi |
|---|---|
| `BridgeUrl` | `http://127.0.0.1:8765` |
| `BridgeKey` | `74afbf5a45c2e3ef3e17e7d7` (sudah terisi bawaan; harus sama dengan kunci di jendela bridge) |
| `SymbolList` | kosong |
| `HistBars` | `1000` |
| `UseMarketWatch` | `true` |
| `MaxSymbols` | `14` |
| `WatchSec` | `20` |

**Inputs smc_account**

| Input | Isi |
|---|---|
| `BridgeUrl` | `http://127.0.0.1:8765` |
| `BridgeKey` | `74afbf5a45c2e3ef3e17e7d7` |
| `SymbolList` | kosong |
| `SendSec` | `2` |
| `UseMarketWatch` | `true` |
| `MaxSymbols` | `14` |
| `HistDays` | `365` |

`UseMarketWatch` dan `MaxSymbols` **harus sama** di kedua EA. Bila kunci bridge Anda berbeda (mis. file kunci terhapus), pakai kunci yang tertulis di jendela bridge.

## 4. Watchlist dan Market Watch

Dari watchlist asli (42 simbol), **14 simbol FX dan logam** yang bisa dibaca dari MT5:

`EUR/USD, USD/CHF, EUR/CHF, EUR/GBP, AUD/USD, NZD/USD, AUD/NZD, USD/CAD, XAU/USD, XAG/USD, GBP/USD, USD/JPY, GBP/JPY, EUR/JPY`

1. Di MT5 buka Market Watch (Ctrl+M) > klik kanan > **Symbols**, tampilkan ke-14 simbol itu. Nama persisnya di Finex bisa berakhiran lain (mis. `XAUUSD`, `XAUUSDm`); gunakan yang tampil di kolom Symbol.
2. Sembunyikan simbol lain (klik kanan > *Hide*) agar 14 itu berada di urutan teratas.
3. Di Analyzer, kartu SMC Screener punya preset baru **"Finex MT5 · 14 pair FX + logam"**. Tombol **⇄ Sinkron sekarang** di bawah watchlist mengisi watchlist dari Market Watch. Watchlist lama tidak ditimpa kecuali Anda menekannya.
4. Saham, ETF, dan kripto di watchlist asli tetap bisa dipindai lewat feed cadangan, tetapi tidak berasal dari MT5.

Bila nama di Finex tidak otomatis cocok, isi kolom **Map simbol** di dialog 🔌 MT5, mis. `XAU/USD=XAUUSDm`.

## 5. Verifikasi (di browser)

| Alamat | Hasil benar |
|---|---|
| `http://127.0.0.1:8765/health` | `"version":"1.2"`, `symbols` sekitar 14, `ingestAgeMs` dan `accountAgeMs` kecil |
| `http://127.0.0.1:8765/account` | `server` berisi nama server Finex, `cur`, `lev`, `login` terisi |
| `http://127.0.0.1:8765/portfolio` | `login` terisi, `hist` terisi (sekitar 10 menit setelah EA dipasang, bila akun punya riwayat) |
| `http://127.0.0.1:8765/` (Ctrl+F5) | Bar status di bawah header hijau |

Bar status juga memberi peringatan kuning bila bridge atau EA akun masih versi lama, atau jumlah simbol EA harga berbeda dengan EA akun.

## 6. Pemakaian harian

1. Buka MT5, pastikan login Finex dan kedua EA aktif (wajah tersenyum di chart).
2. Klik dua kali `Mulai_SMC.bat` (membaca folder tempatnya berada).
3. Biarkan jendela bridge dan tab aplikasi terbuka agar forward test dan rekaman berjalan.

## 7. Capital Plan

**Kartu 1: rencana entry.** Klik simbol di screener; Capital Plan menulis ringkasan seperti *"Jika BUY XAUUSD 0.01 lot di 2000: kena SL rugi -$5 (-0,50%), ekuitas jadi $995; kena TP1 untung +$10 (+1,00%), ekuitas jadi $1010"*, plus margin, dari rencana SMC, Pro Scalping, dan Pro Swing. Lot otomatis dari risiko tahap, atau isi sendiri. Di bawahnya: floating P/L, hasil hari ini, total risiko semua posisi, eksposur mata uang yang berkorelasi.

**Kartu 2: riwayat portofolio.** Riwayat trade akun (`HistDays` 365 hari) dikirim tiap 10 menit dan disimpan di `portfolio-<nomor akun>.json` di folder bridge, bersama rekaman ekuitas tiap 5 menit. Kartu menampilkan perubahan hari ini, 7 hari, 30 hari, seluruh riwayat, winrate, profit factor, drawdown, setoran, dan penarikan. Persentase dihitung per trade terhadap saldo saat itu, jadi setoran dan penarikan tidak dihitung sebagai untung.

**Tahap modal:** S0 paper (0%), S1 0,5%, S2 0,75%, S3 1% (batas atas). Naik tahap hanya bila bukti forward test dan uji nol memenuhi syarat yang tampil di Capital Plan.

## 8. Kapasitas

- Ekuitas: hingga 60.000 titik (tiap 5 menit, sekitar 7 bulan), lalu bagian lama ditipiskan.
- Riwayat trade: 6.000 transaksi per pengiriman EA, 8.000 di bridge.
- Bridge menyimpan maksimal 3.000 bar per TF; EA mengirim `HistBars` = 1000. Angka beban untuk 14 simbol ini estimasi, belum diukur. Bila lambat, turunkan `MaxSymbols` atau `HistBars`.

## 9. Pemecahan masalah

| Gejala | Solusi |
|---|---|
| `error 4014` di tab Experts | `http://127.0.0.1:8765` belum ada sebagai baris di daftar WebRequest. Tambahkan, lalu pasang ulang EA. |
| `symbols: 0` | Market Watch kosong, atau EA harga belum dipasang/Algo Trading mati. |
| "tidak ada simbol valid" | Anda mengisi `SymbolList` dengan nama kanonik (`XAU/USD`). Kosongkan dan pakai Market Watch. |
| Banner "data akun tidak segar" | EA smc_account berhenti atau MT5 terputus dari broker. Cek `accountAgeMs` di `/account`. |
| Banner "tidak cocok dengan Finex" | Kolom profil broker di Capital Plan tidak sama dengan nama server MT5. Samakan atau kosongkan. |
| Screener penuh pesan "Feed detik hanya untuk..." | Dropdown TF screener di TF detik. Pindah ke 1m ke atas. |
| `/portfolio` kosong | EA smc_account belum v1.30, atau belum 10 menit, atau akun tanpa riwayat. |
| Update_SMC.bat gagal | Pakai cara manual (bagian 2). |
| Port 8765 dipakai | Bridge lama masih jalan; tutup jendelanya. |

## 10. Keamanan dan batas

- Bridge hanya `127.0.0.1` secara bawaan. Mode HP (`set HOST=0.0.0.0`) membuka jaringan lokal dan butuh ReadKey.
- Jangan membagikan atau mengunggah `mt5-bridge.keys.json` dan `portfolio-*.json` (riwayat akun Anda). Kunci EA tertulis di file `.mq5` bawaan paket ini; ganti bila Anda membagikan file tersebut.
- Sebelum akun real, buka kedua `.mq5` di MetaEditor dan pastikan tidak ada pemanggilan order.
- Alat edukasi dan manajemen risiko, bukan nasihat investasi berlisensi, dan bukan jaminan hasil. Risiko di Capital Plan belum memasukkan spread, komisi, dan swap. Pastikan Finex berizin dan mulai dari akun demo.

## 11. Deploy

- **Di PC sendiri (disarankan):** `index.html` di folder bridge, buka `http://127.0.0.1:8765/`.
- **GitHub Pages:** unggah `index.html`. Halaman https yang memanggil bridge lokal butuh izin "Akses jaringan lokal" di Chrome/Edge, dan origin Pages harus ada di `ALLOW_ORIGINS`. Safari dan sebagian Firefox bisa memblokirnya.
