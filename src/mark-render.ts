import type { Mark, Point, Style } from "./mark-types.js";

type Box = { x: number; y: number; w: number; h: number };
type Attributes = Record<string, string | number>;

function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs: Attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function enclosing(points: Point[]): Box {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const p of points) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return { x, y, w: right - x, h: bottom - y };
}

// Editing and rotation use the original vertices, independent of line weight.
export const bounds = (m: Mark) => enclosing(m.points);
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const rectangle = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
const coords = (p: Point) => `${p.x},${p.y}`;
const vertices = (ps: Point[]) => ps.map(coords).join(" ");
const turn = (degrees: number, p: Point) => `rotate(${degrees} ${p.x} ${p.y})`;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
function corners({ x, y, w, h }: Box) {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}
function rotate(points: Point[], pivot: Point, angle: number) {
  const c = Math.cos(radians(angle)),
    s = Math.sin(radians(angle));
  return points.map(({ x, y }) => ({
    x: pivot.x + c * (x - pivot.x) - s * (y - pivot.y),
    y: pivot.y + s * (x - pivot.x) + c * (y - pivot.y),
  }));
}

// Point where a leader meets the edge of a box, including reversed corners.
function edge(box: Box, target: Point) {
  const { x, y } = center(box);
  const dx = target.x - x,
    dy = target.y - y;
  const t = Math.min(
    dx ? box.w / (2 * Math.abs(dx)) : Infinity,
    dy ? box.h / (2 * Math.abs(dy)) : Infinity,
  );
  return Number.isFinite(t) ? { x: x + t * dx, y: y + t * dy } : { x, y };
}

function cloudFrame(box: Box, weight: number) {
  const radius = Math.min(Math.min(box.w, box.h) / 5, Math.max(4, weight * 2.5));
  const frame = {
    x: box.x + radius,
    y: box.y + radius,
    w: box.w - 2 * radius,
    h: box.h - 2 * radius,
  };
  return { frame, radius };
}

function heads(m: Mark) {
  const [a, b, c, d] = m.points;
  if (!b) return [];
  if (m.kind === "dimension")
    return [
      [a, b],
      [b, a],
    ];
  if (m.kind === "arrow") return [[a, b]];
  if (m.kind === "callout" && c) return [[edge(enclosing([b, c]), a), a]];
  if (m.kind === "cloudCallout" && d) {
    // Attach to the scallop baseline so the leader cannot float off a corner.
    const { frame: cloud } = cloudFrame(enclosing([a, b]), m.style.weight),
      label = enclosing([c, d]);
    return [[edge(label, center(cloud)), edge(cloud, center(label))]];
  }
  return [];
}

function arrow(from: Point, tip: Point, weight: number) {
  const dx = from.x - tip.x,
    dy = from.y - tip.y;
  const length = Math.hypot(dx, dy);
  const factor = length ? Math.min(0.42, Math.max(9, weight * 5) / length) : 0;
  const wing = (f: number) => ({
    x: tip.x + factor * (dx - dy * f),
    y: tip.y + factor * (dy + dx * f),
  });
  return [tip, wing(0.36), wing(-0.36)];
}

function dimension(m: Mark) {
  const [a, b] = m.points;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy);
  const text = m.text.trim() || `${length.toFixed(2)} pt (paper)`;
  const pivot = center(bounds(m));
  const height = m.style.fontSize * 1.4;
  const width = Math.max(length, height * 6);
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  const box = { x: pivot.x - width / 2, y: pivot.y - height - m.style.weight, w: width, h: height };
  return { pivot, angle, box, text };
}

