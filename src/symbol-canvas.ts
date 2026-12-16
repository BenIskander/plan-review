import type { Point } from "./geometry.js";
import { raster, type Sheet } from "./pdf.js";
import type { Marker, Region, SearchViewEvents } from "./symbol-types.js";

type Mode = "select" | "pan" | "review";
type Press = { start: Point; mode: Mode };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const center = (r: Region) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const rectangle = (a: Point, b: Point): Region => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});
function layer(name: string) {
  const node = document.createElement("div");
  node.className = name;
  return node;
}

// Paper-relative overlays never depend on a raster's device pixel density.
// Preserve the full preview while replacing one bounded high-resolution tile.
export class SymbolCanvas {
  private readonly lifetime = new AbortController();
  private readonly resize: ResizeObserver;
  private readonly paper = layer("symPaper");
  private readonly boxes = layer("symBoxes");
  private readonly draft = layer("symDraft");
  private readonly cursor = layer("symCross");
  private sheet?: Sheet;
  private base?: AbortController;
  private detail?: AbortController;
  private tile?: HTMLCanvasElement;
  private timer = 0;
  private tool: Mode = "select";
  private readonly pointers = new Map<number, Point>();
  private press?: Press;
  private corner?: Point;
  private keyPoint?: Point;
  private markers: Marker[] = [];
  private w = 0;
  private h = 0;
  private left = 0;
  private top = 0;
  private scale = 1;
  private level = 1;
  private pendingView?: Region;

