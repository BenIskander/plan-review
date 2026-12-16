import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const canvas = "#comparePaper canvas";
const ready = async (p) => {
  // During a filter adjustment the previous canvas can remain on screen.
  await expect(p.locator("#resultsHeading")).toContainText("regions");
  await expect(p.locator(canvas)).toBeVisible();
};
const view = async (p) => {
  await p.click("#compare");
  await ready(p);
};
const issues = new WeakMap();
test.beforeEach(async ({ page: p, baseURL }) => {
  const errors = [];
  issues.set(p, errors);
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("console", (m) => {
    if (m.type() === "error" || m.text().includes("fake worker")) errors.push(m.type());
  });
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      errors.push("unexpected request");
  });
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
});
test.afterEach(async ({ page }) => {
  expect(issues.get(page)).toEqual([]);
});

test("Comparison analysis · classify exact ink, reject noise, guard coverage and cap dense scans", async ({
  page,
}) => {
  const output = await page.evaluate(async () => {
    const { analyze } = await import("./analysis.js");
    const width = 80,
      height = 40;
    const old = new Uint8ClampedArray(width * height * 4).fill(255),
      next = old.slice();
    const coverage = new Uint8ClampedArray(width * height).fill(255);
    const config = {
      original: true,
      incoming: true,
      opacity: 1,
      threshold: 20,
      minPixels: 3,
      clouds: false,
    };
    const mark = (layer, x, y, w, h, gray = 0, alpha = 255) => {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) layer.set([gray, gray, gray, alpha], (j * width + i) * 4);
    };
    mark(next, 2, 2, 4, 4);
    mark(old, 17, 2, 4, 3);
    mark(old, 35, 2, 2, 6);
    mark(next, 37, 2, 2, 6);
    mark(next, 56, 2, 2, 1); // two isolated speckles
    mark(next, 64, 2, 4, 4, 235); // exactly 20 levels of contrast
    mark(next, 2, 25, 4, 3, 0, 0); // transparent black
    mark(old, 30, 25, 3, 5);
    mark(next, 30, 25, 3, 5);
    mark(old, 45, 25, 4, 3);
    for (let i = 25; i < 28; i++) coverage.fill(0, i * width + 45, i * width + 49);
    const run = (opts) => analyze(old, next, coverage, width, height, { ...config, ...opts });
    const result = run({}),
      all = run({ threshold: 19, minPixels: 1 });
    const sample = (x, y) =>
      Array.from(result.pixels.slice(4 * (y * width + x), 4 * (y * width + x) + 4));
    const invalid = [
      () => analyze(old, next, coverage.slice(1), width, height, config),
      () => run({ minPixels: 0 }),
      () => run({ threshold: NaN }),
      () => run({ opacity: 1.01 }),
    ].map((fn) => {
      try {
        fn();
        return false;
      } catch {
        return true;
      }
    });
    // 224 independent dots and one larger patch. Keep the large patch even when it arrives last.
    const w = 128,
      h = 128,
      white = new Uint8ClampedArray(w * h * 4).fill(255),
      scan = white.slice();
    for (let y = 0; y < 112; y += 8)
      for (let x = 0; x < 128; x += 8) scan.set([0, 0, 0, 255], (y * w + x) * 4);
    for (let y = 119; y < 123; y++)
      for (let x = 117; x < 121; x++) scan.set([0, 0, 0, 255], (y * w + x) * 4);
    const dense = analyze(white, scan, new Uint8ClampedArray(w * h).fill(255), w, h, {
      ...config,
      minPixels: 1,
    });
    return {
      regions: result.regions,
      totals: [result.added, result.removed],
      all: [all.added, all.removed],
      blue: sample(2, 2),
      red: sample(17, 2),
      common: sample(30, 25),
      margin: sample(45, 25),
      invalid,
      scan: [
        dense.truncated,
        dense.regions.length,
        dense.added,
        dense.removed,
        dense.regions.some((r) => r.added === 16),
      ],
    };
  });
  expect(output.regions).toEqual([
    { kind: "Added", x: 2, y: 2, w: 4, h: 4, added: 16, removed: 0 },
    { kind: "Removed", x: 17, y: 2, w: 4, h: 3, added: 0, removed: 12 },
    { kind: "Modified", x: 35, y: 2, w: 4, h: 6, added: 12, removed: 12 },
  ]);
  expect(output.totals).toEqual([28, 24]);
  expect(output.all).toEqual([46, 24]);
  expect(output.blue[2] - output.blue[0]).toBeGreaterThan(100);
  expect(output.red[0] - output.red[2]).toBeGreaterThan(100);
  expect(output.common[0]).toEqual(output.common[2]);
  expect(Math.abs(output.margin[0] - output.margin[2])).toBeLessThan(40);
  expect(output.invalid).toEqual([true, true, true, true]);
  expect(output.scan).toEqual([true, 200, 240, 0, true]);
});

