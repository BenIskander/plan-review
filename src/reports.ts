import type { PDFFont, PDFPage, RGB } from "pdf-lib";
import type { ComparisonPage, Settings } from "./comparison-types.js";
import { field } from "./review.js";

function counts(page: ComparisonPage) {
  const result = { Added: 0, Removed: 0, Modified: 0 };
  for (const region of page.regions) result[region.kind]++;
  return result;
}

// Page totals appear exactly once. Region rows refer to top-left raster
// coordinates, independent of the zoom and the PDF report's paper size.
export function reportCSV(pages: ComparisonPage[], settings: Settings): string {
  const header = [
    "record",
    "sheet_id",
    "original_page",
    "incoming_page",
    "status",
    "alignment",
    "added_pixels",
    "removed_pixels",
    "added_regions",
    "removed_regions",
    "modified_regions",
    "truncated",
    "image_width_px",
    "image_height_px",
    "region",
    "kind",
    "x_px",
    "y_px",
    "width_px",
    "height_px",
    "region_added_pixels",
    "region_removed_pixels",
    "show_original",
    "show_incoming",
    "opacity",
    "threshold",
    "min_pixels",
    "clouds",
  ];
  const lines = [header.join(",")];
  const options = [
    settings.original,
    settings.incoming,
    settings.opacity,
    settings.threshold,
    settings.minPixels,
    settings.clouds,
  ];
  for (const page of pages) {
    const ref = [page.id, page.originalPage ?? "", page.incomingPage, page.status, page.alignment];
    const total = counts(page);
    const dimensions = [page.truncated, page.width || "", page.height || ""];
    const totals = [page.added, page.removed, total.Added, total.Removed, total.Modified];
    const blank = (n: number) => Array<string>(n).fill("");
    const row = (cells: (string | boolean | number)[]) => {
      lines.push(cells.map((cell) => field(String(cell))).join(","));
    };
    row([
      "Page",
      ...ref,
      // CSV-only exports intentionally avoid encoding the overlay PNG.
      ...(/^Skipped/i.test(page.status) ? blank(5) : totals),
      ...dimensions,
      ...blank(8),
      ...options,
    ]);
    page.regions.forEach((r, i) => {
      row([
        "Region",
        ...ref,
        ...blank(5),
        ...dimensions,
        i + 1,
        r.kind,
        r.x,
        r.y,
        r.w,
        r.h,
        r.added,
        r.removed,
        ...options,
      ]);
    });
  }
  return lines.join("\r\n") + "\r\n";
}

// Built-in Helvetica avoids external font requests. Keep the original Unicode
// values in the CSV and indicate clipped text explicitly in the field copy.
function label(text: string, font: PDFFont, size: number, width: number) {
  const safe = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[–—−]/g, "-")
    .replace(/°/g, " deg")
    .replace(/[·•]/g, " / ")
    .replace(/→/g, "->")
    .replace(/\s+/g, " ")
    .replace(/[^ -~]/gu, "?")
    .trim();
  if (font.widthOfTextAtSize(safe, size) <= width) return safe;
  let start = 0,
    end = safe.length;
  while (start + 1 < end) {
    const mid = Math.floor((start + end) / 2);
    if (font.widthOfTextAtSize(safe.slice(0, mid) + "...", size) <= width) start = mid;
    else end = mid;
  }
  return safe.slice(0, start) + "...";
}

