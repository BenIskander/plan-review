import { test, expect } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const loc = (p, id) => p.locator("#" + id);
const click = (p, id) => loc(p, id).click();
const row = (p, i) => p.locator('.row[data-i="' + i + '"]');
const ready = (p) => expect(loc(p, "stage")).toHaveAttribute("data-ready", "true");
const mode = async (p, name) => {
  await p.locator('button[data-mode="' + name + '"]').click();
  await ready(p);
  await expect(loc(p, "stage")).toHaveAttribute("data-mode", name);
};
const digest = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
async function inputs() {
  const files = (await readdir("tests/fixtures")).map((f) => "tests/fixtures/" + f);
  return Promise.all(
    [...files, "samples/original.pdf", "samples/addendum.pdf", "samples/register.csv"].map(digest),
  );
}

async function download(p) {
  const [file] = await Promise.all([p.waitForEvent("download"), click(p, "export")]);
  expect(file.suggestedFilename()).toBe("plan-review.csv");
  return (await readFile(await file.path(), "utf8")).replaceAll("\r\n", "\n");
}
async function selectFile(p, id, file) {
  const [picker] = await Promise.all([p.waitForEvent("filechooser"), click(p, id)]);
  await picker.setFiles("tests/fixtures/" + file);
}
async function load(p, incoming = "incoming.pdf", base = "base.pdf", reg = "base.csv", success = true) {
  await click(p, "open");
  await selectFile(p, "newFile", incoming);
  if (base) await selectFile(p, "oldFile", base);
  if (reg) await selectFile(p, "regFile", reg);
  await click(p, "load");
  if (success) {
    await expect(loc(p, "importer")).toBeHidden();
    await ready(p);
  }
}
async function pixels(p) {
  return p
    .locator("#paper canvas")
    .first()
    .evaluate((c) => {
      const { width: w, height: h } = c;
      const a = c.getContext("2d").getImageData(0, 0, w, h).data;
      let red = 0,
        blue = 0,
        gray = 0,
        rx = 0,
        bx = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] - a[i + 2] > 80) {
          red++;
          rx += (i / 4) % w;
        }
        if (a[i + 2] - a[i] > 80) {
          blue++;
          bx += (i / 4) % w;
        }
        if (a[i] === a[i + 1] && a[i] === a[i + 2] && a[i] < 190) gray++;
      }
      return { red, blue, gray, rx: rx / red / w, bx: bx / blue / w, w, h };
    });
}
async function swipe(p) {
  await mode(p, "swipe");
  const stage = await loc(p, "stage").boundingBox();
  for (const f of [0.16, 0.84]) {
    const d = await loc(p, "divider").boundingBox();
    await p.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
    await p.mouse.down();
    await p.mouse.move(stage.x + stage.width * f, d.y + d.height / 2, { steps: 5 });
    await p.mouse.up();
    expect(Number(await loc(p, "divider").getAttribute("aria-valuenow"))).toBeCloseTo(f * 100, 0);
    const fraction = await p
      .locator("#paper canvas.incoming")
      .evaluate((c) => parseFloat(c.style.clipPath.split(" ").at(-1)));
    expect(f < 0.5 ? fraction < 30 : fraction > 70).toBeTruthy();
  }
}

