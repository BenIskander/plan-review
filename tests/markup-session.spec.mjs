import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const ready = async (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const paper = (p) => p.locator("#markHost svg[data-paper]");
const marks = (p) => p.locator("#markHost svg[data-paper] [data-id]");
const opened = (p) => expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
const go = async (p) => {
  await p.goto("./");
  await ready(p);
};
async function draw(p, kind, x = 0.35, y = 0.3, r = 0.55, b = 0.5) {
  await p.click('[data-tool="' + kind + '"]');
  const v = await paper(p).boundingBox();
  await p.mouse.move(v.x + v.width * x, v.y + v.height * y);
  await p.mouse.down();
  await p.mouse.move(v.x + v.width * r, v.y + v.height * b, { steps: 6 });
  await p.mouse.up();
}
async function open(p) {
  await p.keyboard.press("m");
  await opened(p);
}
async function save(p) {
  await p.click("#projects");
  await p.fill("#projectName", "Revision markup test");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
}
async function reopen(p) {
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await ready(p);
}
async function exported(p, mode) {
  await p.selectOption("#mFormat", mode);
  await p.click("#mExport");
  const a = p.locator("#mLink");
  await expect(a).toBeVisible({ timeout: 20000 });
  const [file] = await Promise.all([p.waitForEvent("download"), a.click()]);
  const name = file.suggestedFilename();
  expect(name.endsWith(mode === "flat" ? "-flattened.pdf" : "-editable.pdf")).toBe(true);
  return { name, buffer: await readFile(await file.path()), mimeType: "application/pdf" };
}
async function load(p, file) {
  await p.click("#open");
  await p.setInputFiles("#newFile", file);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
}
const failures = new WeakMap();
test.beforeEach(({ page, baseURL }) => {
  const issues = [];
  failures.set(page, issues);
  page.on("pageerror", (e) => issues.push(e.name));
  page.on("request", (r) => {
    if (r.url().startsWith("http") && (r.method() !== "GET" || !r.url().startsWith(baseURL)))
      issues.push("External request");
  });
});
test.afterEach(({ page }) => expect(failures.get(page)).toEqual([]));

test("Markup session · rotate, zoom, save, recover, reuse custom tool and separate source sheets", async ({
  page: p,
}, info) => {
  await go(p);
  await open(p);
  await expect(p.locator("#markSheet")).toHaveValue("2");
  await draw(p, "cloudCallout", 0.445, 0.23, 0.545, 0.465);
  await expect(marks(p)).toHaveCount(1);
  await p.fill("#mText", "Verify wall at 102");
  await p.locator("#mText").blur();
  await expect(marks(p)).toContainText("Verify");
  p.once("dialog", (d) => d.accept("RFI cloud"));
  await p.click("#mStore");
  await expect(p.locator("#mLibrary option:checked")).toHaveText("RFI cloud");
  await p.locator("#markHost").focus();
  await p.keyboard.press("Control+d");
  await expect(marks(p)).toHaveCount(2);
  await p.keyboard.press("Control+z");
  await expect(marks(p)).toHaveCount(1);
  await p.keyboard.press("Control+Shift+z");
  await expect(marks(p)).toHaveCount(2);
  await p.selectOption("#mList", { index: 2 });
  await p.locator("#markHost").focus();
  await p.keyboard.press("Delete");
  await expect(marks(p)).toHaveCount(1);
  await p.click("#mFit");
  await p.click("#mIn");
  const svg = await marks(p)
    .first()
    .evaluate((n) => n.outerHTML);
  for (let i = 0; i < 4; i++) {
    await p.click("#mTurn");
    await opened(p);
    expect(
      await marks(p)
        .first()
        .evaluate((n) => n.outerHTML),
    ).toBe(svg);
  }
  await p.setViewportSize({ width: 1190, height: 845 });
  await opened(p);
  expect(
    await marks(p)
      .first()
      .evaluate((n) => n.outerHTML),
  ).toBe(svg);
  await p.setViewportSize({ width: 1440, height: 900 });
  await opened(p);
  await draw(p, "arrow", 0.385, 0.24, 0.465, 0.305);
  await p.click('[data-tool="select"]');
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(1, 1);
    await p.screenshot({ path: "docs/markups.png" });
  }
  await p.click("#mDone");
  await expect(p.locator("#stage")).toHaveAttribute("data-mode", "incoming");
  await ready(p);
  const overlay = p.locator("#paper .userMarks [data-id]");
  await expect(overlay).toHaveCount(2);
  const before = await overlay.first().boundingBox();
  await p.click("#rotate");
  await ready(p);
  const after = await overlay.first().boundingBox();
  expect(after.height / after.width).toBeCloseTo(before.width / before.height, 2);
  await p.click('[data-mode="original"]');
  await ready(p);
  await expect(overlay).toHaveCount(0);
  await open(p);
  await expect(p.locator("#markSheet")).toHaveValue("5");
  await expect(marks(p)).toHaveCount(0);
  await draw(p, "dimension");
  await expect(marks(p)).toContainText("pt (paper)");
  await p.click("#mDone");
  await p.click('[data-mode="incoming"]');
  await ready(p);
  await save(p);
  await reopen(p);
  await p.click('[data-mode="incoming"]');
  await ready(p);
  await open(p);
  await expect(marks(p)).toHaveCount(2);
  expect(
    await marks(p)
      .first()
      .evaluate((n) => n.outerHTML),
  ).toBe(svg);
  await p.selectOption("#markSheet", "3");
  await opened(p);
  await expect(marks(p)).toHaveCount(0);
  await p.selectOption("#mLibrary", { label: "RFI cloud" });
  await p.click("#mUse");
  await paper(p).click({ position: { x: 250, y: 200 } });
  await expect(marks(p)).toHaveCount(1);
  await expect(marks(p)).toContainText("Verify");
  await p.click("#mDone");
  await reopen(p);
  await open(p);
  await p.selectOption("#markSheet", "3");
  await opened(p);
  await expect(marks(p)).toHaveCount(1);
  await expect(marks(p)).toContainText("Verify");
  await p.selectOption("#mList", { index: 1 });
  await p.fill("#mText", "Revise while focused");
  await expect(marks(p)).toContainText("Revise");
  await expect(p.locator("#mText")).toBeFocused();
  await reopen(p);
  await open(p);
  await p.selectOption("#markSheet", "3");
  await opened(p);
  await expect(marks(p)).toContainText("Revise");
});

