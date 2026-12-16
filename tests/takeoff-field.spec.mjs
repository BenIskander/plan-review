import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// Read the actual downloads with independent standard-library parsers. SpreadsheetML
// numeric cells must stay numeric and user input must never turn into a formula.
const inspect = `
import csv, io, json, sys
import xml.etree.ElementTree as ET
source = sys.stdin.buffer.read()
if sys.argv[1] == "csv":
    assert source.startswith(bytes.fromhex("efbbbf"))
    result = list(csv.DictReader(io.StringIO(source.decode("utf-8-sig")), strict=True))
else:
    ns = "{urn:schemas-microsoft-com:office:spreadsheet}"
    doc = ET.fromstring(source)
    assert doc.tag == ns+"Workbook"
    result = {}
    for sheet in doc.findall(ns+"Worksheet"):
        data = []
        for row in sheet.find(ns+"Table").findall(ns+"Row"):
            values = []
            for cell in row.findall(ns+"Cell"):
                assert ns+"Formula" not in cell.attrib
                value = cell.find(ns+"Data")
                kind = value.attrib[ns+"Type"]
                assert kind in ("Number", "String")
                values.append(float(value.text) if kind == "Number" else value.text or "")
            data.append(values)
        keys = data.pop(0)
        result[sheet.attrib[ns+"Name"]] = [dict(zip(keys, values, strict=True)) for values in data]
print(json.dumps(result, allow_nan=False))
`;
async function report(p, format) {
  const done = p.waitForEvent("download");
  await p.click(format === "csv" ? "#tCSV" : "#tExcel");
  const file = await done;
  expect(file.suggestedFilename().toLowerCase()).toMatch(new RegExp("\\." + format + "$"));
  const input = await readFile(await file.path());
  return JSON.parse(
    execFileSync("python", ["-I", "-B", "-c", inspect, format], { input, encoding: "utf8" }),
  );
}

const tool = (p, kind) => p.click('[data-measure="' + kind + '"]');
async function scale(p, ratio = 48) {
  await p.click("#tScale");
  await p.selectOption("#sPreset", String(ratio));
  await p.click("#sApply");
  await expect(p.locator("#tRatio")).toContainText(String(ratio));
}
const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
async function place(p, points, finish = false) {
  const paper = p.locator("#takeCanvas[data-ready=true] svg[data-paper]");
  const [w, h] = await paper.evaluate((s) => [s.viewBox.baseVal.width, s.viewBox.baseVal.height]);
  const box = await paper.boundingBox();
  // Paper points to real pointer picks, independent of raster or CSS zoom.
  for (const [x, y] of points)
    await p.mouse.click(box.x + (box.width * x) / w, box.y + (box.height * y) / h);
  if (finish) await p.click("#tFinish");
}
async function open(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#takeoff");
  await expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#tSheet option:checked")).toContainText("A-101");
}

