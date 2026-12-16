import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

async function open(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#open");
  await p.setInputFiles("#newFile", ["tests/fixtures/symbols-a.pdf", "tests/fixtures/symbols-b.pdf"]);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("v");
  await ready(p);
}
const ready = (p) => expect(p.locator("#symCanvas")).toHaveAttribute("data-ready", "true");
async function box(p, x = 114, y = 428, w = 52, h = 48) {
  const rect = await p.locator("#symCanvas [data-paper]").boundingBox();
  await p.mouse.move(rect.x + (x * rect.width) / 1200, rect.y + (y * rect.height) / 840);
  await p.mouse.down();
  await p.mouse.move(rect.x + ((x + w) * rect.width) / 1200, rect.y + ((y + h) * rect.height) / 840, {
    steps: 6,
  });
  await p.mouse.up();
  await expect(p.locator("#symThumb canvas")).toBeVisible();
}
test("Visual search · blank selection, keyboard and cancellation do not retain drawings", async ({
  page: p,
}) => {
  await open(p);
  await p.locator("#symCanvas").focus();
  await p.keyboard.press("Enter");
  await p.keyboard.press("Shift+ArrowDown");
  await p.keyboard.press("Escape");
  await expect(p.locator("#symStatus")).toHaveText("Selection cancelled.");
  for (const key of ["Enter", "Shift+ArrowRight", "Shift+ArrowDown", "Enter"])
    await p.keyboard.press(key);
  await expect(p.locator("#symCanvas [data-region]")).toHaveCount(1);
  await box(p, 190, 90, 35, 20);
  await p.click("#symRun");
  await expect(p.locator("#symStatus")).toContainText("visible ink");
  await expect(p.locator("#symConvert")).toBeHidden();
  await box(p);
  await p.selectOption("#symScope", "all");
  await p.selectOption("#symSize", "25");
  await p.selectOption("#symRotation", "90");
  const workers = p.workers().length;
  await p.click("#symRun");
  await p.click("#symStop");
  await expect(p.locator("#symStatus")).toContainText("cancelled");
  await expect.poll(() => p.workers().length).toBe(workers);
  await p.click("#symRun");
  await p.click("#symClose");
  await p.keyboard.press("v");
  await ready(p);
  await expect(p.locator("#symList button")).toHaveCount(0);
  await expect(p.locator("#symThumb canvas")).toHaveCount(0);
  await expect(p.locator("#symRun")).toBeDisabled();
  await expect.poll(() => p.workers().length).toBe(workers);
  await p.keyboard.press("Escape");
  await expect(p.locator("#symSheet option")).toHaveCount(0);
  await expect(p.locator("#symCanvas canvas")).toHaveCount(0);
});
test("Visual search · review mixed sheets, save circles in editable PDFs and follow rotated matches", async ({
  page: p,
}, info) => {
  await open(p);
  await box(p);
  await p.selectOption("#symScope", "all");
  await p.selectOption("#symSize", "25");
  await p.selectOption("#symRotation", "90");
  await p.click("#symRun");
  await expect(p.locator("#symTotal")).toHaveText("12 matches", { timeout: 45000 });
  await expect(p.locator("#symCanvas [data-marker]")).toHaveCount(3);
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/visual-search.png" });
  await p.locator("#symList button").last().click();
  await ready(p);
  await expect(p.locator("#symSheet option:checked")).toContainText("MEP-304");
  await expect(p.locator("#symCanvas [data-marker][data-active=true]")).toHaveCount(1);
  await p.keyboard.press("r");
  await ready(p);
  await p.keyboard.press("a");
  await expect(p.locator("#symTotals")).toContainText("1 accepted · 1 rejected");
  p.once("dialog", (d) => d.dismiss());
  await p.click("#symClose");
  await expect(p.locator("#symbolDialog")).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await p.click("#symAll");
  await expect(p.locator("#symTotals")).toContainText("11 accepted");
  await p.click("#symConvert");
  await expect(p.locator("#symStatus")).toContainText("name");
  await p.fill("#symName", "Entry door");
  p.once("dialog", (d) => d.dismiss());
  await p.click("#symConvert");
  await expect(p.locator("#symTotals")).toContainText("0 counted");
  p.once("dialog", (d) => d.accept());
  await p.click("#symConvert");
  await expect(p.locator("#symTotals")).toContainText("11 counted");
  await p.locator("#symList button").nth(10).click();
  await ready(p);
  await p.click("#symGo");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#tabList button[aria-pressed=true]")).toHaveText("symbols-b.pdf");
  await expect(p.locator("#pos")).toHaveText("2 / 2");
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.selectOption("#mFormat", "editable");
  await p.click("#mExport");
  const [pdf] = await Promise.all([p.waitForEvent("download"), p.click("#mLink")]);
  const results = JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        String.raw`
import io,sys,json
from pypdf import PdfReader
pdf=PdfReader(io.BytesIO(sys.stdin.buffer.read()),strict=True)
assert len(pdf.pages)==2 and pdf.pages[1].rotation==90
layers=[]
for page in pdf.pages:
    annotations=[entry.get_object() for entry in page["/Annots"]]
    assert all(m['/Subtype']=='/Stamp' and '/AP' in m and '/PRData' in m for m in annotations)
    layers.append(len(annotations))
print(json.dumps(layers))
`,
      ],
      { input: await readFile(await pdf.path()), encoding: "utf8" },
    ),
  );
  expect(results).toEqual([3, 2]);
});
test("Visual search · hatch copies, guards, atomic counts, locked layers and protected CSV", async ({
  page: p,
}) => {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  const facts = await p.evaluate(async () => {
    const { match } = await import("./symbol-match.js");
    const { searchSymbols } = await import("./symbol-search.js");
    const { prepareCounts, resultsCSV } = await import("./symbol-counts.js");
    const page = { width: 256, height: 133, pixels: new Uint8Array(256 * 133) };
    const needle = { width: 43, height: 31, pixels: new Uint8Array(43 * 31) };
    for (let y = 0; y < 31; y++)
      for (let x = 0; x < 43; x++) {
        const intensity = (x + y * 3) % 4 === 0 ? 211 : x === 5 && y === 3 ? 251 : 0;
        needle.pixels[y * 43 + x] = intensity;
        for (const [u, v] of [
          [7, 11],
          [213, 102],
        ])
          page.pixels[(y + v) * 256 + x + u] = intensity;
      }
    const hits = match(needle, page, { threshold: 1, angles: [0], scales: [1] });
    const book = { name: "=PRIVATE.pdf", original: true, tab: { dirty: false } };
    const make = (i) => ({
      book,
      sheet: { label: { id: "A-101" }, width: 250, height: 220, page: i },
      state: "accepted",
      x: 30,
      y: 60,
      width: 30,
      height: 30,
      id: String(i),
      angle: 0,
      score: 0.91,
      scale: 1,
    });
    const a = make(1),
      b = make(2);
    b.sheet.marks = {
      marks: [],
      layers: [{ name: "Count · Supply", id: "hidden", locked: true, visible: false }],
    };
    let stopped = "",
      guard = "";
    try {
      prepareCounts([a, b], "Supply", "both").apply();
    } catch (e) {
      stopped = e.message;
    }
    try {
      await searchSymbols(
        a,
        a,
        [a],
        { threshold: 0.9, angles: [0], scales: [5000] },
        new AbortController().signal,
        () => {},
      );
    } catch (e) {
      guard = e.message;
    }
    const blob = resultsCSV([a, b], [book], a, a, "test");
    return {
      hits,
      guard,
      stopped,
      csv: await blob.text(),
      unchanged: !a.sheet.takeoff && !a.sheet.marks && !book.tab.dirty && a.state === "accepted",
    };
  });
  expect(facts.hits.map((h) => [h.x, h.y])).toEqual(
    expect.arrayContaining([
      [7, 11],
      [213, 102],
    ]),
  );
  expect(facts.stopped).toContain("unlock");
  expect(facts.guard).toContain("Invalid visual search settings");
  expect(facts.unchanged).toBeTruthy();
  expect(facts.csv).toContain("'=PRIVATE.pdf");
});