const errors = new WeakMap();
test.beforeEach(async ({ page: p, baseURL }) => {
  const problems = [];
  errors.set(p, problems);
  p.on("pageerror", (e) => problems.push(e.name));
  p.on("console", (m) => {
    if (m.type() === "error" || m.text().includes("fake worker")) problems.push(m.type());
  });
  p.on("request", (r) => {
    if (r.url().startsWith("http") && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      problems.push("unexpected request");
  });
  await p.goto("./", { waitUntil: "domcontentloaded" });
  await ready(p);
  expect(p.workers().some((w) => w.url().endsWith("/vendor/pdf.worker.min.mjs"))).toBe(true);
  expect(p.workers().some((w) => w.url().endsWith("/difference.js"))).toBe(true);
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("Alder Court · exact CSV, both duplicates, scan and all 12 base pages", async ({ page: p }) => {
  const before = await inputs();
  await expect(loc(p, "sheet")).toHaveText("A-101");
  await expect(loc(p, "warning")).toBeHidden();
  await expect(loc(p, "validation")).toHaveText("Register matched");
  await expect(loc(p, "pos")).toHaveText("2 / 5");
  await expect(p.locator(".row strong")).toHaveText(["C-101", "A-101", "E-201", "C-101", "Page 5"]);
  expect(await download(p)).toBe(
    (await readFile("samples/example-review.csv", "utf8")).replaceAll("\r\n", "\n"),
  );
  await click(p, "base");
  const ids = (await readFile("samples/register.csv", "utf8"))
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split(",")[0]);
  await expect(p.locator(".row strong")).toHaveText(ids);
  for (let i = 0; i < 12; i++) {
    await row(p, i).click();
    await ready(p);
    await expect(loc(p, "sheet")).toHaveText(ids[i]);
    await expect(loc(p, "revision")).toHaveText("Rev 0");
    await expect(loc(p, "stage")).toHaveAttribute("data-mode", "original");
  }
  await loc(p, "search").fill("wing");
  await expect(p.locator(".row")).toHaveCount(1);
  await click(p, "incoming");
  for (let i = 0; i < 5; i++) {
    await row(p, i).click();
    await ready(p);
    await expect(loc(p, "pos")).toHaveText(i + 1 + " / 5");
  }
  await expect(loc(p, "findingTitle")).toContainText("Manual review");
  await expect(p.locator("[data-mode=changes]")).toBeDisabled();
  await click(p, "details");
  await loc(p, "pair").selectOption("10");
  await loc(p, "manualId").fill("P-101");
  await p.getByText("Save review").click();
  await mode(p, "swipe");
  const log = await download(p);
  expect(log).toContain("5,,,,,UNREADABLE,No extractable text. Inspect page image.,P-101,,10,");
  expect(await inputs()).toEqual(before);
});

test("A-101 · real pixel differences, registered pan, zoom, swipe and keyboard", async ({
  page: p,
}, info) => {
  const fit = await loc(p, "paper").boundingBox();
  await click(p, "focus");
  await ready(p);
  const stats = await pixels(p);
  expect(stats.red).toBeGreaterThan(500);
  expect(stats.blue).toBeGreaterThan(500);
  expect(stats.gray).toBeGreaterThan(1000);
  expect(stats.rx).toBeLessThan(stats.bx);
  const zoomed = await loc(p, "paper").boundingBox();
  expect(zoomed.width).toBeGreaterThan(fit.width * 2);
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await expect(p.locator(".thumb canvas")).toHaveCount(5);
    await p.screenshot({ path: "docs/a101-comparison.png" });
  }
  for (const key of ["original", "incoming", "swipe", "changes"]) {
    await mode(p, key);
    const b = await loc(p, "paper").boundingBox();
    for (const prop of ["x", "y", "width", "height"]) expect(b[prop]).toBeCloseTo(zoomed[prop], 0);
  }
  await swipe(p);
  const old = await loc(p, "paper").boundingBox();
  await p.mouse.move(680, 350);
  await p.mouse.down();
  await p.mouse.move(753, 417, { steps: 4 });
  await p.mouse.up();
  await ready(p);
  const moved = await loc(p, "paper").boundingBox();
  expect(moved.x - old.x).toBeCloseTo(73, 0);
  await p.mouse.wheel(0, -160);
  await expect.poll(async () => (await loc(p, "paper").boundingBox()).width).toBeGreaterThan(moved.width);
  await ready(p);
  const after = await loc(p, "paper").boundingBox();
  expect((753 - after.x) / after.width).toBeCloseTo((753 - moved.x) / moved.width, 3);
  await p.keyboard.press("f");
  await ready(p);
  await p.keyboard.press("w");
  await ready(p);
  expect((await loc(p, "paper").boundingBox()).width).toBeGreaterThan(fit.width);
  await p.keyboard.press("t");
  await ready(p);
  await expect(loc(p, "size")).toHaveText("30 × 42 in");
  await p.keyboard.press("ArrowRight");
  await ready(p);
  await expect(loc(p, "sheet")).toHaveText("E-201");
  await expect(loc(p, "divider")).toBeHidden();
  await click(p, "full");
  await expect.poll(() => p.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await click(p, "full");
  await expect.poll(() => p.evaluate(() => !!document.fullscreenElement)).toBe(false);
});

test("Local imports offline · reorder, split label, rotation, hold, missing, crop and edits", async ({
  page: p,
  context,
}) => {
  const before = await inputs();
  const unexpected = [];
  await context.route("**/*", async (r) => {
    if (/^https?:/.test(r.request().url())) unexpected.push(r.request().method());
    await r.abort();
  });
  await context.setOffline(true);
  await load(p);
  await expect(loc(p, "kind")).toHaveText("Local");
  await expect(loc(p, "sheet")).toHaveText("ME-009");
  await expect(loc(p, "caption")).toHaveText("Lab, section");
  await expect(loc(p, "warning")).toBeHidden();
  await expect(loc(p, "focus")).toHaveText("Zoom to area");
  await expect(loc(p, "pos")).toHaveText("1 / 8");
  await expect(p.locator("body")).not.toContainText("Alder Court");
  const plain = await download(p);
  const lines = plain.trim().split("\n");
  expect(lines).toHaveLength(9);
  expect(lines[1]).toContain("ME-009,2,3,1,CANDIDATE_REVISION");
  expect(lines[2]).toContain("X-501,1,2,0,CANDIDATE_REVISION");
  expect(lines[3]).toContain("3,,,,,AMBIGUOUS");
  expect(lines[4]).toContain("DUPLICATE");
  expect(lines[5]).toContain("DUPLICATE");
  expect(lines[6]).toContain("STALE");
  expect(lines[8]).toContain("AMBIGUOUS");
  await mode(p, "changes");
  const v = await pixels(p);
  expect(v.rx).toBeCloseTo(220 / 720, 2);
  expect(v.bx).toBeCloseTo(340 / 720, 2);
  await swipe(p);
  await mode(p, "changes");
  await row(p, 1).click();
  await ready(p);
  const rotated = await pixels(p);
  expect(rotated.h).toBeGreaterThan(rotated.w);
  expect(rotated.red).toBeGreaterThan(500);
  await row(p, 6).click();
  await ready(p);
  await expect(loc(p, "warning")).toContainText("Geometry differs");
  await expect(p.locator("[data-mode=changes]")).toBeDisabled();
  await row(p, 2).click();
  await ready(p);
  await click(p, "details");
  await loc(p, "pair").selectOption("1");
  await loc(p, "manualId").fill("Q-401");
  await loc(p, "manualRev").fill("+4");
  await loc(p, "note").fill('  =value, "check"\nline 2');
  await loc(p, "action").selectOption("Hold");
  await p.getByText("Save review").click();
  await mode(p, "changes");
  const one = await pixels(p);
  const edited = await download(p);
  expect(edited).toContain("3,,,,,AMBIGUOUS");
  expect(edited).toContain('Q-401,\'+4,1,Hold,"\'  =value, ""check""\nline 2"');
  await click(p, "review");
  await loc(p, "pair").selectOption("3");
  await p.getByText("Save review").click();
  await mode(p, "changes");
  const two = await pixels(p);
  expect(two.rx).toBeGreaterThan(one.rx + 0.04);
  expect(await download(p)).toContain("Q-401,'+4,3,Hold");
  await click(p, "focus");
  await p.mouse.move(500, 210);
  await p.mouse.down();
  await p.mouse.move(970, 590, { steps: 4 });
  await p.mouse.up();
  await ready(p);
  expect(await loc(p, "zoom").innerText()).not.toBe("100%");
  await load(p, "base.pdf", null, null);
  await expect(loc(p, "base")).toBeDisabled();
  await expect(loc(p, "pos")).toHaveText("1 / 5");
  await expect(p.locator("[data-mode=swipe]")).toBeDisabled();
  expect(await download(p)).not.toContain("manual_sheet_id");
  expect(unexpected).toEqual([]);
  expect(await inputs()).toEqual(before);
});

test("Failed imports retain the good set and incomplete registers warn", async ({ page: p }) => {
  const before = await download(p);
  for (const [file, reason] of [
    ["broken.pdf", "Could not read"],
    ["locked.pdf", "password-protected"],
  ]) {
    await load(p, file, null, null, false);
    await expect(loc(p, "importMessage")).toContainText(reason);
    await p.getByText("Cancel", { exact: true }).click();
    expect(await download(p)).toBe(before);
    await expect(loc(p, "sheet")).toHaveText("A-101");
  }
  await load(p, "incoming.pdf", "base.pdf", "bad.csv", false);
  await expect(loc(p, "importMessage")).toContainText("duplicate");
  await p.getByText("Cancel", { exact: true }).click();
  await load(p, "incoming.pdf", "base.pdf", "short.csv");
  await expect(loc(p, "warning")).toContainText("incomplete");
  expect(await download(p)).toContain("base_validation");
  await click(p, "example");
  await expect(loc(p, "kind")).toHaveText("Demo");
  await ready(p);
  expect(await download(p)).toBe(before);
});

test("Narrow screens · index, search, rotation and complete toolbar", async ({ page: p }) => {
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 810 });
    await expect(loc(p, "index")).toBeHidden();
    await expect.poll(() => p.evaluate(() => document.body.scrollWidth)).toBe(width);
    await click(p, "drawer");
    await expect(loc(p, "index")).toBeVisible();
    await loc(p, "search").fill("A101");
    await expect(p.locator(".row")).toHaveCount(1);
    await row(p, 1).click();
    await expect(loc(p, "index")).toBeHidden();
    await ready(p);
    await click(p, "focus");
    await ready(p);
    await click(p, "rotate");
    await ready(p);
    const b = await loc(p, "paper").boundingBox();
    expect(b.height).toBeGreaterThan(b.width);
    await click(p, "fit");
    await ready(p);
  }
});

