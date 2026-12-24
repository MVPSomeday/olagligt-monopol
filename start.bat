@echo off
rem Double-click to play. Installs what the game needs the first time, then starts the server and opens the browser.
cd /d "%~dp0"
title Olagligt Monopol
where node >nul 2>nul
if errorlevel 1 (
  echo Olagligt Monopol needs Node.js 18 or newer. Get it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\@fontsource\limelight" (
  echo First start: installing, this takes a minute...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 ( echo The installation failed. & pause & exit /b 1 )
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node server.js
pause
