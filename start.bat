@echo off
REM MX SUITE — Windows uchun ishga tushirish (ikki marta bosing)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js o'rnatilmagan. https://nodejs.org dan 20 yoki 22 versiyani o'rnating.
  pause
  exit /b 1
)

if not exist .env.local (
  copy .env.example .env.local >nul
  echo [!] .env.local yaratildi. Uni Notepad bilan ochib Supabase kalitlarini yozing, keyin start.bat ni qayta ishga tushiring.
  pause
  exit /b 1
)

findstr /C:"XXXXXXXX" .env.local >nul
if not errorlevel 1 (
  echo [!] .env.local da Supabase kalitlari hali yozilmagan.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Paketlar o'rnatilmoqda...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( pause & exit /b 1 )
)

echo Build qilinmoqda...
call npm run build
if errorlevel 1 ( pause & exit /b 1 )

echo Sayt ishga tushdi: http://localhost:3000
call npx next start -p 3000
pause
