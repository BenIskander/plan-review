"""Create original, fictional PDFs for browser checks. No external files."""
from pathlib import Path

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, RectangleObject

OUT = Path(__file__).with_name("fixtures")
OUT.mkdir(exist_ok=True)


def page(doc, sheet, rev, wall=180, angle=0, crop=False, conflict=False, split=False):
    p = doc.add_blank_page(width=720, height=480)
    if angle:
        p.rotate(angle)
    if crop:
        p.cropbox = RectangleObject([10, 10, 710, 470])
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    p[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
    })
    content = [
        "0 G 2 w 25 25 670 430 re S",
        "50 80 620 288 re S",
        f"9 w {wall} 80 m {wall} 368 l S",
        "BT /F1 16 Tf 50 400 Td (DETAIL 1 / REF ZZ-777) Tj ET",
    ]
    if sheet:
        label = f"(SHE) Tj (ET ID ) Tj ({sheet[:2]}) Tj ({sheet[2:]}) Tj" if split else f"(SHEET ID {sheet}) Tj"
        content.extend([f"BT /F1 16 Tf 480 52 Td {label} ET",
                        f"BT /F1 16 Tf 480 32 Td (REVISION {rev}) Tj ET"])
    if conflict:
        content.append("BT /F1 16 Tf 50 52 Td (SHEET ID ZZ-777) Tj ET")
    stream = DecodedStreamObject()
    stream.set_data("\n".join(content).encode("ascii"))
    p.replace_contents(stream)


base = PdfWriter()
page(base, "Q-401", 2)
page(base, "X-501", 0, 140, 90)
page(base, "ME-009", 1, 220)
page(base, "Z-888", 2)
page(base, "K-000", 0)
base.write(OUT / "base.pdf")
incoming = PdfWriter()
page(incoming, "ME-009", 2, 340, split=True)
page(incoming, "X-501", 1, 260, 90)
page(incoming, None, None, 320)
page(incoming, "Q-401", 3)
page(incoming, "Q-401", 4)
page(incoming, "Z-888", 1)
page(incoming, "K-000", 1, crop=True)
page(incoming, "D-190", 1, conflict=True)
incoming.write(OUT / "incoming.pdf")
locked = PdfWriter()
page(locked, "W-999", 1)
locked.encrypt("synthetic-fixture")
locked.write(OUT / "locked.pdf")
(OUT / "broken.pdf").write_bytes(b"not a drawing\n")
register = 'sheet_id,title,revision\nQ-401,East walk,2\nX-501,Switches,0\nME-009,"Lab, section",1\nZ-888,West,2\nK-000,Kitchen,0\n'
(OUT / "base.csv").write_text(register, encoding="utf-8")
(OUT / "short.csv").write_text(register.split("K-000")[0], encoding="utf-8")
(OUT / "bad.csv").write_text(register + "Q-401,Duplicate,0\n", encoding="utf-8")
