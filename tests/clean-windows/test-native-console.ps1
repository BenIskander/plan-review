$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$output = Join-Path $root '.verify/release-v1.1.1/native-console'
& (Join-Path $PSScriptRoot 'build-native-console.ps1')
$exe = Join-Path $output 'native-console.exe'
$node = (Get-Command node.exe).Source
$mock = Join-Path $output 'mock'
[IO.Directory]::CreateDirectory($mock) | Out-Null
$script = Join-Path $mock 'prompt.mjs'
@'
import readline from 'node:readline';
console.log('TTY=' + process.stdin.isTTY);
console.log('1 verified reuse');
const rl = readline.createInterface({input: process.stdin, output: process.stdout});
if (process.env.MOCK_HANG === '1') {
  console.log('OWNED_PID=' + process.pid);
  setInterval(() => {}, 1000);
} else rl.question('Choose 1, 2 or 3 [3]', answer => {
  console.log('chosen=' + (answer || '3'));
  rl.close();
  process.exitCode = Number(process.env.MOCK_EXIT || 0);
});
'@ | Set-Content -Encoding UTF8 $script
$cmd = Join-Path $mock 'Install.cmd'
@"
@echo off
"$node" "%~dp0prompt.mjs"
set "result=%errorlevel%"
pause
exit /b %result%
"@ | Set-Content -Encoding ASCII $cmd
try {
  foreach ($case in @(@{mode='reuse'; choice='1'; exit=0}, @{mode='skip'; choice='3'; exit=0}, @{mode='reuse'; choice='1'; exit=7})) {
    $env:MOCK_EXIT = [string]$case.exit
    $log = Join-Path $output ("transcript-{0}-{1}.txt" -f $case.mode,$case.exit)
    & $exe $cmd (Join-Path $mock 'destination with spaces') $case.mode $log
    $actual = $LASTEXITCODE
    $content = Get-Content -Raw -Encoding UTF8 $log
    if ($actual -ne $case.exit -or $content -notmatch 'TTY=true' -or $content -notmatch ("chosen=" + $case.choice)) { throw "Smoke failed: $($case.mode), expected exit $($case.exit), got $actual. See $log" }
    Write-Output "$($case.mode) exit=$actual chosen=$($case.choice) TTY=true"
  }
  $control = Start-Process -FilePath $node -ArgumentList @('-e', 'setInterval(function(){},1000)') -PassThru -WindowStyle Hidden
  try {
    $env:MOCK_HANG = '1'
    $env:MOCK_EXIT = '0'
    $env:PLAN_REVIEW_CONSOLE_TIMEOUT_MS = '2000'
    $log = Join-Path $output 'transcript-timeout.txt'
    & $exe $cmd (Join-Path $mock 'timeout destination') reuse $log
    if ($LASTEXITCODE -ne 124) { throw 'Timeout did not return124' }
    $content = Get-Content -Raw -Encoding UTF8 $log
    if ($content -notmatch 'Console driver timed out' -or $content -notmatch 'OWNED_PID=(\d+)') { throw 'Partial timeout transcript missing' }
    $ownedProcess = [int]$Matches[1]
    Start-Sleep -Milliseconds 300
    if (Get-Process -Id $ownedProcess -ErrorAction SilentlyContinue) { throw 'Owned child survived timeout' }
    if ($control.HasExited) { throw 'Unrelated control process was stopped' }
    Write-Output 'timeout exit=124 partial transcript saved; owned child stopped; unrelated control preserved'
  } finally {
    if (-not $control.HasExited) { Stop-Process -Id $control.Id }
  }
} finally {
  Remove-Item Env:MOCK_EXIT -ErrorAction SilentlyContinue
  Remove-Item Env:MOCK_HANG -ErrorAction SilentlyContinue
  Remove-Item Env:PLAN_REVIEW_CONSOLE_TIMEOUT_MS -ErrorAction SilentlyContinue
}
exit 0
