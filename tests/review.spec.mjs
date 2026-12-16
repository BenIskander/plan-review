import { test, expect } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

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
    await loc(p, "importer").getByRole("button", { name: "Cancel", exact: true }).click();
    expect(await download(p)).toBe(before);
    await expect(loc(p, "sheet")).toHaveText("A-101");
  }
  await load(p, "incoming.pdf", "base.pdf", "bad.csv", false);
  await expect(loc(p, "importMessage")).toContainText("duplicate");
  await loc(p, "importer").getByRole("button", { name: "Cancel", exact: true }).click();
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

test("Automatic alignment · human verification, undo, report and refusal on an image", async ({
  page: p,
}, info) => {
  const original = await download(p);
  await click(p, "align");
  await panels(p);
  const propose = async () => {
    await click(p, "autoAlign");
    await expect(loc(p, "alignPrompt")).toContainText("Verify all three");
    await expect(p.locator(".landmark")).toHaveCount(6);
    await expect(loc(p, "alignApply")).toBeEnabled();
    await expect(loc(p, "alignError")).toHaveText("0.000 pt");
  };
  await propose();
  await click(p, "alignUndo");
  await expect(loc(p, "alignApply")).toBeDisabled();
  await propose();
  await p.keyboard.press("Escape");
  expect(await download(p)).toEqual(original);
  await click(p, "align");
  await panels(p);
  await propose();
  await click(p, "alignApply");
  await ready(p);
  expect(await download(p)).toContain("check_error_pt");
  await click(p, "compare");
  await expect(loc(p, "compareMessage")).toContainText("Point 3 error 0.000 pt");
  await expect(p.locator("#regions button").first()).toBeVisible();
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: "docs/comparison.png" });
  }
  await click(p, "compareClose");
  await row(p, 4).click();
  await ready(p);
  await click(p, "review");
  await loc(p, "pair").selectOption("10");
  await p.getByText("Save review").click();
  await ready(p);
  await click(p, "align");
  await panels(p);
  await click(p, "autoAlign");
  await expect(loc(p, "alignPrompt")).toContainText("No reliable match");
  await expect(loc(p, "alignApply")).toBeDisabled();
});

test("Automatic alignment · rotated crop, measured scale, and gated comparison", async ({ page: p }) => {
  await load(p, "offset.pdf", "reference.pdf", null);
  await click(p, "review");
  await loc(p, "pair").selectOption("1");
  await p.getByText("Save review").click();
  await ready(p);
  await click(p, "compare");
  await expect(loc(p, "compareMessage")).toContainText("Different page geometry");
  await expect(loc(p, "changesCSV")).toBeDisabled();
  await click(p, "compareAlign");
  await panels(p);
  await click(p, "autoAlign");
  await expect(loc(p, "alignPrompt")).toContainText("Verify all three");
  await expect(loc(p, "alignScale")).toHaveText("121.268%");
  await expect(loc(p, "alignAngle")).toHaveText("-14.036°");
  await expect(loc(p, "alignError")).toHaveText("0.000 pt");
  await click(p, "alignApply");
  await ready(p);
  await click(p, "compare");
  await expect(loc(p, "compareMessage")).toContainText("Point 3 error 0.000 pt");
  await expect(loc(p, "resultsHeading")).toHaveText(/\b[1-9]\d* added \/ [1-9]\d* removed pixels/);
  await click(p, "changesCSV");
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("#compareDownloads a").click(),
  ]);
  const report = await readFile(await file.path(), "utf8");
  expect(report).toContain("Point 3 error 0.000 pt");
  expect(report).toContain("Manual pair");
});

const panels = async (p) => {
  await expect(loc(p, "alignDialog")).toBeVisible();
  await expect(p.locator(".pickSurface[data-ready=true]")).toHaveCount(2);
};
async function pick(p, side, x, y, w = 1, h = 1) {
  const box = await p.locator(".pickPaper").nth(side).boundingBox();
  await p.mouse.click(box.x + (box.width * x) / w, box.y + (box.height * y) / h);
}
async function samePoint(p, x, y) {
  for (const side of [0, 1]) await pick(p, side, x, y);
}

