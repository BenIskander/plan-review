"""Original Alder Court coordination plans and an independent visual-search oracle."""
import json
from pathlib import Path

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

W, H = 1200, 840
# Each path is centered at the origin, in displayed points, positive Y down.
# Dimensions include room to pick the symbol without cropping its outer stroke.
# The alternate bay uses designs with similar outlines but different functions.
SYMBOLS = {
    # kind: (center x, center y, width, height, target, alternate)
    "door": (50, 198, 52, 48,
             "-22 16 4 4 re 18 16 4 4 re S -18 16 2 -36 re S "
             "-18 -20 m 1.88 -20 18 -3.88 18 16 c S",
             "-22 16 4 4 re 18 16 4 4 re S 18 16 -2 -36 re S "
             "18 -20 m -1.88 -20 -18 -3.88 -18 16 c S"),
    "fixture": (54, 32, 52, 40,
                "-22 -15 44 30 re S -18 -6 36 17 re S "
                "-6 -11 m 6 -11 l 0 -11 m 0 -3 l S -2 1 4 4 re S",
                "-22 -15 44 30 re S -19 -6 16 17 re 3 -6 16 17 re S "
                "0 -11 m -5 -11 l -5 -4 l S"),
    "receptacle": (190, 108, 42, 38,
                   "12 0 m 12 16 -12 16 -12 0 c -12 -16 12 -16 12 0 c S "
                   "-4 -15 m -4 15 l 4 -15 m 4 15 l 12 0 m 19 0 l S",
                   "12 0 m 12 16 -12 16 -12 0 c -12 -16 12 -16 12 0 c S "
                   "0 -15 m 0 15 l 12 0 m 19 0 l S"),
    "valve": (158, 32, 44, 38,
              "-14 -6 m 14 14 l 14 -6 l -14 14 l h S "
              "0 4 m 0 -14 l -8 -14 m 8 -14 l S -19 4 m -14 4 l 14 4 m 19 4 l S",
              "-14 -6 m 14 14 l 14 -6 l -14 14 l h S "
              "0 4 m 0 -9 l S -8 -15 16 7 re f -19 4 m -14 4 l 14 4 m 19 4 l S"),
    "equipment": (150, 176, 58, 48,
                  "-24 -19 48 38 re S -7 -14 m 12 -14 12 14 -7 14 c "
                  "-26 14 -26 -14 -7 -14 c S -7 0 m -16 -4 l -13 -8 l h "
                  "-7 0 m 2 -4 l 2 1 l h -7 0 m -6 11 l -11 9 l h f "
                  "12 -19 m 12 19 l 15 -10 m 21 -10 l 15 -3 m 21 -3 l 15 4 m 21 4 l 15 11 m 21 11 l S",
                  "-24 -19 48 38 re S -24 -19 m 24 19 l -24 19 m 24 -19 l S"),
}

# The first entry of every kind on sheet MEP-301 is the selection reference.
# A fourth bay on every sheet contains only lookalikes, never true targets.
SHEETS = (
    ("symbols-a.pdf", (
        ("MEP-301", "Wet lab coordination", 0, [(0, 1)] * 4),
        ("MEP-302", "North wing bays", 0, [(90, 1), (180, 1), (270, 1), (90, 1)]),
    )),
    ("symbols-b.pdf", (
        ("MEP-303", "South wing bays", 0, [(0, .75), (0, 1.25), (0, 1), (0, 1)]),
        ("MEP-304", "Courtyard bays", 90, [(90, .75), (270, 1.25), (180, 1.25), (270, .75)]),
    )),
)


def text(x, y, size, value, bold=False):
    # Undo the page-local vertical flip for the glyphs only.
    value = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /{'B' if bold else 'R'} {size} Tf 1 0 0 -1 {x} {y} Tm ({value}) Tj ET"


