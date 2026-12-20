"""Fictional ZIPs exercise the release artifact gate without publishing anything."""
import importlib.util
import json
import pathlib
import tempfile
import unittest
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("check_artifact", ROOT / "scripts" / "check-artifact.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ArtifactChecks(unittest.TestCase):
    def setUp(self):
        base = ROOT / ".verify" / "artifacts"
        base.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix="gate-tests-", dir=base)
        self.addCleanup(self.temporary.cleanup)
        self.root = pathlib.Path(self.temporary.name)
        self.built = self.root / "built"
        self.built.mkdir()
        (self.built / "index.html").write_text("Fictional viewer v1.1.0", encoding="utf-8")
        (self.built / "team-assets.json").write_text(json.dumps(["index.html"]), encoding="utf-8")
        self.archive = self.root / "standard.zip"
        self.output = self.root / "extracted"

    def pack(self, entries=None, prefix=""):
        with zipfile.ZipFile(self.archive, "w") as archive:
            for path in self.built.iterdir():
                archive.writestr(prefix + path.name, path.read_bytes())
            for name, value in (entries or {}).items():
                # ZipInfo normally rewrites Windows separators. Preserve the raw
                # member name to exercise archives created on another platform.
                entry = zipfile.ZipInfo(name)
                entry.filename = name
                entry.orig_filename = name
                archive.writestr(entry, value)

    def check(self):
        MODULE.check(self.archive, self.built, self.output)

    def test_reopen_matching_distribution(self):
        self.pack(prefix="Plan Review/")
        self.check()
        self.assertEqual((self.output / "index.html").read_bytes(), (self.built / "index.html").read_bytes())

    def test_stale_zip_rejected_even_with_same_version(self):
        self.pack()
        (self.built / "index.html").write_text("Changed viewer v1.1.0", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "differs from the tested build"):
            self.check()
        self.assertFalse(self.output.exists())

    def test_extra_member_is_rejected(self):
        self.pack({"unexpected.js": "unreviewed"})
        with self.assertRaisesRegex(ValueError, "exactly the tested"):
            self.check()

    def test_traversal_is_rejected(self):
        self.pack({"../outside": "unreviewed"})
        with self.assertRaisesRegex(ValueError, "Unsafe ZIP"):
            self.check()

    def test_changed_manifest_is_rejected(self):
        self.pack()
        (self.built / "team-assets.json").write_text("[]", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "manifest"):
            self.check()

    def test_extraction_cannot_remove_arbitrary_directory(self):
        self.pack()
        with self.assertRaisesRegex(ValueError, "ignored .verify/artifacts"):
            MODULE.check(self.archive, self.built, ROOT / "dist")

    def test_manifest_prefix_must_be_an_actual_directory(self):
        self.pack(prefix="fake-")
        with self.assertRaisesRegex(ValueError, "Expected one Standard distribution"):
            self.check()

    def test_unsafe_directory_members_are_rejected(self):
        for name in ["../empty/", "C:/empty/", "folder\\empty/"]:
            with self.subTest(name=name):
                self.pack({name: ""})
                with self.assertRaisesRegex(ValueError, "Unsafe ZIP"):
                    self.check()


if __name__ == "__main__":
    unittest.main()
