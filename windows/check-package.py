"""Reconstruct the tracked pinned packaging recipe and check exact Windows ZIPs."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path, PurePosixPath
import shutil
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("windows_package", ROOT / "windows" / "package.py")
RECIPE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RECIPE)


def digest_stream(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def compare(archive, expected, model, output, offline):
    expected = Path(expected).resolve()
    output = Path(output).resolve()
    allowed = ROOT / ".verify" / "artifacts"
    if not output.is_relative_to(allowed) or output == allowed:
        raise ValueError("Windows extraction must stay inside .verify/artifacts")
    if output == expected or output.is_relative_to(expected) or expected.is_relative_to(output) or Path(model).resolve().is_relative_to(output):
        raise ValueError("Windows extraction must preserve recipe and model inputs")
    files = {p.relative_to(expected).as_posix(): p for p in expected.rglob("*") if p.is_file()}
    if offline:
        files["models/" + RECIPE.MODEL] = model
    prefix = "Plan Review/"
    with zipfile.ZipFile(archive) as source:
        members = source.infolist()
        names = [p.orig_filename for p in members]
        if len(names) != len(set(names)) or any(p.filename != p.orig_filename for p in members):
            raise ValueError("Duplicate or normalized Windows ZIP member")
        if any("\\" in n or ":" in n or "\0" in n or PurePosixPath(n).is_absolute() or ".." in PurePosixPath(n).parts for n in names):
            raise ValueError("Unsafe Windows ZIP member")
        if any((p.external_attr >> 16) & 0o170000 == 0o120000 for p in members):
            raise ValueError("Windows ZIP symlinks are unsupported")
        if any(p.is_dir() for p in members):
            raise ValueError("Windows ZIP contains unrecognized directory metadata")
        actual = {p.filename for p in members if not p.is_dir()}
        if actual != {prefix + name for name in files}:
            raise ValueError("Windows ZIP contains missing or unrecognized files")
        for name, path in files.items():
            with source.open(prefix + name) as member, path.open("rb") as original:
                if digest_stream(member) != digest_stream(original):
                    raise ValueError("Windows ZIP differs from the current pinned recipe at " + name)
        if output.exists():
            shutil.rmtree(output)
        output.mkdir(parents=True)
        for name in files:
            target = output / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with source.open(prefix + name) as member, target.open("xb") as destination:
                shutil.copyfileobj(member, destination)
    with (output / "windows-package.json").open("rb") as stream:
        manifest_sha = digest_stream(stream)
    with Path(archive).open("rb") as stream:
        archive_sha = digest_stream(stream)
    return {"name": Path(archive).name, "sha256": archive_sha, "bytes": Path(archive).stat().st_size,
            "manifestSHA256": manifest_sha, "files": len(files)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cache", "native-build", "out", "report"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--artifact", type=Path, action="append", required=True)
    args = parser.parse_args()
    allowed = ROOT / ".verify" / "artifacts"
    out = args.out.resolve()
    if not out.is_relative_to(allowed) or out == allowed:
        raise ValueError("Windows validation output must stay inside .verify/artifacts")
    for inputs in (args.cache.resolve(), args.native_build.resolve()):
        if out == inputs or out.is_relative_to(inputs) or inputs.is_relative_to(out):
            raise ValueError("Windows validation output must be separate from pinned input caches")
    out.mkdir(parents=True, exist_ok=True)
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    required = {"Plan-Review-v" + version + "-" + edition + ".zip": offline for edition, offline in
                [("Windows-Setup-x64", False), ("Full-Offline-Windows-x64", True)]}
    if {p.name for p in args.artifact} != set(required) or len(args.artifact) != 2:
        raise ValueError("Validate both exact current-version Windows editions")
    with tempfile.TemporaryDirectory(prefix="recipe-", dir=out) as temporary:
        expected = Path(temporary) / "expected"
        RECIPE.bundle(args.cache.resolve(), args.native_build.resolve(), expected, True)
        result = [compare(p, expected / "Plan Review", args.cache.resolve() / RECIPE.MODEL,
                          out / ("offline" if required[p.name] else "setup"), required[p.name]) for p in args.artifact]
    args.report.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print("Both Windows editions exactly match the current tracked recipe and pinned assets")


if __name__ == "__main__":
    main()
