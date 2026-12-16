import type { PDFDict, PDFDocument, PDFImage, PDFObject, PDFPage, PDFRef } from "pdf-lib";
import { validatePage } from "./mark-model.js";
import { renderMark, rotatedBounds } from "./mark-render.js";
import type { Layer, Mark, PageMarks } from "./mark-types.js";
import type { Sheet } from "./pdf.js";

type Lib = typeof import("pdf-lib");
const library = (): Promise<Lib> => import(new URL("./vendor/pages.js", import.meta.url).href);
const format = "PlanReviewMark1";
const limit = 96 * 1024 * 1024;

// Stream dictionaries remain uncompressed even inside PDFs with object streams.
// Scan bytes in place. Ordinary imports do not load pdf-lib or copy the document.
function hasMarks(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  const token = new TextEncoder().encode("/" + format);
  for (let pos = bytes.indexOf(token[0]); pos >= 0; pos = bytes.indexOf(token[0], pos + 1)) {
    if (bytes[pos + 1] === token[1] && token.every((c, i) => bytes[pos + i] === c)) return true;
  }
  return false;
}

// An externally moved stamp must remain where its author placed it. Only recover
// the stored upright coordinates when both the page geometry and Rect still agree.
function geometry(page: PDFPage, { PDFName, PDFNumber }: Lib) {
  const unit = page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
  return JSON.stringify([page.getMediaBox(), page.getCropBox(), page.getRotation().angle, unit]);
}
const flags = (mark: Mark, layer: Layer) => 4 | (mark.locked || layer.locked ? 128 | 512 : 0);

// The appearance, its RGB image or even just its soft mask may have changed
// without changing the stamp's bounds or title. Preserve native edits whenever
// the exact bytes we emitted are no longer present. This is a change detector,
// not an authenticity check. Validate untrusted records independently.
async function fingerprint(item: PDFDict, lib: Lib) {
  const { PDFName, PDFDict, PDFStream } = lib;
  const key = PDFName.of;
  const annotation = item.clone();
  annotation.delete(key("PRData"));
  const form = annotation.lookup(key("AP"), PDFDict).lookup(key("N"), PDFStream);
  const image = form.dict
    .lookup(key("Resources"), PDFDict)
    .lookup(key("XObject"), PDFDict)
    .lookup(key("Ink"), PDFStream);
  const mask = image.dict.lookupMaybe(key("SMask"), PDFStream);
  const parts: PDFObject[] = [annotation, form, image];
  if (mask) parts.push(mask);
  const size = parts.reduce((n, part) => n + part.sizeInBytes(), 0);
  if (size > 24 * 1024 * 1024) throw Error("Markup appearance too large.");
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) offset += part.copyBytesInto(bytes, offset);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}

// pdf-lib serializes even unreachable objects. A prior editor may already have
// unlinked stamps from Annots. Follow the current trailer, preserving all shared
// resources, and discard the unreachable objects in the temporary document.
function prune(doc: PDFDocument, lib: Lib) {
  const { PDFRef, PDFArray, PDFStream, PDFDict } = lib;
  function references(stack: PDFObject[]) {
    const visited = new Set<PDFRef>();
    while (stack.length) {
      const value = stack.pop();
      if (value instanceof PDFRef) {
        if (visited.has(value)) continue;
        visited.add(value);
        const object = doc.context.lookup(value);
        if (object) stack.push(object);
      } else if (value instanceof PDFArray) {
        for (const child of value.asArray()) stack.push(child);
      } else if (value instanceof PDFDict || value instanceof PDFStream) {
        for (const child of (value instanceof PDFDict ? value : value.dict).values()) stack.push(child);
      }
    }
    return visited;
  }
  const live = references(Object.values(doc.context.trailerInfo));
  let changed = false;
  for (const [ref] of doc.context.enumerateIndirectObjects()) {
    if (!live.has(ref)) {
      doc.context.delete(ref);
      changed = true;
    }
  }
  return changed;
}

