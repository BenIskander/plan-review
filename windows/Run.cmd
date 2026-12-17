@echo off
setlocal DisableDelayedExpansion
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
set "PLAN_REVIEW_RUNTIME=%~dp0..\runtime\node.exe"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "if ((Get-FileHash -LiteralPath $env:PLAN_REVIEW_RUNTIME -Algorithm SHA256 -ErrorAction Stop).Hash -ne '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e') {exit 1}"
if errorlevel 1 (
 echo The included runtime failed verification. Extract a verified Plan Review Windows ZIP and retry.
 exit /b 1
)
if /i "%~1"=="verify" exit /b 0
if /i not "%~1"=="launch" exit /b 1
"%PLAN_REVIEW_RUNTIME%" "%~dp0launch.mjs"
exit /b %ERRORLEVEL%
