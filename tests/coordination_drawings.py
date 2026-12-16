"""Generate a fictional, self-contained plan and specification set for review.

The architectural and mechanical sheets intentionally disagree about AP-17.
AP-18 is a negative control. Two references have no target in this issue.
"""
from pathlib import Path

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


INK = "0.10 0.17 0.22"
ACCENT = "0.04 0.32 0.39"


def label(x, y, size, text, bold=False, color=INK):
    """Use separate text runs in reading order, including whole note lines."""
    value = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    font = "B" if bold else "R"
    return f"q {color} rg BT /{font} {size} Tf 1 0 0 -1 {x} {y} Tm ({value}) Tj ET Q"


def page(writer, width, height, content):
    paper = writer.add_blank_page(width, height)
    fonts = DictionaryObject()
    for code, family in (("/R", "/Helvetica"), ("/B", "/Helvetica-Bold")):
        fonts[NameObject(code)] = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject(family),
        })
    paper[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): fonts})
    stream = DecodedStreamObject()
    stream.set_data("\n".join([f"1 0 0 -1 0 {height} cm {INK} RG", *content]).encode("ascii"))
    paper.replace_contents(stream)


def frame(number, code, revision, title, discipline):
    return [
        "1.2 w 24 24 1176 744 re S 960 24 m 960 768 l S",
        "0.65 w 24 79 m 960 79 l 24 505 m 960 505 l S",
        "960 143 m 1200 143 l 960 343 m 1200 343 l 960 470 m 1200 470 l S",
        "960 600 m 1200 600 l 960 658 m 1200 658 l S",
        f"{ACCENT} rg 24 24 9 55 re f",
        label(50, 57, 16, "SHEET TITLE " + title, True),
        label(980, 69, 25, "ALDER COURT", True),
        label(981, 90, 14, "LEARNING CENTER"),
        label(769, 56, 10, "SCIENCE WING   /   LEVEL 01", True),
        label(981, 121, 10, "CAMPUS IMPROVEMENTS", True, ACCENT),
        label(980, 169, 10, "KEY PLAN", True),
        "0.93 g 980 185 200 103 re f",
        "0.4 G 1 w 999 201 54 38 re 1053 223 92 16 re 1087 239 58 32 re S",
        f"{ACCENT} rg 999 201 54 38 re f {INK} RG",
        label(980, 313, 10, "SCIENCE WING   /   SERVICE BAY"),
        label(980, 369, 10, "DRAWING ISSUE", True),
        label(980, 395, 13, "Coordination review"),
        label(980, 417, 11, "16 DEC 2026"),
        label(980, 448, 11, "REVISION " + str(revision), True),
        label(980, 496, 10, "DISCIPLINE", True),
        label(980, 520, 13, discipline, True, ACCENT),
        label(980, 551, 11, "Scale   /   Diagrammatic"),
        label(980, 574, 11, "Plot size   /   17 x 11 in"),
        label(980, 624, 10, "FICTIONAL PROJECT", True),
        label(980, 643, 11, "NOT FOR CONSTRUCTION", True),
        label(980, 685, 10, "SHEET ID " + code),
        label(980, 741, 40, code, True),
        label(1155, 705, 10, f"{number} / 3"),
    ]


