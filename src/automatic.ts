import {
  apply,
  assess,
  scaleOf,
  solve,
  type Landmarks,
  type Pair,
  type Point,
  type Transform,
} from "./geometry.js";
import { raster, type Sheet } from "./pdf.js";

type Line = { start: Point; end: Point; length: number };
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const short = (sheet: Sheet) => Math.min(sheet.width, sheet.height);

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

async function segments(sheet: Sheet, signal: AbortSignal) {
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
    const minimum = short(sheet) * 0.055;
    const add = (start: Point, end: Point) => {
      if (!inside(start) || !inside(end)) return;
      const length = distance(start, end);
      if (length >= minimum) lines.push({ start, end, length });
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
      if (lines.length > 20000) return [];
    }
    // A coincident restroke is a single observation.
    const result: Line[] = [];
    for (const line of lines.sort((a, b) => b.length - a.length)) {
      if (!result.some((l) => matches(line.start, line.end, l, 0.5))) result.push(line);
      if (result.length === 48) break;
    }
    return result;
  } finally {
    page.cleanup();
  }
}

function matches(p: Point, q: Point, line: Line, r: number) {
  const near = (a: Point, b: Point) => Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r;
  return (near(p, line.start) && near(q, line.end)) || (near(p, line.end) && near(q, line.start));
}

type MatchedLine = [Pair, Pair];
type Candidate = { map: Transform; lines: MatchedLine[]; score: number };

function support(map: Transform, original: Line[], incoming: Line[], radius: number): Candidate {
  const lines: MatchedLine[] = [];
  const used = new Set<Line>();
  for (const { start, end } of incoming) {
    const a = apply(map, start),
      b = apply(map, end);
    const line = original.find((l) => !used.has(l) && matches(a, b, l, radius));
    if (!line) continue;
    used.add(line);
    // Keep the observed endpoints, never a projected position as the check.
    const direct = distance(a, line.start) < distance(a, line.end);
    lines.push([
      [direct ? line.start : line.end, start],
      [direct ? line.end : line.start, end],
    ]);
  }
  return { map, lines, score: used.size };
}

// Check whole segments, including frames drawn with several strokes per edge.
// A grid line between two opposite edges is interior evidence, too.
function frameOnly(lines: MatchedLine[], side: 0 | 1, tolerance: number) {
  const points = lines.flat().map((pair) => pair[side]);
  const onEdge = (axis: "x" | "y") => {
    const values = points.map((p) => p[axis]);
    const low = Math.min(...values) + tolerance;
    const high = Math.max(...values) - tolerance;
    return (a: Point, b: Point) =>
      (a[axis] <= low && b[axis] <= low) || (a[axis] >= high && b[axis] >= high);
  };
  const vertical = onEdge("x"),
    horizontal = onEdge("y");
  return lines.every(([a, b]) => vertical(a[side], b[side]) || horizontal(a[side], b[side]));
}

function landmarks(pairs: Pair[]): Landmarks | undefined {
  let span = 0,
    first: Pair | undefined,
    second: Pair | undefined;
  for (const a of pairs)
    for (const b of pairs) {
      const d = distance(a[0], b[0]);
      if (d > span) {
        span = d;
        first = a;
        second = b;
      }
    }
  if (!first || !second) return;
  let best = 0,
    check: Pair | undefined;
  const p = first[0],
    q = second[0];
  for (const pair of pairs) {
    const r = pair[0];
    const area = Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x));
    if (area > best) {
      best = area;
      check = pair;
    }
  }
  return check ? [first, second, check] : undefined;
}

// Verify visible ink too. Repeated title blocks or clipped linework alone
// are insufficient evidence that the contents of both plans agree.
async function sample(sheet: Sheet, signal: AbortSignal) {
  const scale = 960 / Math.max(sheet.width, sheet.height);
  const canvas = await raster(
    sheet,
    { scale, w: sheet.width * scale, h: sheet.height * scale, x: 0, y: 0, angle: 0 },
    signal,
  );
  const { width, height } = canvas;
  const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  const dark = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    const i = 4 * (y * width + x);
    return data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19 < 210 * 256;
  };
  return { scale, width, height, dark };
}

type Sample = Awaited<ReturnType<typeof sample>>;
function visible(image: Sample, point: Point) {
  const x = Math.floor(point.x * image.scale),
    y = Math.floor(point.y * image.scale);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (image.dark(x + i, y + j)) return true;
  return false;
}