async function detach(doc: PDFDocument, lib: Lib, signal?: AbortSignal) {
  const { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFHexString } = lib;
  const key = PDFName.of;
  const pages = new Map<number, PageMarks>();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    changed = false;
  for (const [index, page] of doc.getPages().entries()) {
    signal?.throwIfAborted();
    const list = page.node.Annots();
    if (!list?.size()) continue;
    const keep = doc.context.obj([]);
    const layers = new Map<string, Layer>();
    const marks: Mark[] = [];
    const ids = new Set<string>();
    // Native replies and popups belong with their original parent annotation.
    const linked = new Set(
      list.asArray().flatMap((item) => {
        const a = doc.context.lookup(item);
        return a instanceof PDFDict ? [a.get(key("IRT")), a.get(key("Parent"))] : [];
      }),
    );
    for (const item of list.asArray()) {
      signal?.throwIfAborted();
      const stamp = doc.context.lookup(item);
      if (stamp instanceof PDFDict) {
        const record = stamp.lookup(key("PRData"));
        if (record instanceof PDFRawStream && record.dict.lookup(key("Type")) === key(format)) {
          // Strip only our edit record from stamps that must stay native.
          stamp.delete(key("PRData"));
          changed = true;
          size += record.getContentsSize();
          if (size > limit) throw Error("Markup data exceeds the editable PDF limit.");
          try {
            if (record.dict.has(key("Filter")) || record.getContentsSize() >= 10 * 1024 * 1024)
              throw Error("Unsupported markup record.");
            const data = JSON.parse(decoder.decode(record.getContents()));
            const validated = validatePage({ marks: [data.mark], layers: [data.layer] });
            const mark = validated.marks[0],
              layer = validated.layers[0];
            const rect = stamp.lookup(key("Rect"), PDFArray);
            const previous = layers.get(layer.id);
            if (
              stamp.lookup(key("Subtype")) === key("Stamp") &&
              stamp.lookup(key("Name")) === key("PlanReview") &&
              !linked.has(item) &&
              !stamp.has(key("Popup")) &&
              stamp.lookup(key("NM"), PDFHexString).decodeText() === "PlanReview-" + mark.id &&
              stamp.lookup(key("Contents"), PDFHexString).asString() ===
                PDFHexString.fromText(mark.text || mark.kind).asString() &&
              data.geometry === geometry(page, lib) &&
              rect.size() === 4 &&
              rect
                .asArray()
                .every((_, i) => Math.abs(rect.lookup(i, PDFNumber).asNumber() - data.rect[i]) < 1e-6) &&
              stamp.lookup(key("F"), PDFNumber).asNumber() === flags(mark, layer) &&
              layer.visible &&
              !ids.has(mark.id) &&
              (!previous || (previous.name === layer.name && previous.locked === layer.locked)) &&
              typeof data.fingerprint === "string" &&
              data.fingerprint === (await fingerprint(stamp, lib))
            ) {
              layers.set(layer.id, layer);
              marks.push(mark);
              ids.add(mark.id);
              continue;
            }
          } catch {
            // Unknown, damaged or externally edited records remain native stamps.
          }
        }
      }
      keep.push(item);
    }
    if (!marks.length) continue;
    pages.set(index + 1, validatePage({ marks, layers: Array.from(layers.values()) }));
    if (keep.size()) page.node.set(key("Annots"), keep);
    else page.node.delete(key("Annots"));
  }
  return { pages, changed };
}

export async function importMarked(data: ArrayBuffer, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const unchanged = { data, pages: new Map<number, PageMarks>() };
  if (!hasMarks(data)) return unchanged;
  const lib = await library();
  const doc = await lib.PDFDocument.load(data, { updateMetadata: false });
  const { pages, changed } = await detach(doc, lib, signal);
  const pruned = prune(doc, lib);
  if (!changed && !pruned) return unchanged;
  const bytes = await doc.save({ updateFieldAppearances: false });
  return { data: new Uint8Array(bytes).buffer, pages };
}

function clipped(mark: Mark, sheet: Sheet) {
  const box = rotatedBounds(mark);
  const x = Math.max(0, box.x - 1),
    y = Math.max(0, box.y - 1);
  const w = Math.min(sheet.width, box.x + box.w + 1) - x;
  const h = Math.min(sheet.height, box.y + box.h + 1) - y;
  if (!(w > 0 && h > 0)) throw Error("A markup is outside the sheet. Move it before exporting.");
  return { x, y, w, h };
}

// The SVG is in upright paper points. Undo intrinsic PDF rotation in the bitmap.
// Both modes then use the same axis-aligned rectangle in PDF user space.
async function appearance(mark: Mark, box: ReturnType<typeof clipped>, angle: number) {
  // Decoding the outer SVG can succeed even if one embedded PNG is truncated.
  // Reject that input instead of exporting the browser's broken-image graphic.
  if (mark.kind === "image") {
    const original = new Image();
    original.src = mark.image!;
    try {
      await original.decode();
    } catch {
      throw Error("Markup image is unreadable. Replace it before exporting.");
    }
  }
  const { x, y, w, h } = box;
  const scale = Math.min(3, 4096 / Math.max(w, h), Math.sqrt(4000000 / (w * h)));
  const width = Math.ceil(w * scale),
    height = Math.ceil(h * scale);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", [x, y, w, h].join(" "));
  svg.setAttribute("preserveAspectRatio", "none");
  svg.append(renderMark(mark));
  const source = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(source);
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = angle % 180 ? height : width;
    canvas.height = angle % 180 ? width : height;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((-angle * Math.PI) / 180);
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("Unable to draw a markup."))),
        "image/png",
      ),
    );
    return await png.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