def frame(code, title):
    return [
        "0.12 0.19 0.25 rg 0.12 0.19 0.25 RG 1.2 w 20 20 1160 800 re S",
        "990 20 m 990 820 l S 20 82 m 990 82 l S 20 748 m 990 748 l S",
        text(40, 47, 10, "01   /   COORDINATION PLAN" if code == "MEP-301" else "02   /   MODULE DETAILS", True),
        text(40, 69, 17, title.upper(), True),
        text(735, 64, 11, "MECHANICAL   /   ELECTRICAL   /   PLUMBING"),
        "990 110 m 1180 110 l 990 240 m 1180 240 l 990 565 m 1180 565 l 990 708 m 1180 708 l S",
        text(1006, 54, 20, "ALDER COURT", True), text(1006, 73, 12, "LEARNING CENTER"),
        text(1006, 94, 9, "CAMPUS IMPROVEMENTS"),
        text(1006, 134, 9, "KEY PLAN", True),
        "0.9 g 1008 150 145 64 re f 0.12 0.19 0.25 rg",
        "1022 159 43 23 re 1094 160 44 42 re 1022 191 63 11 re S",
        "0.12 0.36 0.46 rg 1022 159 43 23 re f 0.12 0.19 0.25 rg",
        text(1006, 230, 8, "SCIENCE WING   /   LEVEL 01"),
        text(1006, 266, 10, "GENERAL NOTES", True),
        text(1006, 291, 10, "1. Confirm equipment access"),
        text(1017, 306, 10, "and door clearances."),
        text(1006, 331, 10, "2. Route isolation valves above"),
        text(1017, 346, 10, "the service counter."),
        text(1006, 371, 10, "3. Check outlet locations with"),
        text(1017, 386, 10, "the casework supplier."),
        text(1006, 412, 10, "4. Verify basin connections"),
        text(1017, 427, 10, "before rough-in."),
        "0.6 w 1006 452 m 1164 452 l S",
        text(1006, 473, 9, "DRAWING ISSUE", True),
        text(1006, 498, 10, "01    Coordination review"), text(1006, 516, 9, "16 DEC 2026"),
        text(1006, 587, 9, "SHEET TITLE", True),
        text(1006, 613, 13, title, True),
        text(1006, 660, 10, "SCALE   /   DIAGRAMMATIC"),
        text(1006, 687, 10, "REVISION 1", True),
        text(1006, 740, 10, "SHEET ID " + code),
        text(1006, 788, 31, code, True),
        text(40, 775, 10, "DRAWING REFERENCES", True),
        text(40, 795, 11, "See MEP-301 for typical layout.    Refer to MEP-302, MEP-303 and MEP-304 for individual service bays."),
        text(733, 779, 11, "FICTIONAL PROJECT", True), text(733, 797, 10, "NOT FOR CONSTRUCTION"),
    ]


def lab(content, page, position, placement, alternate):
    """Place one room and independently compute the oracle without PDF matrices."""
    cx, cy = position
    angle, scale = placement
    # Square architectural bay, 214 by 216 points. Its lower wall has a door opening.
    a, b = {0: (1, 0), 90: (0, 1), 180: (-1, 0), 270: (0, -1)}[angle]
    content.extend([
        f"q {a * scale} {b * scale} {-b * scale} {a * scale} {cx} {cy} cm 1 0 0 1 -107 -108 cm",
        "0.92 g 5 6 103 52 re f 5 74 23 83 re f",
        "0.35 G 0.8 w 5 6 103 52 re 5 74 23 83 re S",
        "5 101 m 28 101 l 5 129 m 28 129 l 5 153 m 28 153 l S",
        "0.18 0.37 0.43 RG 1 w 108 36 m 139 36 l 177 36 m 194 36 l 194 5 l S",
        "0.4 G 1 w 209 108 m 214 108 l S",
        "0.19 G 4 w 28 216 m 0 216 l 0 0 l 214 0 l 214 216 l 72 216 l S",
        "0.12 G 0.12 g 1.7 w 1 J 1 j",
    ])
    for kind, (x, y, width, height, symbol, other) in SYMBOLS.items():
        content.append(f"q 1 0 0 1 {x} {y} cm {other if alternate else symbol} Q")
        u, v = x - 107, y - 108
        dx, dy = {0: (u, v), 90: (-v, u), 180: (-u, -v), 270: (v, -u)}[angle]
        if angle in (90, 270):
            width, height = height, width
        w, h = width * scale, height * scale
        page["distractors" if alternate else "targets"].append({
            "kind": kind, "x": cx + dx * scale - w / 2, "y": cy + dy * scale - h / 2,
            "width": w, "height": h, "angle": angle, "scale": scale,
        })
    content.append("Q")


