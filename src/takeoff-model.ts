import type { Sheet } from "./pdf.js";
import { measure, validateScales } from "./takeoff-geometry.js";
import { priceRow, summarize } from "./takeoff-cost.js";
import { kinds, type TakePage, type Point, type Scale, type Row, type Unit } from "./takeoff-types.js";

export function validateTakeoff(page: TakePage, sheet: Pick<Sheet, "width" | "height">) {
  const ids = new Set<string>();
  const locations = new Map<string, Point[]>();
  function check(ok: boolean) {
    if (!ok) throw Error("Invalid takeoff data. Check labels, scale and drawing bounds.");
  }
  const text = (s: string, max = 80) => typeof s === "string" && s.length <= max;
  const name = (s: string) => text(s) && !!s.trim();
  function id(key: string) {
    check(typeof key === "string" && /^[\da-f-]{36}$/i.test(key) && !ids.has(key));
    ids.add(key);
  }
  function point(p: Point) {
    check(
      Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.y >= 0 &&
        p.x <= sheet.width &&
        p.y <= sheet.height,
    );
  }
  function scale(s: Scale) {
    check(name(s.name) && Number.isFinite(s.ratio) && s.ratio > 0);
    if (s.reference !== undefined) {
      check(Array.isArray(s.reference) && s.reference.length === 2);
      s.reference.forEach(point);
    }
  }
  check(Array.isArray(page.items) && Array.isArray(page.zones));
  if (page.zones.length > 64 || page.items.length > 5000)
    throw Error("Limit each page to 64 viewports and 5,000 items.");
  if (page.scale !== undefined) scale(page.scale);
  for (const z of page.zones) {
    id(z.id);
    check(name(z.name));
    point(z.a);
    point(z.b);
    scale(z.scale);
  }
  validateScales(page);
  for (const item of page.items) {
    id(item.id);
    check(
      name(item.name) &&
        text(item.material, 24) &&
        text(item.formula, 200) &&
        kinds.includes(item.kind) &&
        ["ft", "m"].includes(item.unit),
    );
    check(
      Number.isFinite(item.price) && item.price >= 0 && Number.isFinite(item.depth) && item.depth >= 0,
    );
    check(Array.isArray(item.points) && Array.isArray(item.holes) && item.holes.every(Array.isArray));
    if (item.holes.length > 170 || item.holes.reduce((n, h) => n + h.length, item.points.length) > 512)
      throw Error("Limit a measurement to 512 vertices including deductions.");
    item.points.forEach(point);
    if (item.kind === "count" && item.points.length !== 1) throw Error("Use one point per count item.");
    if (item.kind === "count") {
      // The same paper location can move by a fraction of a point after camera changes.
      const p = item.points[0],
        u = 0.001,
        x = Math.floor(p.x / u),
        y = Math.floor(p.y / u);
      const key = (a: number, b: number) => item.name.trim() + "|" + a + "|" + b;
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y))
        throw Error("Drawing coordinates out of range.");
      for (const a of [x - 1, x, x + 1])
        for (const b of [y - 1, y, y + 1])
          if (locations.get(key(a, b))?.some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= u))
            throw Error("Already counted here. Check the legend before adding another item.");
      const cell = key(x, y);
      const previous = locations.get(cell) ?? [];
      previous.push(p);
      locations.set(cell, previous);
    }
    if ((item.kind === "diameter" || item.kind === "radius") && item.points.length === 2) {
      const [a, b] = item.points;
      const c = item.kind === "radius" ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const r = Math.hypot(c.x - b.x, c.y - b.y);
      if (Math.min(c.x, sheet.width - c.x, c.y, sheet.height - c.y) + 1e-8 < r)
        throw Error("Keep the entire circle on the sheet.");
    }
    for (const ring of item.holes) ring.forEach(point);
  }
  summarize(pageRows("", { page: 1, label: { id: "" } }, page));
}

type Reference = { page: number; label: { id?: string } };
export function pageRows(doc: string, sheet: Reference, page: TakePage): Row[] {
  return page.items.map((item) =>
    priceRow(doc, sheet.page, sheet.label.id || "", item, measure(page, item)),
  );
}
export const toMetres = (unit: Unit | "in" | "mm") => ({ ft: 0.3048, m: 1, in: 0.0254, mm: 0.001 })[unit];
export const presets = [
  [
    "Architectural",
    [
      ["⅛″ = 1′", 96],
      ["¼″ = 1′", 48],
      ["⅜″ = 1′", 32],
      ["½″ = 1′", 24],
      ["¾″ = 1′", 16],
      ["1″ = 1′", 12],
      ["1½″ = 1′", 8],
      ["3″ = 1′", 4],
    ],
  ],
  ["Engineering", [10, 20, 30, 40, 50, 60, 100].map((ft) => ["1″ = " + ft + "′", 12 * ft])],
  ["Metric / ratio", [1, 5, 10, 20, 25, 50, 75, 100, 200, 250, 500, 1000].map((r) => ["1 : " + r, r])],
] as [string, [string, number][]][];
export const numberText = (n: number) => String(Number(n.toPrecision(6)));
export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
