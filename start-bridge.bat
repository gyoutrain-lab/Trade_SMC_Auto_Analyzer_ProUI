@echo off
chcp 65001 >nul
title SMC MT5 Bridge
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js belum terpasang. Unduh versi LTS dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b 1
)
if not exist "mt5-bridge.js" (
  echo [X] File mt5-bridge.js tidak ada di folder ini: %cd%
  pause
  exit /b 1
)
node --check mt5-bridge.js
if errorlevel 1 (
  echo.
  echo [X] mt5-bridge.js rusak atau bukan file JavaScript. Biasanya karena yang tersimpan adalah halaman web GitHub.
  echo     Unduh ulang dari tautan "raw" ^(klik kanan - Save link as^) atau pakai file dari paket.
  pause
  exit /b 1
)

rem buka aplikasi setelah bridge sempat menyala (hanya bila index.html ada di folder ini)
if exist "index.html" start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:8765/"

node mt5-bridge.js
echo.
echo [!] Bridge berhenti. Pesan di atas menjelaskan sebabnya.
pause
