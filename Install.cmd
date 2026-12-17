@echo off
setlocal DisableDelayedExpansion
if exist "%~dp0windows-package.json" goto bundled
where node.exe >nul 2>nul || goto missing
node.exe "%~dp0install.mjs" %*
goto done
:bundled
call "%~dp0windows\Run.cmd" verify
if errorlevel 1 goto done
"%~dp0runtime\node.exe" "%~dp0install.mjs" %*
:done
set "RC=%ERRORLEVEL%"
pause
exit /b %RC%
:missing
echo Install Node.js 24.15 or later for the Standard package, or use Plan Review Windows Setup.
pause
exit /b 1