// The PDF appearance must also contain arrowheads, labels and round caps.
// Transform path vertices directly to avoid a huge empty image for a rotated line.
export function rotatedBounds(m: Mark): Box {
  const raw = bounds(m),
    pivot = center(raw);
  const path = ["line", "arrow", "dimension", "pen", "polyline", "polygon", "highlight"].includes(m.kind);
  const points = path ? [...m.points] : corners(raw);
  for (const [a, b] of heads(m)) points.push(...arrow(a, b, m.style.weight));
  if (m.kind === "dimension" && m.points.length >= 2) {
    const d = dimension(m);
    points.push(...rotate(corners(d.box), d.pivot, d.angle));
  }
  const box = enclosing(rotate(points, pivot, m.angle));
  const pad = m.style.weight / 2;
  return { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad };
}

// A bounded number of quadratic scallops. Their extrema reach the selected
// rectangle but do not extend past it, even on a very narrow revision cloud.
function cloudPath(box: Box, weight: number) {
  const { frame, radius: r } = cloudFrame(box, weight);
  const edges = corners(frame);
  let path = `M${coords(edges[0])}`;
  for (let i = 0; i < 4; i++) {
    const a = edges[i],
      b = edges[(i + 1) % 4];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const n = Math.min(512, Math.max(1, Math.round(Math.hypot(dx, dy) / Math.max(1, 3 * r))));
    const u = dx / n,
      v = dy / n;
    for (let j = 0; j < n; j++) {
      const x = a.x + j * u,
        y = a.y + j * v;
      path +=
        "Q" +
        coords({ x: x + u / 2 + 2 * r * Math.sign(v), y: y + v / 2 - 2 * r * Math.sign(u) }) +
        " " +
        coords({ x: x + u, y: y + v });
    }
  }
  return `${path}Z`;
}

