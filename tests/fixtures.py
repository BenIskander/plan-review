"""Create original, fictional PDFs for browser checks. No external files."""
from pathlib import Path

from pypdf import PdfWriter, PdfReader
from pypdf.annotations import Link
from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, NameObject, RectangleObject, TextStringObject

from symbol_drawings import generate as generate_symbol_drawings
from addendum_drawings import generate as generate_addendum
from coordination_drawings import generate as generate_coordination

OUT = Path(__file__).with_name("fixtures")
OUT.mkdir(exist_ok=True)
generate_coordination(OUT)
generate_addendum(OUT)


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
(OUT / "absent.csv").write_text(register + "S-909,Steel,0\n", encoding="utf-8")
(OUT / "short.csv").write_text(register.split("K-000")[0], encoding="utf-8")
(OUT / "bad.csv").write_text(register + "Q-401,Duplicate,0\n", encoding="utf-8")


# An independent geometric oracle. The incoming crop has an offset origin,
# a rotated and scaled drawing, and one partition moved 120 original points.
# In top-left crop coordinates the print transform is
# (x, y) -> (.8x - .2y + 120, .2x + .8y + 45).
def alignment_fixture(changed):
    doc = PdfWriter()
    paper = doc.add_blank_page(width=860 if changed else 720, height=700 if changed else 480)
    if changed:
        paper.cropbox = RectangleObject([10, 20, 850, 680])
    partition = 340 if changed else 220
    matrix = ".8 -.2 .2 .8 34 251 cm" if changed else ""
    content = f"""q {matrix}
    0 G 2 w 100 100 500 280 re S
    10 w {partition} 100 m {partition} 380 l S Q"""
    stream = DecodedStreamObject()
    stream.set_data(content.encode("ascii"))
    paper.replace_contents(stream)
    doc.write(OUT / ("offset.pdf" if changed else "reference.pdf"))


alignment_fixture(False)
alignment_fixture(True)

# 240 original large-format sheets. The scale bar is exactly 144 PDF points
# and represents 8 ft at 1:48 or 16 ft at 1:96. These are test oracles only.
large = PdfWriter()
for n in range(1, 241):
    discipline = "ASME"[(n - 1) // 60]
    page(large, f"{discipline}-{n:03}", 0, wall=150 + n)
    p = large.pages[-1]
    p.mediabox = RectangleObject([0, 0, 3024, 2160])
    written = p.get_contents().get_data()
    scale = 48 if n % 2 else 96
    length = scale // 6
    bar = f"""
    BT /F1 32 Tf 2000 780 Td (SHEET TITLE Core layout {n}) Tj ET
    BT /F1 24 Tf 180 630 Td (SCALE 1:{scale} - {length} FT) Tj ET
    3 w 180 580 m 324 580 l S 180 560 m 180 600 l S 324 560 m 324 600 l S
    5 w 45 500 2934 1615 re S 1860 500 1100 480 re S"""
    body = DecodedStreamObject()
    body.set_data(written + bar.encode("ascii"))
    p.replace_contents(body)
large.write(OUT / "large.pdf")

# A link whose destination must not pull a second page into an extraction.
linked = PdfWriter()
page(linked, "D-001", 0)
page(linked, "D-002", 1)
linked.add_annotation(0, Link(rect=(120, 140, 170, 190), target_page_index=1))
linked.write(OUT / "linked.pdf")

# If a copy dropped the layer catalog, a hidden alternate would become visible.
layered = PdfWriter()
page(layered, "S-407", 2)
layer = layered._add_object(DictionaryObject({
    NameObject("/Type"): NameObject("/OCG"),
    NameObject("/Name"): TextStringObject("Alder Court alternate")
}))
layered.root_object[NameObject("/OCProperties")] = DictionaryObject({
    NameObject("/OCGs"): ArrayObject([layer]),
    NameObject("/D"): DictionaryObject({
        NameObject("/BaseState"): NameObject("/ON"),
        NameObject("/OFF"): ArrayObject([layer]),
        NameObject("/Order"): ArrayObject([layer]),
    }),
})
sheet = layered.pages[0]
sheet["/Resources"][NameObject("/Properties")] = DictionaryObject({NameObject("/ScopeAlternate"): layer})
drawing = DecodedStreamObject()
drawing.set_data(sheet.get_contents().get_data() + b"\n/OC /ScopeAlternate BDC 280 210 180 180 re f EMC")
sheet.replace_contents(drawing)
layered.write(OUT / "alternate.pdf")

# Use only the fictional in-repository scan. Both documents have a scan
# at a different index, beside a regular searchable sheet.
scan = PdfReader(OUT.parents[1] / "samples" / "addendum.pdf").pages[4]
for incoming in (False, True):
    scans = PdfWriter()
    if incoming:
        scans.add_page(scan)
    page(scans, "E-206", int(incoming))
    if not incoming:
        scans.add_page(scan)
    scans.write(OUT / ("scans-next.pdf" if incoming else "scans-base.pdf"))

generate_symbol_drawings(OUT)
