import {
  angleOf,
  apply,
  assess,
  scaleOf,
  solve,
  type Draft,
  type Pair,
  type Point,
  type Registration,
} from "./geometry.js";
import { raster, type Sheet } from "./pdf.js";
import { btn, el } from "./viewer.js";
import { suggest } from "./automatic.js";

const dialog = el("alignDialog") as HTMLDialogElement;
const tolerance = el("tolerance") as HTMLInputElement;
const steps = Array.from(dialog.querySelectorAll<HTMLButtonElement>("[data-step]"));
type Side = 0 | 1;
const names = ["Original", "Incoming"];
const empty = (): Draft => [
  [null, null],
  [null, null],
  [null, null],
];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

function marker(point: Point, label: string, active: boolean) {
  const mark = document.createElement("span");
  mark.className = "landmark" + (active ? " current" : "") + (label === "3" ? " check" : "");
  mark.dataset.label = label;
  mark.style.left = point.x + "px";
  mark.style.top = point.y + "px";
  return mark;
}

// Each panel owns a viewport. Pointer coordinates are always mapped back to
// the unzoomed, upright page. A drag or pinch never commits a point.
export type ViewState = { u: number; v: number; level: number };
export function makePane(
  sheet: Sheet,
  side: Side,
  choose: (p: Point) => void,
  nudge: (dx: number, dy: number) => void,
  split?: { host: HTMLElement; sync: (s: ViewState) => void },
) {
  const template = el("paneTemplate") as HTMLTemplateElement;
  const panel = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  const find = (selector: string) => panel.querySelector<HTMLElement>(selector)!;
  const surface = find(".pickSurface"),
    page = find(".pickPaper"),
    marks = find(".marks"),
    loading = find(".pickBusy");
  const name = names[side];
  panel.setAttribute("aria-label", name);
  panel.dataset.side = name.toLowerCase();
  find("strong").textContent = name + " · p. " + sheet.page;
  surface.setAttribute(
    "aria-label",
    name + " drawing. Pick a point, or press Enter at the center. Arrow keys adjust the point.",
  );
  if (split) {
    surface.setAttribute("aria-label", name + " drawing. Drag to pan, scroll to zoom.");
    find(".targetState").hidden = true;
    find("strong").textContent = "Page " + sheet.page;
  }
  (split?.host ?? el("panes")).append(panel);
  let left = 0,
    top = 0,
    scale = 1,
    level = 1,
    timer = 0,
    render: AbortController | undefined;
  let points: Draft = empty(),
    active = 0,
    prediction: Point | undefined;
  const toScreen = (p: Point) => ({ x: left + p.x * scale, y: top + p.y * scale });
  const toPaper = (p: Point) => ({ x: (p.x - left) / scale, y: (p.y - top) / scale });
  const mid = () => ({ x: surface.clientWidth / 2, y: surface.clientHeight / 2 });
  const screen = (event: MouseEvent) => {
    const bounds = surface.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  function drawMarks() {
    marks.replaceChildren();
    points.forEach((pair, i) => {
      const p = pair[side];
      if (p) marks.append(marker(toScreen(p), String(i + 1), i === active));
    });
    if (
      prediction &&
      side === 0 &&
      points[2][0] &&
      length(toScreen(prediction), toScreen(points[2][0])) > 5
    ) {
      const expected = marker(toScreen(prediction), "×", false);
      expected.classList.add("predicted");
      marks.append(expected);
    }
  }

  const view = () => {
    const p = toPaper(mid());
    return { u: p.x / sheet.width, v: p.y / sheet.height, level };
  };
  function layout(delay = 0, emit = true) {
    const W = surface.clientWidth,
      H = surface.clientHeight;
    if (!W || !H) return;
    const w = sheet.width * scale,
      h = sheet.height * scale;
    // Leave a little room to center a reference near a crop edge.
    left = w < W ? (W - w) / 2 : clamp(left, W - w - 32, 32);
    top = h < H ? (H - h) / 2 : clamp(top, H - h - 32, 32);
    Object.assign(page.style, { width: w + "px", height: h + "px", left: left + "px", top: top + "px" });
    if (emit) split?.sync(view());
    find(".fitPane").textContent = Math.round(level * 100) + "%";
    drawMarks();
    clearTimeout(timer);
    render?.abort();
    const control = new AbortController();
    render = control;
    surface.dataset.ready = "false";
    timer = window.setTimeout(async () => {
      const x = Math.max(0, -left - 72),
        y = Math.max(0, -top - 72);
      const width = Math.min(w, W - left + 72) - x,
        height = Math.min(h, H - top + 72) - y;
      const ratio = Math.min(
        Math.max(1.6, devicePixelRatio),
        Math.sqrt(2400000 / (width * height)),
        8192 / width,
        8192 / height,
      );
      try {
        const tile = await raster(
          sheet,
          {
            x: x * ratio,
            y: y * ratio,
            w: width * ratio,
            h: height * ratio,
            scale: scale * ratio,
            angle: 0,
          },
          control.signal,
        );
        if (control.signal.aborted) return;
        // Keep the integer raster's final partial pixel. Stretching it to the
        // requested width would displace the crosshair at the far edge.
        Object.assign(tile.style, {
          left: (x / w) * 100 + "%",
          top: (y / h) * 100 + "%",
          width: (tile.width / ratio / w) * 100 + "%",
          height: (tile.height / ratio / h) * 100 + "%",
        });
        page.replaceChildren(tile);
        loading.hidden = true;
        surface.dataset.ready = "true";
      } catch {
        if (!control.signal.aborted) {
          loading.textContent = "Unable to draw this view. Try Fit.";
          loading.hidden = false;
        }
      }
    }, delay);
  }
  function fit(emit = true) {
    level = 1;
    left = top = 0;
    scale = Math.min(
      (surface.clientWidth - 22) / sheet.width,
      (surface.clientHeight - 22) / sheet.height,
    );
    if (scale > 0) layout(0, emit);
  }
  function zoom(factor: number, anchor = mid()) {
    const next = clamp(level * factor, 1, 32),
      change = next / level;
    left = anchor.x - (anchor.x - left) * change;
    top = anchor.y - (anchor.y - top) * change;
    level = next;
    scale *= change;
    layout(70);
  }
  find(".more").onclick = () => zoom(1.6);
  find(".less").onclick = () => zoom(1 / 1.6);
  find(".fitPane").onclick = () => fit();
  surface.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -300, 300) * 0.0025), screen(e));
  };
  function pick(at: Point) {
    const p = toPaper(at);
    if (
      surface.dataset.ready === "true" &&
      p.x >= 0 &&
      p.y >= 0 &&
      p.x <= sheet.width &&
      p.y <= sheet.height
    )
      choose(p);
  }
  const touches = new Map<number, Point>();
  let origin: Point | undefined;
  surface.onpointerdown = (e) => {
    if (e.button !== 0) return;
    surface.focus({ preventScroll: true });
    surface.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, screen(e));
    origin = touches.size === 1 ? screen(e) : undefined;
  };
  surface.onpointermove = (e) => {
    const before = touches.get(e.pointerId);
    if (!before) return;
    const p = screen(e);
    if (origin && length(p, origin) <= 3) return;
    origin = undefined;
    const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
    touches.set(e.pointerId, p);
    if (other) zoom(length(p, other) / Math.max(1, length(before, other)), other);
    else {
      left += p.x - before.x;
      top += p.y - before.y;
      layout(65);
    }
  };
  surface.onpointerup =
    surface.onpointercancel =
    surface.onlostpointercapture =
      (e) => {
        if (!touches.delete(e.pointerId)) return;
        if (origin && e.type === "pointerup" && length(origin, screen(e)) <= 3) pick(screen(e));
        origin = undefined;
      };
  surface.onkeydown = (e) => {
    const step = e.shiftKey ? 1 : 0.1;
    const ops: Record<string, () => void> = {
      ArrowLeft: () => nudge(-step, 0),
      ArrowRight: () => nudge(step, 0),
      ArrowUp: () => nudge(0, -step),
      ArrowDown: () => nudge(0, step),
      "+": () => zoom(1.6),
      "=": () => zoom(1.6),
      "-": () => zoom(1 / 1.6),
      "0": fit,
      Enter: () => pick(mid()),
    };
    const fn = ops[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };
  const resize = new ResizeObserver(() => fit(false));
  resize.observe(surface);
  return {
    fit,
    view,
    follow(s: ViewState) {
      if (!surface.clientWidth || !surface.clientHeight) return;
      scale =
        Math.min((surface.clientWidth - 22) / sheet.width, (surface.clientHeight - 22) / sheet.height) *
        s.level;
      level = s.level;
      left = mid().x - s.u * sheet.width * scale;
      top = mid().y - s.v * sheet.height * scale;
      layout(65, false);
    },
    update(draft: Draft, step: number, expected?: Point) {
      points = draft;
      active = step;
      prediction = expected;
      const p = points[step][side];
      const tag = find(".targetState");
      tag.textContent = p ? "✓ Point " + (step + 1) : "Pick " + (step + 1);
      tag.classList.toggle("done", !!p);
      panel.classList.toggle("pending", !p);
      drawMarks();
    },
    dispose() {
      resize.disconnect();
      render?.abort();
      clearTimeout(timer);
      panel.remove();
    },
  };
}