def plan(content, electrical=False):
    """Show the same door, fan and two panel locations in both plan views."""
    content.extend([
        "q 0.95 g 100 374 780 85 re f 0.68 G 0.45 w",
        "100 128 780 331 re S 100 134 780 233 re S",
    ])
    if not electrical:
        for x in range(130, 880, 30):
            content.append(f"{x} 134 m {x} 367 l S")
        for y in range(157, 367, 30):
            content.append(f"100 {y} m 880 {y} l S")
    for i, x in enumerate((100, 360, 620, 880)):
        content.extend([
            f"[9 4 2 4] 0 d {x} 116 m {x} 483 l S [] 0 d",
            f"{x-10} 96 20 20 re S",
            label(x-4, 110, 11, "ABCD"[i], True),
        ])
    content.extend([
        "0.22 G 3 w 100 458 m 100 130 l 880 130 l 880 458 l 100 458 l S",
        "0.3 G 7 w 360 130 m 360 371 l 620 130 m 620 371 l S",
        "100 370 m 215 370 l 267 370 m 407 370 l 459 370 m 790 370 l 842 370 m 880 370 l S",
        "1 w",
    ])
    for x in (215, 407, 790):
        content.append(f"{x} 370 m {x} 318 l {x+29} 318 {x+52} 341 {x+52} 370 c S")
    content.extend([
        "0.25 G [5 3] 0 d 391 169 76 73 re 536 169 76 73 re S [] 0 d",
        "1 g 407 187 30 30 re 552 187 30 30 re B",
        "407 187 m 437 217 l 407 217 m 437 187 l 552 187 m 582 217 l 552 217 m 582 187 l S",
        "q 0.9 g 134 157 192 30 re 134 187 30 106 re 670 157 171 30 re B Q",
        "Q",
        label(194, 269, 12, "WET LAB   101", True),
        label(431, 282, 12, "SERVICE   102", True),
        label(680, 268, 12, "PREP LAB   103", True),
        label(440, 430, 11, "CIRCULATION   100", True),
        label(409, 181, 10, "AP-17", True),
        label(554, 181, 10, "AP-18", True),
        label(407, 235, 10, "EF-7", True, ACCENT),
    ])
    if electrical:
        content.extend([
            f"q 1.45 w {ACCENT} RG {ACCENT} rg",
            "738 145 23 21 re f 462 188 18 18 re S 462 206 m 480 188 l S",
            "738 155 m 471 155 l 471 188 l 471 197 m 437 197 l S",
            "750 166 m 750 229 l 806 229 l 806 358 l S",
            "796 356 41 8 re f Q",
            label(771, 155, 11, "PANEL LP1", True, ACCENT),
            label(484, 201, 11, "DS-7", True, ACCENT),
            label(843, 349, 11, "DO-3", True, ACCENT),
            label(650, 148, 9, "LP1 / 32"),
            label(757, 222, 9, "LP1 / 34"),
        ])
    else:
        content.extend([
            f"q 1.2 w {ACCENT} RG 331 220 18 18 re S 340 229 m 307 207 l 271 207 l S",
            "770 388 m 818 388 l 818 374 l S Q",
            label(271, 202, 10, "B-14", True, ACCENT),
            label(740, 392, 11, "DO-3", True, ACCENT),
        ])


def mounting(content):
    content.extend([
        label(59, 116, 13, "DETAIL 3 - EXHAUST FAN MOUNTING", True, ACCENT),
        "q 0.89 g 105 150 740 20 re f 0.32 G 1 w 105 150 740 20 re S",
    ])
    for x in range(105, 825, 14):
        content.append(f"{x} 170 m {x+20} 150 l S")
    content.extend([
        "0.9 G 0.6 w [11 4 2 4] 0 d 390 135 m 390 489 l S [] 0 d",
        "0.20 G 1.5 w 315 170 m 315 266 l 465 170 m 465 266 l S",
        "299 170 m 331 170 l 449 170 m 481 170 l S",
        "1.6 w 315 210 m 307 215 l 323 220 l 307 225 l 323 230 l 315 235 l S",
        "465 210 m 457 215 l 473 220 l 457 225 l 473 230 l 465 235 l S",
        "0.97 g 299 266 182 85 re B 305 272 170 73 re S",
        "1 w 109 283 190 51 re S 481 283 344 51 re S",
        "287 283 m 287 334 l 493 283 m 493 334 l S",
        "q 1 g 387 283 m 421 283 421 334 387 334 c 353 334 353 283 387 283 c B Q",
        "0.8 w 369 291 m 405 326 l 369 326 m 405 291 l S",
        "119 309 m 231 309 l 219 302 m 231 309 l 219 316 l S",
        "522 309 m 635 309 l 623 302 m 635 309 l 623 316 l S",
        "0.28 G 4 w 105 420 m 297 420 l 483 420 m 601 420 l 749 420 m 845 420 l S",
        f"{ACCENT} RG 1.4 w 297 414 186 12 re 601 414 148 12 re S",
        "[5 3] 0 d 297 414 m 297 351 l 483 414 m 483 351 l S [] 0 d",
        "0.65 w 240 213 m 276 213 l 315 224 l 625 239 m 548 239 l 456 266 l S",
        "Q",
        label(135, 217, 10, "SPRING ISOLATOR", True),
        label(631, 242, 10, "EXHAUST FAN  /  EF-7", True),
        label(331, 390, 11, "REMOVAL ZONE", True, ACCENT),
        label(374, 452, 12, "AP-17", True),
        label(657, 452, 12, "AP-18", True),
    ])


def notes(content, heading, requirements, column, references):
    content.extend([
        "0.55 w 527 505 m 527 768 l 50 560 m 507 560 l 549 560 m 935 560 l S",
        label(50, 545, 12, heading, True, ACCENT),
        label(549, 545, 12, column, True, ACCENT),
    ])
    for x, items in ((50, requirements), (549, references)):
        for i, text in enumerate(items):
            emph = " WIDTH = " in text
            content.append(label(x, 590 + 33 * i, 11, text, emph))


