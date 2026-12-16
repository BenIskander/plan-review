import type { PDFDocument, PDFFont, PDFPage } from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";
import type { Tab } from "./session.js";
import type { CrossLink, OutputSettings, PlannedPage } from "./control-types.js";
import { assemble } from "./organize.js";
import { isolatePage, saveMarked } from "./mark-pdf.js";

type Lib = typeof import("pdf-lib");

// Place the banner in upright crop coordinates, then convert the two origins
// to raw page space. PDF drawing lengths, unlike viewport lengths, exclude UserUnit.
function banner(page: PDFPage, proxy: PDFPageProxy, text: string, font: PDFFont, lib: Lib) {
  const view = proxy.getViewport({ scale: 1 });
  const unit = proxy.userUnit;
  // The emitted text operator has no kerning adjustments.
  const advance = Array.from(text).reduce((n, ch) => n + font.widthOfTextAtSize(ch, 1), 0);
  const size = Math.min(
    32,
    Math.max(14, Math.min(view.width, view.height) / 50),
    (view.width * 0.8) / (advance + 1.2),
    view.height / 6,
  );
  const width = size * (advance + 1.2);
  const left = view.width - width - size * 0.65;
  const origin = (x: number, y: number) => {
    const [u, v] = view.convertToPdfPoint(x, y);
    return { x: u, y: v, rotate: lib.degrees(proxy.rotate) };
  };
  const color = lib.rgb(0.72, 0.08, 0.14);
  isolatePage(page, false, lib);
  page.drawRectangle({
    ...origin(left, 2.45 * size),
    width: width / unit,
    height: (1.8 * size) / unit,
    borderColor: color,
    borderWidth: (size * 0.09) / unit,
    color: lib.rgb(1, 1, 1),
    opacity: 0.85,
  });
  page.drawText(text, { ...origin(left + 0.6 * size, 1.9 * size), font, size: size / unit, color });
}

function inside([left, bottom, right, top]: number[], [x, y]: number[]) {
  return Number.isFinite(x) && Number.isFinite(y) && x >= left && x <= right && y >= bottom && y <= top;
}

// Only local destinations on reviewed output pages are allowed. Never copy
// an action or a page reference from the incoming file.
function crossLinks(doc: PDFDocument, links: CrossLink[], crops: Map<number, number[]>, lib: Lib) {
  const prepared = new Set<number>();
  const ctx = doc.context;
  for (const { from, to, text, rect, at } of links) {
    const src = crops.get(from),
      dest = crops.get(to);
    const [x1, y1, x2, y2] = rect;
    if (
      !src ||
      !dest ||
      !(x1 < x2 && y1 < y2) ||
      !inside(src, [x1, y1]) ||
      !inside(src, [x2, y2]) ||
      (at && !inside(dest, at))
    )
      throw Error("A reference is outside the selected pages. Review the links.");
    const page = doc.getPage(from);
    if (!prepared.has(from)) {
      isolatePage(page, true, lib);
      prepared.add(from);
    }
    const target = doc.getPage(to).ref;
    const item = ctx.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: rect,
      Border: [0, 0, 0],
      Contents: lib.PDFHexString.fromText(text),
      Dest: at ? [target, "XYZ", at[0], at[1], null] : [target, "Fit"],
    });
    page.node.Annots()!.push(ctx.register(item));
  }
}

export async function produce(
  tab: Tab,
  pages: PlannedPage[],
  settings: OutputSettings,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted();
  const { stamp, labels, flatten, links } = settings;
  if (!pages.length) throw Error("Select at least one page.");
  if (stamp && (!/^[ -~]{1,48}$/.test(stamp) || stamp !== stamp.trim()))
    throw Error("Use up to 48 printable ASCII characters for the stamp.");
  const group = pages.map(({ original, index, sheet }) => {
    const file = original ? tab.source.original : tab.source.incoming;
    const source = (original ? tab.original : tab.incoming)[index];
    if (!file || !source || source.doc !== sheet.doc || sheet.page !== index + 1)
      throw Error("The source set changed. Preview the issue again.");
    return { file, index };
  });
  const lib: Lib = await import(new URL("./vendor/pages.js", import.meta.url).href);
  const doc = await assemble(group, lib, signal);
  if (labels) {
    const nums = pages.flatMap(({ id }, i) => [
      i,
      { P: lib.PDFHexString.fromText(id.trim() || "p." + (i + 1)) },
    ]);
    doc.catalog.set(lib.PDFName.of("PageLabels"), doc.context.obj({ Nums: nums }));
  }
  return saveMarked(
    doc,
    pages.map((p) => p.sheet),
    !flatten,
    signal,
    lib,
    async () => {
      if (!stamp && !links.length) return;
      const font = stamp ? await doc.embedFont(lib.StandardFonts.HelveticaBold) : undefined;
      const linked = new Set(links.flatMap(({ from, to }) => [from, to]));
      const crops = new Map<number, number[]>();
      for (const [i, { sheet }] of pages.entries()) {
        if (!font && !linked.has(i)) continue;
        signal.throwIfAborted();
        const proxy = await sheet.doc.getPage(sheet.page);
        if (font) banner(doc.getPage(i), proxy, stamp, font, lib);
        crops.set(i, proxy.view);
      }
      crossLinks(doc, links, crops, lib);
    },
  );
}
