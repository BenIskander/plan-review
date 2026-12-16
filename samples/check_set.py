"""Review one addendum against a registered PDF set. Never modify drawings."""

import argparse
import csv
import re
from collections import Counter
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PyPdfError

ID = re.compile(r"[A-Z]{1,3}-[0-9]{3}")
REV = re.compile(r"[0-9]+")
FIELDS = ("addendum_page", "sheet_id", "revision", "original_page",
          "original_revision", "status", "reason")


def parse_page(text):
    """Use complete labeled lines only. A detail reference is not a sheet ID."""
    lines = [" ".join(line.split()) for line in text.splitlines()]
    ids = [s[8:].strip() for s in lines if re.match(r"^SHEET ID\b", s)]
    revs = [s[8:].strip() for s in lines if re.match(r"^REVISION\b", s)]
    if not text.strip():
        return "", None, "UNREADABLE", "No extractable text. Inspect page image."
    if len(ids) != 1 or not ID.fullmatch(ids[0]):
        return "", None, "AMBIGUOUS", "Expected one labeled sheet ID."
    if len(revs) != 1 or not REV.fullmatch(revs[0]):
        return ids[0], None, "AMBIGUOUS", "Expected one integer revision."
    return ids[0], int(revs[0]), "", ""


def read_pages(path):
    with path.open("rb") as stream:
        reader = PdfReader(stream)
        if reader.is_encrypted or not len(reader.pages):
            raise ValueError(f"{path}: expected an unencrypted, nonempty PDF")
        return [parse_page(page.extract_text() or "") for page in reader.pages]


def read_register(path):
    registered = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, strict=True)
        fields = rows.fieldnames or []
        if not {"sheet_id", "title", "revision"} <= set(fields) or len(set(fields)) != len(fields):
            raise ValueError("Register needs unique headers including sheet_id, title, revision")
        for row in rows:
            sheet, title, rev = [(row[k] or "").strip() for k in ("sheet_id", "title", "revision")]
            if None in row or not (ID.fullmatch(sheet) and title and REV.fullmatch(rev)):
                raise ValueError(f"Invalid register row at line {rows.line_num}")
            if sheet in registered:
                raise ValueError(f"Duplicate register ID: {sheet}")
            registered[sheet] = int(rev)
    return registered


def validate_original(pages, registered):
    original = {}
    for page, (sheet, rev, error, reason) in enumerate(pages, 1):
        if error:
            raise ValueError(f"Original page {page}: {reason}")
        if sheet in original or registered.get(sheet) != rev:
            raise ValueError(f"Original page {page}: duplicate or register mismatch for {sheet}")
        original[sheet] = page, rev
    missing = registered.keys() - original.keys()
    if missing:
        raise ValueError("Missing from original: " + ", ".join(sorted(missing)))
    return original


def review(original, pages):
    # Count first so even the first occurrence of a duplicate is held.
    counts = Counter(sheet for sheet, *_ in pages if sheet)
    for page, (sheet, rev, status, reason) in enumerate(pages, 1):
        old_page, old_rev = original.get(sheet, (None, None))
        if sheet and counts[sheet] > 1:
            status = "DUPLICATE"
            reason = f"{counts[sheet]} pages share this ID. Hold all. {reason}".strip()
        elif not status:
            if old_page is None:
                status, reason = "NEW", "Absent from original. Confirm addition."
            elif rev <= old_rev:
                status, reason = "STALE", "Same or earlier revision. Hold."
            else:
                status, reason = "CANDIDATE_REVISION", "Higher revision. Compare before approval."
        yield page, sheet, rev, old_page, old_rev, status, reason


def check(folder, output):
    if output.suffix.lower() != ".csv":
        raise ValueError("Use a new .csv output path")
    registered = read_register(folder / "register.csv")
    original = validate_original(read_pages(folder / "original.pdf"), registered)
    rows = list(review(original, read_pages(folder / "addendum.pdf")))
    with output.open("x", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(FIELDS)
        writer.writerows(rows)
    return Counter(row[5] for row in rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("review.csv"))
    args = parser.parse_args()
    try:
        totals = check(Path.cwd(), args.output)
    except FileExistsError:
        parser.error("Output already exists. Choose a new path with --output.")
    except (OSError, ValueError, csv.Error, PyPdfError) as exc:
        parser.error(str(exc))
    print(f"{args.output}: {sum(totals.values())} pages reviewed. No sheets replaced.")
    for status, count in sorted(totals.items()):
        print(f"{status}: {count}")
