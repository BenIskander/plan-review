import type { EditorEvents, EditorState } from "./mark-contract.js";
import { bounds, renderMark, rotatedBounds } from "./mark-render.js";
import { movable, shiftMarks } from "./mark-model.js";
import { snapTargets } from "./mark-snap.js";
import type { Point, Mark, Tool } from "./mark-types.js";
import { dimensions, raster, type Sheet } from "./pdf.js";

type Box = { x: number; y: number; w: number; h: number };
type Drag = {
  mode: "pan" | "marquee" | "move" | "resize" | "draw";
  start: Point;
  marks: Mark[];
  anchor?: Point;
  points: Point[];
  preview: Mark[];
};
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const box = (p: Point, q: Point) => ({
  x: Math.min(p.x, q.x),
  y: Math.min(p.y, q.y),
  w: Math.abs(q.x - p.x),
  h: Math.abs(q.y - p.y),
});
const corners = (r: Box) => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
];
function envelope(marks: Mark[]) {
  const boxes = marks.map(rotatedBounds);
  const { x, y } = boxes[0];
  let left = x,
    top = y,
    right = x,
    bottom = y;
  for (const b of boxes) {
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.w);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function changed(m: Mark[], point: (p: Point) => Point, ratio = 1): Mark[] {
  return m.map((mark) => ({
    ...mark,
    updated: Date.now(),
    points: mark.points.map(point),
    style: { ...mark.style, fontSize: clamp(mark.style.fontSize * ratio, 1, 512) },
  }));
}
function translate(marks: Mark[], dx: number, dy: number, sheet: Sheet) {
  const r = envelope(marks);
  // Keep the requested displacement as far as possible without moving the
  // selection off the paper. Never separate members of a grouped selection.
  dx = clamp(dx, Math.min(0, -r.x), Math.max(0, sheet.width - r.x - r.w));
  dy = clamp(dy, Math.min(0, -r.y), Math.max(0, sheet.height - r.y - r.h));
  return shiftMarks(marks, dx, dy).map((m) => ({ ...m, updated: Date.now() }));
}
function resized(d: Drag, q: Point, uniform: boolean) {
  const anchor = d.anchor!,
    r = envelope(d.marks);
  const ratio = (size: number, start: number, end: number, origin: number) => {
    if (size < 1e-6) return 1;
    return Math.max(0.05, 1 + ((end - start) * Math.sign(start - origin)) / size);
  };
  let sx = ratio(r.w, d.start.x, q.x, anchor.x),
    sy = ratio(r.h, d.start.y, q.y, anchor.y);
  // Nonuniform scaling on an already rotated local frame would shear it.
  if (uniform || d.marks.some((m) => m.angle % 360 !== 0)) {
    sx = sy = (sx * r.w ** 2 + sy * r.h ** 2) / (r.w ** 2 + r.h ** 2 || 1);
  }
  return changed(
    d.marks,
    (p) => ({ x: anchor.x + (p.x - anchor.x) * sx, y: anchor.y + (p.y - anchor.y) * sy }),
    Math.min(sx, sy),
  );
}
function ortho(a: Point, b: Point) {
  return Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
}

export class MarkEditor {
  private readonly stop = new AbortController();
  private readonly resize: ResizeObserver;
  private readonly paper = document.createElement("div");
  private readonly surface = svg("svg", { "data-paper": "" });
  private readonly drawings = svg("g");
  private readonly guides = svg("g", { "pointer-events": "none" });
  private readonly target = svg("g", { "pointer-events": "none", "data-snap": "" });
  private readonly touches = new Map<number, Point>();
  private camera = new DOMMatrix();
  private inset = { x: 0, y: 0 };
  private angle = 0;
  private level = 1;
  private fitScale = 1;
  private size = { w: 0, h: 0 };
  private tile?: HTMLCanvasElement;
  private detail?: AbortController;
  private timer = 0;
  private drag?: Drag;
  private path: Point[] = [];
  private tool?: EditorState["tool"];
  private models: Point[] = [];
  private pdfTargets?: Point[];
  private lastVertex = 0;

  constructor(
    private host: HTMLElement,
    private sheet: Sheet,
    private state: () => EditorState,
    private events: EditorEvents,
  ) {
    const { width, height } = sheet;
    Object.assign(host.style, {
      position: "relative",
      overflow: "hidden",
      touchAction: "none",
      userSelect: "none",
    });
    Object.assign(this.paper.style, {
      position: "absolute",
      left: "0",
      top: "0",
      transformOrigin: "0 0",
      overflow: "hidden",
      width: width + "px",
      height: height + "px",
      background: "white",
      boxShadow: "0 4px 18px #0003",
    });
    Object.assign(this.surface.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      stroke: "none",
      fill: "none",
    });
    this.surface.setAttribute("viewBox", "0 0 " + width + " " + height);
    this.surface.append(this.drawings, this.guides, this.target);
    this.paper.append(this.surface);
    host.replaceChildren(this.paper);
    host.dataset.ready = "false";
    const signal = this.stop.signal;
    host.addEventListener("pointerdown", this.down, { signal });
    host.addEventListener("pointermove", this.move, { signal });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      host.addEventListener(type, this.up, { signal });
    host.addEventListener("pointerleave", () => this.target.replaceChildren(), { signal });
    host.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.drag)
          this.zoom(
            Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -300, 300) * 0.0025),
            this.local(e),
          );
      },
      { passive: false, signal },
    );
    host.addEventListener(
      "dblclick",
      () => {
        if (this.path.length) this.finish();
      },
      { signal },
    );
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(host);
    this.layout();
    void this.preview();
    this.refresh();
  }
  private local(e: MouseEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left - this.host.clientLeft, y: e.clientY - r.top - this.host.clientTop };
  }
  private get scale() {
    return this.fitScale * this.level;
  }
  private get mid() {
    return { x: this.size.w / 2, y: this.size.h / 2 };
  }
  // Map between upright paper points and CSS pixels local to the host.
  point(p: Point) {
    const { x, y } = this.camera.inverse().transformPoint(p);
    return { x, y };
  }
  project(p: Point) {
    const { x, y } = this.camera.transformPoint(p);
    return { x, y };
  }
  pan(dx: number, dy: number) {
    this.inset.x += dx;
    this.inset.y += dy;
    this.position();
  }
  private layout() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    const s = dimensions(this.sheet, this.angle);
    const scale = Math.min(Math.max(1, w - 32) / s.w, Math.max(1, h - 32) / s.h);
    const factor = scale / this.fitScale;
    this.inset = {
      x: w / 2 - (this.mid.x - this.inset.x) * factor,
      y: h / 2 - (this.mid.y - this.inset.y) * factor,
    };
    this.fitScale = scale;
    this.size = { w, h };
    this.position();
  }
  private position() {
    const { w, h } = dimensions(this.sheet, this.angle),
      k = this.scale;
    const limit = (p: number, size: number, screen: number) =>
      size <= screen ? (screen - size) / 2 : clamp(p, screen - size - 16, 16);
    this.inset.x = limit(this.inset.x, w * k, this.size.w);
    this.inset.y = limit(this.inset.y, h * k, this.size.h);
    const dx = this.angle === 90 || this.angle === 180 ? w : 0,
      dy = this.angle >= 180 ? h : 0;
    this.camera = new DOMMatrix()
      .translate(this.inset.x, this.inset.y)
      .scale(k)
      .translate(dx, dy)
      .rotate(this.angle);
    this.paper.style.transform = this.camera.toString();
    this.events.view(Math.round(this.level * 100), this.angle);
    this.redrawGuides();
    this.target.replaceChildren();
    window.clearTimeout(this.timer);
    this.detail?.abort();
    if (this.level === 1) {
      this.tile?.remove();
      this.tile = undefined;
    } else this.timer = window.setTimeout(() => void this.renderTile(), 85);
  }
  fit() {
    this.level = 1;
    this.layout();
  }
  // Frame a row's actual rotated geometry after the panel and page picker settle.
  locate(mark: Mark) {
    this.cancel();
    this.layout();
    const box = rotatedBounds(mark),
      swap = this.angle % 180 !== 0;
    const w = swap ? box.h : box.w,
      h = swap ? box.w : box.h;
    this.level = clamp(
      (0.55 * Math.min(this.size.w / Math.max(1, w), this.size.h / Math.max(1, h))) / this.fitScale,
      1,
      16,
    );
    this.position();
    const point = this.camera.transformPoint(center(box));
    this.inset = { x: this.inset.x + this.mid.x - point.x, y: this.inset.y + this.mid.y - point.y };
    this.position();
  }
  rotate() {
    this.angle = (this.angle + 90) % 360;
    this.fit();
  }
  zoom(factor: number, anchor = this.mid) {
    const level = clamp(this.level * factor, 1, 48),
      k = level / this.level;
    this.inset = {
      x: anchor.x - (anchor.x - this.inset.x) * k,
      y: anchor.y - (anchor.y - this.inset.y) * k,
    };
    this.level = level;
    this.position();
  }

  // Retain a bounded full-sheet preview behind the most recent detail tile.
  // The PDF raster and SVG stay in one upright paper coordinate system.
  private async preview() {
    const { width, height } = this.sheet;
    const ratio = Math.min(4096 / Math.max(width, height), Math.sqrt(2400000 / (width * height)));
    const signal = this.stop.signal;
    try {
      const base = await raster(
        this.sheet,
        { x: 0, y: 0, w: width * ratio, h: height * ratio, scale: ratio, angle: 0 },
        signal,
      );
      if (signal.aborted) return;
      this.place(base, 0, 0, ratio);
      this.paper.prepend(base);
      this.host.dataset.ready = "true";
    } catch {
      if (!signal.aborted) this.events.status("Unable to render this sheet. Close Markup and retry.");
    }
  }
  private place(c: HTMLCanvasElement, x: number, y: number, ratio: number) {
    Object.assign(c.style, {
      position: "absolute",
      left: x + "px",
      top: y + "px",
      width: c.width / ratio + "px",
      height: c.height / ratio + "px",
      pointerEvents: "none",
    });
  }
  private async renderTile() {
    const r = box(this.point({ x: 0, y: 0 }), this.point({ x: this.size.w, y: this.size.h }));
    const pad = 80 / this.scale;
    const x = Math.max(0, r.x - pad),
      y = Math.max(0, r.y - pad);
    const w = Math.min(this.sheet.width, r.x + r.w + pad) - x,
      h = Math.min(this.sheet.height, r.y + r.h + pad) - y;
    if (w <= 0 || h <= 0) return;
    const ratio = Math.min(
      this.scale * Math.max(devicePixelRatio, 1.5),
      8192 / Math.max(w, h),
      Math.sqrt(4e6 / (w * h)),
    );
    const job = new AbortController();
    this.detail = job;
    try {
      const tile = await raster(
        this.sheet,
        { x: x * ratio, y: y * ratio, w: w * ratio, h: h * ratio, scale: ratio, angle: 0 },
        job.signal,
      );
      if (job.signal.aborted) return;
      this.place(tile, x, y, ratio);
      this.tile?.remove();
      this.tile = tile;
      this.surface.before(tile);
    } catch {
      if (!job.signal.aborted) this.events.status("Showing a reduced-resolution drawing. Try Fit.");
    }
  }

  private visible() {
    const { page } = this.state();
    const layers = new Set(page.layers.filter((l) => l.visible).map((l) => l.id));
    return page.marks.filter((m) => layers.has(m.layer));
  }
  private selected() {
    const { page, selected } = this.state();
    const ids = new Set(selected);
    return page.marks.filter((m) => ids.has(m.id));
  }
  refresh() {
    const s = this.state();
    if (s.tool !== this.tool || s.template) {
      this.path = [];
      this.drag = undefined;
      this.lastVertex = 0;
    }
    this.tool = s.tool;
    this.host.style.cursor = s.template
      ? "copy"
      : s.tool === "pan"
        ? "grab"
        : s.tool === "select"
          ? "default"
          : "crosshair";
    this.drawings.replaceChildren();
    this.target.replaceChildren();
    this.models = [];
    const visible = this.visible();
    for (const m of visible) {
      const node = renderMark(m);
      if (s.tool === "select") node.style.cursor = movable(s.page, m) ? "move" : "not-allowed";
      this.drawings.append(node);
      if (!s.snap) continue;
      const r = bounds(m),
        c = center(r),
        rad = (m.angle * Math.PI) / 180;
      const points = [...m.points, c];
      if (["rectangle", "cloud", "image", "text", "stamp", "note"].includes(m.kind))
        points.push(...corners(r));
      if (m.kind === "ellipse")
        points.push(
          { x: c.x, y: r.y },
          { x: c.x, y: r.y + r.h },
          { x: r.x, y: c.y },
          { x: r.x + r.w, y: c.y },
        );
      for (const p of points) {
        const x = p.x - c.x,
          y = p.y - c.y;
        this.models.push({
          x: c.x + x * Math.cos(rad) - y * Math.sin(rad),
          y: c.y + y * Math.cos(rad) + x * Math.sin(rad),
        });
      }
    }
    if (s.snap && !this.pdfTargets) {
      this.pdfTargets = [];
      const signal = this.stop.signal;
      void snapTargets(this.sheet, signal)
        .then((points) => {
          if (!signal.aborted) this.pdfTargets = points;
        })
        .catch(() => {
          if (!signal.aborted)
            this.events.status("Drawing geometry unavailable. Snapping to markups only.");
        });
    }
    this.redrawGuides();
  }
  private drawBox(r: Box, handles: boolean) {
    const width = 1.5 / this.scale;
    this.guides.append(
      svg("rect", {
        x: r.x,
        y: r.y,
        width: r.w,
        height: r.h,
        fill: "none",
        stroke: "#0061cc",
        "stroke-width": width,
        "stroke-dasharray": width * 3,
      }),
    );
    if (!handles) return;
    corners(r).forEach((p, i) => {
      const h = svg("circle", {
        cx: p.x,
        cy: p.y,
        r: 5 / this.scale,
        fill: "white",
        stroke: "#0061cc",
        "stroke-width": width,
        "data-handle": i,
        "pointer-events": "all",
      });
      h.style.cursor = (i + this.angle / 90) % 2 ? "nesw-resize" : "nwse-resize";
      this.guides.append(h);
    });
  }
  private redrawGuides(hover?: Point) {
    this.guides.replaceChildren();
    const d = this.drag;
    if (d?.mode === "marquee" && hover) this.drawBox(box(d.start, hover), false);
    if (d?.preview.length) {
      for (const m of d.preview) this.guides.append(renderMark(m));
      if (d.mode !== "draw") this.drawBox(envelope(d.preview), false);
    } else if (this.path.length) {
      const pts = hover ? [...this.path, hover] : this.path;
      const { style } = this.state();
      this.guides.append(
        svg("polyline", {
          points: pts.map((p) => p.x + "," + p.y).join(" "),
          fill: "none",
          stroke: style.color,
          "stroke-width": style.weight,
        }),
      );
      for (const p of this.path)
        this.guides.append(svg("circle", { cx: p.x, cy: p.y, r: 3.5 / this.scale, fill: "#0061cc" }));
    } else if (this.state().tool === "select") {
      const sel = this.selected(),
        { page } = this.state();
      for (const m of sel)
        if (page.layers.find((l) => l.id === m.layer)?.visible && sel.length > 1)
          this.drawBox(rotatedBounds(m), false);
      if (sel.length && sel.every((m) => page.layers.find((l) => l.id === m.layer)?.visible))
        this.drawBox(
          envelope(sel),
          sel.every((m) => movable(page, m)),
        );
    }
  }
  private constrain(p: Point) {
    return { x: clamp(p.x, 0, this.sheet.width), y: clamp(p.y, 0, this.sheet.height) };
  }
  private snap(at: Point, ref?: Point, shift = false) {
    this.target.replaceChildren();
    const s = this.state(),
      p = this.constrain(at);
    const fixed = ref && (shift || s.ortho);
    const cursor = fixed ? ortho(ref, p) : p;
    if (!s.snap) return cursor;
    let winner: Point | undefined,
      threshold = 9 / this.scale;
    for (const points of [this.models, this.pdfTargets ?? [], this.path]) {
      for (const q of points) {
        if (Math.abs(q.x - cursor.x) > threshold || Math.abs(q.y - cursor.y) > threshold) continue;
        if (q.x < 0 || q.x > this.sheet.width || q.y < 0 || q.y > this.sheet.height) continue;
        const d = distance(cursor, q);
        if (d >= threshold || (fixed && q.x !== ref.x && q.y !== ref.y)) continue;
        winner = q;
        threshold = d;
      }
    }
    if (!winner) return cursor;
    this.target.append(
      svg("circle", {
        cx: winner.x,
        cy: winner.y,
        r: 6 / this.scale,
        fill: "#0a996644",
        stroke: "#007450",
        "stroke-width": 2 / this.scale,
      }),
    );
    return { x: winner.x, y: winner.y };
  }
  private hit(e: PointerEvent) {
    const exact = (e.target as Element).closest<SVGGElement>("[data-id]");
    if (exact) return exact.dataset.id;
    // Probe in screen pixels so a hairline remains selectable when fit to page.
    const r = e.pointerType === "touch" ? 8 : 4;
    for (const [dx, dy] of [
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
    ]) {
      const n = document
        .elementFromPoint(e.clientX + dx, e.clientY + dy)
        ?.closest<SVGGElement>("[data-id]");
      if (n && this.drawings.contains(n)) return n.dataset.id;
    }
  }
  private create(kind: Tool, points: Point[]): Mark {
    const { style, text, image, layer } = this.state();
    const now = Date.now();
    const label = ["text", "stamp", "note", "dimension", "callout", "cloudCallout"].includes(kind);
    return {
      id: crypto.randomUUID(),
      kind,
      points,
      style: { ...style },
      text: label ? text : "",
      layer,
      locked: false,
      created: now,
      updated: now,
      angle: 0,
      image: kind === "image" ? image : undefined,
    };
  }
  private drawShape(kind: Tool, d: Drag, p: Point, shift: boolean, final: boolean) {
    const { style } = this.state();
    const a = d.start;
    const axis = ["line", "arrow", "dimension", "callout"].includes(kind);
    let q = this.snap(p, axis ? a : undefined, shift);
    const click = distance(a, q) * this.scale < 3;
    const label = (at: Point, w: number, h: number) => {
      w = Math.min(this.sheet.width, w);
      h = Math.min(this.sheet.height, h);
      const x = clamp(at.x, 0, this.sheet.width - w),
        y = clamp(at.y, 0, this.sheet.height - h);
      return [
        { x, y },
        { x: x + w, y: y + h },
      ];
    };
    let points = [a, q];
    const font = style.fontSize;
    if (kind === "pen" || kind === "highlight") {
      if (d.points.length < 50000 && distance(d.points.at(-1)!, q) * this.scale >= 1.3) d.points.push(q);
      if (d.points.length === 1) return;
      points = d.points;
    } else if (kind === "callout") {
      const end = click
        ? this.constrain({ x: a.x + (a.x > this.sheet.width / 2 ? -1 : 1) * 4 * font, y: a.y - 2 * font })
        : q;
      points = [
        a,
        ...label(
          { x: end.x - (end.x < a.x ? 10 * font : 0), y: end.y - 1.8 * font },
          10 * font,
          3.6 * font,
        ),
      ];
    } else if (kind === "cloudCallout") {
      if (click) return;
      const r = box(a, q);
      const x = r.x + r.w + 11 * font < this.sheet.width ? r.x + r.w + font : r.x - 11 * font;
      const y = x < 0 ? r.y + r.h + font : r.y;
      points = [a, q, ...label({ x: Math.max(0, x), y }, 10 * font, 3.6 * font)];
    } else if (click && ["note", "text", "image", "stamp"].includes(kind)) {
      points = label(a, font * 10, font * (kind === "stamp" ? 2.5 : kind === "image" ? 7 : 3.6));
    } else if (click) return;
    else if (shift && ["ellipse", "rectangle", "cloud"].includes(kind)) {
      const dx = q.x - a.x,
        dy = q.y - a.y,
        k = Math.min(Math.abs(dx), Math.abs(dy));
      q = { x: a.x + Math.sign(dx) * k, y: a.y + Math.sign(dy) * k };
      points = [a, q];
    }
    if (
      final &&
      !axis &&
      kind !== "pen" &&
      kind !== "highlight" &&
      (points[0].x === points[1].x || points[0].y === points[1].y)
    )
      return;
    return this.create(kind, points);
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (this.host.dataset.ready !== "true") return;
    e.preventDefault();
    this.host.focus({ preventScroll: true });
    const at = this.local(e),
      raw = this.point(at);
    const s = this.state();
    this.host.setPointerCapture(e.pointerId);
    this.touches.set(e.pointerId, at);
    if (this.touches.size > 1) {
      this.resetDrag();
      return;
    }
    const start = (mode: Drag["mode"], p = raw, marks: Mark[] = [], anchor?: Point) => {
      this.drag = { mode, start: p, marks, anchor, points: [p], preview: [] };
    };
    if (e.button === 1 || (s.tool === "pan" && !s.template)) {
      start("pan");
      return;
    }
    if (s.tool === "select" && !s.template) {
      const handle = (e.target as Element).closest<SVGElement>("[data-handle]");
      const id = this.hit(e);
      if (!handle && !id) {
        start("marquee");
        return;
      }
      if (id && !handle) {
        const selected = s.selected.includes(id);
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          const group = s.page.marks.find((m) => m.id === id)?.group;
          this.events.select(
            selected
              ? s.selected.filter(
                  (key) =>
                    key !== id && (!group || s.page.marks.find((m) => m.id === key)?.group !== group),
                )
              : [...s.selected, id],
          );
          return;
        }
        if (!selected) this.events.select([id]);
      }
      const marks = this.selected();
      if (!marks.length) return;
      if (marks.some((m) => !movable(s.page, m))) {
        this.events.status("Selection includes a locked or hidden markup.");
        return;
      }
      if (handle)
        start("resize", raw, marks, corners(envelope(marks))[(Number(handle.dataset.handle) + 2) % 4]);
      else start("move", raw, marks);
      return;
    }
    if (raw.x < 0 || raw.x > this.sheet.width || raw.y < 0 || raw.y > this.sheet.height) return;
    if (!s.page.layers.some((l) => l.id === s.layer && l.visible && !l.locked)) {
      this.events.status("Select a visible, unlocked markup layer.");
      return;
    }
    if (!s.template) {
      if (["callout", "cloudCallout", "text", "note", "stamp"].includes(s.tool) && !s.text.trim()) {
        this.events.status("Enter text before placing this markup.");
        return;
      }
      if (s.tool === "image" && !s.image) {
        this.events.status("Choose an image before placing it.");
        return;
      }
    }
    start("draw", this.snap(raw, this.path.at(-1), e.shiftKey));
  };

  private previewGesture(d: Drag, p: Point, shift: boolean, final = false) {
    const s = this.state();
    if (d.mode === "draw") {
      if (s.template?.length) {
        const r = envelope(s.template),
          c = center(r);
        const factor = Math.min(
          1,
          this.sheet.width / Math.max(r.w, 1),
          this.sheet.height / Math.max(r.h, 1),
        );
        const loc = this.constrain(p);
        const x = clamp(loc.x, (r.w * factor) / 2, this.sheet.width - (r.w * factor) / 2);
        const y = clamp(loc.y, (r.h * factor) / 2, this.sheet.height - (r.h * factor) / 2);
        d.preview = changed(
          s.template,
          (p) => ({ x: x + (p.x - c.x) * factor, y: y + (p.y - c.y) * factor }),
          factor,
        ).map((m) => ({ ...m, layer: s.layer, locked: false }));
      } else if (
        s.tool !== "select" &&
        s.tool !== "pan" &&
        s.tool !== "polyline" &&
        s.tool !== "polygon"
      ) {
        const m = this.drawShape(s.tool, d, p, shift, final);
        d.preview = m ? [m] : [];
      }
    } else if (d.mode === "move" || d.mode === "resize") {
      if (distance(d.start, p) * this.scale < 2) {
        d.preview = [];
      } else if (d.mode === "move") {
        const q = shift || s.ortho ? ortho(d.start, p) : p;
        d.preview = translate(d.marks, q.x - d.start.x, q.y - d.start.y, this.sheet);
      } else d.preview = resized(d, this.constrain(p), shift);
      for (const node of this.drawings.querySelectorAll<SVGGElement>("[data-id]"))
        if (d.marks.some((m) => m.id === node.dataset.id))
          node.style.visibility = d.preview.length ? "hidden" : "";
    }
    if (!final) this.redrawGuides(p);
  }
  private move = (e: PointerEvent) => {
    const loc = this.local(e),
      at = this.point(loc),
      before = this.touches.get(e.pointerId);
    if (!before) {
      if (this.touches.size) return;
      const s = this.state();
      if (s.tool !== "select" && s.tool !== "pan" && !s.template) {
        const p = this.snap(at, this.path.at(-1), e.shiftKey);
        if (this.path.length) this.redrawGuides(p);
      }
      return;
    }
    this.touches.set(e.pointerId, loc);
    const other = [...this.touches].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      this.zoom(distance(loc, other) / Math.max(1, distance(before, other)), other);
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (d.mode === "pan") {
      this.pan(loc.x - before.x, loc.y - before.y);
    } else this.previewGesture(d, at, e.shiftKey);
  };
  private up = (e: PointerEvent) => {
    if (!this.touches.delete(e.pointerId)) return;
    const d = this.drag;
    if (!d || e.type !== "pointerup") {
      this.resetDrag();
      return;
    }
    const p = this.point(this.local(e)),
      s = this.state();
    this.previewGesture(d, p, e.shiftKey, true);
    this.resetDrag();
    if (d.mode === "marquee") {
      const r = box(d.start, p);
      const ids = e.shiftKey || e.ctrlKey || e.metaKey ? [...s.selected] : [];
      if (Math.max(r.w, r.h) * this.scale > 3) {
        for (const m of this.visible()) {
          const b = rotatedBounds(m);
          if (b.x < r.x + r.w && b.y < r.y + r.h && b.x + b.w > r.x && b.y + b.h > r.y) ids.push(m.id);
        }
      }
      this.events.select([...new Set(ids)]);
    } else if (d.mode === "draw") {
      if (!s.template && (s.tool === "polyline" || s.tool === "polygon")) {
        const end = this.snap(p, this.path.at(-1), e.shiftKey);
        const last = this.path.at(-1);
        if (last && distance(last, end) * this.scale < 3) {
          if (e.timeStamp - this.lastVertex < 480) this.finish();
          return;
        }
        if (this.path.length >= 50000) {
          this.events.status("Point limit reached. Finish the path.");
          return;
        }
        this.lastVertex = e.timeStamp;
        this.path.push(end);
        this.redrawGuides();
        this.events.status(this.path.length + " vertices · Double-click or Finish to complete.");
      } else if (d.preview.length) this.events.add(d.preview);
      else this.events.status("Drag on the drawing to place the markup.");
    } else if (d.preview.length && d.marks.every((m) => s.page.marks.includes(m) && movable(s.page, m))) {
      this.events.replace(d.preview);
    }
  };
  private resetDrag() {
    if (this.drag?.marks.length) {
      for (const n of this.drawings.querySelectorAll<SVGGElement>("[data-id]")) n.style.visibility = "";
    }
    this.drag = undefined;
    this.target.replaceChildren();
    this.redrawGuides();
  }
  finish() {
    const s = this.state();
    if ((s.tool !== "polyline" && s.tool !== "polygon") || s.template) return;
    const min = s.tool === "polyline" ? 2 : 3;
    if (this.path.length < min) {
      this.events.status("Pick at least " + min + " vertices.");
      return;
    }
    if (!s.page.layers.some((l) => l.id === s.layer && l.visible && !l.locked)) {
      this.events.status("Select a visible, unlocked markup layer.");
      return;
    }
    const m = this.create(s.tool, this.path);
    this.cancel();
    this.events.add([m]);
  }
  cancel() {
    this.path = [];
    this.lastVertex = 0;
    this.resetDrag();
  }
  dispose() {
    this.stop.abort();
    this.resize.disconnect();
    window.clearTimeout(this.timer);
    this.detail?.abort();
    this.host.replaceChildren();
    delete this.host.dataset.ready;
  }
}