async function stamp(page: PDFPage, mark: Mark, layer: Layer, rect: number[], image: PDFImage, lib: Lib) {
  const { PDFHexString, PDFName, drawObject } = lib;
  const ctx = page.node.context;
  const form = ctx.formXObject([drawObject(PDFName.of("Ink"))], {
    BBox: [0, 0, 1, 1],
    Resources: { XObject: { Ink: image.ref } },
  });
  const item = ctx.obj({
    Type: "Annot",
    Subtype: "Stamp",
    Name: "PlanReview",
    Rect: rect,
    F: flags(mark, layer),
    AP: { N: ctx.register(form) },
    NM: PDFHexString.fromText("PlanReview-" + mark.id),
    Contents: PDFHexString.fromText(mark.text || mark.kind),
  });
  const raw = new TextEncoder().encode(
    JSON.stringify({
      mark,
      layer,
      rect,
      geometry: geometry(page, lib),
      fingerprint: await fingerprint(item, lib),
    }),
  );
  item.set(PDFName.of("PRData"), ctx.register(ctx.stream(raw, { Type: format })));
  page.node.Annots()!.push(ctx.register(item));
  return raw.byteLength;
}

// Isolate page-local edits even when a PDF shares an array or resources.
export function isolatePage(page: PDFPage, annotations: boolean, lib: Lib) {
  const { PDFArray, PDFName } = lib;
  const key = PDFName.of;
  const node = page.node;
  if (annotations) {
    node.set(key("Annots"), node.Annots()?.clone() ?? node.context.obj([]));
    return;
  }
  const content = node.Contents();
  if (content instanceof PDFArray) node.set(key("Contents"), content.clone());
  const resources = node.Resources()?.clone() ?? node.context.obj({});
  for (const name of ["XObject", "Font", "ExtGState"]) {
    const entry = resources.lookup(key(name));
    if (entry instanceof lib.PDFDict) resources.set(key(name), entry.clone());
  }
  node.set(key("Resources"), resources);
}

export async function exportMarked(file: File, pages: Sheet[], editable: boolean, signal: AbortSignal) {
  signal.throwIfAborted();
  // Unlike slip-sheeting, this path edits an existing PDF in source order.
  const ordered = pages.slice().sort((a, b) => a.page - b.page);
  if (ordered.some((sheet, index) => sheet.page !== index + 1)) throw Error("Source page mismatch.");
  const lib = await library();
  const bytes = await file.arrayBuffer();
  const doc = await lib.PDFDocument.load(bytes, { updateMetadata: false });
  if (hasMarks(bytes)) await detach(doc, lib, signal);
  return saveMarked(doc, ordered, editable, signal, lib);
}

// Sheets are supplied in output order. Always read the source viewport using
// the original page number, even for a reordered or slip-sheeted output set.
export async function saveMarked(
  doc: PDFDocument,
  pages: Sheet[],
  editable: boolean,
  signal: AbortSignal,
  lib: Lib,
  finalize?: () => Promise<void>,
) {
  if (doc.getPageCount() !== pages.length) throw Error("Page count mismatch.");
  let size = 0;
  for (const [index, sheet] of pages.entries()) {
    signal.throwIfAborted();
    if (!sheet.marks?.marks.length) continue;
    const page = doc.getPage(index);
    const { marks, layers } = validatePage(sheet.marks);
    const visible = new Map(layers.filter((l) => l.visible).map((l) => [l.id, l]));
    const proxy = await sheet.doc.getPage(sheet.page);
    const viewport = proxy.getViewport({ scale: 1 });
    isolatePage(page, editable, lib);
    for (const mark of marks) {
      const layer = visible.get(mark.layer);
      if (!layer) continue;
      signal.throwIfAborted();
      const box = clipped(mark, sheet);
      const [x1, y1] = viewport.convertToPdfPoint(box.x, box.y);
      const [x2, y2] = viewport.convertToPdfPoint(box.x + box.w, box.y + box.h);
      const rect = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
      const png = await appearance(mark, box, sheet.rotation);
      signal.throwIfAborted();
      const image = await doc.embedPng(png);
      await image.embed();
      size += png.byteLength;
      if (editable) size += await stamp(page, mark, layer, rect, image, lib);
      else
        page.drawImage(image, {
          x: rect[0],
          y: rect[1],
          width: rect[2] - rect[0],
          height: rect[3] - rect[1],
        });
      if (size > limit)
        throw Error("Markup export too large. Reduce image sizes or export fewer layers.");
    }
  }
  signal.throwIfAborted();
  await finalize?.();
  signal.throwIfAborted();
  prune(doc, lib);
  const result = await doc.save({ updateFieldAppearances: false });
  signal.throwIfAborted();
  return new Blob([new Uint8Array(result)], { type: "application/pdf" });
}