test("Visual search · stay on visible matches through zoom, filtered arrows and sheet changes", async ({
  page: p,
}) => {
  await open(p);
  await box(p, 542);
  await p.click("#symSource");
  await p.selectOption("#symScope", "all");
  await p.selectOption("#symSize", "25");
  await p.selectOption("#symRotation", "90");
  await p.click("#symRun");
  await expect(p.locator("#symTotal")).toHaveText("12 matches", { timeout: 45000 });
  const active = p.locator("#symCanvas [data-marker][data-active=true]");
  const check = async (id) => {
    await ready(p);
    await expect(active).toHaveAttribute("data-marker", String(id));
    const area = await p.locator("#symCanvas").boundingBox(),
      mark = await active.boundingBox();
    expect(mark.x).toBeGreaterThanOrEqual(area.x);
    expect(mark.y).toBeGreaterThanOrEqual(area.y);
    expect(mark.x + mark.width).toBeLessThanOrEqual(area.x + area.width);
    expect(mark.y + mark.height).toBeLessThanOrEqual(area.y + area.height);
  };
  await check(1);
  await p.click("#symDraw");
  for (const key of ["ArrowDown", "Enter", "a", "Escape"]) await p.keyboard.press(key);
  await expect(p.locator("#symTotals")).toContainText("0 accepted");
  await p.click("#symReview");
  for (let i = 1; i <= 3; i++) await p.click("#symYes");
  await check(4);
  await p.keyboard.press("r");
  await expect(p.locator("#symTotals")).toContainText("3 accepted · 1 rejected");
  await p.selectOption("#symFilter", "accepted");
  await p.click("#symReview");
  for (const id of [2, 3, 1]) {
    await p.keyboard.press("ArrowRight");
    await check(id);
    await expect(p.locator("#symFilter")).toHaveValue("accepted");
  }
  await p.click("#symPan");
  await p.keyboard.press("r");
  await expect(p.locator("#symTotals")).toContainText("3 accepted · 1 rejected");
  await p.click("#symReview");
  const view = await p.locator("#symCanvas").boundingBox();
  await p.mouse.move(view.x + view.width * 0.9, view.y + view.height / 2);
  await p.mouse.down();
  await p.mouse.move(view.x + view.width * 0.1, view.y + view.height / 2, { steps: 8 });
  await p.mouse.up();
  await p.keyboard.press("r");
  await expect(p.locator("#symStatus")).toContainText("outside the view");
  await expect(p.locator("#symTotals")).toContainText("3 accepted · 1 rejected");
  await check(1);
});
test("Visual search · worker startup failure retains decisions and allows retry", async ({ page: p }) => {
  await open(p);
  await box(p);
  await p.selectOption("#symScope", "page");
  const block = "**/symbol-worker.js";
  await p.route(block, (route) => route.fulfill({ status: 404, body: "" }));
  await p.click("#symRun");
  await expect(p.locator("#symStatus")).toContainText("worker unavailable");
  await p.unroute(block);
  await p.click("#symRun");
  await expect(p.locator("#symList button")).toHaveCount(3);
  await p.click("#symNo");
  await p.click("#symOptions");
  await p.route(block, (route) => route.fulfill({ status: 404, body: "" }));
  await p.click("#symRun");
  await expect(p.locator("#symStatus")).toContainText("Previous results retained");
  await expect(p.locator("#symTotals")).toContainText("1 rejected");
  await expect(p.locator("#symRun")).toBeEnabled();
});
test("Visual search · bundled exercise sheets, matching filenames and original revision notice", async ({
  page: p,
}) => {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("v");
  await ready(p);
  for (const part of ["a", "b"]) {
    const file = "symbols-" + part + ".pdf";
    const [d] = await Promise.all([
      p.waitForEvent("download"),
      p.click('a[download][href="./samples/' + file + '"]'),
    ]);
    expect(d.suggestedFilename()).toBe(file);
    const pdf = await readFile(await d.path());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(4000);
  }
  await p.click("#symClose");
  await p.click("#open");
  for (const target of ["#oldFile", "#newFile"])
    await p.setInputFiles(target, "tests/fixtures/symbols-a.pdf");
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("v");
  await ready(p);
  await box(p);
  await p.selectOption("#symScope", "all");
  await p.click("#symRun");
  for (const role of ["Original", "Incoming"]) {
    await expect(p.locator("#symList button").filter({ hasText: role }).first()).toContainText(
      "symbols-a.pdf",
    );
  }
  p.once("dialog", (d) => d.accept());
  await p.click("#symAll");
  await p.fill("#symName", "Door");
  let message = "";
  p.once("dialog", async (d) => {
    message = d.message();
    await d.dismiss();
  });
  await p.click("#symConvert");
  expect(message).toContain("Original drawings");
  await expect(p.locator("#symTotals")).toContainText("0 counted");
});