test("Alignment math · two independent references, held-out check, bounds and degeneracy", async ({
  page: p,
}) => {
  const out = await p.evaluate(async () => {
    const { assess, apply, corners, frameFor, solve } = await import("./geometry.js");
    const a = { width: 720, height: 480 },
      b = { width: 840, height: 660 };
    const pts = [
      [
        { x: 100, y: 100 },
        { x: 180, y: 145 },
      ],
      [
        { x: 600, y: 100 },
        { x: 580, y: 245 },
      ],
      [
        { x: 100, y: 380 },
        { x: 124, y: 369 },
      ],
    ];
    const trial = (pt, tolerance = 2) => assess(pt, [a, b], tolerance);
    const value = trial(pts),
      m = value.fit.transform;
    const check = (x, y, t) => trial([pts[0], pts[1], [{ x, y }, pts[2][1]]], t);
    const wrong = check(103, 384, 4);
    const frames = [0, 90, 180, 270].map((deg) => {
      const f = frameFor(a, b, m, deg);
      const cornersInFrame = [...corners(a, f.original), ...corners(b, f.incoming)].every(
        (p) => p.x >= -1e-8 && p.y >= -1e-8 && p.x <= f.w + 1e-8 && p.y <= f.h + 1e-8,
      );
      const residual = Math.max(
        ...pts.map(([one, two]) => {
          const u = apply(f.original, one),
            v = apply(f.incoming, two);
          return Math.hypot(u.x - v.x, u.y - v.y);
        }),
      );
      return { cornersInFrame, residual };
    });
    let throws = false;
    try {
      solve(pts[0], pts[0]);
    } catch {
      throws = true;
    }
    const invalid = [
      [pts[0], pts[0], pts[2]],
      [pts[0], pts[1], [null, pts[2][1]]],
      [pts[0], pts[1], [{ x: 120, y: 102 }, pts[2][1]]],
      [pts[0], pts[1], [pts[2][0], { x: 340, y: 185 }]],
      [pts[0], [pts[1][0], { x: 181, y: 145 }], pts[2]],
    ].map((landmarks) => trial(landmarks).valid);
    invalid.push(
      ...[0, NaN, Infinity, 12.1].map((t) => trial(pts, t).valid),
      check(-1, 240, 2).valid,
      check(101, NaN, 2).valid,
    );
    const shift = solve(
      [
        { x: 10, y: 4 },
        { x: 0, y: 0 },
      ],
      [
        { x: 12, y: 5 },
        { x: 2, y: 1 },
      ],
    );
    return {
      value,
      wrong,
      frames,
      throws,
      invalid,
      shift,
      boundary: check(103, 384, 5).valid,
      below: check(103, 384, 4.999).valid,
      unit: check(101, 380, 1).valid,
    };
  });
  expect(out.value.valid).toBe(true);
  expect(out.value.fit.error).toBeLessThan(1e-9);
  expect(out.wrong.fit.transform).toEqual(out.value.fit.transform);
  expect(out.wrong.valid).toBe(false);
  expect(out.wrong.fit.error).toBeCloseTo(5, 9);
  expect(out.boundary).toBe(true);
  expect(out.below).toBe(false);
  expect(out.unit).toBe(true);
  expect(out.shift).toEqual({ a: 1, b: 0, x: 10, y: 4 });
  expect(out.throws).toBe(true);
  expect(out.invalid.every((v) => !v)).toBe(true);
  for (const f of out.frames) {
    expect(f.cornersInFrame).toBe(true);
    expect(f.residual).toBeLessThan(1e-9);
  }
});

test("Alignment · cropped, rotated, resized print reveals the moved wall offline", async ({
  page: p,
  context,
}) => {
  const hashes = await inputs(),
    requests = [];
  await context.route("**/*", (r) => {
    requests.push(r.request().method());
    return r.abort();
  });
  await context.setOffline(true);
  await load(p, "offset.pdf", "reference.pdf", null);
  await expect(loc(p, "align")).toBeDisabled();
  await click(p, "review");
  await loc(p, "pair").selectOption("1");
  await p.getByText("Save review").click();
  await ready(p);
  await expect(loc(p, "warning")).toContainText("Geometry differs");
  await expect(p.locator("button[data-mode=changes]")).toBeDisabled();
  await click(p, "align");
  await panels(p);
  for (const [x, y, u, v] of [
    [100, 100, 180, 145],
    [600, 100, 580, 245],
    [100, 380, 124, 369],
  ]) {
    await pick(p, 0, x, y, 720, 480);
    await pick(p, 1, u, v, 840, 660);
  }
  await expect(loc(p, "alignApply")).toBeEnabled();
  expect(
    Math.abs(parseFloat(await loc(p, "alignScale").innerText()) - 100 / Math.sqrt(0.68)),
  ).toBeLessThan(0.35);
  expect(Math.abs(parseFloat(await loc(p, "alignAngle").innerText()) + 14.036)).toBeLessThan(0.2);
  await click(p, "alignApply");
  await ready(p);
  await expect(loc(p, "stage")).toHaveAttribute("data-mode", "changes");
  await expect(loc(p, "warning")).not.toContainText("Geometry differs");
  await expect(loc(p, "warning")).toContainText("Verify matches");
  await expect(loc(p, "legend")).toContainText("No overlap");
  // Predict the two walls from the PDF print matrix, independently of the application.
  const ink = await p.locator("#paper canvas").evaluate((c) => {
    const ctx = c.getContext("2d");
    const sample = (x, y) => [
      ...ctx.getImageData(((0.68 * x + 105) / 804) * c.width, ((0.68 * y + 180) / 696) * c.height, 1, 1)
        .data,
    ];
    const margin = ctx.getImageData(0, 0, 80, 80).data;
    let hatch = 0;
    for (let i = 0; i < margin.length; i += 4) if (margin[i] < 210 && margin[i + 2] > margin[i]) hatch++;
    return { old: sample(220, 240), next: sample(340, 240), blank: sample(280, 240), hatch };
  });
  expect(ink.old[0] - ink.old[2]).toBeGreaterThan(100);
  expect(ink.next[2] - ink.next[0]).toBeGreaterThan(100);
  expect(ink.blank.slice(0, 3)).toEqual([255, 255, 255]);
  expect(ink.hatch).toBeGreaterThan(50);
  const fit = await loc(p, "paper").boundingBox();
  for (const key of ["original", "incoming"]) {
    await mode(p, key);
    expect(await loc(p, "paper").boundingBox()).toEqual(fit);
  }
  await swipe(p);
  await mode(p, "changes");
  await click(p, "rotate");
  await ready(p);
  const rotated = await loc(p, "paper").boundingBox();
  expect(rotated.width / rotated.height).toBeCloseTo(fit.height / fit.width, 3);
  expect((await pixels(p)).blue).toBeGreaterThan(1000);
  const corner = await p.locator("#paper canvas").evaluate((c) => {
    const a = c.getContext("2d").getImageData(0, 0, 80, 80).data;
    let hatch = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] < 210 && a[i + 2] > a[i]) hatch++;
    return hatch;
  });
  expect(corner).toBeGreaterThan(50);
  const csv = (await download(p)).trim().split("\n");
  const row = Object.fromEntries(csv[0].split(",").map((key, i) => [key, csv[1].split(",")[i]]));
  expect(row.alignment_original_page).toBe("1");
  expect(+row.alignment_scale).toBeCloseTo(1 / Math.sqrt(0.68), 2);
  expect(+row.check_error_pt).toBeLessThanOrEqual(2);
  expect(row.check_3_pt).toContain(" / ");
  expect(+row.rotation_clockwise_deg).toBeLessThan(-13);
  await click(p, "align");
  await panels(p);
  await click(p, "alignRemove");
  await ready(p);
  await expect(loc(p, "warning")).toContainText("Geometry differs");
  await expect(p.locator("button[data-mode=changes]")).toBeDisabled();
  expect(await download(p)).not.toContain("check_error_pt");
  expect(await inputs()).toEqual(hashes);
  expect(requests).toEqual([]);
});

