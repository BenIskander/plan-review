import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

// Fictional Alder Court addendum. Numbered callouts are in unrotated PDF
// coordinates. Monospaced type gives independent, known hit targets.
const fixture = String.raw`
import io, sys
from pypdf import PdfWriter
from pypdf.annotations import Link
from pypdf.generic import (
    DecodedStreamObject, DictionaryObject, NameObject, NumberObject, RectangleObject,
)
doc = PdfWriter()
def sheet(label, rev, title, lines=(), angle=0):
    page = doc.add_blank_page(width=720, height=480)
    page.cropbox = RectangleObject([40,20,700,460])
    if angle:
        page.rotate(angle)
        page[NameObject("/UserUnit")] = NumberObject(2)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Courier"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
    })
    content = ["0 G 2 w 52 32 636 416 re S", "80 90 540 300 re S",
               "2 w 360 90 m 360 390 l S", "4 w 360 228 m 620 228 l S"]
    for x,y,text in [(80,410,"ALDER COURT LEARNING CENTER"), (80,53,"SHEET TITLE "+title),
                     (510,69,"SHEET ID "+label), (510,48,f"REVISION {rev}"), *lines]:
        content.append(f"BT /F1 12 Tf {x} {y} Td ({text}) Tj ET")
    stream = DecodedStreamObject()
    stream.set_data("\n".join(content).encode("ascii"))
    page.replace_contents(stream)

if sys.argv[1] == "base":
    sheet("G-001",0,"Directory",[(130,340,"SEE A-101"), (130,310,"SEE A-501"),
                                 (130,280,"SEE E-201"), (130,250,"SEE M-101")])
    sheet("A-101",0,"OBSOLETE plan")
    sheet("S-301",0,"Stair section",[(130,250,"SECTION B - Stair nosing")],90)
    sheet("A-501",1,"OBSOLETE parapet")
    doc.add_annotation(0, Link(rect=(500,340,530,360),target_page_index=1))
    doc.add_annotation(1, Link(rect=(500,300,530,330),target_page_index=0))
elif sys.argv[1] == "duplicate":
    sheet("G-001",0,"Directory",[(130,340,"SEE A-101"),(130,310,"SEE E-201")])
    sheet("A-101",3,"West wing")
    sheet("A-101",4,"East wing")
    sheet("E-201",0,"Lighting")
else:
    sheet("A-501",3,"Parapet details",[
        (130,340,"DETAIL 3 - Capping"),(130,300,"DETAIL 4 - Anchorage"),
        (130,260,"SECTION 4 - Parapet"),(130,220,"DETAIL 7 - Trim"),(130,180,"DETAIL 7 - Lintel")],270)
    sheet("Z-999",0,"OMITTED PACKAGE")
    sheet("A-101",1,"Revised learning wing",[
        (130,340,"3/A-501"), (130,310,"SECTION B/S-301"), (130,280,"DETAIL 4/A-501"),
        (130,250,"4/A-501"), (130,220,"7/A-501"), (130,190,"9/A-501"),
        (130,160,"SEE E-201"), (130,130,"SEE Z-999")],90)
    sheet("E-201",0,"Lighting",[(130,340,"A-101")])
    doc.add_annotation(2, Link(rect=(500,340,530,360),target_page_index=1))
    doc.add_annotation(3, Link(rect=(500,100,530,130),url="https://example.invalid/old-drawing"))
data = io.BytesIO()
doc.write(data)
sys.stdout.buffer.write(data.getvalue())
`;

const inspect = `
import io, csv, json, sys
from pypdf import PdfReader
from pypdf.generic import IndirectObject, NullObject
data = sys.stdin.buffer.read()
if sys.argv[1] == "Index CSV":
    print(json.dumps(list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))))
    sys.exit()

pdf = PdfReader(io.BytesIO(data),strict=True)
pages = list(pdf.pages)
expected = [p.indirect_reference.idnum for p in pages]
# Inspect all indirect objects, including those outside the visible page tree.
all_pages = set()
for i in set(pdf.xref.get(0,{})) | set(pdf.xref_objStm):
    if not i: continue
    obj = pdf.get_object(IndirectObject(i,0,pdf))
    if hasattr(obj,"get"):
        if obj.get("/Type")=="/Page": all_pages.add(i)
        if hasattr(obj,"get_data"):
            content = obj.get_data()
            assert b"OMITTED PACKAGE" not in content
            if sys.argv[1]=="Current PDF": assert b"OBSOLETE" not in content
        assert obj.get("/S")!="/URI" and "/URI" not in obj
assert all_pages == set(expected) and len(all_pages)==len(pages)
assert not pdf.attachments
result = []
for p in pages:
    links = []
    for annot in p.get("/Annots",[]):
        a = annot.get_object()
        assert a["/Subtype"] == "/Link" and "/A" not in a and "/AA" not in a
        dest = a["/Dest"]
        assert (dest[1]=="/Fit" and len(dest)==2) or (
            dest[1]=="/XYZ" and len(dest)==5 and isinstance(dest[4],NullObject))
        links.append(dict(text=a["/Contents"],target=expected.index(dest[0].idnum),
                          rect=list(a["/Rect"]),at=list(dest[2:4])))
    result.append(dict(text=p.extract_text(),links=links,rotation=p.rotation,
                       unit=p.user_unit,crop=list(p.cropbox)))
print(json.dumps(dict(labels=pdf.page_labels,pages=result)))
`;

