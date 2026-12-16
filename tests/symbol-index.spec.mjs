import { test, expect } from "@playwright/test";

test("Visual search · suppress nearby counts by sheet, name, destination and exact radius", async ({
  page,
}) => {
  await page.goto("./");
  const result = await page.evaluate(async () => {
    const { prepareCounts } = await import("./symbol-counts.js");
    const book = { original: true, tab: { dirty: false } };
    const make = (page) => ({ page, width: 250, height: 220, label: { id: "E-10" + page } });
    const first = make(1),
      second = make(2);
    const hit = (cx, cy, width = 10, height = 10, sheet = first) => ({
      book,
      sheet,
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      state: "accepted",
    });
    prepareCounts([hit(59.875, 59.875)], "Duplex", "both").apply();
    prepareCounts([hit(72, 72)], "Duplex", "markup").apply();
    prepareCounts([hit(96, 96)], "Duplex", "estimate").apply();
    prepareCounts([hit(108, 108)], "GFCI", "both").apply();
    const hits = [
      hit(60.125, 60.125, 2, 2), // Within 0.5 pt across a diagonal bucket boundary.
      hit(61.375, 61.375), // Outside the circular radius, inside the bounding square.
      hit(75, 72, 15, 20), // Inclusive 3 pt boundary for an existing circle.
      hit(96, 94), // Inclusive 2 pt boundary for an existing estimate.
      hit(108, 108), // Same location as a different name.
      hit(108, 109, 20, 5), // Within 1 pt of a newly planned pair.
      hit(108, 109.125, 20, 5), // Just beyond the shorter-edge tolerance.
      hit(149.75, 150, 1, 1),
      hit(150.25, 150, 1, 1), // Minimum 0.5 pt radius.
      hit(150.375, 150, 1, 1),
      hit(59.875, 59.875, 10, 10, second), // Same name and position on another sheet.
    ];
    const batch = prepareCounts(hits, "  DUPLEX ", "both");
    batch.apply();
    const repeat = prepareCounts(
      hits.map((h) => ({ ...h, state: "accepted" })),
      "duplex",
      "both",
    );
    return {
      added: hits.map((r) => r.added),
      totals: [batch.sheets, batch.marks, batch.counts, batch.skipped],
      repeated: [repeat.sheets, repeat.marks, repeat.counts, repeat.skipped],
    };
  });
  const existing = "Already present",
    both = "Markup + Measure";
  expect(result.added).toEqual([
    existing,
    both,
    "Measure",
    "Markup",
    both,
    existing,
    both,
    both,
    existing,
    both,
    both,
  ]);
  expect(result.totals).toEqual([2, 7, 7, 8]);
  expect(result.repeated).toEqual([0, 0, 0, 22]);
});