let metrics: CanvasRenderingContext2D | null;
function label(group: SVGGElement, value: string, box: Box, style: Style, bold = false) {
  if (!value.trim() || box.w <= 0 || box.h <= 0) return;
  metrics ??= document.createElement("canvas").getContext("2d");
  if (!metrics) throw Error("Cannot measure markup text.");
  const weight = bold ? "bold" : "normal";
  metrics.font = `${weight} ${style.fontSize}px ${style.font}`;
  const context = metrics;
  const measure = (s: string) => context.measureText(s).width;
  const space = measure(" ");
  const pad = Math.min(box.w / 8, box.h / 8, style.fontSize * 0.28 + style.weight / 2);
  const width = box.w - 2 * pad,
    height = box.h - 2 * pad;
  // Preserve explicit newlines. Long words scale to fit without losing text.
  const lines: string[] = [];
  // Invalid XML 1.0 characters cannot be decoded in an isolated SVG image.
  // Substitute only in the appearance. Keep the user's source string intact.
  const display = value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD");
  for (const paragraph of display.split(/\r\n?|\n/)) {
    let line = "",
      used = 0;
    for (const word of paragraph.trim().split(/\s+/)) {
      const wordWidth = measure(word);
      if (line && used + space + wordWidth > width) {
        lines.push(line);
        line = "";
        used = 0;
      }
      used += wordWidth + (line ? space : 0);
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  const longest = lines.reduce((max, line) => Math.max(max, measure(line)), 1);
  const size = Math.min(
    style.fontSize,
    (style.fontSize * width) / longest,
    height / (1.25 * lines.length),
  );
  const p = center(box);
  const text = svg("text", {
    "font-size": size,
    "font-family": style.font,
    "font-weight": weight,
    "text-anchor": "middle",
    stroke: "none",
    fill: style.color,
  });
  lines.forEach((line, i) => {
    const span = svg("tspan", { x: p.x, y: p.y + size * (0.33 + (i - (lines.length - 1) / 2) * 1.25) });
    span.textContent = line;
    text.append(span);
  });
  group.append(text);
}

// All styling travels with the group. The same SVG is displayed in the editor
// and serialized in isolation to produce each PDF appearance.
export function renderMark(m: Mark): SVGGElement {
  const s = m.style,
    raw = bounds(m);
  const group = svg("g", {
    "data-id": m.id,
    transform: turn(m.angle, center(raw)),
    opacity: s.opacity,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": s.weight,
    stroke: s.color,
    fill: "none",
  });
  const [a, b, c, d] = m.points;
  if (!a) return group;
  const surface = { fill: s.fill, "pointer-events": "all" };
  const path = (points: Point[]) => {
    const data = vertices(points);
    // Permit picking fine linework even while zoomed out.
    group.append(
      svg("polyline", {
        points: data,
        stroke: "transparent",
        "stroke-width": 10,
        "vector-effect": "non-scaling-stroke",
        "pointer-events": "stroke",
      }),
    );
    group.append(svg("polyline", { points: data }));
  };
  const boxText = (box: Box) => {
    group.append(
      svg("rect", {
        ...rectangle(box),
        ...surface,
        fill: m.kind === "cloudCallout" && s.fill === "none" ? "#ffffff" : s.fill,
      }),
    );
    label(group, m.text, box, s);
  };
  for (const [start, tip] of heads(m)) {
    if (m.kind !== "dimension") path([start, tip]);
    group.append(
      svg("polygon", { points: vertices(arrow(start, tip, s.weight)), fill: s.color, stroke: "none" }),
    );
  }
  if (!b) {
    group.append(svg("circle", { cx: a.x, cy: a.y, r: s.weight / 2, fill: s.color, stroke: "none" }));
    return group;
  }
  switch (m.kind) {
    case "line":
    case "polyline":
    case "highlight":
    case "pen":
      path(m.points);
      break;
    case "arrow":
      break;
    case "dimension": {
      path([a, b]);
      const dim = dimension(m);
      const text = svg("g", { transform: turn(dim.angle, dim.pivot) });
      label(text, dim.text, dim.box, s);
      group.append(text);
      break;
    }
    case "polygon":
      group.append(svg("polygon", { points: vertices(m.points), ...surface }));
      break;
    case "rectangle":
      group.append(svg("rect", { ...rectangle(raw), ...surface }));
      break;
    case "ellipse": {
      const p = center(raw);
      group.append(svg("ellipse", { cx: p.x, cy: p.y, rx: raw.w / 2, ry: raw.h / 2, ...surface }));
      break;
    }
    case "cloud":
    case "cloudCallout":
      group.append(svg("path", { d: cloudPath(enclosing([a, b]), s.weight), ...surface }));
      if (c && d) boxText(enclosing([c, d]));
      break;
    case "callout":
      if (c) boxText(enclosing([b, c]));
      else path([a, b]);
      break;
    case "text":
      boxText(raw);
      break;
    case "stamp": {
      const inset = Math.min(raw.w / 8, raw.h / 8, s.weight * 1.8);
      group.append(svg("rect", { ...rectangle(raw), rx: inset, ...surface }));
      const inner = { x: raw.x + inset, y: raw.y + inset, w: raw.w - 2 * inset, h: raw.h - 2 * inset };
      group.append(svg("rect", { ...rectangle(inner), "stroke-width": s.weight / 2 }));
      label(group, m.text, inner, s, true);
      break;
    }
    case "note": {
      const { x, y, w, h } = raw;
      const fold = Math.min(w / 5, h / 4, s.fontSize);
      group.append(
        svg("path", { d: `M${x},${y}h${w - fold}l${fold},${fold}v${h - fold}h${-w}Z`, ...surface }),
      );
      group.append(svg("path", { d: `M${x + w - fold},${y}v${fold}h${fold}`, fill: s.color }));
      label(group, m.text, { x, y, w: w - fold, h }, s);
      break;
    }
    case "image":
      if (m.image?.startsWith("data:image/png;base64,")) {
        group.append(
          svg("image", {
            ...rectangle(raw),
            href: m.image,
            preserveAspectRatio: "xMidYMid meet",
            "pointer-events": "all",
          }),
        );
      }
      break;
  }
  return group;
}
