import { renderMark } from "./mark-render.js";
import { aligned, dimensions, difference, maskOutside, raster, type Sheet } from "./pdf.js";
import { apply, frameFor, type Registration } from "./geometry.js";

export const el = (id: string) => document.getElementById(id)!;
export const btn = (id: string) => el(id) as HTMLButtonElement;
export const narrow = matchMedia("(max-width: 980px)");
type Mode = "original" | "incoming" | "swipe" | "changes";
type Point = { x: number; y: number };
const stage = el("stage"),
  paper = el("paper"),
  divider = el("divider"),
  box = el("box");
// Keep one complete raster beneath the detail tile. A separate sibling keeps
// the detail layer and its swipe divider independent of the fallback.
const preview = document.createElement("div");
preview.id = "paperPreview";
preview.hidden = true;
preview.setAttribute("aria-hidden", "true");
paper.before(preview);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b));
const buttons = document.querySelectorAll<HTMLButtonElement>("[data-mode]");
const percent = (value: number) => value * 100 + "%";
let old: Sheet | undefined, next: Sheet | undefined, demoPoint: Point | undefined;
let mode: Mode = "incoming",
  angle = 0,
  x = 0,
  y = 0,
  z = 1,
  fraction = 0.5;
let scale = 1,
  w = 1,
  h = 1,
  job: AbortController | undefined,
  timer = 0;
// Keep only two raw fit canvases in the same document, including the one
// on screen. Marks are separate SVG and always reflect the current sheet.
const recent: { sheet: Sheet; scale: number; canvas: HTMLCanvasElement }[] = [];
let viewport = { W: 0, H: 0 },
  widthMode = false;
let tile:
  | { left: number; top: number; right: number; bottom: number; scale: number; density: number }
  | undefined;
let selecting = false,
  dragging = false,
  start: Point | undefined;
const pointers = new Map<number, Point>();
let notify: () => void = () => {};

const visible = () => (mode === "original" ? old : next)!;
let registration: Registration | undefined;
const frame = () =>
  registration && old && next ? frameFor(old, next, registration.transform, angle) : undefined;