test("Markup outputs · edit stamps after reimport with rotated crop and preserve source", async ({
  page: p,
}) => {
  await go(p);
  const source = "tests/fixtures/offset.pdf";
  const before = await readFile(source);
  await load(p, source);
  await open(p);
  await draw(p, "stamp");
  await p.fill("#mText", "ADDENDUM 02");
  await p.locator("#mText").blur();
  const initial = await marks(p)
    .first()
    .evaluate((n) => n.outerHTML);
  const editable = await exported(p, "editable");
  await p.click("#mRotate");
  await expect(p.locator("#mLink")).toBeHidden();
  await p.click("#mUndo");
  expect(
    await marks(p)
      .first()
      .evaluate((n) => n.outerHTML),
  ).toBe(initial);
  const flat = await exported(p, "flat");
  await p.click("#mDone");
  await save(p);
  await reopen(p);
  await open(p);
  expect(
    await marks(p)
      .first()
      .evaluate((n) => n.outerHTML),
  ).toBe(initial);
  await p.click("#mDone");
  await load(p, editable);
  await open(p);
  await expect(marks(p)).toHaveCount(1);
  expect(
    await marks(p)
      .first()
      .evaluate((n) => n.outerHTML),
  ).toBe(initial);
  await p.selectOption("#mList", { index: 1 });
  await p.fill("#mText", "REVIEWED");
  await p.locator("#mText").blur();
  await expect(marks(p)).toContainText("REVIEWED");
  await p.click("#mDone");
  await save(p);
  await load(p, flat);
  await open(p);
  await expect(marks(p)).toHaveCount(0);
  expect((await readFile(source)).equals(before)).toBe(true);
});

test("Markup touch · small viewport, sticky note, rotate, nudge, clear and undo", async ({
  browser,
  baseURL,
}) => {
  const p = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await go(p);
    await p.tap("#drawer");
    await p.tap("#markup");
    await opened(p);
    await p.tap('[data-tool="note"]');
    await p.fill("#mText", "Coordination");
    await p.tap("#mProps");
    await expect(p.locator("#markInspector")).toBeHidden();
    await expect(p.locator("#mMessage")).toContainText("Drag on the drawing");
    await paper(p).tap();
    await expect(marks(p)).toHaveCount(1);
    await expect(marks(p)).toContainText("Coordination");
    await p.tap("#mTurn");
    await opened(p);
    const a = await marks(p).first().boundingBox();
    await p.locator("#markHost").focus();
    await p.keyboard.press("Shift+ArrowRight");
    const b = await marks(p).first().boundingBox();
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBeCloseTo(a.y, 2);
    await p.keyboard.press("Delete");
    await expect(marks(p)).toHaveCount(0);
    await p.tap("#mUndo");
    await expect(marks(p)).toHaveCount(1);
    for (const [width, height] of [
      [320, 568],
      [810, 390],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      await opened(p);
      expect(await p.locator("#markDialog").evaluate((n) => n.scrollWidth <= n.clientWidth)).toBeTruthy();
    }
  } finally {
    await p.close();
  }
});