def floor_plan(content, page, placements):
    content.extend([
        "q 0.49 G 0.2 g 0.65 w",
        "90 165 m 946 165 l S 90 132 m 946 132 l S",
        "48 214 m 48 558 l S 41 214 m 87 214 l 41 470 m 87 470 l 41 558 m 87 558 l S",
        "0.86 g 90 214 856 40 re f 0.96 g 90 470 856 88 re f",
        "0.25 G 2 w 90 214 856 40 re S 90 558 m 946 558 l S",
        "0.4 G 0.7 w 90 228 m 790 228 l 90 238 m 790 238 l S",
        "0.12 g", text(805, 237, 10, "SERVICE CHASE", True),
        text(429, 519, 13, "CIRCULATION   /   100", True),
        text(502, 126, 10, "56'-0\""), text(53, 329, 9, "16'-9\""), text(53, 520, 9, "5'-9\""),
        "0.6 w 0.48 G",
    ])
    for i, x in enumerate(range(90, 947, 214)):
        content.extend([
            f"[8 3 2 3] 0 d {x} 116 m {x} 605 l S [] 0 d",
            f"{x-4} 169 m {x+4} 161 l {x-4} 136 m {x+4} 128 l S",
            f"1 g {x-10} 597 20 20 re B 0.12 g", text(x - 4, 611, 11, "ABCDE"[i], True),
        ])
        if i < 4:
            content.append(text(x + 91, 159, 10, "14'-0\""))
    content.extend(["Q", "0.85 w 40 648 m 970 648 l S",
                    text(40, 672, 10, "FIELD COORDINATION", True),
                    text(40, 694, 11, "Check hand of each door against the room schedule. Verify the storage room outlet type separately."),
                    text(40, 714, 11, "Maintain service access to fan units and confirm drain locations with the plumbing drawings.")])
    for i, placement in enumerate(placements):
        cx = 197 + 214 * i
        lab(content, page, (cx, 362), placement, i == 3)
        content.extend([text(cx - 32, 357, 11, ("WET LAB", "PREP LAB", "BIO LAB", "STORAGE")[i], True),
                        f"0.65 w {cx - 21} 365 30 16 re S", text(cx - 15, 377, 11, str(101 + i))])


def details(content, page, placements):
    content.append("0.45 G 0.7 w 505 82 m 505 748 l 20 415 m 990 415 l S")
    for i, placement in enumerate(placements):
        x, y = 20 + i % 2 * 485, 82 + i // 2 * 333
        lab(content, page, (x + 284, y + 166), placement, i == 3)
        content.extend([
            text(x + 20, y + 66, 23, f"0{i+1}", True),
            f"{x+20} {y+76} m {x+124} {y+76} l S",
            text(x + 20, y + 98, 12, ("WET LAB", "PREP LAB", "BIO LAB", "STORAGE")[i], True),
            text(x + 20, y + 116, 10, "SERVICE BAY"),
            text(x + 20, y + 271, 9, "TYPICAL LAYOUT"),
            text(x + 20, y + 285, 9, "SEE MEP-301"),
        ])


def add_sheet(doc, code, title, rotation, placements):
    page = {"width": W, "height": H, "sheet": code, "rotation": rotation, "targets": [], "distractors": []}
    # With /Rotate 90 the PDF viewer swaps the native axes. Compose the
    # inverse here so the printed page still reads upright after display.
    if rotation == 90:
        paper = doc.add_blank_page(width=H, height=W)
        paper.rotate(90)
        content = ["0 1 1 0 0 0 cm"]
    else:
        paper = doc.add_blank_page(width=W, height=H)
        content = [f"1 0 0 -1 0 {H} cm"]
    fonts = DictionaryObject()
    for key, face in (("/R", "/Helvetica"), ("/B", "/Helvetica-Bold")):
        fonts[NameObject(key)] = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject(face),
        })
    paper[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): fonts})
    content.extend(frame(code, title))
    if code == "MEP-301":
        floor_plan(content, page, placements)
    else:
        details(content, page, placements)
    stream = DecodedStreamObject()
    stream.set_data("\n".join(content).encode("ascii"))
    paper.replace_contents(stream)
    return page


def generate(out):
    out.mkdir(exist_ok=True)
    files = []
    for name, specs in SHEETS:
        doc = PdfWriter()
        pages = [add_sheet(doc, *spec) for spec in specs]
        doc.write(out / name)
        files.append({"name": name, "pages": pages})
    (out / "symbols.json").write_text(json.dumps({"files": files}, indent=2) + "\n",
                                       encoding="utf-8", newline="\n")


if __name__ == "__main__":
    generate(Path(__file__).with_name("fixtures"))
