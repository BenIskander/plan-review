import { expect, test } from "@playwright/test";

test("Auto alignment rejects a shared print frame when the model moved", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  const result = await page.evaluate(async () => {
    const { PDFDocument } = await import("./vendor/pages.js");
    const { openDocument } = await import("./pdf.js");
    const { suggest } = await import("./automatic.js");
    const { assess } = await import("./geometry.js");
    const tasks = [];
    const signal = new AbortController().signal;
    async function draw(shift, frame) {
      const doc = await PDFDocument.create();
      const paper = doc.addPage([720, 480]);
      const line = (x, y, u, v) => paper.drawLine({ start: { x, y }, end: { x: u, y: v }, thickness: 2 });
      // The unchanged print border lies outside the 6% margin exclusion.
      for (const inset of frame === "double" ? [40, 45] : [40]) {
        const right = 720 - inset,
          top = 480 - inset;
        for (const [x, y, u, v] of [
          [inset, inset, right, inset],
          [right, inset, right, top],
          [right, top, inset, top],
          [inset, top, inset, inset],
        ]) {
          if (frame === "split") {
            line(x, y, (x + u) / 2, (y + v) / 2);
            line((x + u) / 2, (y + v) / 2, u, v);
          } else line(x, y, u, v);
        }
      }
      if (frame === "title") line(620, 40, 620, 440);
      // These three partitions alone cannot support a four-segment match.
      line(135 + shift, 100, 135 + shift, 305);
      line(135 + shift, 305, 480 + shift, 305);
      line(340 + shift, 305, 340 + shift, 175);
      const [sheet] = await openDocument((await doc.save()).buffer, tasks, () => {}, "test");
      return sheet;
    }
    try {
      const checks = [];
      for (const frame of ["single", "split", "double", "title"]) {
        const base = await draw(0, frame);
        const identical = await draw(0, frame);
        const shifted = await draw(65, frame);
        const match = await suggest(base, identical, signal);
        checks.push({
          frame,
          aligned: match && assess(match, [base, identical], 2).fit?.error,
          proposedOnBorderAlone: !!(await suggest(base, shifted, signal)),
        });
      }
      return checks;
    } finally {
      for (const task of tasks) await task.destroy();
    }
  });
  expect(result).toEqual(
    ["single", "split", "double", "title"].map((frame) => ({
      frame,
      aligned: 0,
      proposedOnBorderAlone: false,
    })),
  );
});
