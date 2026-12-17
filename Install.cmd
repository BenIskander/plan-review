@echo off
setlocal DisableDelayedExpansion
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
node.exe "%~dp0install.mjs" %*
if errorlevel 1 (
  pause
  exit /b 1
)
pause
