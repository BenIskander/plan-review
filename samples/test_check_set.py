import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from check_set import check, parse_page, review, validate_original


def sheet(label, rev=0):
    return parse_page(f"See also M-301\nSHEET ID   {label}\nREVISION   {rev}")


class CheckSetTests(unittest.TestCase):
    def test_labels_only(self):
        self.assertEqual(sheet("ARC-101")[:2], ("ARC-101", 0))
        for text in ("See A-101", "SHEET ID A-101\nSHEET ID B-201\nREVISION 2",
                     "SHEET ID A-101\nREVISION 2\nREVISION 3", "SHEET ID A-101\nREVISION ?"):
            self.assertEqual(parse_page(text)[2], "AMBIGUOUS")

    def test_original_guard(self):
        one = sheet("A-101")
        for pages in ([], [one, one], [sheet("A-101", 1)], [sheet("B-101")], [parse_page("")]):
            with self.assertRaises(ValueError):
                validate_original(pages, {"A-101": 0})

    def test_same_and_lower_revisions(self):
        for rev in (1, 2):
            row = next(review({"A-101": (1, 2)}, [sheet("A-101", rev)]))
            self.assertEqual(row[5], "STALE")

    def test_review_csv_and_no_overwrite(self):
        with TemporaryDirectory(dir=".") as tmp:
            root = Path(tmp)
            output = root / "report.csv"
            register = root / "register.csv"
            register.write_text("sheet_id,title,revision\nA-101,A,0\nC-101,C,0\n", encoding="utf-8")
            old = [sheet("A-101"), sheet("C-101")]
            duplicate = sheet("C-101", 1)
            new = [duplicate, sheet("A-101", 1), sheet("E-201"), duplicate, parse_page("")]
            with patch("check_set.read_pages", side_effect=[old, new, old, new]):
                check(root, output)
                with self.assertRaises(FileExistsError):
                    check(root, output)
            with output.open(newline="", encoding="utf-8") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual([r["status"] for r in rows],
                             ["DUPLICATE", "CANDIDATE_REVISION", "NEW", "DUPLICATE", "UNREADABLE"])
            self.assertEqual(rows[1]["original_page"], "1")

    def test_practice_set(self):
        root = Path(__file__).resolve().parent
        sources = [root / n for n in ("original.pdf", "addendum.pdf", "register.csv")]
        before = [p.read_bytes() for p in sources]
        with TemporaryDirectory() as tmp:
            out = Path(tmp) / "review.csv"
            totals = check(root, out)
            self.assertEqual(totals, {"CANDIDATE_REVISION": 1, "DUPLICATE": 2, "NEW": 1, "UNREADABLE": 1})
            self.assertEqual(out.read_text(encoding="utf8"), (root / "example-review.csv").read_text(encoding="utf8"))
            self.assertEqual([p.read_bytes() for p in sources], before)