export function startAlignment(
  original: Sheet,
  incoming: Sheet,
  saved: Registration | undefined,
  commit: (value: Registration | undefined) => void,
) {
  const pages: [Sheet, Sheet] = [original, incoming];
  const stop = new AbortController();
  let points: Draft = saved ? structuredClone(saved.points) : empty(),
    step = saved ? 2 : 0;
  let adjustment: [number, number] = [step, step];
  const history: { points: Draft; step: number }[] = [];
  const remember = () => {
    history.push({ points: structuredClone(points), step });
    if (history.length > 60) history.shift();
  };
  tolerance.value = String(saved?.tolerance ?? 2);
  btn("alignRemove").hidden = !saved;
  const panes = ([0, 1] as const).map((side) =>
    makePane(
      pages[side],
      side,
      (p) => {
        remember();
        const complete = points[step].every(Boolean);
        points[step][side] = p;
        adjustment[side] = step;
        // Stay on a completed pair during edits so either or both ends can move.
        if (
          !complete &&
          points[step].every(Boolean) &&
          !assess(points, pages, tolerance.valueAsNumber).message
        ) {
          const next = points.findIndex((pair) => !pair.every(Boolean));
          if (next >= 0) step = next;
        }
        update();
      },
      (dx, dy) => {
        const pair = points[adjustment[side]],
          p = pair[side];
        if (!p) return;
        remember();
        pair[side] = {
          x: clamp(p.x + dx, 0, pages[side].width),
          y: clamp(p.y + dy, 0, pages[side].height),
        };
        update();
      },
    ),
  );
  function select(i: number) {
    step = i;
    adjustment = [i, i];
    update();
  }
  function update() {
    const { fit, valid, message } = assess(points, pages, tolerance.valueAsNumber);
    const active = points[step];
    const which = !active[0] && !active[1] ? "both drawings" : !active[0] ? names[0] : names[1];
    const next =
      step === 0
        ? "Pick the same fixed corner on "
        : step === 1
          ? "Pick a distant second reference on "
          : "Pick a third point off the reference line on ";
    el("alignPrompt").textContent = active.every(Boolean)
      ? "Pick again to refine point " + (step + 1) + ", or select another pair above."
      : next + which + ".";
    steps.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === step));
      b.classList.toggle("complete", points[i].every(Boolean));
    });
    btn("alignUndo").disabled = !history.length;
    let map = fit?.transform;
    if (!map && !message && points[0].every(Boolean) && points[1].every(Boolean)) {
      map = solve(points[0] as Pair, points[1] as Pair);
    }
    el("alignScale").textContent = map ? (scaleOf(map) * 100).toFixed(3) + "%" : "—";
    el("alignAngle").textContent = map ? angleOf(map).toFixed(3) + "°" : "—";
    el("alignError").textContent = fit ? fit.error.toFixed(3) + " pt" : "—";
    el("alignResult").textContent =
      message || "Use stable grid intersections. Point 3 checks the fit independently.";
    el("alignResult").dataset.state = valid ? "pass" : message ? "fail" : "pending";
    btn("alignApply").disabled = !valid;
    const predicted = fit && !valid ? apply(fit.transform, fit.points[2][1]) : undefined;
    for (const pane of panes) pane.update(points, step, predicted);
  }
  steps.forEach((button, i) => {
    button.onclick = () => select(i);
  });
  tolerance.oninput = update;
  btn("alignUndo").onclick = () => {
    const prior = history.pop();
    if (prior) {
      points = prior.points;
      select(prior.step);
    }
  };
  btn("alignRestart").onclick = () => {
    remember();
    points = empty();
    select(0);
  };
  btn("alignCancel").onclick = () => dialog.close();
  const auto = btn("autoAlign");
  const lock = (active: boolean) => {
    for (const element of dialog.querySelectorAll<HTMLElement>(
      "#panes,.steps,.alignmentReadout,.alignActions",
    ))
      element.inert = active;
    auto.textContent = active ? "Matching…" : "Auto align";
  };
  auto.onclick = async () => {
    lock(true);
    el("alignPrompt").textContent = "Looking for matching drawing features…";
    try {
      const candidate = await suggest(original, incoming, stop.signal);
      if (stop.signal.aborted || !dialog.open) return;
      if (!candidate) throw Error();
      remember();
      points = candidate;
      select(2);
      for (const pane of panes) pane.fit(false);
      el("alignPrompt").textContent = "Suggested points · Verify all three landmarks before applying.";
    } catch {
      if (!stop.signal.aborted && dialog.open)
        el("alignPrompt").textContent = "No reliable match. Choose the three points manually.";
    } finally {
      if (!stop.signal.aborted) lock(false);
    }
  };
  btn("alignRemove").onclick = () => {
    dialog.close();
    commit(undefined);
  };
  btn("alignApply").onclick = () => {
    const result = assess(points, pages, tolerance.valueAsNumber);
    if (!result.valid || !result.fit) return;
    dialog.close();
    commit(result.fit);
  };
  dialog.onclose = () => {
    stop.abort();
    lock(false);
    for (const pane of panes) pane.dispose();
    for (const b of dialog.querySelectorAll("button")) b.onclick = null;
    tolerance.oninput = null;
    dialog.onclose = null;
  };
  dialog.showModal();
  update();
}
