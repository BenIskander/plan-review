"""Check a Standard ZIP against the freshly built and tested distribution."""
import hashlib
import json
import pathlib
import shutil
import sys
import zipfile


def check(archive, built, output):
    built = pathlib.Path(built).resolve()
    output = pathlib.Path(output).resolve()
    allowed = pathlib.Path(__file__).resolve().parent.parent / ".verify" / "artifacts"
    if not output.is_relative_to(allowed) or output == allowed:
        raise ValueError("Extraction must stay inside the ignored .verify/artifacts directory")
    expected = {p.relative_to(built).as_posix(): p for p in built.rglob("*") if p.is_file()}
    if set(json.loads((built / "team-assets.json").read_text(encoding="utf-8"))) != set(expected) - {"team-assets.json"}:
        raise ValueError("Built asset manifest does not match the distribution")
    with zipfile.ZipFile(archive) as source:
        broken = source.testzip()
        if broken:
            raise ValueError("ZIP CRC failure")
        members = source.infolist()
        files = [p for p in members if not p.is_dir()]
        names = [p.filename for p in files]
        # Python normalizes Windows separators in filename. Validate the original
        # archive spelling as well so unsafe names cannot disappear on reopen.
        all_names = [p.orig_filename for p in members]
        if len(all_names) != len(set(all_names)) or len(names) != len(set(names)):
            raise ValueError("Duplicate ZIP members")
        if any(p.filename != p.orig_filename for p in members):
            raise ValueError("Unsafe ZIP member path was normalized on reopen")
        if any("\\" in n or "\0" in n or ":" in n or pathlib.PurePosixPath(n).is_absolute() or ".." in pathlib.PurePosixPath(n).parts for n in all_names):
            raise ValueError("Unsafe ZIP member path")
        if any((p.external_attr >> 16) & 0o170000 == 0o120000 for p in members):
            raise ValueError("ZIP symlinks are unsupported")
        roots = [n.removesuffix("team-assets.json") for n in names if n == "team-assets.json" or n.endswith("/team-assets.json")]
        if len(roots) != 1:
            raise ValueError("Expected one Standard distribution. Windows installers require their separate release gates")
        prefix = roots[0]
        found = {n.removeprefix(prefix): n for n in names if n.startswith(prefix)}
        if set(found) != set(expected) or len(found) != len(names):
            raise ValueError("ZIP must contain exactly the tested Standard distribution, with an optional enclosing folder")
        for name, path in expected.items():
            if hashlib.sha256(source.read(found[name])).digest() != hashlib.sha256(path.read_bytes()).digest():
                raise ValueError("ZIP differs from the tested build at " + name)
        if output == built or built in output.parents or output in built.parents:
            raise ValueError("Extraction must be separate from the build")
        if output.exists():
            shutil.rmtree(output)
        output.mkdir(parents=True)
        for name in expected:
            path = output / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(source.read(found[name]))
    print("ZIP reopened and every distributed file matches the tested build")


if __name__ == "__main__":
    try:
        check(*sys.argv[1:])
    except (ValueError, OSError, zipfile.BadZipFile, TypeError) as error:
        sys.exit(str(error))
