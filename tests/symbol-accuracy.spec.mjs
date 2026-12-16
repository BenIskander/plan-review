import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const kinds = ["door", "fixture", "receptacle", "valve", "equipment"];
const quarterTurns = [0, 90, 180, 270];
const scales = [0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25];
const broad = { threshold: 0.87, angles: quarterTurns, scales };

async function load(page) {
  const { files } = JSON.parse(await readFile("tests/fixtures/symbols.json", "utf8"));
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  await page.setInputFiles(
    "#newFile",
    files.map((file) => "tests/fixtures/" + file.name),
  );
  return files.flatMap((file) =>
    file.pages.map((sheet, i) => ({ ...sheet, file: file.name, page: i + 1 })),
  );
}

// Only the selected boxes travel to the browser. Score the resulting matches
// independently of the search implementation, using the drawing generator's
// upright paper coordinates for each source file and page.
async function search(page, requests) {
  return page.evaluate(async (queries) => {
    const { readTab, books, release } = await import("./session.js");
    const { searchSymbols } = await import("./symbol-search.js");
    const tabs = [];
    try {
      for (const incoming of document.querySelector("#newFile").files)
        tabs.push(await readTab({ incoming, demo: false }, () => {}));
      const pages = books(tabs).flatMap((book) => book.pages.map((sheet) => ({ book, sheet })));
      const runs = [];
      for (const { region, options } of queries) {
        const visits = [];
        const matches = await searchSymbols(
          pages[0],
          region,
          pages,
          options,
          new AbortController().signal,
          (i, n) => visits.push([i, n]),
        );
        runs.push({
          visits,
          hits: matches.map(({ book, sheet, x, y, width, height, score, angle, scale }) => ({
            file: book.name,
            page: sheet.page,
            sheet: sheet.label.id,
            x,
            y,
            width,
            height,
            score,
            angle,
            scale,
          })),
        });
      }
      return runs;
    } finally {
      await Promise.all(tabs.map((tab) => release(tab.tasks)));
    }
  }, requests);
}

function request(sheets, kind, options = broad) {
  const { x, y, width, height } = sheets[0].targets.find((target) => target.kind === kind);
  return { region: { x, y, width, height }, options };
}

function coordinates(sheets, kind, source) {
  return sheets.flatMap(({ file, page, sheet, ...drawing }) =>
    drawing[source]
      .filter((target) => target.kind === kind)
      .map((target) => ({ file, page, sheet, ...target })),
  );
}

function distance(a, b) {
  if (a.file !== b.file || a.page !== b.page || a.sheet !== b.sheet) return Infinity;
  return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
}

