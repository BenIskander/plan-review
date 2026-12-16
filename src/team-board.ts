import { icon } from "./icons.js";
import type { EditorState } from "./mark-contract.js";
import { MarkEditor } from "./mark-editor.js";
import { defaultStyle, newPage, type Mark, type Point } from "./mark-types.js";
import type { Sheet } from "./pdf.js";
import type { Item, Shape, Tool } from "./team-types.js";

type Events = {
  select: (id: number) => void;
  draw: (shape: Shape) => void;
  page: (n: number) => void;
};
type Paper = Pick<Sheet, "width" | "height">;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
const weight = ({ width, height }: Paper) => Math.min(12, Math.max(2, Math.max(width, height) / 500));
const draftColor = "#125bc4";

const vertices = (shape: Shape, sheet: Paper) =>
  [shape.a, shape.b].map((p) => ({ x: p.x * sheet.width, y: p.y * sheet.height }));

function appearance(shape: Shape, sheet: Paper, id: string, color: string): Mark {
  return {
    id,
    kind: shape.tool,
    points: vertices(shape, sheet),
    style: { ...defaultStyle(), color, weight: weight(sheet) },
    text: "",
    layer: "review",
    locked: true,
    created: 0,
    updated: 0,
    angle: 0,
  };
}
const colorOf = (item: Item) => (item.resolved ? "#00715e" : "#c11f35");