function file(name) {
  return {
    name: `alder-${name}.pdf`,
    mimeType: "application/pdf",
    buffer: execFileSync("python", ["-I", "-B", "-c", fixture, name]),
  };
}
async function load(page, incoming, base) {
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  await page.click("#open");
  await page.setInputFiles("#newFile", file(incoming));
  if (base) await page.setInputFiles("#oldFile", file(base));
  await page.click("#load");
  await expect(page.locator("#importer")).toBeHidden();
  await page.click("#control");
  await page.fill("#dcNumber", "07");
  await page.fill("#dcStamp", "ISSUED FOR REVIEW");
}
async function download(page, label) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#dcFiles").getByRole("link", { name: label, exact: true }).click(),
  ]);
  const input = await readFile(await file.path());
  return JSON.parse(
    execFileSync("python", ["-I", "-B", "-c", inspect, label], { input, encoding: "utf8" }),
  );
}

function hit(links, text, target, y, prefix = "") {
  const link = links.find((l) => l.text === text);
  expect(link?.target, text).toBe(target);
  const [x1, y1, x2, y2] = link.rect;
  const left = 130 + 7.2 * prefix.length;
  // The PDF operator uses Courier at 12 pt, with a 7.2 pt advance.
  expect(x1).toBeCloseTo(left, 1);
  expect(x2).toBeCloseTo(left + 7.2 * text.length, 1);
  expect(y1).toBeLessThan(y);
  expect(y1).toBeGreaterThan(y - 6);
  expect(y2).toBeGreaterThan(y + 6);
  expect(y2).toBeLessThan(y + 15);
  return link.at;
}

