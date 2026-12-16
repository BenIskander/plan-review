import type { Point } from "./mark-types.js";
import type { Sheet } from "./pdf.js";
export type Line = { start: Point; end: Point; length: number };
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

// PDF.js 6.5 packs constructPath in DrawOPS order, separate from its public OPS.
// Skip unfamiliar paths. Only straight, stroked segments can provide evidence.
function edges(path: Float32Array, matrix: DOMMatrix, add: (p: Point, q: Point) => void) {
  let first: Point | undefined, last: Point | undefined;
  for (let i = 0; i < path.length;) {
    const command = path[i++];
    if (command === 4) {
      if (last && first) add(last, first);
      last = first;
      continue;
    }
    if (command === 2)
      i += 4; // Cubic control points.
    else if (command === 3)
      i += 2; // Quadratic control point.
    else if (command !== 0 && command !== 1) return;
    if (i + 1 >= path.length) return;
    const { x, y } = matrix.transformPoint({ x: path[i++], y: path[i++] });
    const point = { x, y };
    if (command === 0) first = point;
    if (command === 1 && last) add(last, point);
    last = point;
  }
}

export async function strokes(sheet: Sheet, signal: AbortSignal, minimum: number, limit = 20000) {
  const { OPS }: typeof import("pdfjs-dist") = await import(
    new URL("./vendor/pdf.min.mjs", import.meta.url).href
  );
  const page = await sheet.doc.getPage(sheet.page);
  try {
    signal.throwIfAborted();
    const { fnArray, argsArray } = await page.getOperatorList();
    signal.throwIfAborted();
    const strokes = [
      OPS.stroke,
      OPS.closeStroke,
      OPS.fillStroke,
      OPS.eoFillStroke,
      OPS.closeFillStroke,
      OPS.closeEOFillStroke,
    ];
    let matrix = new DOMMatrix(page.getViewport({ scale: 1 }).transform);
    const stack: DOMMatrix[] = [],
      lines: Line[] = [];
    const inside = (p: Point) => p.x >= 0 && p.y >= 0 && p.x <= sheet.width && p.y <= sheet.height;

    const add = (start: Point, end: Point) => {
      if (!inside(start) || !inside(end)) return;
      const length = distance(start, end);
      if (length >= minimum && lines.length <= limit) lines.push({ start, end, length });
    };
    for (let i = 0; i < fnArray.length; i++) {
      const op = fnArray[i],
        args = argsArray[i];
      if (op === OPS.save || op === OPS.paintFormXObjectBegin) stack.push(matrix);
      if (op === OPS.restore || op === OPS.paintFormXObjectEnd) {
        const prior = stack.pop();
        if (!prior) return [];
        matrix = prior;
      } else if (op === OPS.transform || (op === OPS.paintFormXObjectBegin && args[0])) {
        matrix = matrix.multiply(new DOMMatrix(op === OPS.transform ? args : args[0]));
      } else if (op === OPS.constructPath && strokes.includes(args[0])) {
        for (const path of args[1]) if (path instanceof Float32Array) edges(path, matrix, add);
      }
      if (lines.length > limit) return [];
    }

    return lines;
  } finally {
    page.cleanup();
  }
}
export async function snapTargets(sheet: Sheet, signal: AbortSignal): Promise<Point[]> {
  const points = new Map<string, Point>();
  for (const { start, end } of await strokes(sheet, signal, 1, 30000)) {
    for (const p of [start, end, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }]) {
      points.set(Math.round(p.x * 100) + "/" + Math.round(p.y * 100), p);
    }
  }
  return Array.from(points.values());
}