function overlap(a: Sample, b: Sample, map: Transform) {
  let total = 0,
    common = 0;
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < b.width; x++) {
      if (!b.dark(x, y)) continue;
      total++;
      const p = apply(map, { x: (x + 0.5) / b.scale, y: (y + 0.5) / b.scale });
      const i = Math.floor(p.x * a.scale),
        j = Math.floor(p.y * a.scale);
      if (a.dark(i, j) || a.dark(i - 1, j) || a.dark(i + 1, j) || a.dark(i, j - 1) || a.dark(i, j + 1))
        common++;
    }
  return total > 64 && common / total > 0.38;
}

export async function suggest(
  original: Sheet,
  incoming: Sheet,
  signal: AbortSignal,
): Promise<Landmarks | undefined> {
  signal.throwIfAborted();
  const a = await segments(original, signal),
    b = await segments(incoming, signal);
  if (Math.min(a.length, b.length) < 4) return;
  const radius = Math.min(1.5, short(original) * 0.001);
  const proposals: Candidate[] = [];
  const minimum = Math.max(4, Math.ceil(Math.max(a.length, b.length) * 0.5));
  for (const line of a.slice(0, 16))
    for (const other of b.slice(0, 16)) {
      if (line.length < short(original) * 0.1 || other.length < short(incoming) * 0.1) continue;
      for (const reverse of [false, true]) {
        const map = solve(
          [line.start, reverse ? other.end : other.start],
          [line.end, reverse ? other.start : other.end],
        );
        // Ambiguous half-turns are common on rectangular sheets. Require
        // roughly upright input in displayed crop coordinates.
        if (map.a <= Math.abs(map.b) || scaleOf(map) < 0.1 || scaleOf(map) > 10) continue;
        const close = proposals.some(
          (c) =>
            Math.hypot(c.map.x - map.x, c.map.y - map.y) < radius * 3 &&
            Math.hypot(c.map.a - map.a, c.map.b - map.b) * short(incoming) < radius * 3,
        );
        if (close) continue;
        const candidate = support(map, a, b, radius);
        if (candidate.score >= minimum) proposals.push(candidate);
      }
    }
  proposals.sort((p, q) => q.score - p.score);
  const [winner, alternate] = proposals;
  // A second strong solution often indicates a periodic grid or repeated bays.
  if (!winner || (alternate && alternate.score >= winner.score * 0.5)) return;
  const old = await sample(original, signal),
    next = await sample(incoming, signal);
  signal.throwIfAborted();
  // Prefer model geometry. A print border can stay fixed despite a shifted plan.
  const interior = (p: Point, s: Sheet) =>
    Math.min(p.x, p.y, s.width - p.x, s.height - p.y) > 0.06 * short(s);
  const evidence = winner.lines.filter((line) =>
    line.every(
      ([p, q]) => interior(p, original) && interior(q, incoming) && visible(old, p) && visible(next, q),
    ),
  );
  // A print frame may be inset beyond the margin and dominate ink overlap.
  // A rotated model rectangle does not follow the paper axes on both sheets.
  if (frameOnly(evidence, 0, radius) && frameOnly(evidence, 1, radius / scaleOf(winner.map))) return;
  // Nested frames and title strips can defeat a single rectangle check.
  // Pick the landmarks themselves from strokes crossing the central 70%
  // of both sheets. Sparse or marginal geometry needs manual alignment.
  const central = (a: Point, b: Point, sheet: Sheet) => {
    const x = (a.x + b.x) / (2 * sheet.width),
      y = (a.y + b.y) / (2 * sheet.height);
    return x > 0.15 && x < 0.85 && y > 0.15 && y < 0.85;
  };
  const model = evidence.filter(
    ([a, b]) => central(a[0], b[0], original) && central(a[1], b[1], incoming),
  );
  const pts = landmarks(model.flat());
  if (!pts) return;
  const { valid, fit } = assess(pts, [original, incoming], 2);
  if (!valid || !fit) return;
  const inverse = solve([pts[0][1], pts[0][0]], [pts[1][1], pts[1][0]]);
  if (!overlap(old, next, fit.transform) || !overlap(next, old, inverse)) return;
  return pts;
}