// Only explicit copies get a new editable identity. Room IDs and replies stay separate.
export function localMark(item: Item, sheet: Paper): Mark {
  const now = Date.now();
  return {
    ...appearance(item, sheet, crypto.randomUUID(), colorOf(item)),
    text: item.text,
    locked: false,
    created: now,
    updated: now,
  };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
function button(name: string, label: string, action: () => void) {
  const b = element("button", "icon");
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  b.append(icon(name));
  b.onclick = action;
  return b;
}

export function createBoard(host: HTMLElement, sheets: Sheet[], page: number, events: Events) {
  if (!sheets[page - 1]) throw Error("Missing review page.");
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const root = element("div", "teamViewport"),
    bar = element("div", "teamBoardBar"),
    picker = element("select", "teamPicker"),
    desk = element("div", "teamDesk"),
    surface = element("div", "teamSurface"),
    frame = element("div", "teamFrame"),
    cursor = element("div", "teamCursor"),
    guide = element("div", "teamGuide"),
    status = element("div", "teamHint");
  const prev = button("prev", "Previous review page", () => go(page - 1)),
    next = button("next", "Next review page", () => go(page + 1)),
    minus = button("minus", "Zoom review out", () => editor.zoom(0.8)),
    plus = button("plus", "Zoom review in", () => editor.zoom(1.25)),
    fit = button("fit", "Fit review page", () => {
      if (surface.dataset.ready === "failed") {
        editor.dispose();
        display();
      } else editor.fit();
    });
  fit.className = "teamZoom";
  picker.setAttribute("aria-label", "Review page");
  picker.replaceChildren(
    ...sheets.map(
      ({ label }, i) =>
        new Option(
          [`P. ${i + 1} / ${sheets.length}`, label.id, label.rev && "Rev " + label.rev]
            .filter(Boolean)
            .join(" · "),
          String(i + 1),
        ),
    ),
  );
  picker.onchange = () => go(Number(picker.value));
  surface.tabIndex = 0;
  surface.setAttribute("role", "region");
  surface.setAttribute("aria-label", "Review drawing");
  status.setAttribute("role", "status");
  for (const el of [frame, cursor, guide]) {
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
  }
  bar.append(prev, picker, next, minus, fit, plus);
  desk.append(surface, frame, guide, cursor);
  root.append(bar, desk, status);
  host.replaceChildren(root);

  const state: EditorState = {
    page: newPage(),
    selected: [],
    tool: "pan",
    snap: false,
    ortho: false,
    style: defaultStyle(),
    text: "",
    layer: "review",
  };
  let sheet = sheets[page - 1],
    editor: MarkEditor;
  let items: Item[] = [],
    selected: number | null = null,
    tool: Tool | null = null,
    draft: Shape | null = null;
  let keyPoint: Point | undefined, first: Point | undefined;
  let press: { id: number; pointer: number; x: number; y: number } | undefined;
  let signature = "";
  const active = () => items.find((m) => m.id === selected && m.page === page);
  const message = (s: string) => {
    if (status.textContent !== s) status.textContent = s;
  };
  function hint() {
    const help = tool
      ? "Drag to draw or use arrows and Enter for each point. Shift moves faster."
      : "Tap a markup · Drag to pan · Scroll or pinch to zoom";
    surface.setAttribute("aria-description", help);
    if (surface.dataset.ready !== "failed") message(help);
  }
  function normalized({ x, y }: Point): Point {
    return { x: clamp(x / sheet.width, 1), y: clamp(y / sheet.height, 1) };
  }
  function finish(a: Point, b: Point) {
    if (!tool) return;
    const start = normalized(a),
      end = normalized(b);
    if (
      tool === "arrow" ? start.x === end.x && start.y === end.y : start.x === end.x || start.y === end.y
    ) {
      message(tool === "arrow" ? "Choose a different endpoint." : "Choose opposite corners.");
      return;
    }
    const shape = { page, tool, a: start, b: end };
    clearKeyboard();
    events.draw(shape);
  }
  // Project indicators separately so labels and crosshairs stay readable at every zoom.
  function indicators() {
    const current = active();
    frame.hidden = !current || surface.dataset.ready === "failed";
    if (current) {
      const [a, b] = vertices(current, sheet).map((p) => editor.project(p));
      Object.assign(frame.style, {
        left: Math.min(a.x, b.x) - 5 + "px",
        top: Math.min(a.y, b.y) - 5 + "px",
        width: Math.abs(a.x - b.x) + 10 + "px",
        height: Math.abs(a.y - b.y) + 10 + "px",
      });
      frame.dataset.caption = "#" + current.id + (current.resolved ? " ✓" : "");
    }
    cursor.hidden = !keyPoint;
    guide.hidden = !keyPoint || !first;
    if (keyPoint) {
      const p = editor.project(keyPoint);
      cursor.style.left = p.x + "px";
      cursor.style.top = p.y + "px";
      if (first) {
        // Moving the keyboard cursor must not rebuild every committed SVG path.
        const a = editor.project(first),
          line = tool === "arrow";
        guide.classList.toggle("teamGuideLine", line);
        Object.assign(guide.style, {
          left: (line ? a.x : Math.min(a.x, p.x)) + "px",
          top: (line ? a.y : Math.min(a.y, p.y)) + "px",
          width: (line ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs(p.x - a.x)) + "px",
          height: (line ? 0 : Math.abs(p.y - a.y)) + "px",
          transform: line ? "rotate(" + Math.atan2(p.y - a.y, p.x - a.x) + "rad)" : "none",
        });
      }
    }
  }
  function paint() {
    const visible = items.filter((m) => m.page === page);
    const preview = !first && draft?.page === page ? draft : null;
    // Replies and activity from other sheets must not recreate the visible SVG.
    const next = JSON.stringify([tool, visible.map((m) => [m.id, m.rev]), preview]);
    if (signature !== next) {
      signature = next;
      state.page.marks = visible.map((m) =>
        appearance(m, sheet, (m.resolved ? "closed-" : "open-") + m.id, colorOf(m)),
      );
      state.tool = tool ?? "pan";
      surface.dataset.mode = state.tool;
      if (preview) state.page.marks.push(appearance(preview, sheet, "draft", draftColor));
      editor.refresh();
    }
    indicators();
  }
  function clearKeyboard() {
    keyPoint = first = undefined;
    paint();
    hint();
  }
  function update(all: Item[], id: number | null, mode: Tool | null, pending: Shape | null) {
    if (signal.aborted) return;
    const reset = mode !== tool || id !== selected || pending !== draft;
    items = all;
    selected = id;
    tool = mode;
    draft = pending;
    if (reset) {
      press = undefined;
      editor.cancel();
      clearKeyboard();
    } else paint();
  }

  function display() {
    sheet = sheets[page - 1];
    picker.value = String(page);
    picker.title = picker.selectedOptions[0].text;
    prev.disabled = page === 1;
    next.disabled = page === sheets.length;
    keyPoint = first = press = undefined;
    signature = "";
    state.style = { ...defaultStyle(), weight: weight(sheet), color: draftColor };
    state.page = newPage();
    hint();
    // A fresh editor state never sees the private marks saved on the Sheet.
    editor = new MarkEditor(surface, sheet, () => state, {
      select: () => {},
      replace: () => {},
      add: ([m]) => finish(m.points[0], m.points[1]),
      status: (s) => {
        if (surface.dataset.ready === "true") message(s);
        else {
          surface.dataset.ready = "failed";
          frame.hidden = true;
          message("Unable to draw this sheet. Use Fit to retry or select another page.");
        }
      },
      view: (percent) => {
        fit.textContent = percent + "%";
        fit.title = "Fit review page · " + percent + "%";
        fit.setAttribute("aria-label", fit.title);
        minus.disabled = percent <= 100;
        plus.disabled = percent >= 4800;
        if (editor) indicators();
      },
    });
    paint();
  }
  function go(n: number) {
    if (signal.aborted || !Number.isInteger(n) || !sheets[n - 1] || n === page) return;
    editor.dispose();
    page = n;
    display();
    events.page(page);
  }

  // Keep the editor in pan mode for browsing. A tap may select a room item,
  // but moving a finger or adding a second contact must never edit the item.
  surface.addEventListener(
    "pointerdown",
    (e) => {
      press = undefined;
      if (keyPoint) clearKeyboard();
      if (tool || e.button !== 0 || !e.isPrimary || surface.dataset.ready !== "true") return;
      const id = (e.target as Element)
        .closest<SVGGElement>("[data-id]")
        ?.dataset.id?.match(/^(?:open|closed)-(\d+)$/);
      if (id) press = { id: Number(id[1]), pointer: e.pointerId, x: e.clientX, y: e.clientY };
    },
    { signal, capture: true },
  );
  surface.addEventListener(
    "pointermove",
    (e) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press = undefined;
    },
    { signal },
  );
  surface.addEventListener(
    "pointerup",
    (e) => {
      const tap = press;
      press = undefined;
      if (tap && tap.pointer === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 5)
        events.select(tap.id);
    },
    { signal },
  );
  surface.addEventListener(
    "pointercancel",
    () => {
      press = undefined;
    },
    { signal },
  );

  surface.addEventListener(
    "keydown",
    (e) => {
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey || surface.dataset.ready !== "true") return;
      if (e.key === "Escape" && keyPoint) {
        e.preventDefault();
        e.stopPropagation();
        clearKeyboard();
        return;
      }
      if (["+", "=", "-", "0"].includes(e.key)) {
        e.preventDefault();
        if (e.key === "0") editor.fit();
        else editor.zoom(e.key === "-" ? 0.8 : 1.25, keyPoint && editor.project(keyPoint));
        return;
      }
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      const enter = e.key === "Enter";
      if (!dx && !dy && !(enter && tool)) return;
      e.preventDefault();
      if (!tool) {
        editor.pan(-dx * 48, -dy * 48);
        return;
      }
      if (enter && e.repeat) return;
      const w = surface.clientWidth,
        h = surface.clientHeight;
      const at = keyPoint ? editor.project(keyPoint) : { x: w / 2, y: h / 2 };
      const step = e.shiftKey ? 12 : 1;
      const p = editor.point({ x: at.x + dx * step, y: at.y + dy * step });
      // Preserve an untouched axis exactly through camera round trips.
      keyPoint = {
        x: keyPoint && !dx ? keyPoint.x : clamp(p.x, sheet.width),
        y: keyPoint && !dy ? keyPoint.y : clamp(p.y, sheet.height),
      };
      if (enter && first) {
        finish(first, keyPoint);
        return;
      }
      if (enter) first = keyPoint;
      const pos = editor.project(keyPoint);
      const x = 10 + clamp(pos.x - 10, w - 20) - pos.x,
        y = 10 + clamp(pos.y - 10, h - 20) - pos.y;
      if (x || y) editor.pan(x, y);
      paint();
      message(
        `X ${keyPoint.x.toFixed(1)} · Y ${keyPoint.y.toFixed(1)} pt · Enter for ${first ? "end" : "start"} · Esc cancels`,
      );
    },
    { signal },
  );
  display();
  return {
    update,
    go,
    reveal(item: Item) {
      if (signal.aborted || !sheets[item.page - 1]) return;
      go(item.page);
      editor.locate(appearance(item, sheet, "target", colorOf(item)));
    },
    destroy() {
      lifetime.abort();
      editor.dispose();
      root.remove();
    },
  };
}
