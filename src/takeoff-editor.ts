import { snapTargets } from "./mark-snap.js";
import { dimensions, raster, type Sheet } from "./pdf.js";
import type { Item, Kind, Mode, Point, TakeEvents, TakeState, Zone } from "./takeoff-types.js";

const colors: Record<Kind, string> = {
  length: "#0957bb",
  polyline: "#00758b",
  perimeter: "#96235f",
  area: "#007044",
  volume: "#6b40aa",
  angle: "#934d06",
  radius: "#235572",
  diameter: "#5a5393",
  slope: "#a74205",
  count: "#bd213e",
};
export const takeColor = (item: Item) => colors[item.kind];
const teal = "#056c78",
  amber = "#a04902";
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const closed = (m: Mode) => ["area", "volume", "perimeter", "deduct"].includes(m);
const pathMode = (m: Mode) => m === "polyline" || closed(m);
const countFor = (m: Mode) => (m === "count" ? 1 : m === "angle" || closed(m) ? 3 : 2);
const pair = (p: Point) => p.x + "," + p.y;
const line = (points: Point[]) => "M" + points.map(pair).join("L");
const rect = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) e.setAttribute(name, String(value));
  return e;
}
function overlay() {
  const node = svg("svg");
  Object.assign(node.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    stroke: "none",
    fill: "none",
  });
  return node;
}
function dot(p: Point, r: number, fill: string, stroke: string) {
  return svg("circle", { cx: p.x, cy: p.y, r, fill, stroke, "stroke-width": r * 0.4 });
}
function arc([a, b, c]: Point[], pixel: number) {
  const x = a.x - b.x,
    y = a.y - b.y,
    u = c.x - b.x,
    v = c.y - b.y;
  const left = distance(a, b),
    right = distance(c, b);
  const r = Math.min(left / 2, right / 2, 19 * pixel);
  if (!r) return "";
  const start = pair({ x: b.x + (x * r) / left, y: b.y + (y * r) / left });
  const end = pair({ x: b.x + (u * r) / right, y: b.y + (v * r) / right });
  return `M${start}A${r} ${r} 0 0 ${x * v - y * u > 0 ? 1 : 0} ${end}`;
}
function circle(c: Point, r: number) {
  const half = `a${r} ${r} 0 1 0 `;
  return `M${c.x - r} ${c.y}${half}${2 * r} 0${half}${-2 * r} 0`;
}