test("Alignment · reject bad landmarks, refine and export only a verified pair", async ({
  page: p,
}, info) => {
  const before = await download(p);
  await p.keyboard.press("a");
  await panels(p);
  await expect(loc(p, "alignApply")).toBeDisabled();
  // Grid A1, A5 and D1 in the fictional A-101 plan.
  await samePoint(p, 320 / 3024, 510 / 2160);
  await samePoint(p, 330 / 3024, 510 / 2160);
  await expect(loc(p, "alignResult")).toContainText("farther apart");
  await p.locator("[data-step='1']").click();
  await samePoint(p, 1940 / 3024, 510 / 2160);
  await p.locator("[data-step='2']").click();
  await samePoint(p, 0.42, 510 / 2160);
  await expect(loc(p, "alignResult")).toContainText("away from the line");
  await expect(loc(p, "alignApply")).toBeDisabled();
  await pick(p, 0, 320 / 3024, 1446 / 2160);
  await pick(p, 1, 0.25, 0.7);
  await expect(loc(p, "alignResult")).toContainText("Outside tolerance");
  await expect(p.locator(".predicted")).toHaveCount(1);
  await expect(loc(p, "alignApply")).toBeDisabled();
  await click(p, "alignUndo");
  await expect(p.locator(".landmark")).toHaveCount(6);
  await expect(loc(p, "alignResult")).toContainText("away from the line");
  await pick(p, 1, 320 / 3024, 1446 / 2160);
  await expect(loc(p, "alignApply")).toBeEnabled();
  await expect(loc(p, "alignError")).toHaveText("0.000 pt");
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: "docs/alignment.png" });
  }
  await p.keyboard.press("Shift+ArrowRight");
  await p.keyboard.press("ArrowDown");
  await expect(loc(p, "alignError")).toHaveText("1.005 pt");
  await expect(loc(p, "alignScale")).toHaveText("100.000%");
  await expect(loc(p, "alignAngle")).toHaveText("0.000°");
  for (const t of ["0.1", "0", "13", ""]) {
    await loc(p, "tolerance").fill(t);
    await expect(loc(p, "alignApply")).toBeDisabled();
  }
  await loc(p, "tolerance").fill("1.1");
  await click(p, "alignApply");
  await ready(p);
  await expect(loc(p, "align")).toHaveText("Aligned");
  await click(p, "focus");
  await ready(p);
  const stats = await pixels(p);
  expect(stats.rx).toBeLessThan(stats.bx);
  const csv = await download(p);
  expect(csv).toContain("check_error_pt,tolerance_pt");
  const [page, scale, rotation, error, tolerance] = csv
    .split("\n")[2]
    .split(",")
    .slice(7, 12)
    .map(Number);
  expect(page).toBe(5);
  expect(scale).toBeCloseTo(1, 5);
  expect(rotation).toBeCloseTo(0, 4);
  expect(error).toBeCloseTo(Math.hypot(1, 0.1), 4);
  expect(tolerance).toBe(1.1);
  expect(
    csv
      .trim()
      .split("\n")
      .filter((line) => line.includes(" / ")),
  ).toHaveLength(1);
  await click(p, "align");
  await panels(p);
  await expect(loc(p, "tolerance")).toHaveValue("1.1");
  await click(p, "alignRestart");
  await expect(p.locator(".landmark")).toHaveCount(0);
  await click(p, "alignUndo");
  await expect(p.locator(".landmark")).toHaveCount(6);
  await click(p, "alignRestart");
  await p.keyboard.press("Escape");
  expect(await download(p)).toEqual(csv);
  await row(p, 2).click();
  await ready(p);
  await expect(loc(p, "align")).toBeDisabled();
  await click(p, "base");
  await ready(p);
  await expect(loc(p, "align")).toBeDisabled();
  await click(p, "incoming");
  await row(p, 1).click();
  await ready(p);
  await expect(loc(p, "align")).toHaveText("Aligned");
  await click(p, "review");
  await loc(p, "pair").selectOption("5");
  await p.getByText("Save review").click();
  await expect(loc(p, "align")).toHaveText("Aligned");
  await click(p, "review");
  await loc(p, "pair").selectOption("3");
  await p.getByText("Save review").click();
  await ready(p);
  await expect(loc(p, "align")).toHaveText("Align");
  expect(await download(p)).not.toContain("check_error_pt");
  await click(p, "review");
  await click(p, "reset");
  await p.getByText("Save review").click();
  expect(await download(p)).toEqual(before);
});