test("Takeoff · net concrete volume, waste, fractional rate and independent CSV and Excel readings", async ({
  page: p,
  baseURL,
}) => {
  const unexpected = [];
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      unexpected.push("unexpected request");
  });
  await open(p);
  await scale(p);
  // Quarter-inch plan. 18 paper points per foot. 20 by 15 feet, 6 inches deep.
  await tool(p, "volume");
  await place(p, rect(500, 600, 360, 270), true);
  const name = '=Σ,"Béton" & <East>';
  await p.fill("#cName", name);
  await p.selectOption("#cDepthUnit", "in");
  await p.fill("#cDepth", "6");
  await p.fill("#cFormula", "ceil(volume / 27 * 1.10)");
  await p.click("#cApply");
  await expect(p.locator("#cError")).toContainText(/unit/i);
  await p.fill("#cMaterial", "yd³");
  await p.fill("#cPrice", "185.255");
  await expect(p.locator("#cResult")).toContainText("7 yd³");
  await p.click("#cApply");
  await expect(p.locator("#tCost")).toHaveText("$1,296.79");
  const opening = rect(590, 690, 72, 54);
  await p.click("#tDeduct");
  await place(p, opening, true);
  // 4 by 3 foot opening leaves 144 cubic feet. 144 / 27 × 1.10 rounds up to 6 cubic yards.
  await expect(p.locator("#tCost")).toHaveText("$1,111.53");
  await expect(p.locator("#tDetail")).toContainText("6 yd³");
  await p.click("#tDeduct");
  await place(p, rect(600, 710, 54, 54), true);
  await expect(p.locator("#tMessage")).toContainText(/overlap/i);
  await expect(p.locator("#tCost")).toHaveText("$1,111.53");
  await p.click("#tEdit");
  for (const formula of ["volume / 0", "ceil(noSuchDimension)", "globalThis.alert(1)", "-base"]) {
    await p.fill("#cFormula", formula);
    await p.click("#cApply");
    await expect(p.locator("#cError")).not.toBeEmpty();
    await expect(p.locator("#costDialog")).toBeVisible();
  }
  await p.click("#cCancel");
  const csv = await report(p, "csv");
  const { Details, Summary } = await report(p, "xml");
  expect(csv).toHaveLength(1);
  expect(Details).toHaveLength(1);
  expect(Details[0]).toMatchObject({
    document: "addendum.pdf",
    page: 2,
    sheet: "A-101",
    name,
    kind: "volume",
    measure_unit: "ft³",
    cutouts: 1,
    formula: "ceil(volume / 27 * 1.10)",
    quantity: 6,
    unit: "yd³",
    unit_price: 185.255,
    extended_cost: 1111.53,
  });
  expect(Details[0].measured).toBeCloseTo(144, 2);
  expect(Details[0].scale).toContain("1:48");
  expect(Summary).toEqual([
    { name, unit: "yd³", quantity: 6, extended_cost: 1111.53 },
    { name: "Total cost", unit: "", quantity: "", extended_cost: 1111.53 },
  ]);
  expect(csv[0]).toEqual(
    Object.fromEntries(
      Object.entries(Details[0]).map(([key, value]) => [
        key,
        key === "name" ? "'" + name : String(value),
      ]),
    ),
  );
  expect(unexpected).toEqual([]);
});

test("Takeoff · fixture counts roll up across sheets while page exports stay separate", async ({
  page: p,
}) => {
  await open(p);
  const name = "W1 · wall light";
  async function fixture(x, y) {
    await tool(p, "count");
    await place(p, [[x, y]]);
    await p.click("#tEdit");
    await p.fill("#cName", name);
    await p.fill("#cPrice", "12.015");
    await p.click("#cApply");
  }
  await fixture(790, 720);
  await tool(p, "count");
  const box = await p.locator("#takeCanvas svg[data-paper]").boundingBox();
  // A double tap at the next fixture and a later revisit of the first point
  // must not stack two identical items where only one symbol is visible.
  await p.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.5);
  expect(await p.locator("#tList button").count()).toBe(2);
  await place(p, [[790, 720]]);
  expect(await p.locator("#tList button").count()).toBe(2);
  await expect(p.locator("#tCost")).toHaveText("$24.04");
  await p.selectOption("#tSheet", { index: 2 });
  await expect(p.locator("#tSheet option:checked")).toContainText("E-201");
  await expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#tCSV")).toBeDisabled();
  await fixture(740, 640);
  const alone = await report(p, "csv");
  expect(alone).toHaveLength(1);
  expect(alone[0]).toMatchObject({ sheet: "E-201", quantity: "1", extended_cost: "12.02" });
  await p.selectOption("#tScope", "file");
  await expect(p.locator("#tCost")).toHaveText("$36.06");
  await expect(p.locator("#tGroups")).toContainText(/3 ea/);
  const { Details, Summary } = await report(p, "xml");
  expect(Details.map((r) => r.sheet)).toEqual(["A-101", "A-101", "E-201"]);
  expect(new Set(Details.map((r) => r.item_id)).size).toBe(3);
  expect(Summary[0]).toEqual({ name, unit: "ea", quantity: 3, extended_cost: 36.06 });
  await p.selectOption("#tScope", "page");
  await p.click("#tDelete");
  await expect(p.locator("#tExcel")).toBeDisabled();
  await p.selectOption("#tScope", "file");
  await expect(p.locator("#tCost")).toHaveText("$24.04");
  await p.click("#tUndo");
  await expect(p.locator("#tCost")).toHaveText("$36.06");
});