const compatible = () => !!(old && next && (registration || aligned(old, next)));
const bounds = () => ({ W: stage.clientWidth, H: stage.clientHeight });
export const activeMode = () => mode;
export const direction = () => angle;
export const geometryWarning = () => !!(old && next && !compatible());
export function message(s = "") {
  el("busy").textContent = s;
  el("busy").hidden = !s;
}
function clear() {
  job?.abort();
  clearTimeout(timer);
  tile = undefined;
  paper.replaceChildren();
  preview.replaceChildren();
  stage.dataset.ready = "false";
}
function clip() {
  divider.style.left = percent(fraction);
  divider.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
  const dividerX = stage.getBoundingClientRect().left + stage.clientWidth * fraction;
  for (const layer of stage.querySelectorAll<HTMLCanvasElement>("canvas.incoming")) {
    const r = layer.getBoundingClientRect();
    layer.style.clipPath = "inset(0 0 0 " + percent(clamp((dividerX - r.left) / r.width, 0, 1)) + ")";
  }
}
export function refreshMarks() {
  paper.querySelector("svg.userMarks")?.remove();
  const sheet = visible();
  const data = sheet?.marks;
  if (!data || !data.marks.length || mode === "changes" || mode === "swipe") return;
  const view = frame() ?? frameFor(sheet, sheet, { a: 1, b: 0, x: 0, y: 0 }, angle);
  const t = mode === "original" ? view.original : view.incoming;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("userMarks");
  svg.setAttribute("viewBox", "0 0 " + view.w + " " + view.h);
  const crop = document.createElementNS(svg.namespaceURI!, "svg");
  crop.setAttribute("width", String(sheet.width));
  crop.setAttribute("height", String(sheet.height));
  crop.setAttribute("overflow", "hidden");
  const g = document.createElementNS(svg.namespaceURI!, "g");
  g.setAttribute("transform", "matrix(" + [t.a, t.b, -t.b, t.a, t.x, t.y].join(" ") + ")");
  for (const m of data.marks)
    if (data.layers.some((l) => l.id === m.layer && l.visible)) crop.append(renderMark(m));
  g.append(crop);
  svg.append(g);
  paper.append(svg);
}
function locate(anchor?: Point) {
  viewport = bounds();
  const { W, H } = viewport;
  const d = frame() ?? dimensions(visible(), angle);
  const margin = W < 600 ? 14 : 32;
  const usableH = H - (compatible() ? 42 : 0);
  const fitScale = Math.max(0.01, Math.min((W - margin) / d.w, (usableH - margin) / d.h));
  if (widthMode) z = clamp((W - 16) / (fitScale * d.w), 0.5, 24);
  scale = fitScale * z;
  w = d.w * scale;
  h = d.h * scale;
  if (anchor) {
    x = W / 2 - anchor.x * w;
    y = H / 2 - anchor.y * h;
  }
  x = w <= W ? (W - w) / 2 : clamp(x, W - w - 12, 12);
  y = h <= usableH ? (usableH - h) / 2 : clamp(y, usableH - h - 12, 12);
  const rect = { width: w + "px", height: h + "px", left: x + "px", top: y + "px" };
  Object.assign(paper.style, rect);
  Object.assign(preview.style, rect);
  btn("zoom").textContent = Math.round(z * 100) + "%";
  btn("minus").disabled = z <= 0.5;
  btn("plus").disabled = z >= 24;
  if (mode === "swipe") clip();
}
async function paint() {
  const s = visible();
  if (!s) return;
  job?.abort();
  job = new AbortController();
  const { signal } = job,
    { W, H } = bounds();
  // Render just the visible rectangle plus a small pan margin, even at 2400%.
  const left = Math.max(0, -x - 120),
    top = Math.max(0, -y - 120);
  const rw = Math.min(w, W - x + 120) - left,
    rh = Math.min(h, H - y + 120) - top;
  const density = devicePixelRatio;
  const factor = Math.min(
    Math.max(1.65, density),
    Math.sqrt(4_000_000 / (rw * rh)),
    8192 / rw,
    8192 / rh,
  );
  const area = {
    x: left * factor,
    y: top * factor,
    scale: scale * factor,
    w: rw * factor,
    h: rh * factor,
    angle,
  };
  const part = document.createElement("div");
  Object.assign(part.style, {
    left: percent(left / w),
    top: percent(top / h),
    width: percent(rw / w),
    height: percent(rh / h),
  });
  try {
    const view = frame();
    const whole = left === 0 && top === 0 && rw === w && rh === h;
    // A detail view already retains a preview. Release detached fit canvases
    // before allocating a large tile.
    if (!whole || z !== 1) recent.length = 0;
    if ((mode === "swipe" || mode === "changes") && old && next) {
      const a = await raster(old, area, signal, view?.original),
        b = await raster(next, area, signal, view?.incoming);
      if (mode === "swipe") {
        b.className = "incoming";
        part.append(a, b);
      } else {
        const result = await difference(a, b, signal);
        if (view) {
          maskOutside(result, old, area, view.original, true);
          maskOutside(result, next, area, view.incoming, true);
        }
        part.append(result);
      }
    } else if (whole && z === 1 && !view && !angle) {
      const hit = recent.find((entry) => entry.sheet === s && entry.scale === area.scale);
      const canvas = hit?.canvas ?? (await raster(s, area, signal));
      signal.throwIfAborted();
      const previous = recent.findIndex((entry) => entry.sheet === s);
      if (previous !== -1) recent.splice(previous, 1);
      recent.unshift({ sheet: s, scale: area.scale, canvas });
      if (recent.length > 2) recent.pop();
      part.append(canvas);
    } else {
      part.append(await raster(s, area, signal, mode === "original" ? view?.original : view?.incoming));
    }
    signal.throwIfAborted();
    tile = { left, top, right: left + rw, bottom: top + rh, scale, density };
    // Promote the old fit layer only when replacing it with a partial tile.
    // Moving the node reuses its bounded pixel buffers, even on long drags.
    if (whole) {
      part.dataset.whole = "true";
      preview.replaceChildren();
    } else if (paper.firstElementChild?.hasAttribute("data-whole")) {
      preview.replaceChildren(paper.firstElementChild);
    }
    paper.replaceChildren(part);
    refreshMarks();
    if (mode === "swipe") clip();
    stage.dataset.ready = "true";
    stage.dataset.mode = mode;
    message();
  } catch {
    if (!signal.aborted) {
      clear();
      message("Unable to render this view. Try a single page or a lower zoom.");
    }
  }
}
function refresh(delay = 0, anchor?: Point) {
  if (!visible()) return;
  locate(anchor);
  job?.abort();
  clearTimeout(timer);
  // A short pan can stay entirely in the last tile's 120 px margin.
  if (
    tile &&
    tile.scale === scale &&
    tile.density === devicePixelRatio &&
    tile.left <= Math.max(0, -x) &&
    tile.top <= Math.max(0, -y) &&
    tile.right >= Math.min(w, viewport.W - x) &&
    tile.bottom >= Math.min(h, viewport.H - y)
  ) {
    stage.dataset.ready = "true";
    return;
  }
  stage.dataset.ready = "false";
  if (!delay) void paint();
  else timer = window.setTimeout(paint, delay);
}
function areaMode(value: boolean) {
  selecting = value;
  start = undefined;
  box.hidden = true;
  stage.classList.toggle("selecting", value);
  btn("focus").setAttribute("aria-pressed", String(value));
  btn("focus").lastChild!.textContent = demoPoint
    ? "Zoom to revision"
    : value
      ? "Cancel area"
      : "Zoom to area";
}
export function fit(width = false) {
  if (!visible()) return;
  areaMode(false);
  widthMode = width;
  z = 1;
  x = 0;
  y = width ? 8 : 0;
  refresh();
}
export function zoom(factor: number, px = stage.clientWidth / 2, py = stage.clientHeight / 2) {
  if (!visible()) return;
  widthMode = false;
  const nz = clamp(z * factor, 0.5, 24);
  x = px - ((px - x) * nz) / z;
  y = py - ((py - y) * nz) / z;
  z = nz;
  btn("focus").setAttribute("aria-pressed", "false");
  refresh(90);
}
function center(u: number, v: number, level: number) {
  const { W, H } = bounds();
  widthMode = false;
  z = clamp(level, 0.5, 24);
  locate();
  x = W / 2 - w * u;
  y = H / 2 - h * v;
  refresh();
}
function focus() {
  if (!visible()) return;
  if (!demoPoint) return areaMode(!selecting);
  if (btn("focus").getAttribute("aria-pressed") === "true") return fit();
  let { x: u, y: v } = demoPoint;
  const f = frame();
  if (f && next) {
    const p = apply(f.incoming, { x: u * next.width, y: v * next.height });
    u = p.x / f.w;
    v = p.y / f.h;
  } else for (let a = 0; a < angle; a += 90) [u, v] = [1 - v, u];
  const { W, H } = bounds();
  center(u, v, Math.min(W / ((w / z) * (W < 600 ? 0.21 : 0.37)), H / ((h / z) * 0.37)));
  btn("focus").setAttribute("aria-pressed", "true");
  fraction = 0.5;
  clip();
}