function verify(run, expected, distractors, threshold) {
  expect(run.visits).toEqual([
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  const missed = new Set(expected),
    extra = [];
  let worst = 0,
    lookalikes = 0;
  for (const hit of run.hits) {
    expect(hit.score).toBeGreaterThanOrEqual(threshold);
    expect(hit.score).toBeLessThanOrEqual(1);
    if (distractors.some((d) => distance(hit, d) < Math.min(d.width, d.height) / 2)) lookalikes++;
    // Match one-to-one. Counting two nearby poses as hits could mask a miss elsewhere.
    const target = expected.find((t) => missed.has(t) && distance(hit, t) <= 2);
    if (!target) {
      extra.push(hit);
      continue;
    }
    missed.delete(target);
    worst = Math.max(worst, distance(hit, target));
    expect(hit.angle).toBe(target.angle);
    expect(hit.scale).toBeCloseTo(target.scale, 5);
    expect(Math.abs(hit.width - target.width)).toBeLessThan(3);
    expect(Math.abs(hit.height - target.height)).toBeLessThan(3);
  }
  const metrics = { tp: expected.length - missed.size, fp: extra.length, fn: missed.size, lookalikes };
  expect({ metrics, extra, missed: [...missed] }).toEqual({
    metrics: { tp: expected.length, fp: 0, fn: 0, lookalikes: 0 },
    extra: [],
    missed: [],
  });
  return worst;
}

test("Visual search · 60 symbols and 20 lookalikes across two PDFs, including a rotated sheet", async ({
  page,
}) => {
  test.setTimeout(150000);
  const sheets = await load(page);
  expect(sheets.map((s) => s.rotation)).toEqual([0, 0, 0, 90]);
  const runs = await search(
    page,
    kinds.map((kind) => request(sheets, kind)),
  );
  let worst = 0;
  for (const [i, kind] of kinds.entries()) {
    const positives = coordinates(sheets, kind, "targets");
    const negatives = coordinates(sheets, kind, "distractors");
    expect(positives).toHaveLength(12);
    expect(negatives).toHaveLength(4);
    worst = Math.max(worst, verify(runs[i], positives, negatives, broad.threshold));
  }
  console.log(
    "MEP-301–304 · 60 TP, 0 FP, 0 FN, 0/20 lookalikes · max center error " + worst.toFixed(3) + " pt",
  );
});

test("Visual search · independent rotation, scale and similarity limits and off-center samples", async ({
  page,
}) => {
  const sheets = await load(page);
  const targets = coordinates(sheets, "door", "targets");
  const negatives = coordinates(sheets, "door", "distractors");
  const options = [
    { ...broad, angles: [0], scales: [1] },
    { ...broad, angles: [0] },
    { ...broad, scales: [1] },
    { ...broad, threshold: 0.99 },
  ];
  const shifted = request(sheets, "door");
  shifted.region.x += 2;
  shifted.region.y += 2;
  const runs = await search(page, [...options.map((o) => request(sheets, "door", o)), shifted]);
  for (const [i, o] of options.slice(0, 3).entries()) {
    const eligible = targets.filter((t) => o.angles.includes(t.angle) && o.scales.includes(t.scale));
    expect(eligible).toHaveLength([4, 6, 7][i]);
    verify(runs[i], eligible, negatives, o.threshold);
  }
  const strict = runs[3].hits;
  expect(strict.length).toBeGreaterThanOrEqual(3);
  expect(strict.length).toBeLessThan(targets.length);
  for (const hit of strict) {
    expect(hit.score).toBeGreaterThanOrEqual(0.99);
    expect(targets.some((t) => distance(hit, t) <= 2)).toBe(true);
  }
  // A displaced selection tracks the chosen center, including the shift
  // after each 90° rotation and scale, not the painted symbol's center.
  const offsets = [
    [2, 2],
    [-2, 2],
    [-2, -2],
    [2, -2],
  ];
  const moved = targets.map((t) => {
    const [dx, dy] = offsets[t.angle / 90];
    return { ...t, x: t.x + dx * t.scale, y: t.y + dy * t.scale };
  });
  verify(runs[4], moved, negatives, broad.threshold);
});

// A large-format sheet tests both boundaries of an overlapping raster tile
// and the outer paper edges. A simple asymmetric equipment symbol has a
// unique orientation at each 45° step. The box is 52 pt square at 1×.
test("Visual search · exact copies at paper edges and 45° steps across tile seams", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  const centers = [
    [26, 26, 0],
    [88, 200, 0],
    [2004, 183, 0],
    [2051, 2020, 0],
    [2012, 1750, 0],
    [2150, 2048, 0],
    [250, 2030, 0],
    [2200, 2440, 0],
    [3026, 2554, 0],
    [2020, 90, 45],
    [2022, 280, 90],
    [2022, 440, 135],
    [2022, 600, 180],
    [2022, 760, 225],
    [2022, 910, 270],
    [2022, 1060, 315],
  ];
  const bytes = await page.evaluate(async (placements) => {
    const { PDFDocument } = await import("./vendor/pages.js");
    const doc = await PDFDocument.create();
    const height = 2580;
    const drawing = doc.addPage([3052, height]);
    for (const [x, y, angle] of placements) {
      const radians = (angle * Math.PI) / 180;
      const point = (a, b) => ({
        x: x + a * Math.cos(radians) - b * Math.sin(radians),
        y: height - (y + a * Math.sin(radians) + b * Math.cos(radians)),
      });
      const lines = [
        [-18, -20, -18, 18],
        [-18, 18, 15, 18],
        [-18, -3, 4, -3],
        [4, -3, 4, -15],
        [-18, -20, -9, -20],
      ];
      for (const [a, b, c, d] of lines)
        drawing.drawLine({ start: point(a, b), end: point(c, d), thickness: 3 });
      drawing.drawCircle({ ...point(13, -9), size: 4 });
    }
    return Array.from(await doc.save());
  }, centers);
  await page.setInputFiles("#newFile", {
    name: "alder-equipment.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  const region = { x: 62, y: 174, width: 52, height: 52 };
  const runs = await search(page, [
    { region, options: { threshold: 1, angles: [0], scales: [1] } },
    { region, options: { threshold: 0.87, angles: [0, 45, 90, 135, 180, 225, 270, 315], scales: [1] } },
  ]);
  for (const [i, { hits }] of runs.entries()) {
    const expected = i === 0 ? centers.filter(([, , angle]) => angle === 0) : centers;
    expect(hits).toHaveLength(expected.length);
    for (const [x, y, angle] of expected) {
      const found = hits.filter(
        (hit) =>
          hit.angle === angle && Math.hypot(hit.x + hit.width / 2 - x, hit.y + hit.height / 2 - y) <= 1.5,
      );
      expect(found, "Equipment at " + x + ", " + y + " (" + angle + "°)").toHaveLength(1);
      expect(found[0].score).toBeGreaterThanOrEqual(i === 0 ? 1 : 0.87);
    }
  }
});