test("Label parsing and register checks reject misleading evidence", async ({ page: p }) => {
  const result = await p.evaluate(async () => {
    const { lines } = await import("./pdf.js"),
      { parsePage, compare, readRegister, exportCSV } = await import("./review.js");
    const run = (str, x, y, width, hasEOL = false) => ({
      str,
      width,
      transform: [10, 0, 0, 10, x, y],
      hasEOL,
    });
    const parsed = parsePage(
      lines([
        run("SHE", 1, 12, 17),
        run("ET ID", 18, 12, 20),
        run("A-1", 41, 12, 13),
        run("01", 54, 12, 9, true),
        run("REVISION", 1, 2, 42),
        run("02", 46, 2, 10),
      ]),
    );
    const bad = [
      "See A-101",
      "SHEET ID A-101 extra",
      "SHEET ID A-101\nREVISION 2\nREVISION 3",
      "SHEET ID A-101\nSHEET ID B-201\nREVISION 1",
    ].map((s) => parsePage(s.split("\n")).status);
    const reg = readRegister('\uFEFFsheet_id,title,revision\r\nA-101,"A ""title"", room",2');
    const result = compare([parsed], [parsed], reg);
    const dup = compare([parsed, parsed], [parsed], reg);
    const partial = compare([parsed], [parsed], readRegister("sheet_id,title,revision\nB-999,Other,2"));
    const csv = exportCSV(
      result.list,
      new Map([[0, { id: "@test", rev: "-5", pair: "1", note: "\t=2", action: "Hold" }]]),
    );
    return {
      parsed,
      bad,
      stale: result.list[0].status,
      dup: dup.list[0].base,
      issues: partial.issues.length,
      csv,
    };
  });
  expect(result.parsed).toMatchObject({ id: "A-101", rev: "2", status: "" });
  expect(result.bad).toEqual(Array(4).fill("AMBIGUOUS"));
  expect(result.stale).toBe("STALE");
  expect(result.dup).toBeNull();
  expect(result.issues).toBe(2);
  expect(result.csv).toContain("'@test,'-5,1,Hold,'\t=2");
});