async function overlay(p) {
  await ready(p);
  return p.locator(canvas).evaluate((c) => {
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let red = 0,
      blue = 0;
    // Ignore neutral gray and hatch tones along the paper boundary.
    for (let i = 0; i < data.length; i += 4) {
      const delta = data[i] - data[i + 2];
      if (delta > 35) red += delta;
      if (delta < -35) blue -= delta;
    }
    return {
      red,
      blue,
      summary: document.querySelector("#resultsHeading").textContent,
      count: document.querySelectorAll("#regions button").length,
    };
  });
}

test("Comparison controls · layer opacity, cloud rendering, independent visibility and live filters", async ({
  page: p,
}) => {
  await view(p);
  const initial = await overlay(p);
  expect(initial.count).toBeGreaterThan(1);
  await p.locator("#regions button").first().click();
  await expect(p.locator("#comparePaper")).toHaveClass(/actual/);
  await p.click("#compareFit");
  await expect(p.locator("#comparePaper")).not.toHaveClass(/actual/);
  await p.uncheck("#clouds");
  const normal = await overlay(p);
  expect(normal.summary).toEqual(initial.summary);
  expect(normal.red).toBeGreaterThan(1000);
  expect(normal.blue).toBeGreaterThan(1000);
  expect(initial.red).toBeGreaterThan(normal.red);
  await p.fill("#opacity", "50");
  const faded = await overlay(p);
  expect(faded.red).toBe(normal.red);
  expect(faded.blue).toBeGreaterThan(0);
  expect(faded.blue).toBeLessThan(normal.blue);
  await expect(p.locator("#opacityValue")).toHaveText("50%");
  await p.uncheck("#layerOld");
  const recent = await overlay(p);
  expect(recent.red).toBe(0);
  expect(recent.blue).toBeGreaterThan(0);
  expect(recent.summary).toBe(initial.summary);
  await p.uncheck("#layerNew");
  await expect(p.locator(canvas)).toHaveCount(0);
  await expect(p.locator("#changesPDF")).toBeDisabled();
  await expect(p.locator("#changesCSV")).toBeDisabled();
  await p.check("#layerOld");
  const prior = await overlay(p);
  expect(prior.red).toBe(normal.red);
  expect(prior.blue).toBe(0);
  await p.check("#layerNew");
  await p.locator("#minPixels").press("End");
  const strict = await overlay(p);
  expect(strict.count).toBeLessThan(initial.count);
  await p.locator("#threshold").press("End");
  const contrast = await overlay(p);
  expect(contrast.count).toBeLessThanOrEqual(strict.count);
  expect(contrast.blue + contrast.red).toBeLessThan(strict.blue + strict.red);
  await p.click("#compareReset");
  expect(await overlay(p)).toEqual(initial);
  await p.click("#compareClose");
  await expect(p.locator(canvas)).toHaveCount(0);
});
async function report(p, format) {
  await p.click("#changes" + format);
  const link = p.locator("#compareDownloads a");
  await expect(link).toBeVisible({ timeout: 30000 });
  const [file] = await Promise.all([p.waitForEvent("download"), link.click()]);
  expect(file.suggestedFilename()).toBe("plan-comparison." + format.toLowerCase());
  return await file.path();
}