function setMode(choice: Mode, reset = false) {
  if (
    (choice === "original" && !old) ||
    (choice === "incoming" && !next) ||
    ((choice === "swipe" || choice === "changes") && !compatible())
  )
    return;
  clear();
  const oldRatio = scale;
  const { W, H } = bounds(),
    u = (W / 2 - x) / w,
    v = (H / 2 - y) / h;
  mode = choice;
  if (registration || mode === "swipe" || mode === "changes" || recent[0]?.sheet.doc !== visible().doc)
    recent.length = 0;
  areaMode(false);
  for (const button of buttons) {
    const key = button.dataset.mode!;
    button.disabled = key === "original" ? !old : key === "incoming" ? !next : !compatible();
    button.setAttribute("aria-pressed", String(key === mode));
  }
  el("legend").hidden = choice !== "changes";
  el("swipeKey").hidden = divider.hidden = choice !== "swipe";
  preview.hidden = paper.hidden = false;
  message("Rendering…");
  notify();
  if (reset || !compatible() || z === 1) fit();
  else if (widthMode) refresh();
  else {
    locate();
    center(u, v, (z * oldRatio) / scale);
  }
}
export function display(
  base: Sheet | undefined,
  incoming: Sheet | undefined,
  point: Point | undefined,
  changed: () => void,
  initial = false,
  adjustment?: Registration,
) {
  old = base;
  next = incoming;
  registration = adjustment;
  el("legend").querySelector("em")!.textContent = adjustment
    ? "Hatched · No overlap"
    : "Visual check only";
  demoPoint = point;
  notify = changed;
  angle = 0;
  fraction = 0.5;
  pointers.clear();
  dragging = false;
  btn("focus").title = point ? "Zoom to revision (R)" : "Drag a rectangle to zoom (R)";
  const paired = compatible() && (initial || mode === "changes" || mode === "swipe");
  setMode(!incoming ? "original" : paired ? (initial ? "changes" : mode) : "incoming", true);
}
for (const button of buttons) {
  button.disabled = true;
  button.onclick = () => setMode(button.dataset.mode as Mode);
}
btn("focus").onclick = focus;
btn("minus").onclick = () => zoom(0.8);
btn("plus").onclick = () => zoom(1.25);
btn("zoom").onclick = btn("fit").onclick = () => fit();
btn("width").onclick = () => fit(true);
btn("rotate").onclick = () => {
  if (visible()) {
    clear();
    recent.length = 0;
    angle = (angle + 90) % 360;
    notify();
    fit();
  }
};
new ResizeObserver(() => {
  if (!visible()) return;
  const { W, H } = bounds();
  if (!W || !H || (W === viewport.W && H === viewport.H)) return;
  // Keep the same paper point under the viewport center while changing
  // panel widths. Stretch the current tile until the drag settles.
  const anchor = { x: (viewport.W / 2 - x) / w, y: (viewport.H / 2 - y) / h };
  refresh(document.documentElement.classList.contains("wsResizing") ? 120 : 60, anchor);
}).observe(stage);
// A move between monitors need not change the viewport's CSS dimensions.
function watchDensity() {
  matchMedia("(resolution: " + devicePixelRatio + "dppx)").addEventListener(
    "change",
    () => {
      refresh();
      watchDensity();
    },
    { once: true },
  );
}
watchDensity();
stage.onwheel = (e) => {
  if (!visible()) return;
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  zoom(
    Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -250, 250) * 0.002),
    e.clientX - r.left,
    e.clientY - r.top,
  );
};
stage.ondblclick = (e) => {
  if (e.target instanceof Element && divider.contains(e.target)) return;
  const r = stage.getBoundingClientRect();
  if (z > 1.1) fit();
  else zoom(2, e.clientX - r.left, e.clientY - r.top);
};
const local = (e: PointerEvent) => {
  const r = stage.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};