export async function reportPDF(
  pages: ComparisonPage[],
  settings: Settings,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  const { PDFDocument, StandardFonts, rgb }: typeof import("pdf-lib") = await import(
    new URL("./vendor/pages.js", import.meta.url).href
  );
  signal?.throwIfAborted();
  async function finishPage() {
    // Let the browser dispatch Cancel even when every pdf-lib promise resolves immediately.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
  }
  const doc = await PDFDocument.create();
  doc.setTitle("Plan Review | Drawing comparison");
  doc.setCreator("Plan Review");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.09, 0.15, 0.22),
    ink = rgb(0.14, 0.22, 0.31),
    muted = rgb(0.29, 0.37, 0.45);
  const blue = rgb(0.04, 0.32, 0.65),
    red = rgb(0.68, 0.14, 0.13),
    white = rgb(1, 1, 1);
  const tint = rgb(0.94, 0.96, 0.98),
    rule = rgb(0.79, 0.84, 0.89);
  const show = (v: boolean) => (v ? "on" : "off");
  const filters =
    "Original " +
    show(settings.original) +
    "    /    Incoming " +
    show(settings.incoming) +
    "    /    Incoming opacity " +
    Math.round(settings.opacity * 100) +
    "%    /    Threshold " +
    settings.threshold +
    "    /    Minimum " +
    settings.minPixels +
    " px    /    Clouds " +
    show(settings.clouds);
  const perCover = 13;
  const covers = Math.max(1, Math.ceil(pages.length / perCover));
  const checked = pages.filter((p) => p.image?.length).length;
  const pageCount = covers + checked;
  const ref = (page: ComparisonPage) =>
    "Original p. " + (page.originalPage ?? "-") + "   /   Incoming p. " + page.incomingPage;

  function pageLayout(page: PDFPage, number: number, section: string) {
    const { width: w, height: h } = page.getSize();
    function bar(x: number, top: number, width: number, height: number, color: RGB) {
      page.drawRectangle({ x, y: h - top - height, width, height, color });
    }
    function text(
      value: string,
      x: number,
      top: number,
      size: number,
      width: number,
      color: RGB = ink,
      font = regular,
    ) {
      page.drawText(label(value, font, size, width), { x, y: h - top, size, font, color });
    }
    bar(0, 0, w, 30, navy);
    text("PLAN REVIEW", 24, 19, 10, 90, white, bold);
    text(section, 122, 19, 9, w - 240, white);
    text("Sheet " + number + " / " + pageCount, w - 98, 19, 9, 80, white, bold);
    bar(24, h - 37, w - 48, 1, rule);
    text(
      "Visual evidence only. Confirm sheet identity, alignment and changes against the issued documents.",
      24,
      h - 19,
      8,
      w - 158,
      muted,
    );
    text("NO APPROVAL", w - 104, h - 19, 9, 94, red, bold);
    return { text, bar, w, h };
  }

  let next = covers + 1;
  for (let n = 0; n < covers; n++) {
    const { text, bar, w } = pageLayout(doc.addPage([792, 612]), n + 1, "DRAWING COMPARISON   /   INDEX");
    text("Comparison report", 24, 65, 21, 300, navy, bold);
    text(
      checked +
        " checked    /    " +
        (pages.length - checked) +
        " skipped    /    " +
        pages.length +
        " incoming",
      420,
      64,
      12,
      w - 444,
      blue,
      bold,
    );
    text(filters, 24, 88, 10, w - 48);
    text(
      "Counts include hidden layers. Modified regions contain added and removed ink. Hatching marks areas with no overlap.",
      24,
      108,
      10,
      w - 48,
      muted,
    );
    bar(24, 127, w - 48, 24, navy);
    const columns = [32, 119, 169, 222, 554, 605, 660, 733];
    ["Sheet ID", "Orig.", "In.", "Status and alignment", "Added", "Removed", "Modified", "PDF"].forEach(
      (name, i) => {
        text(name, columns[i], 143, 8.5, 70, white, bold);
      },
    );
    if (!pages.length) text("No pages supplied for comparison.", 32, 177, 11, 400, muted);
    pages.slice(n * perCover, (n + 1) * perCover).forEach((item, i) => {
      const y = 152 + 30 * i;
      if (i % 2 === 0) bar(24, y, w - 48, 30, tint);
      const included = !!item.image?.length;
      const c = counts(item);
      text(item.id || "Unknown", columns[0], y + 18, 10, 83, ink, bold);
      text(String(item.originalPage ?? "-"), columns[1], y + 18, 9, 43);
      text(String(item.incomingPage), columns[2], y + 18, 9, 43);
      text(
        (item.truncated ? "* " : "") +
          (included || /^Skipped/i.test(item.status) ? "" : "Skipped / ") +
          item.status,
        columns[3],
        y + 12,
        9,
        322,
        included ? blue : red,
        bold,
      );
      text(item.alignment || "No alignment evidence", columns[3], y + 24, 8.5, 322, muted);
      const metrics = included ? [c.Added, c.Removed, c.Modified, next++] : ["-", "-", "-", "-"];
      metrics.forEach((value, j) => {
        text(String(value), columns[4 + j], y + 18, 9, 35, ink, bold);
      });
    });
    text(
      (pages.some((item) => item.truncated) ? "* Region list truncated. Inspect the full sheet. " : "") +
        "CSV includes full text and region bounds in pixels from the top left of each image.",
      24,
      562,
      9,
      w - 48,
      muted,
    );
    await finishPage();
  }

  let detail = covers;
  for (const item of pages) {
    if (!item.image?.length) continue;
    const image = await doc.embedPng(item.image);
    // Release this page's decoded pixel buffers before decoding the next overlay.
    await image.embed();
    const page = doc.addPage(image.width >= image.height ? [792, 612] : [612, 792]);
    const { text, bar, w, h } = pageLayout(page, ++detail, "DRAWING COMPARISON   /   OVERLAY");
    text(item.id || "Unknown sheet", 24, 57, 17, w - 304, navy, bold);
    text(ref(item), w - 266, 56, 11, 246, blue, bold);
    text(item.status + "   /   " + (item.alignment || "No alignment evidence"), 24, 76, 10, w - 48, ink);
    const c = counts(item);
    text(
      "Regions    /    Added " +
        c.Added +
        "    /    Removed " +
        c.Removed +
        "    /    Modified " +
        c.Modified +
        (item.truncated ? "    /    Truncated - inspect full sheet" : ""),
      24,
      94,
      10,
      w - 48,
      item.truncated ? red : ink,
      bold,
    );
    const frame = { x: 24, y: 87, width: w - 48, height: h - 193 };
    page.drawRectangle({ ...frame, borderWidth: 0.7, borderColor: rule, color: white });
    const { width, height } = image.scaleToFit(frame.width - 4, frame.height - 4);
    page.drawImage(image, {
      x: (w - width) / 2,
      y: frame.y + (frame.height - height) / 2,
      width,
      height,
    });
    text(filters, 24, h - 68, 9, w - 48, muted);
    bar(24, h - 56, 8, 8, blue);
    text("Added ink", 38, h - 49, 9, 78, blue, bold);
    bar(119, h - 56, 8, 8, red);
    text("Removed ink", 133, h - 49, 9, 92, red, bold);
    text(
      "Raster " + image.width + " x " + image.height + " px    /    Do not scale from this report.",
      238,
      h - 49,
      9,
      w - 262,
      muted,
    );
    await finishPage();
  }
  const bytes = await doc.save();
  signal?.throwIfAborted();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}
