# Developer build. Prerequisites are Python 3.13, CMake 4.5.1, Ninja 1.13.2 and tar.
param([Parameter(Mandatory)][string]$Cache)
$ErrorActionPreference = "Stop"
$Cache = [IO.Path]::GetFullPath($Cache)
[IO.Directory]::CreateDirectory($Cache) | Out-Null
function Get-Archive($Name,$Url,$Digest,$Extracted) {
  $file = Join-Path $Cache $Name
  if (!(Test-Path -LiteralPath $file)) {
    & curl.exe -q -fSL --retry 2 --proto '=https' --proto-redir '=https' $Url -o "$file.part"
    if ($LASTEXITCODE -or (Get-FileHash -LiteralPath "$file.part").Hash -ine $Digest) { throw "Download verification failed for $Name" }
    Move-Item -LiteralPath "$file.part" -Destination $file
  }
  if ((Get-FileHash -LiteralPath $file).Hash -ine $Digest) { throw "Checksum mismatch for $Name" }
  # Extract into a fresh developer build directory. Retain earlier attempts.
  $dir = Join-Path $Cache $Extracted
  if (Test-Path -LiteralPath $dir) { throw "Use a fresh build cache. The source directory exists." }
  & tar -xf $file -C $Cache
  if ($LASTEXITCODE -or !(Test-Path -LiteralPath $dir)) { throw "Extraction failed" }
  return $dir
}
$commit = "f25664a24c273e2a8a5f9123f92f9c664798d2e7"
$src = Get-Archive "llama-src.tar.gz" "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/$commit" "d68bc5739f31f7cd7d47307429b67cbb0dffed1fdd4da6d6c0c3d58f0d79a6e1" "llama.cpp-$commit"
$kitName = "llvm-mingw-20261215-ucrt-x86_64"
$kit = Get-Archive "toolchain.zip" "https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/$kitName.zip" "3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797" $kitName
$env:PATH = "$kit\bin;$env:PATH"
$env:SOURCE_DATE_EPOCH = "1797379200"
$build = Join-Path $Cache "cpu-build"
$prefix = $Cache.Replace('\','/')
$map = '-ffile-prefix-map="' + $prefix + '"=upstream'
cmake -S $src -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_COMPILER=x86_64-w64-mingw32-clang -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-clang++ "-DCMAKE_EXE_LINKER_FLAGS=-static -Wl,--no-insert-timestamp -s" "-DCMAKE_C_FLAGS=$map" "-DCMAKE_CXX_FLAGS=-D_WIN32_WINNT=0x0A00 $map" -DBUILD_SHARED_LIBS=OFF -DGGML_STATIC=ON -DGGML_NATIVE=OFF -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=OFF -DGGML_OPENMP=OFF -DGGML_BACKEND_DL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_SERVER=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_BUILD_MTMD=OFF -DLLAMA_LLGUIDANCE=OFF
if ($LASTEXITCODE) {throw "CPU configuration failed"}
cmake --build $build --target llama-completion --parallel 12
if ($LASTEXITCODE) {throw "CPU build failed"}
& "$kit\bin\llvm-objdump.exe" -p "$build\bin\llama-completion.exe" | Select-String 'DLL Name'
Get-FileHash "$build\bin\llama-completion.exe"
