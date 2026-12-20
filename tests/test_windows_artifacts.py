"""Small fictional Windows ZIPs exercise exact recipe and model membership."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("windows_check", ROOT / "windows" / "check-package.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class WindowsArtifactChecks(unittest.TestCase):
    def setUp(self):
        base = ROOT / ".verify" / "artifacts"
        base.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix="windows-gate-", dir=base)
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.expected = self.root / "expected"
        self.expected.mkdir()
        (self.expected / "index.html").write_text("Fictional version 1.1.1", encoding="utf-8")
        (self.expected / "windows-package.json").write_text("{}", encoding="utf-8")
        self.model = self.root / "fictional.gguf"
        self.model.write_bytes(b"GGUF fictional test bytes")
        self.archive = self.root / "candidate.zip"

    def pack(self, offline=False, extra=None):
        with zipfile.ZipFile(self.archive, "w") as archive:
            for path in self.expected.iterdir():
                archive.writestr("Plan Review/" + path.name, path.read_bytes())
            if offline:
                archive.writestr("Plan Review/models/" + MODULE.RECIPE.MODEL, self.model.read_bytes())
            for name, content in (extra or {}).items():
                archive.writestr(name, content)

    def check(self, offline=False):
        return MODULE.compare(self.archive, self.expected, self.model, self.root / "output", offline)

    def test_setup_and_full_offline_exact_payloads(self):
        for offline in [False, True]:
            self.pack(offline)
            self.assertEqual(self.check(offline)["files"], 3 if offline else 2)

    def test_stale_application_bytes_are_rejected(self):
        self.pack()
        (self.expected / "index.html").write_text("Changed version 1.1.1", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "differs from the current pinned recipe"):
            self.check()

    def test_private_extra_file_is_rejected(self):
        self.pack(extra={"Plan Review/private-project.pdf": b"fictional private fixture"})
        with self.assertRaisesRegex(ValueError, "unrecognized files"):
            self.check()

    def test_missing_offline_model_is_rejected(self):
        self.pack()
        with self.assertRaisesRegex(ValueError, "missing or unrecognized"):
            self.check(True)

    def test_changed_offline_model_is_rejected(self):
        self.pack(True)
        self.model.write_bytes(b"GGUF changed bytes")
        with self.assertRaisesRegex(ValueError, "differs from the current pinned recipe"):
            self.check(True)

    def test_traversal_directory_is_rejected(self):
        self.pack(extra={"../outside/": b""})
        with self.assertRaisesRegex(ValueError, "Unsafe Windows ZIP"):
            self.check()


if __name__ == "__main__":
    unittest.main()
