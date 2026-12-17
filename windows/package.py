"""Build private Windows distributions. Run after the production web build.

python -I windows/package.py --cache PATH --native-build BUILD_CACHE --out NEW_DIRECTORY
The native build cache is the output of build-cpu.ps1. Stage the pinned GGUF in
the download cache before running. Only synthetic or public build assets belong here.
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import tarfile
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
NODE = "https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip"
NODE_ZIP_SHA = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
NODE_SHA = "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e"
CPU_SHA = "a85d68f6efc8355192d29f7db23a08cccdc978e223ac08f41c3aeb183845baa0"
CPU_SRC_SHA = "d68bc5739f31f7cd7d47307429b67cbb0dffed1fdd4da6d6c0c3d58f0d79a6e1"
LLAMA = "f25664a24c273e2a8a5f9123f92f9c664798d2e7"
SRC = "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/" + LLAMA
HF = "https://huggingface.co/Qwen/Qwen3-1.7B-GGUF"
REV = "61cf2fab285ddd4cad3dafa9c69dfef96426ee0b"
MODEL = "Qwen3-1.7B-Q8_0.gguf"
MODEL_SHA = "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a"
MODEL_BYTES = 1834426016
MINGW = "https://raw.githubusercontent.com/mingw-w64/mingw-w64/6bbf64ca2c67b4571e8bd46024f6cdfe2f9c4875/"
NOTICES = [
    ("COPYING.MinGW-w64-runtime/COPYING.MinGW-w64-runtime.txt", "1db8da07b436c68833c0673ffee3d9fcb2526047f3820b81661865dfedc79a1f"),
    ("COPYING.MinGW-w64/COPYING.MinGW-w64.txt", "f38e6194bd3bfa1b654f118e5acefe0aead437bbe669eee43957ccc65a7127f1"),
    ("DISCLAIMER", "039ed6b4f31bb7fb97e733170b58cc435335352e4745734fcfd113877fdaf340"),
    ("DISCLAIMER.PD", "87f33608570312a0f2a9745edcb2527275df813b13982e8c3b3f893d88a4141a"),
    ("mingw-w64-libraries/winpthreads/COPYING", "63263614cdd29f2f93cba85e992f041b31f9fc7b4033692f31269489a8a1b177"),
]


def sha(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def checked(path, digest):
    if sha(path) != digest:
        raise ValueError("Unexpected SHA-256 for " + path.name)
    return path


def acquire(path, url, digest):
    if not path.exists():
        part = path.with_suffix(path.suffix + ".part")
        subprocess.run(["curl", "-q", "-fSL", "--retry", "2", "--proto", "=https",
                        "--proto-redir", "=https", url, "-o", str(part)], check=True)
        checked(part, digest).rename(path)
    return checked(path, digest)


def bundle(cache, native, out, stage_only):
    dist = REPO / "dist"
    for file in ("install.mjs", "Install.cmd", "Start.cmd", "serve.mjs"):
        if (REPO / file).read_bytes() != (dist / file).read_bytes():
            raise ValueError("Build the current viewer first: " + file)
    version = json.loads((REPO / "package.json").read_text())["version"]
    if 'name="application-version" content="' + version + '"' not in (dist / "index.html").read_text(encoding="utf8"):
        raise ValueError("Build version differs from the source version")
    model = checked(cache / MODEL, MODEL_SHA)
    with model.open("rb") as reader:
        if model.stat().st_size != MODEL_BYTES or reader.read(4) != b"GGUF":
            raise ValueError("Incomplete Qwen3 model")
    out.mkdir(exist_ok=False)
    stage = out / "Plan Review"
    stage.mkdir()
    public = json.loads((dist / "team-assets.json").read_text())
    if len(set(public)) != len(public) or any(p.lower().endswith((".exe", ".dll", ".gguf")) or
            Path(p).is_absolute() or ".." in Path(p).parts or p.split("/")[0].lower() in ("models", "windows", "runtime", "licenses") for p in public):
        raise ValueError("Private or invalid public asset")
    for name in [*public, "team-assets.json"]:
        target = stage / name
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(dist / name, target)
    win = stage / "windows"
    win.mkdir()
    for name in ("Run.cmd", "launch.mjs", "setup.mjs", "model-manager.mjs", "inference.mjs", "inference-bridge.mjs"):
        shutil.copyfile(REPO / "windows" / name, win / name)
    runtime = stage / "runtime"
    (runtime / "llama").mkdir(parents=True)
    licenses = stage / "licenses"
    licenses.mkdir()
    with zipfile.ZipFile(acquire(cache/"node.zip", NODE, NODE_ZIP_SHA)) as z:
        for entry, dest in [("node.exe", runtime/"node.exe"), ("LICENSE", licenses/"Node-LICENSE.txt")]:
            with z.open("node-v24.24.0-win-x64/" + entry) as source, dest.open("xb") as target:
                shutil.copyfileobj(source, target)
    checked(runtime/"node.exe", NODE_SHA)
    shutil.copyfile(checked(native/"cpu-build/bin/llama-completion.exe", CPU_SHA), runtime/"llama/llama-completion.exe")
    with tarfile.open(acquire(cache/"llama-src.tar.gz", SRC, CPU_SRC_SHA)) as archive:
        for name in ("LICENSE", "licenses/LICENSE-jsonhpp", "vendor/cpp-httplib/LICENSE", "vendor/hash/rotate-bits/LICENSE.md",
                     "vendor/hash/sha256/LICENSE", "vendor/hash/xxhash/LICENSE", "vendor/sheredom/subprocess.h"):
            content = archive.extractfile("llama.cpp-" + LLAMA + "/" + name).read()
            if name.endswith("subprocess.h"):
                content = content[:content.index(b"*/", content.index(b"The latest version") + 190) + 2]
            (licenses/("llama-" + name.replace("/", "-") + ".txt")).write_bytes(content)
    with zipfile.ZipFile(checked(native/"toolchain.zip","3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797")) as kit:
        (licenses/"LLVM-LICENSE.txt").write_bytes(kit.read("llvm-mingw-20261215-ucrt-x86_64/LICENSE.TXT"))
    for i, (name, digest) in enumerate(NOTICES, 1):
        notice = acquire(cache/("mingw-" + str(i) + ".txt"), MINGW + name, digest)
        shutil.copyfile(notice, licenses/("MinGW-" + name.replace("/", "-") + ".txt"))
    shutil.copyfile(acquire(cache/"Qwen-LICENSE.txt", HF + "/raw/" + REV + "/LICENSE",
                            "5de36594c10839788a8c589443a8ef9d8b8d17c65a1b5807206ae037fc36c6bd"),
                   licenses/"Qwen-LICENSE.txt")
    rows = [{"path": f.relative_to(stage).as_posix(), "bytes": f.stat().st_size, "sha256": sha(f)}
            for f in sorted(stage.rglob("*")) if f.is_file()]
    manifest = {"format":1, "application":"BenIskander/plan-review","version":version,"files":rows,
        "components":[{"name":"Node.js","version":"24.24.0","source":NODE,"archiveSHA256":NODE_ZIP_SHA,
                       "license":"licenses/Node-LICENSE.txt","modifications":"Unmodified signed executable"},
                      {"name":"llama.cpp","version":"b13399","source":SRC,"commit":LLAMA,"archiveSHA256":CPU_SRC_SHA,
                       "license":"licenses/llama-LICENSE.txt","modifications":"Unmodified source compiled for Windows x64 with static LLVM C++ runtime. CPU only. AVX2, FMA, F16C."},
                      {"name":"LLVM-MinGW","version":"20261215","source":"https://github.com/mstorsjo/llvm-mingw/releases/tag/20261215",
                       "license":"licenses/LLVM-LICENSE.txt","modifications":"Statically linked runtime"},
                      {"name":"Qwen3-1.7B Q8_0","source":HF+"/resolve/"+REV+"/"+MODEL,
                       "bytes":MODEL_BYTES,"sha256":MODEL_SHA,"license":"licenses/Qwen-LICENSE.txt","modifications":"Unmodified official GGUF, separately verified"}]}
    (stage/"windows-package.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8",newline="\n")
    if stage_only:
        print(stage)
        return
    totals = []
    for edition, full in [("Windows-Setup-x64",False),("Full-Offline-Windows-x64",True)]:
        path = out/("Plan-Review-v" + version + "-" + edition + ".zip")
        files = [(f,"Plan Review/" + f.relative_to(stage).as_posix()) for f in sorted(stage.rglob("*")) if f.is_file()]
        if full:
            files.append((model, "Plan Review/models/" + MODEL))
        with zipfile.ZipFile(path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            for file, member in files:
                archive.write(file, member, compress_type=zipfile.ZIP_STORED if file == model else zipfile.ZIP_DEFLATED)
        if path.stat().st_size >= 2147483648:
            raise ValueError("Release asset exceeds the GitHub size limit")
        totals.append({"asset":path.name,"bytes":path.stat().st_size,"extractedBytes":sum(f.stat().st_size for f,_ in files),
                       "sha256":sha(path),"files":len(files)})
    (out/"windows-assets.json").write_text(json.dumps(totals,indent=2)+"\n",encoding="utf8")
    print(json.dumps(totals,indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("cache", "native-build", "out"):
        parser.add_argument("--" + arg,required=True,type=Path)
    parser.add_argument("--stage-only", action="store_true")
    args = parser.parse_args()
    bundle(args.cache.resolve(),args.native_build.resolve(),args.out.resolve(),args.stage_only)