const distance = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
stage.onpointerdown = (e) => {
  if (!visible() || e.button !== 0) return;
  stage.setPointerCapture(e.pointerId);
  const point = local(e);
  pointers.set(e.pointerId, point);
  dragging = divider.contains(e.target as Node) && !selecting;
  if (selecting) start = point;
};
stage.onpointermove = (e) => {
  const before = pointers.get(e.pointerId);
  if (!before) return;
  const point = local(e);
  const last = [...pointers.values()];
  pointers.set(e.pointerId, point);
  if (dragging) {
    fraction = clamp(point.x / stage.clientWidth, 0.01, 0.99);
    clip();
    return;
  }
  if (selecting && start) {
    box.hidden = false;
    Object.assign(box.style, {
      left: Math.min(start.x, point.x) + "px",
      top: Math.min(start.y, point.y) + "px",
      width: Math.abs(point.x - start.x) + "px",
      height: Math.abs(point.y - start.y) + "px",
    });
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    zoom(distance([a, b]) / Math.max(1, distance(last)), (a.x + b.x) / 2, (a.y + b.y) / 2);
  } else {
    x += point.x - before.x;
    y += point.y - before.y;
    btn("focus").setAttribute("aria-pressed", "false");
    refresh(70);
  }
};
stage.onpointerup = stage.onpointercancel = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  if (!pointers.size) dragging = false;
  if (selecting && start) {
    const point = local(e),
      dx = Math.abs(point.x - start.x),
      dy = Math.abs(point.y - start.y);
    if (e.type === "pointerup" && Math.min(dx, dy) > 6) {
      center(
        ((point.x + start.x) / 2 - x) / w,
        ((point.y + start.y) / 2 - y) / h,
        z * Math.min(stage.clientWidth / dx, stage.clientHeight / dy) * 0.94,
      );
    }
    areaMode(false);
  }
};
divider.onkeydown = (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    e.stopPropagation();
    fraction = clamp(fraction + (e.key === "ArrowLeft" ? -0.05 : 0.05), 0.01, 0.99);
    clip();
  }
};
