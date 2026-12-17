@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
if exist "%~dp0windows-package.json" goto bundled
where node.exe >nul 2>nul || goto missing
node.exe -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>24||(major===24&&minor>=15)?0:1)" >nul 2>nul
if errorlevel 1 goto missing
if not defined PORT set PORT=48737
node.exe serve.mjs --open
if errorlevel 1 pause
exit /b
:bundled
call "%~dp0windows\Run.cmd" launch
exit /b %ERRORLEVEL%
:missing
echo Install Node.js 24.15 or later for the Standard package, or use Plan Review Windows Setup.
pause
exit /b 1
