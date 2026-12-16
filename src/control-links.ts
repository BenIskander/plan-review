import type { TextContent } from "pdfjs-dist/types/src/display/api.js";
import type { CrossLink, PlannedPage, References } from "./control-types.js";

type Rect = CrossLink["rect"];
type Anchor = NonNullable<CrossLink["at"]>;
type Span = {
  start: number;
  end: number;
  x: number;
  y: number;
  ux: number;
  uy: number;
  width: number;
  height: number;
};
type Line = { text: string; spans: Span[] };

// Preserve source offsets for hit rectangles. PDF.js can divide one callout
// into several text objects. Never join across columns or different baselines.
function* lines({ items }: TextContent) {
  let line: Line = { text: "", spans: [] };
  for (const item of items) {
    if (!("str" in item)) continue;
    const {
      str,
      width,
      height,
      transform: [a, b, , , x, y],
    } = item;
    const size = Math.hypot(a, b);
    const usable = item.dir === "ltr" && size > 0 && width > 0 && height > 0;
    if (str.trim() && usable) {
      const ux = a / size,
        uy = b / size;
      const prev = line.spans.at(-1);
      if (prev) {
        const dx = x - prev.x,
          dy = y - prev.y;
        const gap = dx * prev.ux + dy * prev.uy - prev.width;
        const em = Math.min(height, prev.height);
        if (
          ux * prev.ux + uy * prev.uy < 0.995 ||
          Math.abs(dx * prev.uy - dy * prev.ux) > 0.35 * em ||
          gap < -0.5 * em ||
          gap > 1.5 * em
        ) {
          yield line;
          line = { text: "", spans: [] };
        } else if (gap > 0.13 * em && !/\s$/.test(line.text) && !/^\s/.test(str)) line.text += " ";
      }
      const start = line.text.length;
      line.text += str;
      line.spans.push({ start, end: line.text.length, x, y, ux, uy, width, height });
    } else if (str && !str.trim() && line.text) line.text += " ";
    if (item.hasEOL || (str.trim() && !usable)) {
      if (line.spans.length) yield line;
      line = { text: "", spans: [] };
    }
  }
  if (line.spans.length) yield line;
}

// PDF.js exposes the aggregate advance for a run, not individual glyph
// widths. Apportion partial runs by character, then clip to the visible crop.
// Coordinates here already use PDF user space, before /Rotate and /UserUnit.
function bounds(line: Line, match: RegExpExecArray, crop: number[]): Rect | undefined {
  let left = Infinity,
    bottom = Infinity,
    right = -Infinity,
    top = -Infinity;
  const start = match.index,
    end = start + match[0].length;
  for (const s of line.spans) {
    if (s.start >= end) break;
    if (s.end <= start) continue;
    const step = s.width / (s.end - s.start);
    const begin = Math.max(0, start - s.start) * step;
    const finish = Math.min(s.width, (end - s.start) * step);
    for (const u of [begin, finish]) {
      for (const v of [-0.22 * s.height, 0.85 * s.height]) {
        const x = s.x + u * s.ux - v * s.uy;
        const y = s.y + u * s.uy + v * s.ux;
        left = Math.min(left, x);
        bottom = Math.min(bottom, y);
        right = Math.max(right, x);
        top = Math.max(top, y);
      }
    }
  }
  left = Math.max(crop[0], left);
  bottom = Math.max(crop[1], bottom);
  right = Math.min(crop[2], right);
  top = Math.min(crop[3], top);
  if (left < right && bottom < top && Number.isFinite(left + right + bottom + top))
    return [left, bottom, right, top];
}

function put<T>(map: Map<string, T | null>, key: string, value: T) {
  map.set(key, map.has(key) ? null : value);
}

type Callout = Pick<CrossLink, "from" | "text" | "rect"> & { id: string; heading?: string };
const capacity = 50000;

export async function references(pages: PlannedPage[], signal: AbortSignal): Promise<References> {
  const sheets = new Map<string, number | null>();
  const headings: Map<string, Anchor | null>[] = [];
  const calls: Callout[] = [];
  const result: References = { links: [], unresolved: [] };
  let count = 0;
  function checkCapacity() {
    if (++count > capacity) throw Error("Too many drawing references. Split the set or disable links.");
  }
  signal.throwIfAborted();
  for (const [from, { id, sheet }] of pages.entries()) {
    const own = id.trim().toUpperCase();
    if (own) put(sheets, own, from);
    const targets = new Map<string, Anchor | null>();
    headings.push(targets);
    const page = await sheet.doc.getPage(sheet.page);
    try {
      signal.throwIfAborted();
      const content = await page.getTextContent();
      signal.throwIfAborted();
      for (const line of lines(content)) {
        if (/^\s*(?:SHEET|DRAWING)\s+(?:ID|NUMBER|NO\.?)\b/i.test(line.text)) continue;
        // A prefix on a reference like DETAIL 3/A-501 is not a heading.
        const label = /^\s*(DETAIL|SECTION)\s+([A-Z0-9]{1,4})\b(?!\s*\/|[.-]\w)/i.exec(line.text);
        if (label) {
          const rect = bounds(line, label, page.view);
          if (rect) {
            const [left, bottom, right, top] = rect;
            const at: Anchor = [
              page.rotate >= 180 ? right : left,
              page.rotate === 90 || page.rotate === 180 ? bottom : top,
            ];
            const key = label[2].toUpperCase();
            put(targets, label[1].toUpperCase() + " " + key, at);
            // Unqualified 3/A-501 must resolve uniquely across both types.
            put(targets, key, at);
            checkCapacity();
          }
        }
        const pattern =
          /(?<![\w.-])(?:(?:(DETAIL|SECTION)\s+)?([A-Z0-9]{1,4})\s*\/\s*)?([A-Z]{1,3}\s*-\s*\d{3})(?!\w|[.-]\w)/gi;
        for (const match of line.text.matchAll(pattern)) {
          const text = match[0];
          const target = match[3].replace(/\s/g, "").toUpperCase();
          const heading = match[2] && ((match[1] ? match[1] + " " : "") + match[2]).toUpperCase();
          // Project and sheet footers often include "BID SET / A-101".
          if (target === own && (!heading || heading === "SET")) continue;
          // An unsupported or malformed callout must not silently become
          // a whole-sheet jump.
          if (
            line.text.slice(0, match.index).trimEnd().endsWith("/") ||
            line.text
              .slice(match.index + text.length)
              .trimStart()
              .startsWith("/")
          )
            continue;
          const rect = bounds(line, match, page.view);
          if (rect) {
            checkCapacity();
            calls.push({ from, text, rect, id: target, heading });
          }
        }
      }
    } finally {
      page.cleanup();
    }
  }
  for (const { from, text, rect, id, heading } of calls) {
    const to = sheets.get(id);
    if (to == null) {
      result.unresolved.push({
        from,
        text,
        reason: to === null ? "Duplicate sheet ID" : "Sheet absent from set",
      });
    } else if (heading) {
      const at = headings[to].get(heading);
      if (at) result.links.push({ from, to, text, rect, at });
      else
        result.unresolved.push({
          from,
          text,
          reason: at === null ? "Ambiguous heading" : "Heading not found",
        });
    } else result.links.push({ from, to, text, rect });
  }
  return result;
}
