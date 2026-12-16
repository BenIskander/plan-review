import { tools, type Mark, type Style, type Preset, type PageMarks } from "./mark-types.js";

function requireValue(value: unknown): asserts value {
  if (!value) throw Error("Unsupported or damaged markup data.");
}
function key(v: unknown) {
  requireValue(typeof v === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(v));
  return v;
}
function num(v: unknown, min: number, max: number) {
  requireValue(typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);
  return v;
}
function name(v: unknown) {
  requireValue(typeof v === "string" && v.trim() && v.length <= 100);
  return v;
}
function bool(v: unknown) {
  requireValue(typeof v === "boolean");
  return v;
}
function color(v: unknown) {
  requireValue(typeof v === "string" && /^#[\da-f]{6}$/i.test(v));
  return v;
}
export function imageData(v: unknown) {
  requireValue(
    typeof v === "string" &&
      v.length <= 8 * 1024 * 1024 &&
      /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(v),
  );
  const head = atob(v.slice(22, 54));
  const size = new DataView(Uint8Array.from(head, (c) => c.charCodeAt(0)).buffer);
  requireValue(
    head.slice(12, 16) === "IHDR" &&
      size.getUint32(16) > 0 &&
      size.getUint32(20) > 0 &&
      size.getUint32(16) * size.getUint32(20) <= 4194304,
  );
  return v;
}
export function validStyle(s: Style): Style {
  requireValue(s && ["sans-serif", "serif", "monospace"].includes(s.font));
  return {
    color: color(s.color),
    fill: s.fill === "none" ? "none" : color(s.fill),
    weight: num(s.weight, 0.1, 100),
    font: s.font,
    fontSize: num(s.fontSize, 1, 512),
    opacity: num(s.opacity, 0.01, 1),
  };
}
const variable = new Set(["polygon", "polyline", "pen", "highlight"]);
export function validMark(m: Mark): Mark {
  requireValue(m && tools.includes(m.kind) && Array.isArray(m.points));
  const min = m.kind === "polygon" || m.kind === "callout" ? 3 : m.kind === "cloudCallout" ? 4 : 2;
  requireValue(m.points.length >= min && m.points.length <= (variable.has(m.kind) ? 50000 : min));
  requireValue(typeof m.text === "string" && m.text.length <= 5000);
  const points = m.points.map((p) => ({ x: num(p.x, -1e6, 1e6), y: num(p.y, -1e6, 1e6) }));
  return {
    id: key(m.id),
    kind: m.kind,
    points,
    style: validStyle(m.style),
    text: m.text,
    layer: key(m.layer),
    locked: bool(m.locked),
    group: m.group === undefined ? undefined : key(m.group),
    image: m.kind === "image" ? imageData(m.image) : undefined,
    created: num(m.created, 0, 9e15),
    updated: num(m.updated, 0, 9e15),
    angle: num(m.angle, -36000, 36000),
  };
}
export function validatePage(v: unknown): PageMarks {
  const p = v as PageMarks;
  requireValue(
    p &&
      Array.isArray(p.layers) &&
      p.layers.length > 0 &&
      p.layers.length <= 64 &&
      Array.isArray(p.marks) &&
      p.marks.length <= 5000,
  );
  const layers = p.layers.map((l) => ({
    id: key(l.id),
    name: name(l.name),
    visible: bool(l.visible),
    locked: bool(l.locked),
  }));
  const ids = new Set(layers.map((l) => l.id));
  requireValue(ids.size === layers.length);
  const marks = p.marks.map(validMark);
  requireValue(
    new Set(marks.map((m) => m.id)).size === marks.length && marks.every((m) => ids.has(m.layer)),
  );
  // A hidden layer must never split a group during movement or resize.
  const groupLayers = new Map<string, string>();
  for (const m of marks)
    if (m.group) {
      const prior = groupLayers.get(m.group);
      requireValue(!prior || prior === m.layer);
      groupLayers.set(m.group, m.layer);
    }
  return { layers, marks };
}
export function validateLibrary(v: unknown): Preset[] {
  requireValue(Array.isArray(v) && v.length <= 200);
  const presets = v.map((p: Preset) => {
    requireValue(p && Array.isArray(p.marks) && p.marks.length > 0 && p.marks.length <= 500);
    return { id: key(p.id), name: name(p.name), marks: p.marks.map(validMark) };
  });
  requireValue(new Set(presets.map((p) => p.id)).size === presets.length);
  return presets;
}
export function movable(page: PageMarks, m: Mark) {
  return !m.locked && page.layers.some((l) => l.id === m.layer && l.visible && !l.locked);
}
export function rotateMarks(marks: Mark[], degrees: number) {
  const centers = marks.map((m) => {
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const p of m.points) {
      x = Math.min(x, p.x);
      y = Math.min(y, p.y);
      r = Math.max(r, p.x);
      b = Math.max(b, p.y);
    }
    return { x: (x + r) / 2, y: (y + b) / 2 };
  });
  const cx = centers.reduce((n, p) => n + p.x, 0) / marks.length;
  const cy = centers.reduce((n, p) => n + p.y, 0) / marks.length;
  const a = Math.cos((degrees * Math.PI) / 180),
    b = Math.sin((degrees * Math.PI) / 180);
  return marks.map((m, i) => {
    const dx = centers[i].x - cx,
      dy = centers[i].y - cy;
    return {
      ...m,
      angle: (m.angle + degrees) % 360,
      points: m.points.map((p) => ({ x: p.x + dx * (a - 1) - dy * b, y: p.y + dy * (a - 1) + dx * b })),
    };
  });
}
export function shiftMarks(marks: Mark[], dx: number, dy: number) {
  return marks.map((m) => ({ ...m, points: m.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) }));
}
