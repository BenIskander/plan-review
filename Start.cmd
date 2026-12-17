@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
where node.exe >nul 2>nul || (
  echo Install Node.js 24.15 or later first.
  pause
  exit /b 1
)
node.exe -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>24||(major===24&&minor>=15)?0:1)" >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24.15 or later first.
  pause
  exit /b 1
)
if not defined PORT set PORT=48737
node.exe serve.mjs --open
if errorlevel 1 pause
