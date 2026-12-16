import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TakePage } from "./takeoff-types.js";
import type { PageMarks } from "./mark-types.js";
import { corners, type Transform } from "./geometry.js";
import { parsePage, type Label } from "./review.js";

const url = (path: string) => new URL("./vendor/" + path, import.meta.url).href;
const pdf: typeof import("pdfjs-dist") = await import(url("pdf.min.mjs"));
pdf.GlobalWorkerOptions.workerSrc = url("pdf.worker.min.mjs");
const pdfWorker = new pdf.PDFWorker({ verbosity: 0 });
const diffWorker = new Worker(new URL("./difference.js", import.meta.url), { type: "module" });
let diffId = 0;
const resources = Promise.all([
  fetch(url("resources.json")).then((r) => r.json()),
  fetch(url("resources.bin")).then((r) => r.arrayBuffer()),
]);
class LocalResources {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const [index, bytes] = await resources;
    const bounds = index[kind + "/" + filename];
    if (!bounds || bytes.byteLength < bounds[1]) throw Error("Missing local PDF resource");
    return new Uint8Array(bytes.slice(bounds[0], bounds[1]));
  }
}

export interface Sheet {
  doc: PDFDocumentProxy;
  page: number;
  width: number;
  height: number;
  rotation: number;
  box: number[];
  label: Label;
  text: string;
  title: string;
  ocr?: string;
  bookmark?: boolean;
  marks?: PageMarks;
  takeoff?: TakePage;
}

// PDF text runs can break inside words, or omit spaces between adjacent words.
type Run = { str: string; transform: number[]; width: number; height: number; hasEOL: boolean };
export function lines(items: Run[]) {
  const out: string[] = [];
  let line = "",
    prev: Run | undefined;
  for (const item of items) {
    if (prev && item.str) {
      const [a, b, , , x, y] = prev.transform;
      const dx = item.transform[4] - x,
        dy = item.transform[5] - y;
      const size = Math.hypot(a, b) || 1;
      const across = (dx * a + dy * b) / size - prev.width;
      const down = Math.abs(dx * b - dy * a) / size;
      // An explicit space can span columns and have a synthetic advance.
      // Keep its neighbors on one line when their baselines agree.
      if (down > size * 0.38 || (!/\s$/.test(line) && (across < -size || across > size * 5))) {
        out.push(line);
        line = "";
      } else if (across > size * 0.13 && !/\s$/.test(line) && !/^\s/.test(item.str)) {
        line += " ";
      }
    }
    line += item.str;
    if (item.str.trim()) prev = item;
    if (item.hasEOL) {
      out.push(line);
      line = "";
      prev = undefined;
    }
  }
  if (line) out.push(line);
  return out;
}

export class InputError extends Error {}

export async function openDocument(
  data: ArrayBuffer,
  tasks: PDFDocumentLoadingTask[],
  update: (s: string) => void,
  role: string,
) {
  const task = pdf.getDocument({
    data,
    worker: pdfWorker,
    verbosity: 0,
    stopAtErrors: true,
    cMapUrl: url("cmaps/"),
    cMapPacked: true,
    useWorkerFetch: false,
    BinaryDataFactory: LocalResources,
    standardFontDataUrl: url("standard_fonts/"),
    wasmUrl: url("wasm/"),
    iccUrl: url("iccs/"),
    useSystemFonts: false,
    enableXfa: false,
    canvasMaxAreaInBytes: 32_000_000,
  });
  tasks.push(task);
  try {
    const doc = await task.promise;
    if (!doc.numPages) throw new InputError("This PDF contains no pages.");
    const pages: Sheet[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      update("Reading " + role + " · " + page + " / " + doc.numPages);
      const proxy = await doc.getPage(page);
      const { width, height } = proxy.getViewport({ scale: 1 });
      if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
        throw new InputError("Invalid page size.");
      const content = await proxy.getTextContent();
      const runs = content.items.filter((item) => "str" in item) as Run[];
      const text = lines(runs);
      const label = parsePage(text);
      pages.push({
        doc,
        page,
        width,
        height,
        rotation: proxy.rotate,
        box: proxy.view.map((v) => v * proxy.userUnit),
        label,
        text: text.join("\n"),
        title: sheetTitle(text),
      });
      proxy.cleanup();
    }
    return pages;
  } catch (error) {
    if (error instanceof InputError) throw error;
    if (error instanceof Error && error.name === "PasswordException") {
      throw new InputError("This PDF is password-protected. Choose an unlocked copy.");
    }
    throw new InputError("Could not read the " + role + " PDF. Choose a complete, unencrypted PDF.");
  }
}

