// Coordinates are points on the displayed PDF crop, after intrinsic rotation.
// Positive x is right, positive y is down. Zoom and device pixels never enter the fit.
export type Point = { x: number; y: number };
type Size = { width: number; height: number };
export type Pair = [Point, Point]; // original, incoming
export type Landmarks = [Pair, Pair, Pair];
export type Draft = [Point | null, Point | null][];
export type Transform = { a: number; b: number; x: number; y: number };
export type Registration = {
  points: Landmarks;
  transform: Transform;
  error: number;
  tolerance: number;
};
export const apply = (m: Transform, p: Point): Point => ({
  x: m.a * p.x - m.b * p.y + m.x,
  y: m.b * p.x + m.a * p.y + m.y,
});
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
export const scaleOf = (m: Transform) => Math.hypot(m.a, m.b);
export const angleOf = (m: Transform) => (Math.atan2(m.b, m.a) * 180) / Math.PI;

// Solve the orientation-preserving similarity from the first two pairs only.
export function solve([p, u]: Pair, [q, v]: Pair): Transform {
  const dx = v.x - u.x,
    dy = v.y - u.y,
    X = q.x - p.x,
    Y = q.y - p.y;
  const norm = dx * dx + dy * dy;
  if (!(norm > 0 && X * X + Y * Y > 0)) throw Error("Two distinct reference points are required.");
  const a = (X * dx + Y * dy) / norm,
    b = (Y * dx - X * dy) / norm;
  return { a, b, x: p.x - a * u.x + b * u.y, y: p.y - b * u.x - a * u.y };
}

export function assess(
  points: Draft,
  sizes: [Size, Size],
  tolerance: number,
): {
  message: string;
  fit?: Registration;
  valid: boolean;
} {
  const fail = (message: string) => ({ message, valid: false });
  if (points.length !== 3) return fail("Use two references and one check point.");
  for (const side of [0, 1] as const) {
    const page = sizes[side],
      name = side === 0 ? "Original" : "Incoming";
    const shortest = Math.min(page.width, page.height);
    for (const pair of points) {
      const p = pair[side];
      if (p && !(p.x >= 0 && p.x <= page.width && p.y >= 0 && p.y <= page.height)) {
        return fail("Choose a point inside the drawing.");
      }
    }
    const [p, q, r] = points.map((pair) => pair[side]);
    if (!p || !q) continue;
    const length = distance(p, q);
    if (length < shortest * 0.1) return fail(name + " · Space the two references farther apart.");
    // A check near the reference line cannot reliably expose a mirrored set.
    if (r && Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / length < shortest * 0.05) {
      return fail(name + " · Pick a third point away from the line through 1 and 2.");
    }
  }
  if (points.some((pair) => !pair[0] || !pair[1])) return fail("");
  const complete = points as Landmarks;
  const transform = solve(complete[0], complete[1]);
  const error = distance(complete[2][0], apply(transform, complete[2][1]));
  if (!Number.isFinite(error)) return fail("Check the page and reference points.");
  const fit = { points: complete, transform, error, tolerance };
  if (!(tolerance >= 0.1 && tolerance <= 12))
    return { ...fail("Set tolerance between 0.1 and 12 pt."), fit };
  // A check exactly at the limit can land a few floating-point units above it
  // when the scaled coordinates and translation cancel. Keep the raw residual.
  const magnitude = Math.max(
    sizes[0].width,
    sizes[0].height,
    scaleOf(transform) * Math.max(sizes[1].width, sizes[1].height),
  );
  const roundoff = Math.min(1e-8, 32 * Number.EPSILON * magnitude);
  if (error > tolerance + roundoff)
    return { ...fail("Outside tolerance. Check all three point pairs."), fit };
  return { valid: true, fit, message: "Within tolerance. Verify the overlay before use." };
}

export function corners(page: Size, m: Transform) {
  return [
    { x: 0, y: 0 },
    { x: page.width, y: 0 },
    { x: page.width, y: page.height },
    { x: 0, y: page.height },
  ].map((p) => apply(m, p));
}

// Include both complete footprints, then rotate the common frame about its bounds.
export function frameFor(original: Size, incoming: Size, m: Transform, angle: number) {
  const turn = (t: Transform): Transform => {
    let { a, b, x, y } = t;
    for (let i = 0; i < angle; i += 90) [a, b, x, y] = [-b, a, -y, x];
    return { a, b, x, y };
  };
  const first = turn({ a: 1, b: 0, x: 0, y: 0 }),
    second = turn(m);
  const footprint = [...corners(original, first), ...corners(incoming, second)];
  const xs = footprint.map((p) => p.x),
    ys = footprint.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const offset = (t: Transform) => ({ ...t, x: t.x - x, y: t.y - y });
  return {
    w: Math.max(...xs) - x,
    h: Math.max(...ys) - y,
    original: offset(first),
    incoming: offset(second),
  };
}