test("Alignment · independent zoom, pan and keyboard fit on a rotated sheet, then replace the set", async ({
  page: p,
}) => {
  await load(p);
  await row(p, 1).click();
  await ready(p);
  await click(p, "align");
  await panels(p);
  const paper = p.locator(".pickPaper").first(),
    first = await paper.boundingBox();
  const other = await p.locator(".pickPaper").last().boundingBox();
  expect(first.height).toBeGreaterThan(first.width);
  await p.locator(".more").first().click();
  await panels(p);
  expect((await paper.boundingBox()).width).toBeCloseTo(first.width * 1.6, 1);
  expect(await p.locator(".pickPaper").last().boundingBox()).toEqual(other);
  await p.mouse.move(310, 420);
  await p.mouse.down();
  await p.mouse.move(320, 494, { steps: 6 });
  await p.mouse.up();
  await panels(p);
  await expect(p.locator(".landmark")).toHaveCount(0);
  await p.locator(".pickSurface").first().press("0");
  await panels(p);
  expect(await paper.boundingBox()).toEqual(first);
  await p.locator(".pickSurface").first().press("Enter");
  await p.locator(".pickSurface").last().press("Enter");
  await samePoint(p, 0.84, 0.18);
  await samePoint(p, 0.86, 0.86);
  await expect(loc(p, "alignError")).toHaveText("0.000 pt");
  await click(p, "alignApply");
  await ready(p);
  const v = await pixels(p);
  expect(v.h).toBeGreaterThan(v.w);
  expect(v.red).toBeGreaterThan(1000);
  expect(v.blue).toBeGreaterThan(1000);
  await download(p);
  await load(p);
  await row(p, 1).click();
  await ready(p);
  await expect(loc(p, "align")).toHaveText("Align");
  expect(await download(p)).not.toContain("alignment_scale");
});

test("Alignment · narrow panes and touch input", async ({ browser, baseURL }) => {
  const p = await browser.newPage({ baseURL, viewport: { width: 320, height: 810 }, hasTouch: true });
  try {
    await p.goto("./");
    await ready(p);
    await loc(p, "align").tap();
    await panels(p);
    const fits = () =>
      loc(p, "alignDialog").evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
      );
    expect(await fits()).toBe(true);
    for (const [x, y] of [
      [0.18, 0.2],
      [0.82, 0.2],
      [0.16, 0.8],
    ]) {
      for (const side of [0, 1]) {
        const b = await p.locator(".pickPaper").nth(side).boundingBox();
        await p.touchscreen.tap(Math.round(b.x + b.width * x), Math.round(b.y + b.height * y));
      }
    }
    await expect(p.locator(".landmark")).toHaveCount(6);
    expect(await fits()).toBe(true);
    // Stacked panes must have the same subpixel origin for identical taps.
    await expect(loc(p, "alignError")).toHaveText("0.000 pt");
    await loc(p, "alignApply").tap({ timeout: 4000 });
    await ready(p);
    await expect(loc(p, "align")).toHaveText("Aligned");
    await loc(p, "align").tap();
    await panels(p);
    expect(await fits()).toBe(true);
    await p.setViewportSize({ width: 810, height: 390 });
    await panels(p);
    expect(await fits()).toBe(true);
    await loc(p, "alignRemove").tap();
    await ready(p);
    await expect(loc(p, "align")).toHaveText("Align");
  } finally {
    await p.close();
  }
});

async function multiple(p, files) {
  await click(p, "open");
  await loc(p, "newFile").setInputFiles(files.map((f) => "tests/fixtures/" + f));
  await click(p, "load");
  await expect(loc(p, "importer")).toBeHidden();
  await ready(p);
}
async function saveSession(p) {
  await click(p, "projects");
  await loc(p, "projectName").fill("Test drawings");
  await click(p, "saveProject");
  await expect(loc(p, "storageStatus")).toContainText("Project saved");
  await expect(p.locator("#recent button").first()).toContainText("Test drawings");
  await p.keyboard.press("Escape");
}
async function reopen(p) {
  await expect(loc(p, "projects")).toHaveAttribute("title", /Saved on this device/);
  await p.reload();
  await ready(p);
  await click(p, "projects");
  await p.locator("#recent button").first().click();
  await expect(loc(p, "projectDialog")).toBeHidden();
  await ready(p);
}