test("Visual search · existing registers reserve IDs atomically for both revisions", async ({
  page: p,
}) => {
  await p.goto("./");
  const facts = await p.evaluate(async () => {
    const { prepareCounts } = await import("./symbol-counts.js");
    const { blankIssues } = await import("./issue-types.js");
    const make = () => ({ width: 300, height: 300, page: 1, label: { id: "A-101" }, title: "Entry" });
    const tab = {
      dirty: false,
      incoming: [make()],
      original: [make()],
      decisions: new Map(),
      incomingIssues: blankIssues(),
      originalIssues: blankIssues(),
    };
    const batch = () =>
      [false, true].map((original) => {
        const pages = original ? tab.original : tab.incoming;
        return {
          state: "accepted",
          book: { tab, original, pages },
          sheet: pages[0],
          x: 35,
          y: 45,
          width: 20,
          height: 20,
        };
      });
    tab.originalIssues.next = Number.MAX_SAFE_INTEGER - 1;
    let failed = false;
    try {
      prepareCounts(batch(), "Lab door", "both").apply();
    } catch {
      failed = true;
    }
    const clean =
      !tab.dirty &&
      !tab.incoming[0].marks &&
      !tab.original[0].marks &&
      !tab.incoming[0].takeoff &&
      !tab.original[0].takeoff &&
      !tab.incomingIssues.entries.size;
    tab.originalIssues.next = 52;
    const plan = prepareCounts(batch(), "Lab door", "both");
    const held = !tab.dirty && !tab.incomingIssues.entries.size && !tab.originalIssues.entries.size;
    plan.apply();
    return {
      failed,
      clean,
      held,
      numbers: [tab.incomingIssues, tab.originalIssues].map((book) =>
        [...book.entries.values()].map((i) => i.number),
      ),
    };
  });
  expect(facts).toEqual({ failed: true, clean: true, held: true, numbers: [[1], [52]] });
});