function readReport(file, kind) {
  // Use an independent CSV reader and PDF parser. Decode the actual image stream.
  const code =
    kind === "CSV"
      ? `import csv,sys,json
with open(sys.argv[1],encoding='utf-8-sig',newline='') as f:
 rows=list(csv.DictReader(f))
 assert rows and all(None not in row and None not in row.values() for row in rows)
 print(json.dumps(rows))`
      : `import sys,json,hashlib
from pypdf import PdfReader
doc=PdfReader(sys.argv[1])
result=[]
for page in doc.pages:
 images=[]
 for ref in page["/Resources"].get("/XObject",{}).values():
  obj=ref.get_object()
  if obj.get("/Subtype")=="/Image":
   assert obj["/ColorSpace"]=="/DeviceRGB"
   images.append([obj["/Width"],obj["/Height"],hashlib.sha256(obj.get_data()).hexdigest()])
 result.append(dict(text=' '.join(page.extract_text().split()),images=images))
print(json.dumps(result))`;
  return JSON.parse(execFileSync("python", ["-B", "-c", code, file], { encoding: "utf8" }));
}
async function previewHash(p) {
  return p.locator(canvas).evaluate(async (c) => {
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    const rgb = new Uint8Array(c.width * c.height * 3);
    for (let i = 0, j = 0; i < data.length; i += 4) {
      rgb[j++] = data[i];
      rgb[j++] = data[i + 1];
      rgb[j++] = data[i + 2];
    }
    const digest = await crypto.subtle.digest("SHA-256", rgb);
    return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
  });
}

test("Comparison batch · reconcile every Alder Court row and the embedded PDF overlay", async ({
  page: p,
}) => {
  await view(p);
  const shown = await overlay(p),
    rgb = await previewHash(p);
  await p.check("#batch");
  const rows = readReport(await report(p, "CSV"), "CSV");
  await expect(p.locator("#compareDownloads")).toContainText("1 compared · 4 skipped");
  const pages = rows.filter((r) => r.record === "Page"),
    regions = rows.filter((r) => r.record === "Region");
  expect(pages.map((r) => [r.sheet_id, r.original_page, r.incoming_page])).toEqual([
    ["C-101", "2", "1"],
    ["A-101", "5", "2"],
    ["E-201", "", "3"],
    ["C-101", "2", "4"],
    ["Unlabeled", "", "5"],
  ]);
  for (const skip of [pages[0], pages[2], pages[3], pages[4]]) {
    expect(skip.status).toContain("Skipped");
    expect(skip.added_pixels).toBe("");
    expect(skip.removed_pixels).toBe("");
  }
  const page = pages[1];
  expect(page.status).toContain("CANDIDATE_REVISION");
  expect(page.alignment).toContain("Verify alignment");
  expect(page.truncated).toBe("false");
  expect(regions).toHaveLength(shown.count);
  for (const [i, r] of regions.entries()) {
    expect([r.sheet_id, r.incoming_page, r.original_page, +r.region]).toEqual(["A-101", "2", "5", i + 1]);
    expect(+r.x_px).toBeGreaterThanOrEqual(0);
    expect(+r.y_px).toBeGreaterThanOrEqual(0);
    expect(+r.x_px + +r.width_px).toBeLessThanOrEqual(+page.image_width_px);
    expect(+r.y_px + +r.height_px).toBeLessThanOrEqual(+page.image_height_px);
  }
  for (const kind of ["Added", "Removed", "Modified"]) {
    expect(regions.filter((r) => r.kind === kind).length).toBe(+page[kind.toLowerCase() + "_regions"]);
  }
  for (const key of ["added_pixels", "removed_pixels"]) {
    expect(regions.reduce((n, r) => n + Number(r["region_" + key]), 0)).toBe(+page[key]);
  }
  const docs = readReport(await report(p, "PDF"), "PDF");
  expect(docs).toHaveLength(2);
  const [index, detail] = docs;
  expect(index.images).toEqual([]);
  expect(index.text).toContain("1 checked / 4 skipped / 5 incoming");
  expect(index.text.match(/C-101/g)).toHaveLength(2);
  expect(index.text).toContain("E-201");
  expect(index.text).toContain("Unlabeled");
  expect(detail.text).toContain("A-101");
  expect(detail.text).toContain("Original p. 5 / Incoming p. 2");
  expect(detail.text).toContain("NO APPROVAL");
  expect(detail.text).toContain("Do not scale");
  expect(detail.text).toContain(
    "Added " +
      page.added_regions +
      " / Removed " +
      page.removed_regions +
      " / Modified " +
      page.modified_regions,
  );
  expect(detail.images).toEqual([[+page.image_width_px, +page.image_height_px, rgb]]);
  await p.uncheck("#batch");
  await expect(p.locator("#compareDownloads a")).toHaveCount(0);
  await p.fill("#opacity", "45");
  await p.uncheck("#clouds");
  await ready(p);
  const single = readReport(await report(p, "CSV"), "CSV");
  expect(single.filter((r) => r.record === "Page")).toHaveLength(1);
  expect(
    single.every((r) => r.incoming_page === "2" && r.opacity === "0.45" && r.clouds === "false"),
  ).toBe(true);
  await p.locator("#comparisonSheet").selectOption("2");
  await expect(p.locator("#compareDownloads a")).toHaveCount(0);
  await expect(p.locator("#compareMessage")).toContainText("Skipped");
  await expect(p.locator("#changesCSV")).toBeDisabled();
});