test("Management · file drops, tabs, bookmarks, text search, recovery and removal", async ({
  page: p,
}) => {
  const incoming = await readFile("tests/fixtures/incoming.pdf"),
    original = await readFile("tests/fixtures/base.pdf");
  const dt = await p.evaluateHandle(
    ([a, b]) => {
      const d = new DataTransfer();
      d.items.add(new File([new Uint8Array(a)], "test-one.pdf", { type: "application/pdf" }));
      d.items.add(new File([new Uint8Array(b)], "test-two.pdf", { type: "application/pdf" }));
      return d;
    },
    [incoming, original].map((b) => Array.from(b)),
  );
  await p.dispatchEvent("#stage", "drop", { dataTransfer: dt });
  await expect(loc(p, "importer")).toBeVisible();
  await click(p, "load");
  await expect(loc(p, "importer")).toBeHidden();
  await ready(p);
  const tabs = p.locator("#tabList button");
  await expect(tabs).toHaveText(["test-one.pdf", "test-two.pdf"]);
  await row(p, 3).click();
  await ready(p);
  await click(p, "bookmark");
  await click(p, "review");
  await loc(p, "note").fill("Check grid");
  await p.getByText("Save review").click();
  await tabs.last().click();
  await ready(p);
  await expect(loc(p, "pos")).toHaveText("1 / 5");
  await click(p, "find");
  await loc(p, "allText").fill("REF ZZ-777");
  await expect(p.locator("#hits button")).toHaveCount(13);
  await click(p, "stars");
  await expect(p.locator("#hits button")).toHaveCount(1);
  await p.locator("#hits button").click();
  await ready(p);
  await expect(loc(p, "pos")).toHaveText("4 / 8");
  expect(await download(p)).toContain("Check grid");
  await saveSession(p);
  const [picker] = await Promise.all([p.waitForEvent("filechooser"), click(p, "add")]);
  await picker.setFiles("tests/fixtures/reference.pdf");
  await expect(tabs).toHaveCount(3);
  await ready(p);
  await tabs.first().click();
  await ready(p);
  await row(p, 1).click();
  await ready(p);
  await reopen(p);
  await expect(tabs).toHaveCount(3);
  await expect(loc(p, "pos")).toHaveText("2 / 8");
  expect(await download(p)).toContain("Check grid");
  await row(p, 3).click();
  await ready(p);
  await expect(loc(p, "bookmark")).toHaveAttribute("aria-pressed", "true");
  await click(p, "projects");
  p.once("dialog", async (d) => {
    await d.accept();
  });
  await p.getByText("Forget", { exact: true }).click();
  await expect(loc(p, "recent")).toContainText("No saved projects");
  await p.keyboard.press("Escape");
  await expect(tabs).toHaveCount(3);
});

test("Management · recover aligned pair with its tolerance and review edits", async ({ page: p }) => {
  await load(p);
  await click(p, "align");
  await panels(p);
  await samePoint(p, 0.12, 0.15);
  await samePoint(p, 0.8, 0.15);
  await samePoint(p, 0.2, 0.8);
  await loc(p, "tolerance").fill("0.75");
  await click(p, "alignApply");
  await ready(p);
  await saveSession(p);
  await click(p, "review");
  await loc(p, "note").fill("Verify revision 2");
  await p.getByText("Save review").click();
  await ready(p);
  const csv = await download(p);
  expect(csv).toContain("Verify revision 2");
  expect(csv).toContain("0.75,");
  await reopen(p);
  await expect(loc(p, "align")).toHaveText("Aligned");
  expect(await download(p)).toEqual(csv);
  await click(p, "align");
  await panels(p);
  await expect(loc(p, "tolerance")).toHaveValue("0.75");
  await expect(p.locator(".landmark")).toHaveCount(6);
});

test("Management · scanned text is searchable and never changes the detected finding", async ({
  page: p,
}) => {
  const before = await download(p);
  await row(p, 4).click();
  await ready(p);
  await click(p, "find");
  await loc(p, "allText").fill("ARCHITECTURAL BACKGROUND");
  const hit = p.locator("#hits button").filter({ hasText: "addendum.pdf · p. 5" });
  await expect(hit).toHaveCount(0);
  await click(p, "ocr");
  await expect(loc(p, "readNote")).toContainText("Check against", { timeout: 60000 });
  await expect(hit).toContainText("OCR");
  await hit.click();
  await ready(p);
  await expect(loc(p, "findingTitle")).toContainText("Manual review");
  expect(await download(p)).toEqual(before);
  await saveSession(p);
  await reopen(p);
  await expect(loc(p, "pos")).toHaveText("5 / 5");
  await click(p, "find");
  await loc(p, "allText").fill("ARCHITECTURAL BACKGROUND");
  await expect(hit).toContainText("OCR");
});

test("Management · linked split panes synchronize pan, wheel and zoom until unlinked", async ({
  page: p,
}, info) => {
  await click(p, "split");
  const surfaces = p.locator("#splitPanels .pickSurface[data-ready=true]");
  const settled = async () => expect(surfaces).toHaveCount(2);
  await settled();
  const selects = p.locator("#splitPanels select");
  await expect(selects.first()).toHaveValue(/original.pdf · p. 5/);
  await expect(selects.last()).toHaveValue(/addendum.pdf · p. 2/);
  const papers = p.locator("#splitPanels .pickPaper");
  const before = await papers.first().boundingBox();
  await p.mouse.move(330, 425);
  await p.mouse.wheel(0, -270);
  await expect
    .poll(async () => (await papers.last().boundingBox()).width)
    .toBeGreaterThan(before.width * 1.5);
  await settled();
  const offsets = () =>
    papers.evaluateAll((sheets) =>
      sheets.map((s) => [s.style.left, s.style.top, s.style.width, s.style.height]),
    );
  const old = await offsets();
  expect(old[0]).toEqual(old[1]);
  await p.mouse.down();
  await p.mouse.move(285, 385, { steps: 5 });
  await p.mouse.up();
  await settled();
  const moved = await offsets();
  expect(moved[0]).toEqual(moved[1]);
  expect(moved[0]).not.toEqual(old[0]);
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/split.png" });
  await click(p, "sync");
  await p.locator("#splitPanels .more").last().click();
  await settled();
  const solo = await offsets();
  expect(solo[0]).toEqual(moved[0]);
  expect(solo[1]).not.toEqual(moved[1]);
  await selects.last().selectOption({ index: 0 });
  await settled();
  await click(p, "splitFit");
  await settled();
  expect((await papers.last().boundingBox()).width).toBeCloseTo(before.width, 1);
  await p.keyboard.press("Escape");
  await expect(p.locator("#splitPanels canvas")).toHaveCount(0);
});