// Use the same paper paths for the in-progress preview and committed takeoffs.
function outline(mode: Mode, points: Point[], holes: Point[][], pixel: number) {
  const [a, b] = points;
  if (mode === "count") return circle(a, 6 * pixel);
  if (!b) return "";
  if (mode === "viewport") return line([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]) + "Z";
  let d = line(points);
  if (closed(mode)) d += "Z" + holes.map((h) => line(h) + "Z").join("");
  if (mode === "radius" || mode === "diameter") {
    const c = mode === "radius" ? a : middle(a, b),
      r = distance(c, b);
    d += circle(c, r);
  }
  if (mode === "angle" && points.length === 3) d += arc(points, pixel);
  return d;
}
function anchor(item: Item) {
  const p = item.points;
  if (item.kind === "count") return p[0];
  if (item.kind === "angle") return p[1];
  if (closed(item.kind)) {
    const xs = p.map((q) => q.x),
      ys = p.map((q) => q.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  let best = 1;
  for (let i = 2; i < p.length; i++)
    if (distance(p[i - 1], p[i]) > distance(p[best - 1], p[best])) best = i;
  return middle(p[best - 1], p[best]);
}

type Caption = { at: Point; text: string; color: string; id?: string; zone?: Pick<Zone, "a" | "b"> };
type Press = { at: Point; id: string; pan: boolean };
export class TakeEditor {
  private readonly stop = new AbortController();
  private readonly resize: ResizeObserver;
  private readonly paper = document.createElement("div");
  private readonly drawing = overlay();
  private readonly shapes = svg("g");
  private readonly guides = svg("g", { "pointer-events": "none" });
  private readonly labels = overlay();
  private readonly pointers = new Map<number, Point>();
  private readonly ruler = document.createElement("canvas").getContext("2d")!;
  private matrix = new DOMMatrix();
  private offset = { x: 0, y: 0 };
  private angle = 0;
  private zoomLevel = 1;
  private scale = 1;
  private width = 0;
  private height = 0;
  private timer = 0;
  private request?: AbortController;
  private tile?: HTMLCanvasElement;
  private press?: Press;
  private mode?: Mode;
  private vertices: Point[] = [];
  private lastCount?: { at: Point; time: number };
  private lastTap?: { at: Point; time: number };
  private captions: Caption[] = [];
  private targets: Point[] = [];
  private pdfTargets?: Point[];

  constructor(
    private host: HTMLElement,
    private sheet: Sheet,
    private get: () => TakeState,
    private events: TakeEvents,
  ) {
    const { width, height } = sheet;
    Object.assign(this.paper.style, {
      position: "absolute",
      left: "0",
      top: "0",
      transformOrigin: "0 0",
      overflow: "hidden",
      width: width + "px",
      height: height + "px",
      background: "white",
      boxShadow: "0 3px 18px #0003",
    });
    this.drawing.setAttribute("data-paper", "");
    this.drawing.setAttribute("viewBox", "0 0 " + width + " " + height);
    this.drawing.setAttribute("preserveAspectRatio", "none");
    this.drawing.append(this.shapes, this.guides);
    this.paper.append(this.drawing);
    this.labels.style.pointerEvents = "none";
    this.labels.setAttribute("data-labels", "");
    this.ruler.font = "700 12px Segoe UI, Arial, sans-serif";
    host.replaceChildren(this.paper, this.labels);
    host.dataset.ready = "false";
    const { signal } = this.stop;
    host.addEventListener("pointerdown", this.down, { signal });
    host.addEventListener("pointermove", this.move, { signal });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      host.addEventListener(name, this.up, { signal });
    host.addEventListener("pointerleave", () => this.preview(), { signal });
    host.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.pointers.size)
          this.zoom(
            Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -300, 300) * 0.0025),
            this.local(e),
          );
      },
      { signal, passive: false },
    );
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(host);
    this.layout();
    this.refresh();
    void this.paint();
  }

  private local(e: MouseEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left - this.host.clientLeft, y: e.clientY - r.top - this.host.clientTop };
  }
  private toPaper(p: Point) {
    const { x, y } = this.matrix.inverse().transformPoint(p);
    return { x, y };
  }
  private layout() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    const before = { x: this.width / 2, y: this.height / 2 };
    this.width = w;
    this.height = h;
    this.place(before, { x: w / 2, y: h / 2 });
  }
  private place(from: Point, to: Point) {
    const { w, h } = dimensions(this.sheet, this.angle);
    const k =
      Math.min(Math.max(this.width - 32, 1) / w, Math.max(this.height - 32, 1) / h) * this.zoomLevel;
    const axis = (a: number, b: number, offset: number, view: number, page: number) =>
      page <= view ? (view - page) / 2 : clamp(b - ((a - offset) * k) / this.scale, view - page - 16, 16);
    this.offset = {
      x: axis(from.x, to.x, this.offset.x, this.width, w * k),
      y: axis(from.y, to.y, this.offset.y, this.height, h * k),
    };
    const rescale = k !== this.scale;
    this.scale = k;
    this.matrix = new DOMMatrix()
      .translate(this.offset.x, this.offset.y)
      .scale(k)
      .translate(this.angle === 90 || this.angle === 180 ? w : 0, this.angle >= 180 ? h : 0)
      .rotate(this.angle);
    this.paper.style.transform = this.matrix.toString();
    this.events.view(Math.round(this.zoomLevel * 100), this.angle);
    if (rescale) this.draw();
    else this.positionLabels();
    this.preview();
    window.clearTimeout(this.timer);
    this.request?.abort();
    if (this.zoomLevel === 1) {
      this.tile?.remove();
      this.tile = undefined;
    } else this.timer = window.setTimeout(() => void this.paint(true), 85);
  }
  fit() {
    this.zoomLevel = 1;
    this.layout();
  }
  rotate() {
    this.angle = (this.angle + 90) % 360;
    this.fit();
  }
  zoom(factor: number, pivot = { x: this.width / 2, y: this.height / 2 }) {
    this.zoomLevel = clamp(this.zoomLevel * factor, 1, 48);
    this.place(pivot, pivot);
  }

  // The base stays available during long pans. A cancelled detail request must never replace a newer one.
  private async paint(detail = false) {
    const { width, height } = this.sheet;
    let x = 0,
      y = 0,
      w = width,
      h = height;
    let ratio = Math.min(4096 / Math.max(w, h), Math.sqrt(2400000 / (w * h)));
    let signal = this.stop.signal;
    if (detail) {
      const a = rect(this.toPaper({ x: 0, y: 0 }), this.toPaper({ x: this.width, y: this.height }));
      const pad = 80 / this.scale;
      x = Math.max(0, a.x - pad);
      y = Math.max(0, a.y - pad);
      w = Math.min(width, a.x + a.width + pad) - x;
      h = Math.min(height, a.y + a.height + pad) - y;
      if (w <= 0 || h <= 0) return;
      ratio = Math.min(
        this.scale * Math.max(1.5, devicePixelRatio),
        8192 / Math.max(w, h),
        Math.sqrt(4e6 / (w * h)),
      );
      this.request = new AbortController();
      signal = this.request.signal;
    }
    try {
      const c = await raster(
        this.sheet,
        { x: x * ratio, y: y * ratio, w: w * ratio, h: h * ratio, scale: ratio, angle: 0 },
        signal,
      );
      if (signal.aborted) return;
      Object.assign(c.style, {
        position: "absolute",
        left: "0",
        top: "0",
        pointerEvents: "none",
        transformOrigin: "0 0",
        transform: "translate(" + x + "px," + y + "px) scale(" + 1 / ratio + ")",
      });
      if (detail) {
        this.tile?.remove();
        this.tile = c;
        this.drawing.before(c);
      } else {
        this.paper.prepend(c);
        this.host.dataset.ready = "true";
      }
    } catch {
      if (!signal.aborted)
        this.events.status(
          detail
            ? "Reduced resolution. Try Fit or zoom out."
            : "Unable to render this sheet. Close Measure and retry.",
        );
    }
  }

  refresh() {
    const { mode, snap, page } = this.get();
    if (mode !== this.mode) {
      this.mode = mode;
      this.lastCount = undefined;
      this.cancel();
    }
    this.host.style.cursor = mode === "select" ? "default" : mode === "pan" ? "grab" : "crosshair";
    this.targets = [];
    if (snap) {
      for (const item of page.items) this.targets.push(...item.points, ...item.holes.flat());
      for (const zone of page.zones) this.targets.push(zone.a, zone.b, ...(zone.scale.reference ?? []));
      this.targets.push(...(page.scale?.reference ?? []));
      if (!this.pdfTargets) {
        this.pdfTargets = [];
        const { signal } = this.stop;
        void snapTargets(this.sheet, signal)
          .then((points) => {
            if (!signal.aborted) this.pdfTargets = points;
          })
          .catch(() => {
            if (!signal.aborted && this.get().snap)
              this.events.status("Drawing geometry unavailable. Snapping to takeoffs only.");
          });
      }
    }
    this.draw();
    this.preview();
  }
  private draw() {
    const { page, selected, labels, showLabels, mode, pending } = this.get();
    const pixel = 1 / this.scale;
    this.shapes.replaceChildren();
    this.captions = [];
    const reference = (points?: Point[]) => {
      if (!points) return;
      this.shapes.append(
        svg("path", {
          d: line(points),
          stroke: teal,
          "stroke-width": 2 * pixel,
          "stroke-dasharray": 4 * pixel,
        }),
        ...points.map((p) => dot(p, 3 * pixel, "white", teal)),
      );
      if (showLabels)
        this.captions.push({ at: middle(points[0], points[1]), text: "Reference", color: teal });
    };
    const zone = (z: NonNullable<TakeState["pending"]>, scale?: Zone["scale"]) => {
      const color = scale ? teal : amber;
      this.shapes.append(
        svg("rect", {
          ...rect(z.a, z.b),
          "data-zone": z.id,
          stroke: color,
          fill: color,
          "fill-opacity": 0.045,
          "stroke-width": 1.8 * pixel,
          "stroke-dasharray": 6 * pixel,
        }),
      );
      const r = rect(z.a, z.b);
      const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      this.captions.push({
        at,
        text: z.name + " · " + (scale?.name ?? "Pick reference"),
        color,
        zone: z,
      });
      reference(scale?.reference);
    };
    for (const z of page.zones) zone(z, z.scale);
    if (pending) zone(pending);
    reference(page.scale?.reference);
    for (const item of page.items) {
      const { id, kind, points, holes } = item;
      const color = takeColor(item),
        active = selected === id;
      const group = svg("g", { "data-id": id });
      const d = outline(kind, points, holes, pixel);
      const fill = kind === "area" || kind === "volume" || kind === "count";
      if (mode === "select") {
        group.style.cursor = "pointer";
        group.append(
          svg("path", {
            d,
            "pointer-events": "stroke",
            stroke: "transparent",
            "stroke-width": 13 * pixel,
          }),
        );
      }
      if (active) group.append(svg("path", { d, stroke: "white", "stroke-width": 6 * pixel }));
      group.append(
        svg("path", {
          d,
          stroke: color,
          "stroke-width": (active ? 3 : 2.25) * pixel,
          fill: fill ? color : "none",
          "fill-opacity": kind === "count" ? 0.92 : 0.14,
          "fill-rule": "evenodd",
        }),
      );
      for (const h of holes)
        group.append(
          svg("path", {
            d: line(h) + "Z",
            stroke: "#b11a23",
            "stroke-width": 2.6 * pixel,
            "stroke-dasharray": 4 * pixel,
          }),
        );
      if (kind === "count") group.append(dot(points[0], 2.2 * pixel, "white", "white"));
      else if (active)
        for (const p of [...points, ...holes.flat()]) group.append(dot(p, 3.6 * pixel, "white", color));
      this.shapes.append(group);
      if (showLabels && labels[id]) this.captions.push({ at: anchor(item), text: labels[id], color, id });
    }
    this.positionLabels();
  }
  // Captions use screen pixels so measurements stay upright and legible through rotation.
  private positionLabels() {
    this.labels.replaceChildren();
    const { mode, selected } = this.get();
    const occupied = new Map<number, { left: number; right: number }[]>();
    for (const { at, text, color, id, zone } of this.captions) {
      const pos = this.matrix.transformPoint(at);
      if (zone)
        pos.y = Math.min(this.matrix.transformPoint(zone.a).y, this.matrix.transformPoint(zone.b).y);
      if (pos.x < 0 || pos.x > this.width || pos.y < 0 || pos.y > this.height) continue;
      let display = text;
      let width = this.ruler.measureText(display).width + 6;
      if (width > this.width - 10) {
        // Keep the index and units visible on narrow screens. Preserve the full text in the legend.
        const chars = Array.from(text);
        let keep = Math.floor((chars.length - 1) / 2);
        while (width > this.width - 10 && keep > 0) {
          display = chars.slice(0, keep).join("") + "…" + chars.slice(-keep).join("");
          width = this.ruler.measureText(display).width + 6;
          keep = Math.floor(keep * 0.85);
        }
      }
      const x = clamp(pos.x, width / 2 + 5, this.width - width / 2 - 5);
      let y = clamp(pos.y + (zone ? 13 : -15), 10, this.height - 10);
      const left = x - width / 2,
        right = x + width / 2;
      for (const dy of zone ? [0, 18, -30, 36] : [0, 30, -18, 48]) {
        const row = Math.round((y + dy) / 18);
        const entries = occupied.get(row) ?? [];
        if (
          row * 18 < 10 ||
          row * 18 > this.height - 10 ||
          entries.some((place) => left < place.right && right > place.left)
        )
          continue;
        entries.push({ left, right });
        occupied.set(row, entries);
        y = row * 18;
        break;
      }
      const label = svg("text", {
        x,
        y,
        "text-anchor": "middle",
        "dominant-baseline": "middle",
        fill: color,
        stroke: "white",
        "stroke-width": 4,
        "paint-order": "stroke",
        "font-weight": id === selected ? 700 : 600,
        "font-size": 12,
      });
      label.textContent = display;
      if (display !== text) label.setAttribute("aria-label", text);
      if (id) {
        label.dataset.id = id;
        if (mode === "select") Object.assign(label.style, { cursor: "pointer", pointerEvents: "all" });
      }
      this.labels.append(label);
    }
  }

  private preview(p?: Point, snapped = false) {
    this.guides.replaceChildren();
    const pixel = 1 / this.scale;
    if (this.vertices.length && this.mode) {
      const points = p ? [...this.vertices, p] : this.vertices;
      const d = outline(this.mode, points, [], pixel);
      const color = this.mode === "deduct" ? "#b11a23" : "#105fb6";
      if (d)
        this.guides.append(
          svg("path", {
            d,
            stroke: color,
            "stroke-width": 2 * pixel,
            "stroke-dasharray": 5 * pixel,
            fill: closed(this.mode) || this.mode === "viewport" ? color : "none",
            "fill-opacity": 0.12,
          }),
        );
      for (const v of this.vertices) this.guides.append(dot(v, 3.6 * pixel, color, "white"));
    }
    if (p && snapped)
      this.guides.append(
        svg("circle", {
          cx: p.x,
          cy: p.y,
          r: 6 * pixel,
          fill: "#07956530",
          stroke: "#007450",
          "stroke-width": 2 * pixel,
          "data-snap": "",
        }),
      );
  }
  private cursor(screen: Point, shift: boolean) {
    let p = this.toPaper(screen);
    const inside = (q: Point) =>
      q.x >= 0 && q.y >= 0 && q.x <= this.sheet.width && q.y <= this.sheet.height;
    if (!inside(p)) {
      this.preview();
      return;
    }
    const last = this.vertices.at(-1);
    const fixed = shift && last && this.mode !== "viewport";
    if (fixed)
      p = Math.abs(p.x - last.x) > Math.abs(p.y - last.y) ? { x: p.x, y: last.y } : { x: last.x, y: p.y };
    let snap: Point | undefined;
    if (this.get().snap) {
      let threshold = 8 / this.scale;
      for (const targets of [this.targets, this.pdfTargets ?? [], this.vertices]) {
        for (const v of targets) {
          if (Math.abs(v.x - p.x) > threshold || Math.abs(v.y - p.y) > threshold || !inside(v)) continue;
          if (fixed && v.x !== last.x && v.y !== last.y) continue;
          const d = distance(v, p);
          if (d >= threshold) continue;
          snap = v;
          threshold = d;
        }
      }
    }
    this.preview(snap ?? p, !!snap);
    return snap ? { x: snap.x, y: snap.y } : p;
  }

  private down = (e: PointerEvent) => {
    if ((e.button !== 0 && e.button !== 1) || this.host.dataset.ready !== "true") return;
    e.preventDefault();
    this.host.focus({ preventScroll: true });
    this.host.setPointerCapture(e.pointerId);
    const at = this.local(e);
    this.pointers.set(e.pointerId, at);
    const id = (e.target as Element).closest<SVGElement>("[data-id]")?.dataset.id ?? "";
    this.press =
      this.pointers.size === 1 ? { at, id, pan: e.button === 1 || this.mode === "pan" } : undefined;
  };
  private move = (e: PointerEvent) => {
    const at = this.local(e),
      prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (!this.pointers.size && this.mode !== "select" && this.mode !== "pan")
        this.cursor(at, e.shiftKey);
      return;
    }
    if (this.press && !this.press.pan) {
      if (distance(this.press.at, at) <= (e.pointerType === "touch" ? 8 : 4)) return;
      this.press.pan = true;
    }
    this.pointers.set(e.pointerId, at);
    const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) this.zoom(distance(at, other) / Math.max(1, distance(prev, other)), other);
    else if (this.press?.pan) this.place(prev, at);
  };
  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    const press = this.press;
    this.press = undefined;
    if (!press || press.pan || e.type !== "pointerup") return;
    const at = this.local(e);
    if (distance(at, press.at) > (e.pointerType === "touch" ? 8 : 4)) return;
    const mode = this.mode;
    if (!mode || mode === "pan") return;
    if (mode === "select") {
      this.events.select(press.id);
      return;
    }
    const point = this.cursor(at, e.shiftKey);
    if (!point) {
      this.events.status("Place points on the sheet.");
      return;
    }
    if (mode === "count") {
      if (
        this.lastCount &&
        e.timeStamp - this.lastCount.time < 440 &&
        distance(at, this.lastCount.at) <= 3
      ) {
        this.events.status("Double tap ignored. Zoom in to count adjacent items.");
        return;
      }
      this.lastCount = { at, time: e.timeStamp };
    }
    const last = this.vertices.at(-1),
      tap = this.lastTap;
    if (tap && e.timeStamp - tap.time < 440 && distance(tap.at, at) <= 3 && pathMode(mode)) {
      this.finish();
      return;
    }
    if (last && distance(last, point) < 1e-8) {
      this.events.status("Choose a different point or zoom in.");
      return;
    }
    if (closed(mode) && this.vertices.length >= 3 && distance(this.vertices[0], point) < 1e-8) {
      this.finish();
      return;
    }
    if (this.vertices.length >= 500) {
      this.events.status("Finish the path at 500 vertices.");
      return;
    }
    this.lastTap = { at, time: e.timeStamp };
    this.vertices.push(point);
    if (!pathMode(mode) && this.vertices.length === countFor(mode)) this.finish();
    else this.changed();
  };
  private changed() {
    this.preview();
    this.events.draft(this.vertices.length);
  }
  back() {
    this.lastTap = undefined;
    if (this.vertices.pop()) this.changed();
  }
  cancel() {
    this.press = undefined;
    this.lastTap = undefined;
    if (this.vertices.length) {
      this.vertices = [];
      this.changed();
    } else this.preview();
  }
  finish() {
    if (!this.mode || this.mode === "pan" || this.mode === "select") return;
    const n = countFor(this.mode);
    if (this.vertices.length < n) {
      this.events.status("Pick at least " + n + " points.");
      return;
    }
    const points = this.vertices;
    this.cancel();
    this.events.add(points);
  }
  destroy() {
    this.stop.abort();
    this.resize.disconnect();
    window.clearTimeout(this.timer);
    this.request?.abort();
    this.pointers.clear();
    this.host.style.cursor = "";
    this.host.replaceChildren();
    delete this.host.dataset.ready;
  }
}
