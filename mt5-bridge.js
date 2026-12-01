@echo off
chcp 65001 >nul
title SMC MT5 Bridge
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] Node.js belum terpasang. Pasang dari https://nodejs.org ^(pilih LTS^) lalu jalankan file ini lagi.
  start https://nodejs.org
  pause
  exit /b 1
)

if not exist "mt5-bridge.js" (
  echo [GAGAL] mt5-bridge.js tidak ada di folder ini: %~dp0
  pause
  exit /b 1
)

if not defined PORT set PORT=8765
REM Untuk akses dari HP lewat Wi-Fi, hapus REM di baris berikut:
REM set HOST=0.0.0.0

:loop
echo.
echo === SMC MT5 Bridge  ^(%DATE% %TIME%^) ===
node mt5-bridge.js
set EC=%errorlevel%
if "%EC%"=="98" (
  echo.
  echo [BERHENTI] Port %PORT% dipakai program lain. Tutup bridge lama lalu jalankan ulang.
  pause
  exit /b 98
)
if "%EC%"=="97" (
  echo.
  echo [BERHENTI] Port/host tidak diizinkan. Ubah PORT atau HOST di file ini.
  pause
  exit /b 97
)
echo.
echo [!] Bridge berhenti ^(kode %EC%^). Mulai ulang otomatis dalam 3 detik. Tutup jendela ini untuk berhenti.
timeout /t 3 /nobreak >nul
goto loop
