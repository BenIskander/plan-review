@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul || (
  echo Install Node.js 24 LTS or newer first.
  pause
  exit /b 1
)
if not defined PORT set PORT=48737
node.exe serve.mjs --open
if errorlevel 1 pause