test("Takeoff · engineering scale paths, net area, perimeter, angles, circles, pitch and metric conversion", async ({
  page: p,
}) => {
  await open(p);
  await scale(p, 120); // 1 paper inch = 10 feet, 72 paper points per inch.
  await tool(p, "length");
  await place(p, [
    [400, 300],
    [472, 300],
  ]);
  await tool(p, "polyline");
  await place(p, [
    [500, 500],
    [644, 500],
    [680, 525],
  ]);
  await p.keyboard.press("Backspace");
  await place(p, [[644, 572]]);
  await p.keyboard.press("Enter");
  await tool(p, "area");
  await place(p, rect(900, 650, 144, 72), true);
  await p.click("#tDeduct");
  await place(p, rect(930, 665, 36, 36), true);
  await tool(p, "perimeter");
  await place(p, rect(1300, 900, 144, 72), true);
  await tool(p, "angle");
  await place(p, [
    [800, 1300],
    [800, 1400],
    [980, 1400],
  ]);
  await tool(p, "radius");
  await place(p, [
    [1800, 1100],
    [1872, 1100],
  ]);
  await tool(p, "diameter");
  await place(p, [
    [1700, 600],
    [1844, 600],
  ]);
  await tool(p, "slope");
  await place(p, [
    [600, 1000],
    [686.4, 1000],
  ]);
  await p.selectOption("#cDepthUnit", "mm");
  await p.fill("#cDepth", "1524"); // 5 ft of rise on 12 ft of horizontal run.
  await p.click("#cApply");
  await p.selectOption("#tUnit", "m");
  await tool(p, "length");
  await place(p, [
    [1050, 350],
    [1122, 350],
  ]);

  const expected = [
    ["length", 10, "ft"],
    ["polyline", 30, "ft"],
    ["area", 175, "ft²"],
    ["perimeter", 60, "ft"],
    ["angle", 90, "°"],
    ["radius", 10, "ft"],
    ["diameter", 20, "ft"],
    ["slope", 13, "ft"],
    ["length", 3.048, "m"],
  ];
  const legend = p.locator("#tList button");
  const labels = p.locator("#takeCanvas svg[data-labels] text[data-id]");
  await expect(legend).toHaveCount(expected.length);
  await expect(labels).toHaveCount(expected.length);
  await p.uncheck("#tLabels");
  await expect(labels).toHaveCount(0);
  await p.check("#tLabels");
  await expect(labels).toHaveCount(expected.length);
  const { Details, Summary } = await report(p, "xml");
  expect(Details).toHaveLength(expected.length);
  for (const [i, [kind, value, unit]] of expected.entries()) {
    expect(Details[i]).toMatchObject({ kind, measure_unit: unit });
    expect(Details[i].measured, kind).toBeCloseTo(value, 2);
    expect(Details[i].quantity, kind).toBeCloseTo(value, 2);
    expect(parseFloat(await legend.nth(i).locator("b").innerText()), kind).toBeCloseTo(value, 2);
  }
  expect(Details[2].cutouts).toBe(1);
  const metrics = Object.fromEntries(Details[7].variables.split(", ").map((s) => s.split("=")));
  expect(+metrics.run).toBeCloseTo(12, 2);
  expect(+metrics.rise).toBeCloseTo(5, 2);
  expect(+metrics.slope).toBeCloseTo((100 * 5) / 12, 2);
  expect(+metrics.pitch).toBeCloseTo(5, 2);
  expect(
    Summary.filter((g) => g.name === "Length")
      .map((g) => g.unit)
      .sort(),
  ).toEqual(["ft", "m"]);
  await legend.nth(7).click();
  await expect(p.locator("#tDetail")).toContainText(":12 pitch");
});
