$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$output = Join-Path $root '.verify/release-v1.1.1/native-console'
[IO.Directory]::CreateDirectory($output) | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:exe "/out:$output/native-console.exe" (Join-Path $PSScriptRoot 'native-console.cs')
if ($LASTEXITCODE -ne 0) { throw "Compiler exited $LASTEXITCODE" }
Write-Output (Join-Path $output 'native-console.exe')