export function sheetTitle(lines: string[]) {
  const matches = lines
    .map((line) =>
      line
        .trim()
        .match(/^(?:SHEET TITLE|DRAWING TITLE)\s*[:\-]?\s+(.+)/i)?.[1]
        ?.trim(),
    )
    .filter(Boolean);
  // Some title blocks use widely tracked capitals above a two-line title.
  for (const [index, line] of lines.entries()) {
    if (!/^(SHEETTITLE|DRAWINGTITLE)$/i.test(line.replace(/\s/g, ""))) continue;
    const parts: string[] = [];
    for (const item of lines.slice(index + 1, index + 3)) {
      const value = item.trim();
      if (
        !value ||
        value.length > 100 ||
        /^(SHEET ID|BUILDING |PROJECT |ISSUE DATE|REVISION|SCALE|PLOT SIZE)/i.test(value)
      )
        break;
      parts.push(value);
    }
    if (parts.length) matches.push(parts.join(" "));
  }
  return matches.length === 1 ? matches[0] || "" : "";
}

export function aligned(a: Sheet, b: Sheet) {
  return a.rotation === b.rotation && a.box.every((v, i) => Math.abs(v - b.box[i]) < 0.01);
}

export function dimensions(page: Sheet, angle: number) {
  return angle % 180 ? { w: page.height, h: page.width } : { w: page.width, h: page.height };
}

export type Area = { scale: number; x: number; y: number; w: number; h: number; angle: number };
// Paint outside the transformed crop separately. Blank margins in one issue
// must never appear as removed or added linework in the comparison.
export function maskOutside(
  canvas: HTMLCanvasElement,
  sheet: Sheet,
  area: Area,
  m: Transform,
  hatch = false,
) {
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  for (const [i, p] of corners(sheet, m).entries()) {
    const x = p.x * area.scale - area.x,
      y = p.y * area.scale - area.y;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip("evenodd");
  ctx.fillStyle = "#dce3eb";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (hatch) {
    ctx.beginPath();
    for (let x = -canvas.height; x < canvas.width; x += 14) {
      ctx.moveTo(x, canvas.height);
      ctx.lineTo(x + canvas.height, 0);
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#b4c1cf";
    ctx.stroke();
  }
  ctx.restore();
}
export async function raster(sheet: Sheet, area: Area, signal: AbortSignal, map?: Transform) {
  signal.throwIfAborted();
  const proxy: PDFPageProxy = await sheet.doc.getPage(sheet.page);
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(area.w));
  canvas.height = Math.max(1, Math.ceil(area.h));
  const viewport = proxy.getViewport({
    scale: area.scale,
    rotation: (sheet.rotation + (map ? 0 : area.angle)) % 360,
  });
  const task = proxy.render({
    canvas,
    viewport,
    transform: map
      ? [map.a, map.b, -map.b, map.a, map.x * area.scale - area.x, map.y * area.scale - area.y]
      : [1, 0, 0, 1, -area.x, -area.y],
    background: "white",
  });
  const stop = () => task.cancel();
  signal.addEventListener("abort", stop, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    if (map) maskOutside(canvas, sheet, area, map);
    return canvas;
  } finally {
    signal.removeEventListener("abort", stop);
    proxy.cleanup();
  }
}

// Keep only one visible comparison. Transfer the pixel arrays off the UI thread.
export function difference(a: HTMLCanvasElement, b: HTMLCanvasElement, signal: AbortSignal) {
  return new Promise<HTMLCanvasElement>((resolve, reject) => {
    signal.throwIfAborted();
    const { width, height } = a;
    const pixels = (c: HTMLCanvasElement) =>
      c.getContext("2d")!.getImageData(0, 0, width, height).data.buffer;
    const old = pixels(a),
      incoming = pixels(b);
    const id = ++diffId;
    const finish = () => {
      diffWorker.onmessage = null;
      diffWorker.onerror = null;
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      finish();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    diffWorker.onerror = () => {
      finish();
      reject(Error("Comparison failed"));
    };
    diffWorker.onmessage = (e) => {
      if (e.data.id !== id) return;
      finish();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas
        .getContext("2d")!
        .putImageData(
          new ImageData(new Uint8ClampedArray(e.data.pixels as ArrayBuffer), width, height),
          0,
          0,
        );
      resolve(canvas);
    };
    diffWorker.postMessage([old, incoming, id], [old, incoming]);
  });
}
