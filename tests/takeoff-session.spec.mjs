import { test, expect } from "@playwright/test";
const paper = "#takeCanvas svg[data-paper]";
async function open(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("q");
  await ready(p);
}
const ready = async (p) => expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
async function plot(p, ...points) {
  const box = await p.locator(paper).boundingBox();
  for (const [x, y] of points)
    await p.mouse.click(box.x + (x * box.width) / 3024, box.y + (y * box.height) / 2160);
}
async function tool(p, kind) {
  await p.click('[data-measure="' + kind + '"]');
}
async function preset(p, scale) {
  await p.click("#tScale");
  await p.selectOption("#sPreset", String(scale));
  await p.click("#sApply");
}
async function save(p) {
  await p.click("#projects");
  await p.fill("#projectName", "Studio A quantity check");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
}
const rows = "#tList button";
test("Takeoff · real A-101 dimensions, floor order, recalibration preview, undo, project recovery", async ({
  page: p,
}, info) => {
  await open(p);
  await expect(p.locator("#tRatio")).toContainText("Uncalibrated");
  await tool(p, "length");
  await plot(p, [320, 369], [860, 369]);
  await expect(p.locator("#tMessage")).toContainText(/uncalibrated/i);
  await expect(p.locator(rows)).toHaveCount(0);
  await p.click("#tScale");
  await p.fill("#sKnown", "0");
  await p.click("#sApply");
  await expect(p.locator("#sError")).toContainText("positive");
  await p.fill("#sKnown", "90");
  await p.click("#sApply");
  // Fictional Alder Court A-101. Grid 1–5 spans 90 ft. Independently check 1–2 and the 30 by 21 ft bay.
  await plot(p, [320, 331], [1940, 331]);
  await expect(p.locator("#tRatio")).toContainText("Reference 90 ft");
  await tool(p, "length");
  await plot(p, [320, 369], [860, 369]);
  await expect(p.locator("#tDetail")).toContainText("30 ft");
  await tool(p, "area");
  await plot(p, [320, 510], [860, 510], [860, 888], [320, 888]);
  await p.keyboard.press("Enter");
  await expect(p.locator("#tDetail")).toContainText("630 ft²");
  await p.click("#tEdit");
  await p.fill("#cName", "Studio A · LVT");
  await p.fill("#cFormula", "ceil(area * 1.1 / 24)");
  await p.fill("#cMaterial", "boxes");
  await p.fill("#cPrice", "68.50");
  await p.click("#cApply");
  await expect(p.locator("#tGroups")).toContainText("29 boxes");
  await expect(p.locator("#tCost")).toHaveText("$1,986.50");
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: "docs/takeoff.png" });
  }
  await p.uncheck("#tLabels");
  await expect(p.locator("#takeCanvas [data-labels] [data-id]")).toHaveCount(0);
  await p.check("#tLabels");
  await expect(p.locator("#takeCanvas [data-labels] [data-id]")).toHaveCount(2);
  await preset(p, 96);
  await expect(p.locator("#tPreview")).toContainText("116 boxes");
  await p.click("#tNo");
  await expect(p.locator("#tCost")).toHaveText("$1,986.50");
  await preset(p, 96);
  await p.click("#tYes");
  await expect(p.locator("#tCost")).toHaveText("$7,946.00");
  await p.click("#tUndo");
  await expect(p.locator("#tCost")).toHaveText("$1,986.50");
  await p.click("#tDone");
  await save(p);
  await p.reload();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await p.click("#takeoff");
  await ready(p);
  await expect(p.locator(rows)).toHaveCount(2);
  await expect(p.locator("#tRatio")).toContainText("Reference 90 ft");
  await expect(p.locator("#tCost")).toHaveText("$1,986.50");
  await p.locator(rows).last().click();
  await p.click("#tDelete");
  await expect(p.locator(rows)).toHaveCount(1);
  await p.keyboard.press("Control+z");
  await expect(p.locator(rows)).toHaveCount(2);
  await p.keyboard.press("Control+y");
  await expect(p.locator(rows)).toHaveCount(1);
});
test("Takeoff · two independent detail viewports, forbidden crossings and sheet isolation", async ({
  page: p,
}) => {
  await open(p);
  await preset(p, 48);
  await p.click("#tZone");
  await plot(p, [600, 400], [1100, 900]);
  await p.fill("#sName", "Enlarged toilet");
  await p.selectOption("#sPreset", "24");
  await p.click("#sApply");
  await tool(p, "length");
  await plot(p, [700, 600], [1060, 600]);
  await expect(p.locator("#tDetail")).toContainText("10 ft");
  await expect(p.locator("#tDetail")).toContainText("Enlarged toilet");
  await plot(p, [500, 650], [1450, 650]);
  await expect(p.locator("#tMessage")).toContainText("viewport boundary");
  await expect(p.locator(rows)).toHaveCount(1);
  await p.click("#tZone");
  await plot(p, [1300, 400], [1800, 900]);
  await p.fill("#sName", "Detail B");
  await p.selectOption("#sUnit", "mm");
  await p.fill("#sKnown", "4000");
  await p.click("#sApply");
  await plot(p, [1400, 600], [1760, 600]);
  await expect(p.locator("#tRatio")).toContainText("4000 mm");
  await p.selectOption("#tUnit", "m");
  await tool(p, "length");
  await plot(p, [1400, 680], [1580, 680]);
  await expect(p.locator("#tDetail")).toContainText("2 m");
  await p.click("#tZone");
  await plot(p, [1500, 400], [2200, 900]);
  await p.selectOption("#sPreset", "120");
  await p.click("#sApply");
  await expect(p.locator("#tMessage")).toContainText(/overlap/);
  await expect(p.locator("#tTarget option")).toHaveCount(3);
  await p.click("#tTurn");
  await p.click("#tIn");
  await p.click("#tFit");
  await expect(p.locator(rows)).toHaveCount(2);
  await p.selectOption("#tSheet", "0");
  await ready(p);
  await expect(p.locator(rows)).toHaveCount(0);
  await expect(p.locator("#tRatio")).toContainText("Uncalibrated");
  await preset(p, 120);
  await expect(p.locator("#tRatio")).toContainText("1 : 120");
  await p.selectOption("#tSheet", "1");
  await ready(p);
  await expect(p.locator("#tTarget option")).toHaveCount(3);
  await expect(p.locator(rows)).toHaveCount(2);
});

