import { el, btn } from "./viewer.js";
import type { Book } from "./session.js";
import { TakeEditor, takeColor } from "./takeoff-editor.js";
import { calibration } from "./takeoff-geometry.js";
import { summarize, takeoffCSV, takeoffWorkbook } from "./takeoff-cost.js";
import { askCost, askScale, confirmScale, amount, reason, type Choice } from "./takeoff-forms.js";
import { pageRows, money, numberText, validateTakeoff } from "./takeoff-model.js";
import {
  emptyTakePage,
  kinds,
  type Mode,
  type Point,
  type TakePage,
  type TakeState,
  type Item,
  type Unit,
  type Row,
  type Scale,
} from "./takeoff-types.js";

const modal = el("takeDialog") as HTMLDialogElement;
const select = (id: string) => el("t" + id) as HTMLSelectElement;
const check = (id: string) => el("t" + id) as HTMLInputElement;
const mobile = () => matchMedia("(max-width:760px)").matches;
const uid = () => crypto.randomUUID();
const tools: Partial<Record<Mode, [string, string, string]>> = {
  select: ["Select", "Select an item on the sheet or in the legend.", "M5 2l14 11-7 1-3 7z"],
  pan: [
    "Pan",
    "Drag to move. Scroll to zoom.",
    "M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4",
  ],
  length: ["Length", "Pick both ends of the dimension.", "M4 16L18 2M2 13l6 6M14 1l7 7"],
  polyline: [
    "Polyline",
    "Pick the route vertices. Finish with Enter or double-click.",
    "M2 19L8 5L15 16L22 3",
  ],
  area: [
    "Area",
    "Trace the boundary. Finish to close the polygon.",
    "M3 20V8l12-5 6 17zM4 13l7-7M4 19L17 6M10 20l8-8M16 20l4-4",
  ],
  perimeter: [
    "Perimeter",
    "Pick boundary corners. Finish to include the closing edge.",
    "M3 20V8l12-5 6 17z",
  ],
  volume: [
    "Volume",
    "Trace a footprint, then enter depth or thickness.",
    "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12V22",
  ],
  angle: [
    "Angle",
    "Pick one end, the vertex, then the other end.",
    "M18 3L3 20h19M13 20a10 10 0 0 0-3-7",
  ],
  radius: [
    "Radius",
    "Pick the center and a point on the circumference.",
    "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 12l6-6",
  ],
  diameter: [
    "Diameter",
    "Pick opposite points on the circumference.",
    "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M3 21L21 3",
  ],
  slope: [
    "Slope",
    "Pick both ends of the horizontal run, then enter vertical rise.",
    "M2 19L21 5v14zM16 19v-5h5",
  ],
  count: [
    "Count",
    "Pick each location once to add a count. Edit Properties to group by name.",
    "M8 3L5 21M17 3l-3 18M3 8h18M2 16h18",
  ],
  viewport: [
    "Viewport",
    "Pick two opposite corners of the detail. Leave clear space around each viewport.",
    "",
  ],
  calibrate: ["Calibrate", "Pick both ends of the known dimension in the chosen scale region.", ""],
  deduct: ["Cutout", "Trace a deduction strictly inside the selected boundary. Finish to close.", ""],
};
const historyBySheet = new WeakMap<object, { undo: TakePage[]; redo: TakePage[] }>();
const label = (r: Row) => amount(r.measure.value, r.measure.unit);
const total = (rows: Row[]) => money(rows.reduce((s, r) => s + Math.round(r.cost * 100), 0) / 100);
// Restore clean controls on close. The previous session must not hold a
// document alive through form handlers, download selectors or private labels.
const dialogs = [modal, el("scaleDialog"), el("costDialog"), el("tConfirm")];
const pristine = dialogs.map((d) => d.cloneNode(true));
let disposePrevious: (() => void) | undefined;
export function openTakeoff(book: Book, initial: number, changed: () => void) {
  disposePrevious?.();
  const controller = new AbortController(),
    { signal } = controller;
  const state: TakeState = {
    mode: "select",
    page: emptyTakePage(),
    selected: "",
    labels: {},
    snap: false,
    showLabels: true,
  };
  let editor: TakeEditor,
    sheet = book.pages[initial],
    history: { undo: TakePage[]; redo: TakePage[] },
    rows: Row[] = [],
    draft = 0;
  let choice: Choice | undefined,
    target = "";
  const on = (id: string, fn: () => void, type = "click") =>
    el("t" + id).addEventListener(type, fn, { signal });
  const status = (text: string, error = false) => {
    el("tMessage").textContent = text;
    el("tMessage").classList.toggle("tError", error);
  };
  const fail = (e: unknown) => status(reason(e), true);
  const guarded = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      fail(e);
    }
  };
  const drawer = (show: boolean) => {
    el("tInspector").hidden = !show;
    btn("tPanel").setAttribute("aria-expanded", String(show));
  };
  const zone = () => state.page.zones.find((z) => z.id === target);
  const selected = () => rows.find((r) => r.item.id === state.selected);
  const unit = () => select("Unit").value as Unit;
  const reference = (s: Book["pages"][number]) => ({
    page: s.page,
    label: { id: (!book.original && book.tab.decisions.get(s.page - 1)?.id) || s.label.id },
  });
  const selectedRows = () =>
    select("Scope").value === "page"
      ? rows
      : book.pages.flatMap((s) => (s.takeoff ? pageRows(book.name, reference(s), s.takeoff) : []));
  function summary() {
    const list = el("tGroups");
    list.replaceChildren();
    btn("tCSV").disabled = btn("tExcel").disabled = true;
    el("tCost").textContent = "—";
    guarded(() => {
      const all = selectedRows(),
        groups = summarize(all);
      for (const group of groups) {
        const line = document.createElement("div"),
          name = document.createElement("span"),
          cost = document.createElement("b");
        name.textContent = group.name + " · " + amount(group.quantity, group.unit);
        cost.textContent = money(group.cost);
        line.append(name, cost);
        list.append(line);
      }
      if (!all.length) list.textContent = "No items in this scope.";
      el("tCost").textContent = total(all);
      btn("tCSV").disabled = btn("tExcel").disabled = !all.length;
    });
  }
  function details() {
    const r = selected();
    for (const b of el("tList").querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.dataset.row === state.selected));
    el("tActions").hidden = !r;
    el("tDetail").textContent = r
      ? [
          r.item.name + " · " + label(r),
          r.measure.detail,
          r.warning,
          r.measure.scale,
          (r.item.formula ? r.item.formula + " → " : "") +
            amount(r.quantity, r.unit) +
            " × $" +
            r.item.price +
            " = " +
            money(r.cost),
        ]
          .filter(Boolean)
          .join("\n")
      : "";
    btn("tDeduct").hidden = !r || !["area", "volume"].includes(r.item.kind);
  }
  function scaleInfo() {
    const z = zone(),
      s = z ? z.scale : state.page.scale;
    el("tRatio").dataset.alert = String(!state.page.scale);
    el("tRatio").textContent =
      (s
        ? s.name + "  ·  1 : " + numberText(s.ratio)
        : "Uncalibrated · Set a page scale or draw a viewport.") +
      (z && !state.page.scale ? "\nOutside viewports is uncalibrated." : "");
    btn("tRemove").hidden = !z;
  }
  function draw() {
    rows = pageRows(book.name, reference(sheet), state.page);
    state.labels = {};
    const list = el("tList");
    list.replaceChildren();
    for (const [i, r] of rows.entries()) {
      const b = document.createElement("button"),
        swatch = document.createElement("i"),
        name = document.createElement("span"),
        val = document.createElement("b");
      const n = (i + 1).toString();
      state.labels[r.item.id] = n + " · " + label(r);
      b.dataset.row = r.item.id;
      swatch.style.backgroundColor = takeColor(r.item);
      name.textContent = n + "  " + r.item.name;
      val.textContent = (r.warning ? "⚠ " : "") + label(r);
      b.append(swatch, name, val);
      b.onclick = () => pick(r.item.id);
      list.append(b);
    }
    if (!rows.length) list.textContent = "Choose a tool above to start.";
    if (!zone()) target = "";
    select("Target").replaceChildren(
      new Option("Page", ""),
      ...state.page.zones.map((z) => new Option(z.name, z.id)),
    );
    select("Target").value = target;
    scaleInfo();
    details();
    summary();
    btn("tUndo").disabled = !history.undo.length;
    btn("tRedo").disabled = !history.redo.length;
    editor.refresh();
  }
  function setDraft(n: number) {
    draft = n;
    btn("tBack").disabled = !n;
    btn("tCancel").disabled = !n && state.mode === "select";
    btn("tFinish").disabled = !(state.mode === "polyline"
      ? n >= 2
      : ["area", "volume", "perimeter", "deduct"].includes(state.mode) && n >= 3);
  }
  function mode(m: Mode) {
    editor.cancel();
    state.mode = m;
    if (m !== "calibrate") {
      choice = undefined;
      state.pending = undefined;
    }
    for (const b of el("tTools").querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(m === b.dataset.measure));
    if (m !== "select" && mobile()) drawer(false);
    setDraft(0);
    status(tools[m]![1]);
    editor.refresh();
  }
  function pick(id: string) {
    state.selected = id;
    mode("select");
    details();
    if (id) drawer(true);
  }
  function update(next: TakePage, id: string, action?: "undo" | "redo") {
    validateTakeoff(next, sheet);
    if (action) history[action].pop();
    else history.redo = [];
    const stack = action === "undo" ? history.redo : history.undo;
    stack.push(state.page);
    if (stack.length > 60) stack.shift();
    state.page = next;
    sheet.takeoff = next.scale || next.zones.length || next.items.length ? next : undefined;
    state.selected = id;
    changed();
    draw();
  }
  function travel(action: "undo" | "redo") {
    mode("select");
    const next = history[action].at(-1);
    if (next) update(next, "", action);
    el("takeCanvas").focus({ preventScroll: true });
  }
  function replace(item: Item) {
    update({ ...state.page, items: state.page.items.map((i) => (i.id === item.id ? item : i)) }, item.id);
  }
  function append(item: Item) {
    update({ ...state.page, items: [...state.page.items, item] }, item.id);
    el("tList").scrollTop = el("tList").scrollHeight;
    status(item.name + " · " + label(selected()!) + " added. " + tools[state.mode]![1]);
  }
  function rescale(next: TakePage, id: string) {
    mode("select");
    validateTakeoff(next, sheet);
    const after = pageRows(book.name, reference(sheet), next);
    const changedRows = after.flatMap((r, i) => {
      const old = rows[i];
      if (old.measure.scale === r.measure.scale && old.measure.value === r.measure.value) return [];
      return [
        i +
          1 +
          ". " +
          r.item.name +
          " · " +
          label(old) +
          " (" +
          amount(old.quantity, old.unit) +
          ")" +
          " → " +
          label(r) +
          " (" +
          amount(r.quantity, r.unit) +
          ")" +
          " · " +
          money(old.cost) +
          " → " +
          money(r.cost) +
          (r.warning ? " · " + r.warning : ""),
      ];
    });
    const apply = () => {
      target = id;
      update(next, "");
      status("Scale updated. Check a second known dimension before using quantities.");
      drawer(true);
    };
    if (changedRows.length)
      confirmScale(
        "Recalculate " +
          changedRows.length +
          " existing item(s)? Page total " +
          total(rows) +
          " → " +
          total(after) +
          ". Check each changed dimension.\n\n" +
          changedRows.join("\n"),
        apply,
      );
    else apply();
  }
  function applyScale(scale: Scale, c: Choice) {
    const pending = state.pending;
    if (pending)
      rescale(
        { ...state.page, zones: [...state.page.zones, { ...pending, name: c.name, scale }] },
        pending.id,
      );
    else if (zone())
      rescale(
        {
          ...state.page,
          zones: state.page.zones.map((z) => (z.id === target ? { ...z, name: c.name, scale } : z)),
        },
        target,
      );
    else rescale({ ...state.page, scale }, "");
  }
  function setup() {
    askScale(
      state.pending?.name ?? zone()?.name,
      unit(),
      (c) =>
        guarded(() => {
          if (c.scale) {
            applyScale(c.scale, c);
            return;
          }
          choice = c;
          if (state.pending) state.pending.name = c.name;
          mode("calibrate");
        }),
      () => mode("select"),
    );
  }
  function add(points: Point[]) {
    guarded(() => {
      const m = state.mode;
      if (m === "calibrate" && choice?.known) {
        const [a, b] = points;
        const scale = {
          name: choice.referenceLabel!,
          reference: [a, b] as [Point, Point],
          knownMetres: choice.known,
          ratio: calibration(a, b, choice.known),
        };
        applyScale(scale, choice);
        return;
      }
      if (m === "viewport") {
        mode("select");
        state.pending = {
          id: uid(),
          a: points[0],
          b: points[1],
          name: "Detail " + (state.page.zones.length + 1),
        };
        editor.refresh();
        setup();
        return;
      }
      if (m === "deduct") {
        const r = selected();
        if (!r) throw Error("Select an area or volume first.");
        replace({ ...r.item, holes: [...r.item.holes, points] });
        mode("select");
        status("Cutout deducted. " + label(selected()!) + " remains.");
        return;
      }
      if (m === "pan" || m === "select" || m === "calibrate") return;
      const prev = selected()?.item;
      const item: Item = {
        kind: m,
        id: uid(),
        name: tools[m]![0],
        unit: unit(),
        points,
        holes: [],
        depth: 0,
        price: 0,
        formula: "",
        material: "",
      };
      if (m === "count" && prev?.kind === "count") {
        item.name = prev.name;
        item.price = prev.price;
        item.formula = prev.formula;
        item.material = prev.material;
      }
      if (m === "volume" || m === "slope") askCost(state.page, item, true, append);
      else append(item);
    });
  }
  function start(i: number) {
    editor?.destroy();
    sheet = book.pages[i];
    select("Sheet").value = String(i);
    history = historyBySheet.get(sheet) ?? { undo: [], redo: [] };
    historyBySheet.set(sheet, history);
    state.page = sheet.takeoff ?? emptyTakePage();
    state.pending = undefined;
    state.selected = "";
    state.mode = "select";
    target = "";
    editor = new TakeEditor(el("takeCanvas"), sheet, () => state, {
      select: pick,
      add,
      status,
      draft: setDraft,
      view: (p, a) => {
        el("tView").textContent = p + "%" + (a ? " · " + a + "°" : "");
      },
    });
    mode("select");
    draw();
    if (!state.page.scale) status("Page uncalibrated. Set scale in Estimate before measuring distances.");
  }
  function download(xml: boolean) {
    guarded(() => {
      const list = selectedRows();
      summarize(list);
      const blob = xml
        ? takeoffWorkbook(list)
        : new Blob([takeoffCSV(list)], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download =
        "plan-review-takeoff-" +
        (select("Scope").value === "file" ? "document" : "p" + sheet.page) +
        (xml ? ".xml" : ".csv");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      status("Prepared " + list.length + " item(s) from " + book.name + ".");
    });
  }
  const toolBar = el("tTools");
  toolBar.replaceChildren();
  for (const m of ["select", "pan", ...kinds] as Mode[]) {
    const b = document.createElement("button"),
      [name, hint, d] = tools[m]!;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.65");
    svg.append(path);
    b.append(svg, name);
    b.dataset.measure = m;
    b.title = hint;
    b.onclick = () => mode(m);
    toolBar.append(b);
  }
  select("Sheet").replaceChildren(
    ...book.pages.map(
      (s, i) =>
        new Option(
          "p. " +
            s.page +
            " · " +
            (reference(s).label.id || s.title || "Check label") +
            " · " +
            book.name,
          String(i),
        ),
    ),
  );
  select("Scope").value = "page";
  check("Snap").checked = false;
  check("Labels").checked = true;
  on("Sheet", () => start(Number(select("Sheet").value)), "change");
  on(
    "Target",
    () => {
      mode("select");
      target = select("Target").value;
      scaleInfo();
    },
    "change",
  );
  on("Scope", summary, "change");
  on(
    "Unit",
    () => status("New measurements use " + unit() + ". Edit existing units in Properties."),
    "change",
  );
  on(
    "Snap",
    () => {
      state.snap = check("Snap").checked;
      editor.refresh();
      status(state.snap ? "Check snaps against the drawing." : "Snapping off.");
    },
    "change",
  );
  on(
    "Labels",
    () => {
      state.showLabels = check("Labels").checked;
      editor.refresh();
    },
    "change",
  );
  on("CSV", () => download(false));
  on("Excel", () => download(true));
  on("Scale", () => {
    mode("select");
    setup();
  });
  on("Zone", () => mode("viewport"));
  on("Remove", () =>
    guarded(() => rescale({ ...state.page, zones: state.page.zones.filter((z) => z.id !== target) }, "")),
  );
  on("Edit", () => {
    const r = selected();
    if (r) {
      mode("select");
      askCost(state.page, r.item, false, replace);
    }
  });
  on("Deduct", () => mode("deduct"));
  on("Delete", () => {
    mode("select");
    update({ ...state.page, items: state.page.items.filter((i) => i.id !== state.selected) }, "");
    el("takeCanvas").focus({ preventScroll: true });
  });
  on("Undo", () => travel("undo"));
  on("Redo", () => travel("redo"));
  on("Fit", () => editor.fit());
  on("Turn", () => editor.rotate());
  on("In", () => editor.zoom(1.35));
  on("Out", () => editor.zoom(1 / 1.35));
  on("Cancel", () => mode("select"));
  on("Back", () => editor.back());
  on("Finish", () => editor.finish());
  on("Panel", () => drawer(el("tInspector").hidden));
  on("Done", () => modal.close());
  document.addEventListener(
    "keydown",
    (e) => {
      if (!modal.open || document.querySelector("dialog[open]:not(#takeDialog)")) return;
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && (key === "z" || key === "y")) travel(key === "y" || e.shiftKey ? "redo" : "undo");
      else if (key === "enter" && draft && !(e.target instanceof HTMLButtonElement)) editor.finish();
      else if (key === "backspace" && draft) editor.back();
      else if (key === "delete" && selected()) btn("tDelete").click();
      else return;
      e.preventDefault();
    },
    { signal },
  );
  modal.addEventListener(
    "cancel",
    (e) => {
      if (draft || state.mode !== "select") {
        e.preventDefault();
        mode("select");
      }
    },
    { signal },
  );
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    editor.destroy();
    dialogs.forEach((d, i) => {
      d.oncancel = null;
      const clean = pristine[i].cloneNode(true);
      d.replaceChildren(...clean.childNodes);
    });
    disposePrevious = undefined;
  }
  disposePrevious = dispose;
  // A close event is queued. It may arrive after the viewer reopened.
  modal.addEventListener(
    "close",
    () => {
      if (!modal.open) dispose();
    },
    { signal },
  );
  drawer(!mobile());
  modal.showModal();
  start(initial);
}