def drawings():
    doc = PdfWriter()
    content = frame(1, "A-601", 2, "REFLECTED CEILING PLAN", "Architectural")
    plan(content)
    notes(content, "CEILING NOTES", [
        "NOTE 1. Coordinate access panels with mechanical contractor before ceiling closure.",
        "NOTE 2. Maintain 36 in clear access in front of EF-7 for motor replacement.",
        "NOTE 3. Patching at B-14 is by others. Installer not assigned.",
        "AP-17 WIDTH = 24 in",
        "AP-18 WIDTH = 24 in",
    ], "RELATED DOCUMENTS", [
        "See Section 08 71 00 for door operator DO-3.",
        "See Detail 3/M-401 for EF-7 mounting.",
        "See Sheet E-401 for disconnect location.",
        "See Detail 2/S-701 for roof framing.",
    ])
    page(doc, 1224, 792, content)

    content = frame(2, "M-401", 1, "EQUIPMENT ACCESS SECTION", "Mechanical")
    mounting(content)
    notes(content, "MECHANICAL NOTES", [
        "NOTE 4. Verify field clearance for filter removal before installing EF-7.",
        "AP-17 WIDTH = 30 in",
        "AP-18 WIDTH = 24 in",
    ], "RELATED DOCUMENTS", [
        "See Section 23 34 23 for EF-7.",
        "See Sheet A-601 for ceiling layout.",
    ])
    page(doc, 1224, 792, content)

    content = frame(3, "E-401", 1, "POWER PLAN", "Electrical")
    plan(content, electrical=True)
    notes(content, "ELECTRICAL NOTES", [
        "NOTE 5. Coordinate EF-7 disconnect with mechanical contractor.",
        "NOTE 6. Route power above the service corridor.",
        "NOTE 7. Provide a dedicated feed to the door operator at Prep Lab 103.",
    ], "RELATED DOCUMENTS", [
        "See Detail 5/A-601 for control locations.",
        "See Section 08 71 00 for DO-3.",
    ])
    page(doc, 1224, 792, content)
    return doc


def section(doc, number, heading, scope, articles):
    content = [
        f"{ACCENT} rg 53 48 5 26 re f",
        label(70, 60, 12, "ALDER COURT   /   LEARNING CENTER", True),
        label(70, 74, 9, "SCIENCE WING   /   LEVEL 01"),
        label(441, 60, 9, "PROJECT MANUAL", True, ACCENT),
        label(441, 74, 9, "16 DEC 2026"),
        "0.8 w 53 97 m 559 97 l 53 713 m 559 713 l S",
        label(53, 144, 17, heading, True),
        label(53, 173, 11, scope),
    ]
    y = 226
    for name, clauses in articles:
        content.extend([
            f"0.92 0.95 0.96 rg 53 {y - 17} 506 24 re f",
            label(63, y, 11, name, True, ACCENT),
        ])
        for i, clause in enumerate(clauses):
            y += 31
            content.extend([
                label(63, y, 10, chr(65 + i) + ".", True, ACCENT),
                label(90, y, 11, clause),
            ])
        y += 53
    content.extend([
        label(53, 681, 9, "END OF SECTION", True),
        label(53, 739, 9, "FICTIONAL PROJECT   /   NOT FOR CONSTRUCTION", True),
        label(476, 739, 9, f"PAGE   0{number}   /   02", True),
    ])
    page(doc, 612, 792, content)


def requirements():
    doc = PdfWriter()
    section(doc, 1, "SECTION 08 71 00 - DOOR HARDWARE", "Power operator at Prep Lab 103.", [
        ("1.01    ACTION SUBMITTALS", [
            "Submit product data and shop drawings for door hardware.",
            "Submit finish samples for lever handles.",
        ]),
        ("1.02    RESPONSIBILITIES", [
            "Door operator DO-3 is owner-furnished and contractor-installed.",
            "The electrical contractor shall provide power to DO-3.",
        ]),
        ("1.03    ALLOWANCE", [
            "Carry an allowance of $1,850 for the revised power transfer.",
        ]),
        ("1.04    LOCATION", [
            "See Sheet E-401 for the door operator feed.",
        ]),
    ])
    section(doc, 2, "SECTION 23 34 23 - HVAC POWER VENTILATORS", "Exhaust equipment at Service 102.", [
        ("1.01    DELIVERY", [
            "EF-7 is a long-lead item. Allow 12 weeks for delivery after approval.",
            "Order vibration isolators after shop drawing approval.",
        ]),
        ("1.02    INSTALLATION", [
            "The mechanical contractor shall install EF-7 before ceiling closure.",
            "See Detail 3/M-401 for mounting.",
        ]),
        ("1.03    MILESTONES", [
            "Late delivery of EF-7 may delay the ceiling inspection by 5 days.",
        ]),
        ("1.04    EXCEPTIONS", [
            "Shop drawings are not required for stock fasteners.",
            "No additional cost is expected for stock fasteners.",
        ]),
    ])
    return doc


def generate(out: Path):
    out.mkdir(parents=True, exist_ok=True)
    drawings().write(out / "coordination.pdf")
    requirements().write(out / "requirements.pdf")