test("Takeoff · corrected source, quantity thresholds, rates, rapid reopening and clearing private data", async ({
  page: p,
}) => {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#review");
  await p.fill("#manualId", "A-129");
  await p.getByRole("button", { name: "Save review" }).click();
  await p.click("#takeoff");
  await ready(p);
  await expect(p.locator("#tSheet option:checked")).toContainText("A-129");
  await p.click("#tScale");
  await p.fill("#sKnown", "-1");
  await p.selectOption("#sPreset", "48");
  await p.click("#sApply");
  await expect(p.locator("#tRatio")).toContainText("1 : 48");
  await p.click("#tScale");
  await p.fill("#sKnown", "30.000003");
  await p.click("#sApply");
  await plot(p, [320, 369], [860, 369]);
  await tool(p, "length");
  await plot(p, [320, 369], [860, 369]);
  await p.click("#tEdit");
  await p.fill("#cName", "Named quantity");
  await p.fill("#cPrice", "30");
  await p.fill("#cFormula", "ceil(base / 10)");
  await p.fill("#cMaterial", "pieces");
  await p.click("#cApply");
  await expect(p.locator("#cWarning")).toContainText("3 pieces");
  await expect(p.locator("#cWarning")).toContainText("4 pieces");
  await p.fill("#cFormula", "ceil((floor(base * 100 + 0.5)/100)/10)");
  await p.click("#cApply");
  await expect(p.locator("#tCost")).toHaveText("$90.00");
  await p.click("#tEdit");
  await p.selectOption("#cUnit", "m");
  await p.click("#cApply");
  await expect(p.locator("#cCheck")).toContainText("units changed");
  await p.click("#cCancel");
  await p.evaluate(() => {
    document.querySelector("#tDone").click();
    document.querySelector("#takeoff").click();
  });
  await ready(p);
  await expect(p.locator("#tTools button")).toHaveCount(12);
  await expect(p.locator("#tList")).toContainText("Named quantity");
  const [download] = await Promise.all([p.waitForEvent("download"), p.click("#tCSV")]);
  const { readFile } = await import("node:fs/promises");
  expect(await readFile(await download.path(), "utf8")).toContain("A-129");
  await p.click("#tDone");
  await expect(p.locator("#tSheet option")).toHaveCount(0);
  await expect(p.locator("#tGroups")).toHaveText("");
  await expect(p.locator("#cName")).toHaveValue("");
  expect(await p.locator("#cForm").evaluate((e) => e.onsubmit === null && e.oninput === null)).toBe(true);
});
test("Takeoff · small-screen tool changes retain the sheet, location and fixture count", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 568 });
  await open(p);
  await p.click("#tPanel");
  await preset(p, 48);
  await p.click("#tPanel");
  expect((await p.locator("#tSheet").boundingBox()).width).toBeGreaterThan(110);
  const y = async () => (await p.locator(paper).boundingBox()).y;
  const before = await y();
  await tool(p, "length");
  await plot(p, [320, 369], [860, 369]);
  await expect(p.locator("#tList")).toContainText("30 ft");
  await tool(p, "count");
  await plot(p, [500, 500]);
  expect(await y()).toBeCloseTo(before, 3);
  await p.setViewportSize({ width: 390, height: 740 });
  await expect.poll(async () => (await p.locator(paper).boundingBox()).width).toBeGreaterThan(340);
  await plot(p, [500, 500]);
  await expect(p.locator(rows)).toHaveCount(2);
  await expect(p.locator("#tMessage")).toContainText("Already counted");
});