const hash = async (file) =>
  createHash("sha256")
    .update(await readFile("tests/fixtures/" + file))
    .digest("hex");
async function load(p, register) {
  await p.click("#open");
  for (const [name, file] of [
    ["newFile", "incoming.pdf"],
    ["oldFile", "base.pdf"],
    ["regFile", register],
  ])
    await p.setInputFiles("#" + name, "tests/fixtures/" + file);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
}

test("Comparison batch · stale sheets, duplicate labels, incompatible crops and incomplete registers", async ({
  page: p,
}) => {
  const files = ["incoming.pdf", "base.pdf", "base.csv", "absent.csv"];
  const before = await Promise.all(files.map(hash));
  await load(p, "base.csv");
  await view(p);
  await p.locator("#comparisonSheet").selectOption("6");
  await expect(p.locator("#compareMessage")).toContainText("Align");
  await expect(p.locator("#changesPDF")).toBeDisabled();
  await expect(p.locator("#compareAlign")).toBeEnabled();
  await p.check("#batch");
  const first = readReport(await report(p, "CSV"), "CSV");
  const pages = first.filter((r) => r.record === "Page");
  expect(pages).toHaveLength(8);
  expect(pages.filter((r) => !r.status.startsWith("Skipped")).map((r) => r.sheet_id)).toEqual([
    "ME-009",
    "X-501",
  ]);
  expect(+pages[1].image_height_px).toBeGreaterThan(+pages[1].image_width_px);
  for (const i of [3, 4]) expect(pages[i].status).toMatch(/duplicate/i);
  expect(pages[5].status).toMatch(/revision/i);
  expect(pages[6].status).toMatch(/geometry/i);
  expect(readReport(await report(p, "CSV"), "CSV")).toEqual(first);
  await p.click("#compareClose");
  await load(p, "absent.csv");
  await view(p);
  const notice = "Verify base/register";
  await expect(p.locator("#compareMessage")).toContainText(notice);
  const unverified = readReport(await report(p, "CSV"), "CSV");
  expect(unverified.every((r) => r.status.startsWith(notice))).toBe(true);
  const reportPages = readReport(await report(p, "PDF"), "PDF");
  expect(reportPages).toHaveLength(2);
  for (const page of reportPages) {
    expect(page.text).toContain(notice);
    expect(page.text).toContain("Verify alignment");
  }
  await p.check("#batch");
  const blocked = readReport(await report(p, "CSV"), "CSV");
  expect(blocked).toHaveLength(8);
  expect(
    blocked.every((r) => r.record === "Page" && r.status.startsWith("Skipped") && r.added_pixels === ""),
  ).toBe(true);
  await expect(p.locator("#compareDownloads")).toContainText("0 compared · 8 skipped");
  expect(await Promise.all(files.map(hash))).toEqual(before);
});