  constructor(
    private host: HTMLElement,
    private events: SearchViewEvents,
  ) {
    this.paper.dataset.paper = "";
    this.paper.setAttribute("aria-hidden", "true");
    this.draft.hidden = this.cursor.hidden = true;
    this.paper.append(this.boxes, this.draft, this.cursor);
    host.replaceChildren(this.paper);
    host.dataset.ready = "false";
    host.dataset.mode = this.tool;
    const { signal } = this.lifetime;
    host.addEventListener("pointerdown", this.down, { signal });
    host.addEventListener("pointermove", this.move, { signal });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      host.addEventListener(type, this.up, { signal });
    host.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.pointers.size)
          this.magnify(
            Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -300, 300) * 0.0025),
            this.local(e),
          );
      },
      { signal, passive: false },
    );
    host.addEventListener("keydown", this.key, { signal });
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(host);
  }

  show(sheet: Sheet) {
    this.reset();
    this.sheet = sheet;
    this.paper.replaceChildren(this.boxes, this.draft, this.cursor);
    this.paint(undefined, [], "");
    this.host.dataset.ready = "false";
    this.base = new AbortController();
    this.level = 1;
    this.layout();
    void this.render(
      sheet,
      { x: 0, y: 0, width: sheet.width, height: sheet.height },
      this.base.signal,
      false,
    );
  }

  mode(value: Mode) {
    if (this.tool !== value) this.cancelGesture();
    this.host.dataset.mode = this.tool = value;
  }

  paint(region: Region | undefined, markers: Marker[], active: string) {
    this.markers = markers;
    this.boxes.replaceChildren();
    if (!this.sheet) return;
    const nodes = document.createDocumentFragment();
    if (region) {
      const sample = layer("symSample");
      sample.dataset.region = "";
      this.position(sample, region);
      nodes.append(sample);
    }
    for (const marker of markers) {
      const box = layer("symMarker");
      box.dataset.marker = marker.id;
      box.dataset.state = marker.state;
      box.dataset.active = String(marker.id === active);
      if (marker.id === active) {
        if (marker.y < this.sheet.height * 0.1) box.classList.add("symBelow");
        if (marker.x > this.sheet.width * 0.65) box.classList.add("symRight");
      }
      this.position(box, marker);
      nodes.append(box);
    }
    this.boxes.append(nodes);
  }

  private position(node: HTMLElement, r: Region) {
    const { width, height } = this.sheet!;
    node.style.left = (100 * r.x) / width + "%";
    node.style.top = (100 * r.y) / height + "%";
    node.style.width = (100 * r.width) / width + "%";
    node.style.height = (100 * r.height) / height + "%";
  }
  private local(e: MouseEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left - this.host.clientLeft, y: e.clientY - r.top - this.host.clientTop };
  }
  private middle() {
    return { x: this.w / 2, y: this.h / 2 };
  }
  private toPaper(p: Point) {
    return { x: (p.x - this.left) / this.scale, y: (p.y - this.top) / this.scale };
  }
  private bounded(p: Point) {
    return { x: clamp(p.x, 0, this.sheet!.width), y: clamp(p.y, 0, this.sheet!.height) };
  }
  private fitScale() {
    return Math.min(
      Math.max(1, this.w - 28) / this.sheet!.width,
      Math.max(1, this.h - 28) / this.sheet!.height,
    );
  }
  private layout() {
    if (!this.sheet) return;
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    const origin = this.toPaper(this.middle());
    this.w = w;
    this.h = h;
    if (this.pendingView) this.reveal(this.pendingView);
    else this.place(origin, this.middle());
  }

  fit() {
    this.cancelGesture();
    this.pendingView = undefined;
    this.level = 1;
    this.layout();
  }
  reveal(area: Region) {
    if (!this.sheet || !(area.width > 0 && area.height > 0)) return;
    if (!this.w || !this.h) {
      this.pendingView = area;
      return;
    }
    this.pendingView = undefined;
    this.cancelGesture();
    const scale = Math.min(this.w / area.width, this.h / area.height) * 0.32;
    this.level = clamp(scale / this.fitScale(), 1, 64);
    this.place(center(area), this.middle());
  }
  zoom(factor: number) {
    this.magnify(factor, this.middle());
  }
  private magnify(factor: number, pivot: Point) {
    if (!this.sheet || !this.w || !(factor > 0)) return;
    this.level = clamp(this.level * factor, 1, 64);
    this.place(this.toPaper(pivot), pivot);
  }
  private place(anchor: Point, at: Point) {
    const { width, height } = this.sheet!;
    this.scale = this.fitScale() * this.level;
    const w = width * this.scale,
      h = height * this.scale;
    const axis = (p: number, s: number, extent: number, view: number) =>
      extent <= view ? (view - extent) / 2 : clamp(s - p * this.scale, view - extent - 14, 14);
    this.left = axis(anchor.x, at.x, w, this.w);
    this.top = axis(anchor.y, at.y, h, this.h);
    Object.assign(this.paper.style, {
      width: w + "px",
      height: h + "px",
      transform: "translate(" + this.left + "px," + this.top + "px)",
    });
    this.events.zoom(Math.round(this.level * 100));
    this.detail?.abort();
    clearTimeout(this.timer);
    if (this.level === 1) {
      this.tile?.remove();
      this.tile = undefined;
    } else this.timer = window.setTimeout(() => this.refine(), 75);
  }

  private refine() {
    if (!this.sheet) return;
    const a = this.bounded(this.toPaper({ x: -72, y: -72 })),
      b = this.bounded(this.toPaper({ x: this.w + 72, y: this.h + 72 }));
    this.detail = new AbortController();
    void this.render(this.sheet, rectangle(a, b), this.detail.signal, true);
  }
  private async render(sheet: Sheet, area: Region, signal: AbortSignal, detail: boolean) {
    const { x, y, width, height } = area;
    if (!(width > 0 && height > 0)) return;
    const edge = detail ? 8192 : 4096;
    // Reserve a pixel on both axes for the renderer's round-up.
    const budget = (detail ? 4e6 : 2.4e6) - 2 * edge - 1;
    const k = Math.min(
      detail ? this.scale * Math.max(1.5, devicePixelRatio) : Infinity,
      (edge - 1) / Math.max(width, height),
      Math.sqrt(budget / (width * height)),
    );
    try {
      const canvas = await raster(
        sheet,
        { x: x * k, y: y * k, w: width * k, h: height * k, scale: k, angle: 0 },
        signal,
      );
      if (signal.aborted) return;
      // The canvas dimensions are rounded up. Preserve the last partial pixel.
      this.position(canvas, { x, y, width: canvas.width / k, height: canvas.height / k });
      if (detail) {
        this.tile?.remove();
        this.tile = canvas;
        this.boxes.before(canvas);
      } else {
        this.paper.prepend(canvas);
        this.host.dataset.ready = "true";
      }
    } catch {
      if (!signal.aborted)
        this.events.status(
          detail
            ? "Detail unavailable. Check the sheet at fit size."
            : "Unable to draw this page. Select another sheet.",
          true,
        );
    }
  }
  private cancelGesture() {
    this.press = this.corner = this.keyPoint = undefined;
    this.draft.hidden = this.cursor.hidden = true;
    for (const id of this.pointers.keys())
      if (this.host.hasPointerCapture(id)) this.host.releasePointerCapture(id);
    this.pointers.clear();
    delete this.host.dataset.panning;
  }
  private preview(point: Point) {
    if (!this.corner) return;
    const area = rectangle(this.corner, point);
    this.position(this.draft, area);
    this.draft.hidden = false;
  }
  private complete(point: Point) {
    const area = rectangle(this.corner!, point);
    if (area.width * this.scale < 3 || area.height * this.scale < 3) {
      this.events.status("Choose a larger box or zoom in to select a symbol.", true);
      if (!this.keyPoint) this.cancelGesture();
      return;
    }
    this.cancelGesture();
    this.events.select(area);
  }

  private down = (e: PointerEvent) => {
    if (this.host.dataset.ready !== "true" || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault();
    this.host.focus({ preventScroll: true });
    const start = this.local(e);
    this.host.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, start);
    this.keyPoint = this.corner = this.press = undefined;
    this.cursor.hidden = this.draft.hidden = true;
    if (this.pointers.size > 1) {
      delete this.host.dataset.panning;
      return;
    }
    const mode = e.button === 1 ? "pan" : this.tool;
    if (mode === "select") {
      const p = this.toPaper(start);
      if (distance(this.bounded(p), p) > 0) {
        this.events.status("Start the box on the drawing.", true);
        return;
      }
      this.corner = p;
    }
    if (mode === "pan") this.host.dataset.panning = "true";
    this.press = { start, mode };
  };
  private move = (e: PointerEvent) => {
    const prior = this.pointers.get(e.pointerId);
    if (!prior) return;
    const at = this.local(e);
    this.pointers.set(e.pointerId, at);
    if (this.pointers.size === 2) {
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)![1];
      this.magnify(distance(at, other) / Math.max(1, distance(prior, other)), other);
      return;
    }
    const press = this.press;
    if (!press) return;
    if (press.mode === "select") this.preview(this.bounded(this.toPaper(at)));
    else {
      if (press.mode === "review") {
        if (distance(press.start, at) < (e.pointerType === "touch" ? 8 : 4)) return;
        press.mode = "pan";
        this.host.dataset.panning = "true";
        this.place(this.toPaper(press.start), at);
      } else this.place(this.toPaper(prior), at);
    }
  };
  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    const press = this.press;
    if (!press) return;
    if (e.type !== "pointerup") {
      this.cancelGesture();
      return;
    }
    const at = this.local(e);
    if (press.mode === "select") {
      this.complete(this.bounded(this.toPaper(at)));
      return;
    }
    this.cancelGesture();
    if (press.mode !== "review" || distance(at, press.start) > (e.pointerType === "touch" ? 8 : 4))
      return;
    // A touch inside a box beats a nearer center inside the tap margin.
    const p = this.toPaper(at),
      pad = (e.pointerType === "touch" ? 10 : 3) / this.scale;
    let best: Marker | undefined,
      min = Infinity,
      inside = false;
    for (const m of this.markers) {
      const gap = Math.max(m.x - p.x, p.x - m.x - m.width, m.y - p.y, p.y - m.y - m.height);
      if (gap > pad || (inside && gap > 0)) continue;
      const d = distance(p, center(m));
      if ((!inside && gap <= 0) || d < min) {
        min = d;
        best = m;
        inside = gap <= 0;
      }
    }
    if (best) this.events.pick(best.id);
  };

  private key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || this.host.dataset.ready !== "true") return;
    if (e.key === "Escape" && (this.corner || this.keyPoint || this.pointers.size)) {
      e.preventDefault();
      e.stopPropagation();
      this.cancelGesture();
      this.events.status("Selection cancelled.");
      return;
    }
    if (this.pointers.size) return;
    if (["+", "=", "-", "0"].includes(e.key)) {
      e.preventDefault();
      if (e.key === "0") this.fit();
      else this.zoom(e.key === "-" ? 0.8 : 1.25);
      return;
    }
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    const enter = e.key === "Enter" && !e.repeat;
    if (!(dx || dy || enter)) return;
    if (this.tool !== "select") {
      if (enter) return;
      e.preventDefault();
      if (this.tool === "review") this.events.navigate(dx + dy);
      else this.place(this.toPaper({ x: dx * 40, y: dy * 40 }), { x: 0, y: 0 });
      return;
    }
    e.preventDefault();
    const prev = this.keyPoint ?? this.toPaper(this.middle());
    const step = (e.shiftKey ? 12 : 1) / this.scale;
    const point = this.bounded({ x: prev.x + dx * step, y: prev.y + dy * step });
    this.keyPoint = point;
    if (enter && this.corner) {
      this.complete(point);
      return;
    }
    if (enter) this.corner = point;
    const at = { x: this.left + point.x * this.scale, y: this.top + point.y * this.scale };
    const target = { x: clamp(at.x, 12, this.w - 12), y: clamp(at.y, 12, this.h - 12) };
    if (distance(target, at) > 0) this.place(point, target);
    this.position(this.cursor, { ...point, width: 0, height: 0 });
    this.cursor.hidden = false;
    this.preview(point);
    this.events.status(
      "X " +
        point.x.toFixed(1) +
        " · Y " +
        point.y.toFixed(1) +
        " pt · Enter for " +
        (this.corner ? "second" : "first") +
        " corner. Shift + arrows moves faster.",
    );
  };

  private reset() {
    this.cancelGesture();
    this.pendingView = undefined;
    clearTimeout(this.timer);
    this.base?.abort();
    this.detail?.abort();
    this.tile = undefined;
  }
  destroy() {
    this.lifetime.abort();
    this.resize.disconnect();
    this.reset();
    this.sheet = undefined;
    this.markers = [];
    this.paper.replaceChildren();
    this.boxes.replaceChildren();
    this.host.replaceChildren();
    delete this.host.dataset.mode;
    delete this.host.dataset.ready;
  }
}
