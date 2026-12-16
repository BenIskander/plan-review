import { test, expect } from "@playwright/test";

test("Comparison PDF releases decoded overlays one at a time and honors Stop", async ({ page }) => {
  await page.goto("./");
  const result = await page.evaluate(async () => {
    const { PDFDocument } = await import("./vendor/pages.js");
    const { reportPDF } = await import("./reports.js");
    const canvas = document.createElement("canvas");
    canvas.width = 1834;
    canvas.height = 1310;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeRect(10, 10, 1800, 1270);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const image = new Uint8Array(await png.arrayBuffer());
    const pages = Array.from({ length: 6 }, (_, i) => ({
      id: "A-" + (101 + i),
      originalPage: i + 1,
      incomingPage: i + 1,
      status: "Synthetic overlay",
      alignment: "Matching page boxes",
      width: canvas.width,
      height: canvas.height,
      image,
      regions: [],
      added: 0,
      removed: 0,
      truncated: false,
    }));
    const settings = {
      original: true,
      incoming: true,
      opacity: 1,
      threshold: 20,
      minPixels: 12,
      clouds: true,
    };

    // Observe the pinned pdf-lib decoder's live RGB arrays. This measures only
    // buffers still held by the embedder, independent of browser GC timing.
    const retained = (images) =>
      images.reduce((n, img) => n + (img.embedder?.image?.rgbChannel?.byteLength ?? 0), 0);
    const deferred = await PDFDocument.create();
    const baseline = [];
    for (const item of pages) baseline.push(await deferred.embedPng(item.image));
    const deferredBytes = retained(baseline);
    for (const img of baseline) await img.embed();

    const original = PDFDocument.prototype.embedPng;
    const observed = [];
    let peak = 0;
    let stop;
    PDFDocument.prototype.embedPng = async function (bytes) {
      const img = await original.call(this, bytes);
      observed.push(img);
      peak = Math.max(peak, retained(observed));
      // A browser interaction runs in a later task. Cancellation must interrupt
      // assembly before the next page instead of merely discarding the final PDF.
      if (stop && observed.length === 1) setTimeout(() => stop.abort(), 0);
      return img;
    };
    try {
      const pdf = await reportPDF(pages, settings);
      const reopened = await PDFDocument.load(await pdf.arrayBuffer());
      const completed = { count: observed.length, peak, finalBytes: retained(observed) };
      observed.length = 0;
      stop = new AbortController();
      const cancel = async (signal) => {
        try {
          await reportPDF(pages, settings, signal);
          return "Completed";
        } catch (error) {
          return error.name;
        }
      };
      const early = await cancel(AbortSignal.abort());
      const earlyCount = observed.length;
      const during = await cancel(stop.signal);
      return {
        completed,
        deferredBytes,
        pages: reopened.getPageCount(),
        early,
        earlyCount,
        during,
        interruptedCount: observed.length,
        interruptedBytes: retained(observed),
      };
    } finally {
      PDFDocument.prototype.embedPng = original;
    }
  });
  const rgbBytes = 1834 * 1310 * 3;
  expect(result.deferredBytes).toBe(6 * rgbBytes);
  expect(result.completed).toEqual({ count: 6, peak: rgbBytes, finalBytes: 0 });
  expect(result.pages).toBe(7); // One index plus six overlays.
  expect(result.early).toBe("AbortError");
  expect(result.earlyCount).toBe(0);
  expect(result.during).toBe("AbortError");
  expect(result.interruptedCount).toBe(1);
  expect(result.interruptedBytes).toBe(0);
  console.log(
    "Six overlays · decoded RGB bytes held by pdf-lib",
    result.deferredBytes,
    "deferred /",
    result.completed.peak,
    "eager peak",
  );
});