test("Markup privacy · page extraction must never resurrect a deleted private stamp", async ({
  page: p,
}) => {
  await go(p);
  await load(p, "tests/fixtures/offset.pdf");
  await open(p);
  await draw(p, "text");
  await p.fill("#mText", "INTERNAL PRIVATE NOTE");
  await p.locator("#mText").blur();
  const annotated = await exported(p, "editable");
  await p.click("#mDone");
  await save(p);
  await load(p, annotated);
  await open(p);
  await expect(marks(p)).toHaveCount(1);
  await p.click("#mAll");
  await p.click("#mDelete");
  await expect(marks(p)).toHaveCount(0);
  await p.click("#mDone");
  await p.click("#pagesTool");
  await expect(p.locator("#sourceWarning")).toBeVisible();
  await p.click("#extract");
  const [file] = await Promise.all([p.waitForEvent("download"), p.locator("#downloads a").click()]);
  const check = execFileSync(
    "python",
    [
      "-B",
      "-c",
      `
from pypdf import PdfReader
from pypdf.generic import IndirectObject,StreamObject
import sys
doc=PdfReader(sys.argv[1])
assert len(doc.pages)==1
assert not doc.pages[0].get('/Annots')
for n in range(1,int(doc.trailer['/Size'])):
 obj=doc.get_object(IndirectObject(n,0,doc))
 if isinstance(obj,StreamObject):
  assert b'INTERNAL PRIVATE NOTE' not in obj.get_data()
 if hasattr(obj,'get'):
  assert obj.get('/Subtype')!='/Stamp' and obj.get('/Type')!='/PlanReviewMark1'
print('ok')
`,
      await file.path(),
    ],
    { encoding: "utf8" },
  );
  expect(check.trim()).toBe("ok");
});

test("Markup bounds · oversized group rotation leaves the selection and file unchanged", async ({
  page: p,
}) => {
  await go(p);
  await open(p);
  await draw(p, "rectangle", 0.01, 0.02, 0.05, 0.09);
  await draw(p, "rectangle", 0.9, 0.02, 0.95, 0.09);
  await p.click("#mAll");
  await p.click("#mGroup");
  await exported(p, "editable");
  const prior = await marks(p).evaluateAll((nodes) => nodes.map((n) => n.outerHTML));
  await p.click("#mRotate");
  await expect(p.locator("#mMessage")).toContainText("Resize");
  await expect(p.locator("#mLink")).toBeVisible();
  expect(await marks(p).evaluateAll((nodes) => nodes.map((n) => n.outerHTML))).toEqual(prior);
});

test("Markup geometry · Shift constrains the ellipse to a circle under rotation", async ({ page: p }) => {
  await go(p);
  await open(p);
  for (let i = 0; i < 4; i++) {
    await p.keyboard.down("Shift");
    await draw(p, "ellipse", 0.2, 0.3, 0.7, 0.45);
    await p.keyboard.up("Shift");
    const radii = await marks(p)
      .last()
      .locator("ellipse")
      .evaluate((circle) => [circle.rx.baseVal.value, circle.ry.baseVal.value]);
    expect(radii[0]).toBeGreaterThan(0);
    expect(radii[0]).toBeCloseTo(radii[1], 4);
    await p.click("#mTurn");
    await opened(p);
  }
  await expect(marks(p)).toHaveCount(4);
});

test("Markup bounds · rotated copies and keyboard nudges respect the sheet edge", async ({ page: p }) => {
  await go(p);
  await open(p);
  await draw(p, "rectangle", 0.91, 0.3, 0.94, 0.7);
  await p.click("#mRotate");
  const page = await paper(p).boundingBox();
  const gap = async () => {
    const r = await marks(p).last().locator("rect").boundingBox();
    return page.x + page.width - r.x - r.width;
  };
  expect(Math.abs(await gap())).toBeLessThan(0.01);
  await p.click("#mDuplicate");
  await expect(marks(p)).toHaveCount(2);
  expect(await gap()).toBeGreaterThan(1);
  await p.locator("#markHost").focus();
  for (let i = 0; i < 4; i++) await p.keyboard.press("Shift+ArrowRight");
  expect(await gap()).toBeGreaterThanOrEqual(-0.01);
  await expect(p.locator("#mMessage")).toContainText("clip");
});
