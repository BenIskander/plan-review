import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const ready = async (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
test.beforeEach(async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
});
async function open(p, file, base) {
  await p.click("#open");
  await p.setInputFiles("#newFile", "tests/fixtures/" + file + ".pdf");
  if (base) await p.setInputFiles("#oldFile", "tests/fixtures/" + base + ".pdf");
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
}
test("Control · real OCR across two files, cancellation, review and selective indexing", async ({
  page: p,
}) => {
  test.setTimeout(140000);
  await open(p, "scans-next", "scans-base");
  await p.keyboard.press("d");
  await p.click("#dcRead");
  await p.selectOption("#dcOcrSource", "both");
  const checks = p.locator("#dcOcrRows input");
  await expect(checks).toHaveCount(2);
  await expect(checks.nth(0)).toHaveAccessibleName("Use incoming page 1");
  await expect(checks.nth(1)).toHaveAccessibleName("Use original page 2");
  await p.click("#dcOcrClear");
  await expect(p.locator("#dcRecognize")).toBeDisabled();
  await p.click("#dcOcrPick");
  const workers = p.workers().length;
  await p.click("#dcRecognize");
  await p.click("#dcCancel");
  await expect(p.locator("#dcStatus")).toContainText("Cancelled");
  await expect(p.locator("#dcRecognize")).toBeFocused();
  await p.click("#dcRecognize");
  await expect(p.locator("#dcApply")).toBeEnabled({ timeout: 100000 });
  await expect(p.locator("#dcApply")).toBeVisible({ timeout: 100000 });
  await expect.poll(() => p.workers().length).toBe(workers);
  const results = p.locator("#dcOcrRows pre");
  await expect(results).toHaveCount(2);
  for (const item of await results.all()) await expect(item).toContainText("ARCHITECTURAL BACKGROUND");
  await checks.last().uncheck();
  await p.click("#dcApply");
  await expect(p.locator("#dcStatus")).toContainText("updated for 1");
  await expect(checks).toHaveCount(1);
  await expect(checks).toHaveAccessibleName("Use original page 2");
  await p.click("#dcClose");
  await p.click("#find");
  await p.fill("#allText", "ARCHITECTURAL BACKGROUND");
  const hits = p.locator("#hits button");
  await expect(hits).toHaveCount(1);
  await expect(hits).toContainText("scans-next.pdf");
  await expect(hits).toContainText("OCR");
});
test("Control · a delayed single-page OCR or blank retry cannot overwrite approved text", async ({
  page: p,
}) => {
  const gate = Promise.withResolvers();
  let counter = 0;
  await p.route("**/ocr.js", async (route) => {
    const run = ++counter;
    if (run === 1) await gate.promise;
    const text = ["", "OldRun", "FieldApproval", ""][run];
    await route.fulfill({
      contentType: "text/javascript",
      body: "self.onmessage=()=>self.postMessage(" + JSON.stringify(text) + ");",
    });
  });
  await p.locator("#sheets button").last().click();
  await expect(p.locator("#pos")).toHaveText("5 / 5");
  await ready(p);
  await p.click("#find");
  await p.click("#ocr");
  await expect.poll(() => counter).toBe(1);
  await p.keyboard.press("Escape");
  await p.click("#control");
  await p.click("#dcRead");
  await p.click("#dcRecognize");
  await p.click("#dcApply");
  await p.click("#dcClose");
  await p.click("#find");
  await p.fill("#allText", "FieldApproval");
  await expect(p.locator("#hits button")).toHaveCount(1);
  gate.resolve();
  await expect(p.locator("#readNote")).toContainText("discarded");
  await p.click("#ocr");
  await expect(p.locator("#readNote")).toContainText("preserved");
  await expect(p.locator("#hits button")).toHaveCount(1);
});
test("Control · refuse to expose hidden drawing alternates in Pages and Control", async ({ page: p }) => {
  await open(p, "alternate");
  await p.click("#pagesTool");
  await p.click("#extract");
  await expect(p.locator("#planStatus")).toContainText("optional layers");
  await expect(p.locator("#downloads a")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await p.click("#control");
  await p.fill("#dcNumber", "ALT");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("verified static copy");
  await expect(p.locator("#dcRecord")).toBeHidden();
  await expect(p.locator("#dcFiles a")).toHaveCount(0);
});
test("Control · live index destinations, narrow screen return, output naming and comparison handoff", async ({
  page: p,
}, info) => {
  await p.keyboard.press("d");
  await p.selectOption("#dcKind", "CCD");
  await p.fill("#dcNumber", "01");
  await p.fill("#dcScope", "Learning wing · Partition coordination");
  await p.fill("#dcDate", "2026-12-16");
  await p.fill("#dcStamp", "FOR COORDINATION");
  await p.click("#dcSkip");
  await p.click("#dcBuild");
  const paper = p.locator("#dcPaper canvas"),
    page = p.locator("#dcPage");
  await expect(paper).toBeVisible();
  await expect(p.locator("#dcView")).toBeFocused();
  await expect(p.locator("#dcLinkSummary")).toContainText("0 unresolved");
  const link = p.locator('#dcPaper button[title="A-101 → p. 5"]').first();
  await expect(link).toBeVisible();
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/control.png" });
  await p.click("#dcZoom");
  await p.locator("#dcPaper").evaluate((e) => {
    e.scrollTop = 720;
  });
  await link.scrollIntoViewIfNeeded();
  const top = await p.locator("#dcPaper").evaluate((e) => e.scrollTop);
  expect(top).toBeGreaterThan(0);
  await link.click();
  await expect(page.locator("option:checked")).toContainText("A-101");
  await expect(paper).toBeVisible();
  await expect(p.locator("#dcZoom")).toHaveAttribute("aria-pressed", "false");
  await p.click("#dcReturn");
  await expect(paper).toBeVisible();
  await expect(p.locator("#dcZoom")).toHaveAttribute("aria-pressed", "true");
  expect(Math.abs((await p.locator("#dcPaper").evaluate((e) => e.scrollTop)) - top)).toBeLessThanOrEqual(
    1,
  );
  await p.click("#dcZoom");
  await p.setViewportSize({ width: 375, height: 667 });
  await p.locator("#dcIndex button").last().click();
  await expect(paper).toBeInViewport();
  await expect(page.locator("option:checked")).toContainText("E-102");
  await p.click("#dcBack");
  await expect(p.locator("#dcBuild")).toBeFocused();
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.click("#dcBuild");
  await p.click("#dcRecord");
  await expect(p.locator("#dcFiles a")).toHaveCount(3);
  await p.click("#dcSetup");
  await p.selectOption("#dcKind", "CCD");
  for (const v of ["#01", "01-superseded"]) {
    await p.fill("#dcNumber", v);
    await p.click("#dcBuild");
    await expect(p.locator("#dcStatus")).toContainText("overlap");
  }
  await p.click("#dcCompare");
  await expect(p.locator("#batch")).toBeChecked();
  await p.click("#changesCSV");
  const [csv] = await Promise.all([p.waitForEvent("download"), p.click("#compareDownloads a")]);
  const text = await readFile(await csv.path(), "utf8");
  expect(text).toContain("A-101");
  expect(text).toContain("Duplicate sheet");
});

test("Control · warning cue stays in reach when an unidentified scan replaces a labeled sheet", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 667 });
  await p.keyboard.press("d");
  await p.fill("#dcNumber", "03");
  await p.click("#dcSkip");
  const menus = p.locator("#dcRows select");
  await menus.nth(1).selectOption("skip");
  await menus.nth(4).selectOption("4");
  await p.click("#dcBuild");
  await expect(p.locator("#dcRecord")).toBeEnabled();
  await expect(p.locator("#dcProblems")).toBeInViewport();
  await p.click("#dcProblems");
  await expect(p.locator("#dcWarnings")).toBeInViewport();
  await expect(p.locator("#dcWarnings")).toContainText("unknown sheet ID");
  await expect(p.locator("#dcWarnings")).toBeFocused();
});