test("Management · 240 large sheets, automatic titles, register, bounded tiles and last-page navigation", async ({
  page: p,
}) => {
  const start = performance.now();
  await multiple(p, ["large.pdf", "incoming.pdf"]);
  const elapsed = performance.now() - start;
  await expect(loc(p, "pos")).toHaveText("1 / 240");
  await expect(loc(p, "size")).toHaveText("42 × 30 in");
  await expect(loc(p, "caption")).toHaveText("Core layout 1");
  await loc(p, "search").fill("Core layout 240");
  await expect(p.locator(".row")).toHaveCount(1);
  await row(p, 239).click();
  await ready(p);
  await expect(loc(p, "sheet")).toHaveText("E-240");
  await loc(p, "search").fill("");
  await expect(p.locator(".row")).toHaveCount(240);
  await loc(p, "stage").focus();
  await p.keyboard.press("ArrowLeft");
  await ready(p);
  await expect(loc(p, "sheet")).toHaveText("E-239");
  for (let i = 0; i < 16; i++) await p.keyboard.press("=");
  await ready(p);
  await expect(loc(p, "zoom")).toHaveText("2400%");
  await expect(p.locator(".thumb canvas").first()).toBeVisible();
  const count = await p.locator(".thumb canvas").count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(20);
  const area = await p.locator("#paper canvas").evaluate((c) => c.width * c.height);
  expect(area).toBeLessThan(4010000);
  console.log(
    "240-sheet set + 8-page tab · import through first frame",
    Math.round(elapsed),
    "ms · tile",
    area,
    "pixels · thumbnails",
    count,
  );
  await click(p, "find");
  const [file] = await Promise.all([p.waitForEvent("download"), click(p, "registerOut")]);
  const rows = (await readFile(await file.path(), "utf8")).trim().split("\n");
  expect(rows).toHaveLength(249);
  expect(rows[240]).toContain("E-240,Core layout 240,0,large.pdf,240,UNPAIRED");
  expect(rows[244]).toContain("DUPLICATE");
  await p.keyboard.press("Escape");
  await load(p, "incoming.pdf", "base.pdf", "short.csv");
  await expect(loc(p, "warning")).toContainText("incomplete");
});

test("Page tools · extract, insert, move, replace, remove, undo, merge and split without mutating inputs", async ({
  page: p,
}, info) => {
  const original = await inputs();
  await multiple(p, ["base.pdf", "incoming.pdf"]);
  await click(p, "pagesTool");
  await expect(p.locator("#proof canvas")).toBeVisible();
  const rows = loc(p, "outputRows"),
    total = async (n) => expect(rows.locator("option")).toHaveCount(n);
  const select = async (...indices) => rows.selectOption(indices.map((index) => ({ index })));
  await total(5);
  await loc(p, "fromBook").selectOption("1");
  for (const invalid of ["", "0", "3-1", "5-9", "1,x", "1.5"]) {
    await loc(p, "ranges").fill(invalid);
    await click(p, "appendPages");
    await total(5);
    await expect(loc(p, "planStatus")).toContainText("Use page numbers");
  }
  await loc(p, "ranges").fill("1-2, 7");
  await click(p, "appendPages");
  await total(8);
  await select(0);
  await loc(p, "ranges").fill("6");
  await click(p, "insertPages");
  await total(9);
  await expect(rows.locator("option").first()).toContainText("incoming.pdf / p. 6");
  await click(p, "moveDown");
  await expect(rows.locator("option").nth(1)).toContainText("p. 6");
  await click(p, "moveUp");
  await click(p, "removePages");
  await total(8);
  await click(p, "undoPlan");
  await total(9);
  await select(0);
  await click(p, "removePages");
  await select(2);
  await loc(p, "ranges").fill("1");
  await click(p, "replacePages");
  await total(8);
  await expect(rows.locator("option").nth(2)).toContainText("incoming.pdf / p. 1");
  // Use Python's independent PDF reader to check IDs, revisions, crop and rotation.
  const inspect = async (i, expected) => {
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.locator("#downloads a").nth(i).click(),
    ]);
    const body = execFileSync(
      "python",
      [
        "-B",
        "-c",
        `
from pypdf import PdfReader
import sys, re, json
pages=PdfReader(sys.argv[1]).pages
def row(p):
 t=p.extract_text()
 return [re.search(r'SHEET ID ([A-Z]+-[0-9]+)',t)[1],re.search(r'REVISION ([0-9]+)',t)[1],p.rotation,int(p.cropbox.width)]
print(json.dumps([row(p) for p in pages]))
`,
        await download.path(),
      ],
      { encoding: "utf8" },
    );
    expect(JSON.parse(body)).toEqual(expected);
    return await download.path();
  };
  const plan = [
    ["Q-401", "2", 0, 720],
    ["X-501", "0", 90, 720],
    ["ME-009", "2", 0, 720],
    ["Z-888", "2", 0, 720],
    ["K-000", "0", 0, 720],
    ["ME-009", "2", 0, 720],
    ["X-501", "1", 90, 720],
    ["K-000", "1", 0, 700],
  ];
  await select(1, 7);
  await click(p, "extract");
  await inspect(0, [plan[1], plan[7]]);
  await select(4);
  await expect(p.locator("#downloads a")).toHaveCount(0);
  await click(p, "separate");
  await inspect(0, plan.slice(0, 4));
  await inspect(1, plan.slice(4));
  await click(p, "assemble");
  const pdf = await inspect(0, plan);
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/organize.png" });
  await p.keyboard.press("Escape");
  await click(p, "open");
  await loc(p, "newFile").setInputFiles({
    name: "assembled.pdf",
    mimeType: "application/pdf",
    buffer: await readFile(pdf),
  });
  await click(p, "load");
  await expect(loc(p, "importer")).toBeHidden();
  await ready(p);
  await expect(p.locator(".row strong")).toHaveText(plan.map((x) => x[0]));
  await row(p, 7).click();
  await ready(p);
  await expect(loc(p, "size")).toHaveText("9.72 × 6.39 in");
  expect(await inputs()).toEqual(original);
});

