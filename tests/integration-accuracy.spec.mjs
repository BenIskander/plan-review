import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

// Fictional slab with an opening and an enlarged brace detail. Raw PDF coordinates
// map to upright paper points as (2(y - 30), 2(x - 40)) on this rotated crop.
const sheet = `
import io, sys
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject, RectangleObject
doc = PdfWriter()
page = doc.add_blank_page(width=680, height=510)
page.cropbox = RectangleObject([40, 30, 640, 480])
page.rotate(90)
page[NameObject("/UserUnit")] = NumberObject(2)
font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
                         NameObject("/Subtype"): NameObject("/Type1"),
                         NameObject("/BaseFont"): NameObject("/Helvetica")})
page[NameObject("/Resources")] = DictionaryObject({
    NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
})
stream = DecodedStreamObject()
stream.set_data(b"""
0 G 1 w 130 80 144 108 re S 166 107 36 27 re S
0.4 w 130 80 m 274 188 l S
120 230 280 205 re S 2 w 170 265 m 314 373 l S
BT /F1 9 Tf 0 1 -1 0 117 80 Tm (DIAGONAL 6096 mm) Tj ET
BT /F1 9 Tf 0 1 -1 0 110 230 Tm (BRACE DETAIL 1:24) Tj ET
BT /F1 12 Tf 0 1 -1 0 550 80 Tm (SHEET TITLE Alder Court slab) Tj ET
BT /F1 12 Tf 0 1 -1 0 580 80 Tm (SHEET ID S-205) Tj ET
""")
page.replace_contents(stream)
out = io.BytesIO()
doc.write(out)
sys.stdout.buffer.write(out.getvalue())
`;

// Use the known paper dimensions and clockwise turns, independent of the
// application's view matrix. Needing real PDF snaps also checks the hit targets.
async function pick(p, turns, points) {
  const paper = p.locator("#takeCanvas[data-ready=true] svg[data-paper]");
  await expect(paper).toHaveAttribute("viewBox", "0 0 900 1200");
  const box = await paper.boundingBox();
  for (const [x, y] of points) {
    let u = x / 900,
      v = y / 1200;
    for (let i = 0; i < turns; i++) [u, v] = [1 - v, u];
    const screen = [box.x + u * box.width, box.y + v * box.height];
    await expect
      .poll(async () => {
        await p.mouse.move(...screen);
        return paper.locator("[data-snap]").count();
      })
      .toBe(1);
    await p.mouse.click(...screen);
  }
}

async function rows(p) {
  const [download] = await Promise.all([p.waitForEvent("download"), p.click("#tCSV")]);
  const input = await readFile(await download.path());
  const parse = `import csv, io, json, sys
print(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig")), strict=True))))`;
  return JSON.parse(execFileSync("python", ["-I", "-B", "-c", parse], { input, encoding: "utf8" }));
}

test("Integration · rotated cropped slab, calibrated opening and independent detail survive recovery", async ({
  page: p,
}) => {
  const ready = () => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.goto("./");
  await ready();
  await p.click("#open");
  await p.setInputFiles("#newFile", {
    name: "slab.pdf",
    mimeType: "application/pdf",
    buffer: execFileSync("python", ["-I", "-B", "-c", sheet]),
  });
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready();
  await p.click("#takeoff");
  await expect(p.locator("#tSheet option:checked")).toContainText("S-205");
  await p.check("#tSnap");
  await p.click("#tScale");
  await p.fill("#sKnown", "6096");
  await p.selectOption("#sUnit", "mm");
  await p.click("#sApply");
  // 216 by 288 paper points gives a 360 pt diagonal. 6096 mm = 20 ft.
  await pick(p, 0, [
    [100, 180],
    [316, 468],
  ]);
  await expect(p.locator("#tRatio")).toContainText("1 : 48");
  await p.click("#tTurn");
  await p.click('[data-measure="volume"]');
  await pick(p, 1, [
    [100, 180],
    [316, 180],
    [316, 468],
    [100, 468],
  ]);
  await p.click("#tFinish");
  await p.selectOption("#cDepthUnit", "mm");
  await p.fill("#cDepth", "152.4");
  await p.fill("#cFormula", "ceil(volume / 27 * 1.15)");
  await p.fill("#cMaterial", "yd³");
  await p.fill("#cPrice", "190");
  await p.click("#cApply");
  // The opening must lower the order from five to four whole yards at 15% waste.
  await expect(p.locator("#tCost")).toHaveText("$950.00");
  await p.click("#tTurn");
  await p.click("#tDeduct");
  await pick(p, 2, [
    [154, 252],
    [208, 252],
    [208, 324],
    [154, 324],
  ]);
  await p.click("#tFinish");
  await expect(p.locator("#tDetail")).toContainText("90 ft³");
  await expect(p.locator("#tCost")).toHaveText("$760.00");

  await p.click("#tTurn");
  await p.click("#tZone");
  await pick(p, 3, [
    [400, 160],
    [810, 720],
  ]);
  await p.fill("#sName", "Brace");
  await p.selectOption("#sPreset", "24");
  await p.click("#sApply");
  await p.selectOption("#tUnit", "m");
  await p.click("#tIn");
  await p.click('[data-measure="length"]');
  await pick(p, 3, [
    [470, 260],
    [686, 548],
  ]);
  await expect(p.locator("#tDetail")).toContainText("3.048 m");

  const before = await rows(p);
  expect(before).toHaveLength(2);
  const [slab, brace] = before;
  expect(slab).toMatchObject({
    sheet: "S-205",
    page: "1",
    kind: "volume",
    measure_unit: "ft³",
    cutouts: "1",
    quantity: "4",
    unit: "yd³",
    extended_cost: "760",
  });
  expect(slab.scale).toContain("1:48");
  // (12 × 16 − 3 × 4) ft² × 0.5 ft. Include both outer and opening edges.
  expect(Number(slab.measured)).toBeCloseTo(90, 8);
  const vars = Object.fromEntries(slab.variables.split(", ").map((v) => v.split("=")));
  for (const [key, value] of Object.entries({
    gross: 192,
    deduction: 12,
    perimeter: 70,
    area: 180,
    depth: 0.5,
  }))
    expect(Number(vars[key]), key).toBeCloseTo(value, 8);
  expect(brace).toMatchObject({ sheet: "S-205", kind: "length", measure_unit: "m", unit: "m" });
  expect(brace.scale).toMatch(/Brace.*1:24/);
  // Same 360 pt diagonal at twice the plotted size represents 10 ft.
  expect(Number(brace.measured)).toBeCloseTo(3.048, 8);

  await p.click("#tDone");
  await p.click("#projects");
  await p.fill("#projectName", "Slab estimate");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.reload();
  await ready();
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready();
  await p.click("#takeoff");
  await p.check("#tSnap");
  await p.click('[data-measure="length"]');
  await pick(p, 0, [
    [316, 468],
    [686, 548],
  ]);
  await expect(p.locator("#tMessage")).toContainText("viewport boundary");
  await p.selectOption("#tTarget", { label: "Brace" });
  await p.click("#tRemove");
  await expect(p.locator("#tPreview")).toContainText("Recalculate 1 existing");
  await expect(p.locator("#tPreview")).toContainText("6.096 m");
  await p.click("#tNo");
  expect(await rows(p)).toEqual(before);
});