test("Document control · addendum, stamped archive, drawing index and exact internal destinations", async ({
  page,
}) => {
  await load(page, "incoming", "base");
  await page.selectOption("#dcKind", { label: "Addendum" });
  await page.fill("#dcScope", "=1+1");
  const actions = page.locator("#dcRows tr select");
  await expect(actions).toHaveCount(4);
  await expect(actions.nth(0)).toHaveValue("3");
  await expect(actions.nth(2)).toHaveValue("1");
  await actions.nth(1).selectOption("skip");
  await actions.nth(3).selectOption("add");
  await page.click("#dcBuild");
  await expect(page.locator("#dcPaper canvas")).toBeVisible();
  await expect(page.locator("#dcFiles a")).toHaveCount(0);
  await expect(page.locator("#dcLinkSummary")).toHaveText("8 links · 5 unresolved");
  await page.click("#dcLinkSummary");
  const list = page.locator("#dcLinkList");
  await expect(list).toContainText("4/A-501 · Ambiguous heading");
  await expect(list).toContainText("7/A-501 · Ambiguous heading");
  await expect(list).toContainText("9/A-501 · Heading not found");
  await expect(list).toContainText("Z-999 · Sheet absent");
  await page.selectOption("#dcView", "old");
  await expect(page.locator("#dcPage option")).toHaveCount(2);
  await page.click("#dcNext");
  await expect(page.locator("#dcPaper canvas")).toBeVisible();
  await page.click("#dcRecord");

  const { labels, pages } = await download(page, "Current PDF");
  expect(labels).toEqual(["G-001", "A-101", "S-301", "A-501", "E-201"]);
  expect(pages.map((p) => p.rotation)).toEqual([0, 90, 90, 270, 0]);
  expect(pages.map((p) => p.unit)).toEqual([1, 2, 2, 2, 1]);
  for (const p of pages) {
    expect(p.crop).toEqual([40, 20, 700, 460]);
    expect(p.text).toContain("ISSUED FOR REVIEW");
    expect(p.text).not.toContain("SUPERSEDED");
  }
  expect(pages[1].text).toContain("Revised learning wing");
  expect(pages[3].text).toContain("Parapet details");
  expect(pages.map((p) => p.links.length)).toEqual([3, 4, 0, 0, 1]);
  const dir = pages[0].links,
    plan = pages[1].links;
  expect(hit(dir, "A-101", 1, 340, "SEE ")).toEqual([]);
  expect(hit(dir, "A-501", 3, 310, "SEE ")).toEqual([]);
  expect(hit(dir, "E-201", 4, 280, "SEE ")).toEqual([]);
  expect(hit(plan, "E-201", 4, 160, "SEE ")).toEqual([]);
  expect(hit(pages[4].links, "A-101", 1, 340)).toEqual([]);
  // A rotated heading's upper-left edge in the viewer is at its raw
  // bottom-left for 90 degrees or top-right for 270 degrees.
  const [x, y] = hit(plan, "SECTION B/S-301", 2, 310);
  expect(x).toBeCloseTo(130, 1);
  expect(y).toBeGreaterThan(245);
  expect(y).toBeLessThanOrEqual(250);
  for (const [ref, baseline, heading] of [
    ["3/A-501", 340, 340],
    ["DETAIL 4/A-501", 280, 300],
  ]) {
    const [u, v] = hit(plan, ref, 3, baseline);
    expect(u).toBeCloseTo(130 + 7.2 * "DETAIL 3".length, 1);
    expect(v).toBeGreaterThan(heading + 6);
    expect(v).toBeLessThan(heading + 15);
  }
  const archive = await download(page, "Superseded PDF");
  expect(archive.labels).toEqual(["A-101", "A-501"]);
  for (const p of archive.pages) {
    expect(p.text).toContain("OBSOLETE");
    expect(p.text).toContain("SUPERSEDED");
    expect(p.text).not.toContain("ISSUED FOR REVIEW");
    expect(p.links).toEqual([]);
  }
  const rows = await download(page, "Index CSV");
  expect(rows.map((r) => r.sheet_id)).toEqual(labels);
  expect(rows.map((r) => r.action)).toEqual(["Retain", "Replace", "Retain", "Replace", "Add"]);
  expect(rows.map((r) => r.source_page)).toEqual(["1", "3", "3", "1", "4"]);
  expect(rows.map((r) => r.links)).toEqual(["3", "4", "0", "0", "1"]);
  expect(rows[3]).toMatchObject({
    version: "Addendum 07",
    scope: "'=1+1",
    previous_revision: "1",
    revision: "3",
  });
});

test("Document control · duplicate sheets stay unlinked and a changed preview drops all generated links", async ({
  page,
}) => {
  await load(page, "duplicate");
  const actions = page.locator("#dcRows tr select");
  for (const i of [1, 2]) {
    await expect(actions.nth(i)).toHaveValue("review");
    await actions.nth(i).selectOption("add");
  }
  await page.click("#dcBuild");
  await expect(page.locator("#dcLinkSummary")).toHaveText(/1 links? · 1 unresolved/);
  await page.click("#dcLinkSummary");
  await expect(page.locator("#dcLinkList")).toContainText("A-101 · Duplicate sheet ID");
  await expect(page.locator("#dcWarnings")).toContainText("Duplicate sheet ID");
  await page.click("#dcRecord");
  const linked = await download(page, "Current PDF");
  expect(linked.labels).toEqual(["G-001", "A-101", "A-101", "E-201"]);
  expect(linked.pages.map((p) => p.links.length)).toEqual([1, 0, 0, 0]);
  expect(hit(linked.pages[0].links, "E-201", 3, 310, "SEE ")).toEqual([]);

  await page.click("#dcSetup");
  await page.fill("#dcNumber", "08");
  await page.fill("#dcStamp", "ISSUED FOR REVIEW");
  for (const i of [1, 2]) await actions.nth(i).selectOption("add");
  await page.click("#dcBuild");
  await expect(page.locator("#dcLinkSummary")).toHaveText(/1 links? · 1 unresolved/);
  await page.click("#dcBack");
  await page.uncheck("#dcLinks");
  await page.uncheck("#dcLabels");
  await page.fill("#dcStamp", "");
  await page.click("#dcBuild");
  await expect(page.locator("#dcPaper canvas")).toBeVisible();
  await expect(page.locator("#dcLinkDetails")).toBeHidden();
  await page.click("#dcRecord");
  const { labels, pages } = await download(page, "Current PDF");
  expect(labels).toEqual(["1", "2", "3", "4"]);
  for (const p of pages) {
    expect(p.links).toEqual([]);
    expect(p.text).not.toContain("ISSUED FOR REVIEW");
  }
  await expect(page.locator("#dcFiles a", { hasText: "Superseded PDF" })).toHaveCount(0);
});