test("Comparison race · block stale or invisible batch output and retain alignment warnings", async ({
  page: p,
}) => {
  await view(p);
  await p.check("#batch");
  const warning = p.locator("#compareMessage");
  await expect(warning).toContainText("Verify alignment");
  // Dispatch and attempt export in one task, before the debounced preview can run.
  const disabled = await p.evaluate(() => {
    const range = document.getElementById("opacity");
    range.value = "37";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    const state = ["changesCSV", "changesPDF"].map((id) => document.getElementById(id).disabled);
    document.getElementById("changesCSV").click();
    return state;
  });
  expect(disabled).toEqual([true, true]);
  await expect(p.locator("#changesCSV")).toBeEnabled();
  await expect(p.locator("#compareDownloads a")).toHaveCount(0);
  const rows = readReport(await report(p, "CSV"), "CSV");
  expect(rows.every((r) => r.opacity === "0.37")).toBe(true);
  await expect(warning).toContainText("Verify alignment");
  await p.uncheck("#layerOld");
  await p.fill("#opacity", "0");
  await expect(warning).toContainText("Show at least one layer");
  await expect(p.locator(canvas)).toHaveCount(0);
  await expect(p.locator("#compareDownloads a")).toHaveCount(0);
  for (const type of ["CSV", "PDF"]) await expect(p.locator("#changes" + type)).toBeDisabled();
  await p.check("#layerOld");
  await ready(p);
  await expect(p.locator("#changesPDF")).toBeEnabled();
  await p.evaluate(() => {
    document.getElementById("changesPDF").click();
    document.getElementById("cancelExport").click();
  });
  await expect(p.locator("#batch")).toBeEnabled();
  await expect(p.locator("#reportStatus")).toContainText("cancelled");
  await expect(p.locator("#compareDownloads a")).toHaveCount(0);
  await expect(warning).toContainText("Verify alignment");
});

test("Comparison review · never batch issuer queries or apply corrections to an automatic pair", async ({
  page: p,
}) => {
  await load(p, "base.csv");
  const save = async () => {
    await p.getByText("Save review").click();
    await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  };
  await p.click("#review");
  await p.selectOption("#action", "Verify with issuer");
  await save();
  await p.locator('.row[data-i="1"]').click();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#review");
  await p.fill("#manualId", "S-777");
  await p.selectOption("#action", "Reviewed");
  await save();
  await view(p);
  const single = readReport(await report(p, "CSV"), "CSV")[0];
  expect(single.sheet_id).toBe("S-777");
  expect(single.status).toMatch(/Verify pair.*X-501.*S-777/);
  const skipped = async () => {
    await p.check("#batch");
    const rows = readReport(await report(p, "CSV"), "CSV");
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.record === "Page" && r.status.startsWith("Skipped"))).toBe(true);
    expect(rows[0].status).toContain("Verify with issuer");
    expect(rows[1].status).toMatch(/correction.*manual pair/i);
    await p.click("#compareClose");
  };
  await skipped();
  await p.click("#review");
  await p.fill("#manualId", "");
  await p.fill("#manualRev", "0");
  await save();
  await view(p);
  await skipped();
});
