"""Package the current static build beside the optional Windows release ZIPs."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def package(output):
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    dist = ROOT / "dist"
    if 'name="application-version" content="' + version + '"' not in (dist / "index.html").read_text(encoding="utf-8"):
        raise ValueError("Build the current application version before packaging")
    files = sorted(p for p in dist.rglob("*") if p.is_file())
    names = {p.relative_to(dist).as_posix() for p in files}
    if names != set(json.loads((dist / "team-assets.json").read_text(encoding="utf-8"))) | {"team-assets.json"}:
        raise ValueError("The static distribution differs from its manifest")
    target = output / ("plan-review-v" + version + ".zip")
    with zipfile.ZipFile(target, "x", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            archive.write(path, "plan-review/" + path.relative_to(dist).as_posix())
    with target.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    rows = json.loads((output / "windows-assets.json").read_text(encoding="utf-8")) if (output / "windows-assets.json").exists() else []
    rows.append({"asset": target.name, "bytes": target.stat().st_size,
                 "extractedBytes": sum(p.stat().st_size for p in files), "sha256": digest, "files": len(files)})
    (output / "assets.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    (output / "SHA256SUMS.txt").write_bytes("".join(row["sha256"] + "  " + row["asset"] + "\n" for row in rows).encode("utf-8"))
    print(json.dumps(rows, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    package(parser.parse_args().out)