test("Control · repeated Escape, platform close and immediate reopen dispose the previous session", async ({
  page: p,
}) => {
  const press = (key) => p.keyboard.press(key);
  await press("d");
  await p.fill("#dcNumber", "03");
  await p.click("#dcSkip");
  for (let i = 0; i < 3; i++) {
    await p.click("#dcBuild");
    await expect(p.locator("#dcPaper canvas")).toBeVisible();
    await press("Escape");
    await expect(p.locator("#dcBuild")).toBeFocused();
  }
  await p.click("#dcRead");
  await p.click("#dcRecognize");
  await press("Escape");
  await expect(p.locator("#dcStatus")).toContainText("Cancelled");
  await expect(p.locator("#dc")).toBeVisible();
  await press("Escape");
  await expect(p.locator("#dcRows tr")).toHaveCount(0);
  await press("d");
  await p.click("#dcRead");
  await p.evaluate(() => {
    document.querySelector("#dc").close();
    document.querySelector("#control").click();
  });
  await expect(p.locator("#dcPlan")).toBeVisible();
  await expect(p.locator("#dcRows tr")).toHaveCount(5);
  await expect(p.locator("#dcOcrRows tr")).toHaveCount(0);
  await p.locator("#dc").evaluate((d) => d.close());
  await expect(p.locator("#dcRows tr")).toHaveCount(0);
  await expect(p.locator("#dcNumber")).toHaveValue("");
  await p.setInputFiles("#moreFiles", "tests/fixtures/base.pdf");
  await expect(p.locator("#tabList button")).toHaveCount(2);
  await ready(p);
  await press("d");
  await p.fill("#dcNumber", "09");
  await p.click("#dcBuild");
  await expect(p.locator("#dcPaper canvas")).toBeVisible();
  await expect(p.locator("#dcSource")).toHaveText("base.pdf");
  await expect(p.locator("#dcIndex button")).toHaveCount(5);
  await expect(p.locator("#dcPage option:checked")).toContainText("Q-401");
  await p.click("#dcRecord");
  await p.click("#dcVersions");
  await expect(p.locator("#dcEntries article")).toHaveCount(1);
  await p.click("#dcClose");
  await p.locator("#tabList button").first().click();
  await p.click("#control");
  await p.click("#dcVersions");
  await expect(p.locator("#dcEntries article")).toHaveCount(0);
});
