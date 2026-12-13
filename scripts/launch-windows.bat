@echo off
setlocal enabledelayedexpansion
title Y!Retro Messenger — Lansare Nativă Windows 7 / 10 / 11

:: Verificare stricta Windows 7 (6.1), Windows 10 si Windows 11 (10.0)
for /f "tokens=4-5 delims=. " %%i in ('ver') do set WINVER=%%i.%%j
if not "%WINVER%"=="6.1" if not "%WINVER%"=="10.0" (
  echo [EROARE] Sistem nesuportat (%WINVER%).
  echo Aplicatia ruleaza strict pe Windows 7, Windows 10 si Windows 11.
  pause
  exit /b 1
)

echo [OK] Sistem Windows compatibil detectat (%WINVER%).
cd /d "%~dp0\.."

if not exist "desktop\node_modules" (
  echo Instalare runtime nativ Electron 22 (compatibil Windows 7/10/11)...
  pushd desktop
  call npm install --no-audit --no-fund
  popd
)

if not exist "dist\index.html" (
  if not exist "node_modules" (
    echo Instalare dependente build...
    call npm install --no-audit --no-fund
  )
  echo Construire pachet aplicatie...
  call npm run build
)

if not exist "dist-server\server.cjs" (
  if not exist "node_modules" (
    call npm install --no-audit --no-fund
  )
  call npm run build
)

echo Pornire Y!Retro Messenger Nativ...
pushd desktop
call npm start
popd