test("Management · missing original register row, close tab, mixed title blocks and atomic failure", async ({
  page: p,
}) => {
  await row(p, 2).click();
  await ready(p);
  await expect(loc(p, "caption")).toHaveText("COMMONS LIGHTING");
  await load(p, "incoming.pdf", "base.pdf", "absent.csv");
  await click(p, "warning");
  await expect(loc(p, "noticeText")).toContainText("absent from the base");
  await p.keyboard.press("Escape");
  await click(p, "find");
  const [file] = await Promise.all([p.waitForEvent("download"), click(p, "registerOut")]);
  expect(await readFile(await file.path(), "utf8")).toContain("S-909,Steel,0,base.pdf,,MISSING_BASE");
  await p.keyboard.press("Escape");
  const [picker] = await Promise.all([p.waitForEvent("filechooser"), click(p, "add")]);
  await picker.setFiles(["tests/fixtures/reference.pdf", "tests/fixtures/broken.pdf"]);
  await expect(loc(p, "noticeText")).toContainText("Could not read");
  await p.keyboard.press("Escape");
  await expect(p.locator("#tabList button")).toHaveCount(1);
  await multiple(p, ["base.pdf", "incoming.pdf"]);
  await click(p, "closeTab");
  await ready(p);
  await expect(p.locator("#tabList button")).toHaveText(["incoming.pdf"]);
  const parsed = await p.evaluate(async () => {
    const { sheetTitle } = await import("./pdf.js");
    return [
      sheetTitle(["SHEET TITLE Level 1", "DRAWING TITLE Level 2"]),
      sheetTitle(["SHEET TITLE", "REVISION 2"]),
      sheetTitle(["DRAWING TITLE: North lot"]),
    ];
  });
  expect(parsed).toEqual(["", "", "North lot"]);
  for (const width of [320, 390, 800, 1024, 1280]) {
    await p.setViewportSize({ width, height: 820 });
    expect(await p.evaluate(() => document.body.scrollWidth)).toBe(width);
    if (width <= 980) await click(p, "drawer");
    for (const [tool, id] of [
      ["find", "finder"],
      ["pagesTool", "organizer"],
      ["projects", "projectDialog"],
      ["split", "splitDialog"],
    ]) {
      await click(p, tool);
      await expect(loc(p, id)).toBeVisible();
      expect(
        await loc(p, id).evaluate((el) => el.scrollWidth - el.clientWidth),
        id + " " + width,
      ).toBeLessThanOrEqual(1);
      await p.keyboard.press("Escape");
      await expect(loc(p, id)).toBeHidden();
    }
    if (width <= 980) await p.keyboard.press("Escape");
  }
});

test("Extraction privacy · a link cannot retain a sheet omitted from the output", async ({ page: p }) => {
  const hash = await digest("tests/fixtures/linked.pdf");
  await multiple(p, ["linked.pdf"]);
  await click(p, "pagesTool");
  await click(p, "extract");
  const [out] = await Promise.all([p.waitForEvent("download"), p.locator("#downloads a").click()]);
  const check = execFileSync(
    "python",
    [
      "-B",
      "-c",
      `
from pypdf import PdfReader
from pypdf.generic import IndirectObject, StreamObject
import json,sys
doc=PdfReader(sys.argv[1])
objects=[doc.get_object(IndirectObject(n,0,doc)) for n in range(1,int(doc.trailer['/Size']))]
print(json.dumps(dict(ids=[p.extract_text() for p in doc.pages],
 pages=sum(hasattr(obj,'get') and obj.get('/Type')=='/Page' for obj in objects),
 omitted=any(isinstance(obj,StreamObject) and b'D-002' in obj.get_data() for obj in objects),
 links=sum(hasattr(obj,'get') and obj.get('/Subtype')=='/Link' for obj in objects))))
`,
      await out.path(),
    ],
    { encoding: "utf8" },
  );
  expect(JSON.parse(check)).toEqual({
    ids: [expect.stringContaining("D-001")],
    pages: 1,
    omitted: false,
    links: 0,
  });
  expect(await digest("tests/fixtures/linked.pdf")).toBe(hash);
});

test("Recovery · competing edits and forgotten projects survive stale navigation", async ({
  page: p,
  context,
}) => {
  await load(p);
  await saveSession(p);
  const reader = async () => {
    const q = await context.newPage();
    await q.goto(p.url());
    await ready(q);
    await click(q, "projects");
    await q.locator("#recent button").first().click();
    await expect(loc(q, "projectDialog")).toBeHidden();
    await ready(q);
    await expect(loc(q, "kind")).toHaveText("Local");
    return q;
  };
  const b = await reader();
  await click(p, "review");
  await loc(p, "note").fill("Keep first decision");
  await p.getByText("Save review").click();
  await expect(loc(p, "projects")).toHaveAttribute("title", /Saved on this device/);
  await row(b, 2).click();
  await expect(loc(b, "noticeTitle")).toHaveText("Project changed", { timeout: 4000 });
  await b.keyboard.press("Escape");
  await click(b, "projects");
  await loc(b, "projectName").fill("Separate workspace");
  await click(b, "saveProject");
  await expect(loc(b, "storageStatus")).toContainText("Project saved");
  await expect(b.locator("#recent > div")).toHaveCount(2);
  await b.keyboard.press("Escape");
  await b.close();
  const c = await context.newPage();
  await c.goto(p.url());
  await ready(c);
  await click(c, "projects");
  await c.locator("#recent button").filter({ hasText: "Test drawings" }).click();
  await expect(loc(c, "projectDialog")).toBeHidden();
  await ready(c);
  await expect(loc(c, "kind")).toHaveText("Local");
  expect(await download(c)).toContain("Keep first decision");
  await click(p, "projects");
  p.once("dialog", async (d) => {
    await d.accept();
  });
  await p.locator("#recent > div").filter({ hasText: "Test drawings" }).getByText("Forget").click();
  await expect(p.locator("#recent > div")).toHaveCount(1);
  await row(c, 1).click();
  await expect(loc(c, "noticeTitle")).toHaveText("Project changed", { timeout: 4000 });
  await c.keyboard.press("Escape");
  await click(c, "projects");
  await expect(c.locator("#recent > div")).toHaveCount(1);
  await expect(loc(c, "recent")).not.toContainText("Test drawings");
  await c.close();
});

test("Recovery · switching sets locks the outgoing review until replacement is ready", async ({
  page: p,
}) => {
  await load(p);
  let resume;
  const gate = new Promise((resolve) => {
    resume = resolve;
  });
  await p.route("**/samples/addendum.pdf", async (route) => {
    await gate;
    await route.continue();
  });
  const request = p.waitForRequest("**/samples/addendum.pdf");
  await click(p, "example");
  await request;
  try {
    await loc(p, "details").evaluate((el) => el.click());
    await expect(loc(p, "inspector")).toBeHidden({ timeout: 1000 });
  } finally {
    resume();
  }
  await expect(loc(p, "kind")).toHaveText("Demo");
  await ready(p);
  await click(p, "details");
  await expect(loc(p, "inspector")).toBeVisible();
});

test("OCR failure · a missing model releases the control and a retry survives closing Find", async ({
  page,
  context,
}) => {
  const p = await context.newPage();
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.name));
  p.on("console", (m) => {
    if (
      m.type() === "error" &&
      !(m.location().url.endsWith("eng.traineddata.gz") && m.text().includes("404"))
    )
      problems.push(m.type());
  });
  await p.goto(page.url());
  await ready(p);
  await row(p, 4).click();
  await ready(p);
  await click(p, "find");
  const model = "**/eng.traineddata.gz";
  const workersBefore = p.workers().length;
  await p.route(model, (r) => r.fulfill({ status: 404, body: "" }));
  await click(p, "ocr");
  await expect(loc(p, "readNote")).toContainText("OCR unavailable", { timeout: 12000 });
  await expect(loc(p, "ocr")).toBeEnabled();
  await expect.poll(() => p.workers().length).toBe(workersBefore);
  await p.unroute(model);
  await click(p, "ocr");
  await p.keyboard.press("Escape");
  await click(p, "find");
  await expect(loc(p, "readNote")).toContainText("Check against", { timeout: 60000 });
  await loc(p, "allText").fill("ARCHITECTURAL BACKGROUND");
  await expect.poll(() => p.workers().length).toBe(workersBefore);
  await expect(p.locator("#hits button").filter({ hasText: "addendum.pdf · p. 5" })).toContainText("OCR");
  expect(problems).toEqual([]);
  await p.close();
});

test("Long pan · full-sheet preview fills newly exposed paper and resets across sheets", async ({
  page: p,
}) => {
  await click(p, "focus");
  await ready(p);
  const preview = loc(p, "paperPreview");
  await expect(preview.locator("canvas")).toHaveCount(1);
  const old = await preview.locator("canvas").elementHandle();
  await p.mouse.move(560, 480);
  await p.mouse.down();
  await p.mouse.move(992, 480, { steps: 24 });
  const view = await p.evaluate(() => {
    const stage = document.getElementById("stage").getBoundingClientRect();
    const paper = document.getElementById("paper").getBoundingClientRect();
    const c = document.querySelector("#paperPreview canvas");
    const b = c.getBoundingClientRect();
    return {
      covers:
        b.left <= stage.left + 1 &&
        b.right >= stage.right - 1 &&
        b.top <= stage.top + 1 &&
        b.bottom >= stage.bottom - 50,
      dx: Math.abs(b.x - paper.x) + Math.abs(b.y - paper.y),
      width: b.width,
      paper: paper.width,
      pixels: c.width * c.height,
    };
  });
  await p.mouse.up();
  await ready(p);
  expect(view.covers).toBe(true);
  expect(view.dx).toBeLessThan(0.1);
  expect(view.width).toBeCloseTo(view.paper, 1);
  expect(view.pixels).toBeLessThan(4010000);
  await mode(p, "incoming");
  expect(await old.evaluate((c) => c.isConnected)).toBe(false);
  await click(p, "fit");
  await ready(p);
  await mode(p, "swipe");
  await click(p, "focus");
  await ready(p);
  await expect(preview.locator("canvas")).toHaveCount(2);
  const clipped = preview.locator(".incoming");
  const clip = await clipped.evaluate((c) => c.style.clipPath);
  await loc(p, "divider").press("ArrowRight");
  expect(await clipped.evaluate((c) => c.style.clipPath)).not.toBe(clip);
  const prior = await preview.locator("canvas").first().elementHandle();
  await row(p, 2).click();
  await ready(p);
  expect(await prior.evaluate((c) => c.isConnected)).toBe(false);
});
