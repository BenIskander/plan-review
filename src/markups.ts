import { histories, type History } from "./editor-history.js";
import { issueRegister } from "./issues.js";
import { rotatedBounds } from "./mark-render.js";
import type { Book } from "./session.js";
import { el, btn } from "./viewer.js";
import { MarkEditor } from "./mark-editor.js";
import { exportMarked } from "./mark-pdf.js";
import { defaultStyle, newPage, type PageMarks, type Mark, type Style, type Tool } from "./mark-types.js";
import type { EditorState } from "./mark-contract.js";
import {
  movable,
  validMark,
  validStyle,
  imageData,
  rotateMarks,
  shiftMarks,
  validateLibrary,
} from "./mark-model.js";
import { defaults, labels, localImage, symbols, toolButtons } from "./mark-tools.js";

const dial = el("markDialog") as HTMLDialogElement;
const field = (key: string) => el("m" + key) as HTMLInputElement;
const select = (key: string) => el("m" + key) as HTMLSelectElement;
const button = (key: string) => btn("m" + key);
const uid = () => crypto.randomUUID();
const small = () => matchMedia("(max-width:760px)").matches;
type ToolChoice = EditorState["tool"];

let disposePrior: (() => void) | undefined;
export function openMarkups(book: Book, initial: number, changed: () => void) {
  disposePrior?.();
  const lifetime = new AbortController(),
    { signal } = lifetime;
  const events = (id: string, type: string, fn: () => void) =>
    el("m" + id).addEventListener(type, fn, { signal });
  const click = (id: string, fn: () => void) => events(id, "click", fn);
  const status = (text: string) => {
    el("mMessage").textContent = text;
  };
  const picker = el("markSheet") as HTMLSelectElement,
    host = el("markHost"),
    link = el("mLink") as HTMLAnchorElement;
  const baseTools = symbols();
  let sheet = book.pages[initial],
    editor: MarkEditor,
    history: History,
    angle = 0;
  let exportJob: AbortController | undefined,
    clipboard: Mark[] = [],
    imageTurn = 0;
  const state: EditorState = {
    tool: "select",
    page: newPage(),
    selected: [],
    layer: "review",
    style: defaultStyle(),
    snap: false,
    ortho: false,
    text: "",
  };
  const visible = (m: Mark) => state.page.layers.some((l) => l.id === m.layer && l.visible);
  const picked = () => state.page.marks.filter((m) => state.selected.includes(m.id));
  const writable = (items: Mark[]) => items.length > 0 && items.every((m) => movable(state.page, m));
  const ownLayer = () => state.page.layers.find((l) => l.id === state.layer)!;
  const library = () => [...baseTools, ...book.tab.library];
  const drawer = (open: boolean) => {
    el("markInspector").hidden = !open;
    button("Props").setAttribute("aria-pressed", String(open));
  };
  const downloadClear = () => {
    if (link.hasAttribute("href")) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");
    link.hidden = true;
  };
  const notify = () => {
    downloadClear();
    exportJob?.abort();
    changed();
  };
  const updateLibrary = (id = select("Library").value) => {
    const menu = select("Library");
    menu.replaceChildren(...library().map((p) => new Option(p.name, p.id)));
    if (library().some((p) => p.id === id)) menu.value = id;
    button("Forget").disabled = !book.tab.library.some((p) => p.id === menu.value);
  };
  const narrowIssues = matchMedia("(max-width:760px)");
  narrowIssues.addEventListener(
    "change",
    (e) => {
      if (e.matches && !el("issueHost").hidden) drawer(false);
    },
    { signal },
  );
  click("Issues", () => {
    if (small() && el("issueHost").hidden) drawer(false);
  });
  const issues = issueRegister(
    book,
    {
      changed: notify,
      message: status,
      selection: () => ({ page: sheet.page, ids: state.selected }),
      locate: (page, mark) => {
        if (sheet.page !== page) start(page - 1);
        editor.cancel();
        if (small()) drawer(false);
        choose([mark.id]);
        editor.locate(mark);
        host.focus({ preventScroll: true });
        host.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
    },
    signal,
  );
  function draw() {
    const items = picked(),
      one = items[0],
      layer = ownLayer(),
      s = state.style;
    const enabled = writable(items);
    const subject = one?.kind ?? state.tool;
    for (const b of el("markTools").querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(!state.template && b.dataset.tool === state.tool));
    el("mHeading").textContent = state.template
      ? "Placing library item"
      : items.length > 1
        ? items.length + " selected"
        : labels[subject][0];
    el("mTextLabel").hidden =
      items.length > 1 || (!Object.hasOwn(defaults, subject) && subject !== "dimension");
    field("Text").value = state.text;
    field("Text").placeholder = subject === "dimension" ? "Blank shows paper points" : "Enter text";
    el("mPic").hidden = subject !== "image";
    el("mImgInfo").textContent = state.image ? "Image ready" : "PNG or JPEG";
    field("Color").value = s.color;
    field("Clear").checked = s.fill === "none";
    field("Fill").value = s.fill === "none" ? "#fff6b8" : s.fill;
    field("Weight").value = String(s.weight);
    field("Size").value = String(s.fontSize);
    select("Font").value = s.font;
    field("Opacity").value = String(Math.round(s.opacity * 100));
    el("mOpacityLabel").textContent = field("Opacity").value + "%";
    const fixed = !!state.template || (!!one && !enabled);
    for (const k of ["Color", "Clear", "Fill", "Size", "Weight", "Text", "Font", "Opacity", "Browse"])
      field(k).disabled = fixed;
    button("Finish").hidden = state.tool !== "polyline" && state.tool !== "polygon";
    button("Undo").disabled = !history.past.length;
    button("Redo").disabled = !history.future.length;
    for (const k of ["Delete", "Rotate"]) button(k).disabled = !enabled;
    for (const k of ["Copy", "Store", "Duplicate"]) button(k).disabled = !one;
    button("Paste").disabled = !clipboard.length || !layer.visible || layer.locked;
    button("All").disabled = !state.page.marks.some(visible);
    button("Lock").disabled =
      !one || items.some((m) => state.page.layers.find((l) => l.id === m.layer)?.locked);
    button("Lock").textContent = items.every((m) => m.locked) && one ? "Unlock" : "Lock";
    const mixed = items.some((m) => m.layer !== one.layer);
    button("Group").disabled = !enabled || mixed || (items.length < 2 && !one?.group);
    button("Group").title = mixed
      ? "Move the selection to one layer before grouping."
      : "Group or ungroup selection (Ctrl+G)";
    button("Group").textContent =
      one?.group && items.every((m) => m.group === one.group) ? "Ungroup" : "Group";
    const list = select("List");
    list.replaceChildren(
      new Option(items.length > 1 ? items.length + " selected" : "Select a markup", ""),
      ...state.page.marks
        .filter(visible)
        .map(
          (m, i) =>
            new Option(
              i +
                1 +
                " · " +
                labels[m.kind][0] +
                (m.locked ? " · locked" : "") +
                (m.text ? " · " + m.text.slice(0, 30) : ""),
              m.id,
            ),
        ),
    );
    list.value = items.length === 1 ? one.id : "";
    const layers = select("Layer");
    layers.replaceChildren(
      ...state.page.layers.map(
        (l) => new Option(l.name + (l.visible ? "" : " · hidden") + (l.locked ? " · locked" : ""), l.id),
      ),
    );
    layers.value = layer.id;
    button("Show").textContent = layer.visible ? "Hide" : "Show";
    button("Freeze").textContent = layer.locked ? "Unlock layer" : "Lock layer";
    button("Move").disabled =
      !enabled || !layer.visible || layer.locked || items.every((m) => m.layer === layer.id);
    button("AddLayer").disabled = state.page.layers.length >= 64;
    editor.refresh();
    issues.refresh();
  }
  function choose(ids: string[]) {
    const groups = new Set(
      state.page.marks.filter((m) => ids.includes(m.id) && m.group).map((m) => m.group),
    );
    const items = state.page.marks.filter(
      (m) => visible(m) && (ids.includes(m.id) || groups.has(m.group)),
    );
    state.selected = items.map((m) => m.id);
    if (items.length) {
      state.tool = "select";
      state.template = undefined;
      state.style = { ...items[0].style };
      state.text = items[0].text;
      state.image = items[0].image;
      state.layer = items[0].layer;
    }
    draw();
  }
  function commit(page: PageMarks, ids = state.selected, track = true) {
    if (page.marks.length > 5000) {
      status("Page limit reached. Export before continuing.");
      return;
    }
    if (track) {
      history.past.push(state.page);
      if (history.past.length > 80) history.past.shift();
      history.future = [];
    }
    state.page = page;
    if (!page.layers.some((l) => l.id === state.layer)) state.layer = page.layers[0].id;
    sheet.marks = page;
    issues.drawingChanged();
    choose(ids);
    notify();
    status("Edits in workspace · Save a project to keep changes. Exports include visible layers only.");
  }
  function travel(back: boolean) {
    const [source, dest] = back ? [history.past, history.future] : [history.future, history.past];
    const next = source.pop();
    if (!next) return;
    dest.push(state.page);
    editor.cancel();
    state.tool = "select";
    state.template = undefined;
    commit(next, [], false);
  }
  function merge(items: Mark[], locked = false, track = true) {
    if (!items.length) return;
    const ids = new Set(items.map((m) => m.id));
    const prior = state.page.marks.filter((m) => ids.has(m.id));
    if (!locked && !writable(prior)) return;
    try {
      const updates = new Map(items.map((m) => [m.id, validMark({ ...m, updated: Date.now() })]));
      commit(
        { ...state.page, marks: state.page.marks.map((m) => updates.get(m.id) ?? m) },
        state.selected,
        track,
      );
    } catch {
      status("Could not apply the edit. Check the values.");
    }
  }
  function add(items: Mark[]) {
    const layer = ownLayer();
    if (!items.length || !layer.visible || layer.locked) {
      status("Choose a visible unlocked layer.");
      return;
    }
    const group = items.length > 1 ? uid() : undefined,
      now = Date.now();
    try {
      const marks = items.map((m) =>
        validMark({ ...m, id: uid(), group, locked: false, layer: layer.id, created: now, updated: now }),
      );
      state.template = undefined;
      state.tool = "select";
      commit(
        { ...state.page, marks: [...state.page.marks, ...marks] },
        marks.map((m) => m.id),
      );
    } catch {
      status("Unable to place this markup. Check its size and content.");
    }
  }
  function tool(t: ToolChoice) {
    editor.cancel();
    imageTurn++;
    state.tool = t;
    state.selected = [];
    state.template = undefined;
    state.image = undefined;
    state.text = defaults[t as Tool] ?? "";
    state.style = defaultStyle();
    if (t === "highlight") Object.assign(state.style, { color: "#ffe100", opacity: 0.35, weight: 28 });
    if (t === "note") Object.assign(state.style, { fill: "#ffed99", color: "#574316" });
    if (t === "text" || t === "callout") state.style.fill = "#ffffff";
    if (t === "dimension") state.style.color = "#174ba3";
    if (small()) drawer(Object.hasOwn(defaults, t) || t === "image");
    status(
      small() && Object.hasOwn(defaults, t)
        ? "Enter text, then close Properties to draw."
        : t === "dimension"
          ? "Paper points only · No drawing scale. A typed label replaces the paper value."
          : t === "select"
            ? "Drag to select · Shift adds · Drag a corner to resize"
            : t === "pan"
              ? "Drag to pan. Wheel to zoom."
              : t === "polyline" || t === "polygon"
                ? "Click vertices. Double-click or Enter to finish."
                : t === "image"
                  ? "Choose a local PNG or JPEG, then drag to place."
                  : "Drag on the drawing · Shift constrains direction.",
    );
    draw();
  }
  function start(i: number) {
    imageTurn++;
    editor?.dispose();
    sheet = book.pages[i];
    picker.selectedIndex = i;
    state.page = sheet.marks ?? newPage();
    state.layer = state.page.layers.find((l) => l.visible && !l.locked)?.id ?? state.page.layers[0].id;
    state.selected = [];
    state.tool = "select";
    state.template = undefined;
    history = histories.get(sheet) ?? { past: [], future: [] };
    histories.set(sheet, history);
    editor = new MarkEditor(host, sheet, () => state, {
      select: choose,
      add,
      replace: (items) => merge(items),
      status,
      view: (z, a) => {
        angle = a;
        const fit = button("Fit");
        fit.textContent = z + "%" + (a ? " · " + a + "°" : "");
        fit.setAttribute("aria-label", fit.title + " · " + fit.textContent);
      },
    });
    tool("select");
  }
  function style(change: Partial<Style>) {
    try {
      state.style = validStyle({ ...state.style, ...change });
    } catch {
      status("Choose a value in range.");
      draw();
      return;
    }
    const items = picked();
    if (items.length) merge(items.map((m) => ({ ...m, style: { ...m.style, ...change } })));
    else draw();
  }
  // Save each edit through project recovery, while one continuous typing
  // session remains a single Undo step. Never wait for blur to protect text.
  let typing: string | undefined;
  events("Text", "input", () => {
    state.text = field("Text").value;
    const items = picked();
    if (items.length !== 1) return;
    const m = items[0];
    if (!state.text.trim() && m.kind !== "dimension") {
      status("Blank label ignored. Enter text or delete the mark.");
      return;
    }
    merge([{ ...m, text: state.text }], false, typing !== m.id);
    typing = m.id;
  });
  events("Text", "blur", () => {
    typing = undefined;
    if (state.selected.length === 1 && !state.text.trim()) choose(state.selected);
  });
  events("Color", "change", () => style({ color: field("Color").value }));
  events("Clear", "change", () => style({ fill: field("Clear").checked ? "none" : field("Fill").value }));
  events("Fill", "change", () => style({ fill: field("Fill").value }));
  events("Weight", "change", () => style({ weight: field("Weight").valueAsNumber }));
  events("Size", "change", () => style({ fontSize: field("Size").valueAsNumber }));
  events("Font", "change", () => style({ font: select("Font").value as Style["font"] }));
  events("Opacity", "input", () => {
    el("mOpacityLabel").textContent = field("Opacity").value + "%";
  });
  events("Opacity", "change", () => style({ opacity: field("Opacity").valueAsNumber / 100 }));
  click("Browse", () => field("File").click());
  events("File", "change", async () => {
    const file = field("File").files?.[0];
    if (!file) return;
    field("File").value = "";
    const turn = ++imageTurn,
      id = state.selected[0];
    try {
      const image = imageData(await localImage(file));
      if (signal.aborted || turn !== imageTurn || state.selected[0] !== id) return;
      state.image = image;
      if (id && picked()[0]?.kind === "image") merge([{ ...picked()[0], image }]);
      else {
        draw();
        status("Drag on the sheet to place your image.");
        if (small()) drawer(false);
      }
    } catch {
      if (!signal.aborted) status("Unable to load image. Choose a PNG or JPEG up to 16 MiB.");
    }
  });
  function setLayer(update: Partial<PageMarks["layers"][number]>) {
    const layers = state.page.layers.map((l) => (l.id === state.layer ? { ...l, ...update } : l));
    commit({ ...state.page, layers }, []);
  }
  events("Layer", "change", () => {
    state.layer = select("Layer").value;
    draw();
  });
  click("Show", () => setLayer({ visible: !ownLayer().visible }));
  click("Freeze", () => setLayer({ locked: !ownLayer().locked }));
  click("AddLayer", () => {
    const name = prompt("Layer name")?.trim();
    if (!name) return;
    if (name.length > 100 || state.page.layers.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      status("Choose a unique name up to 100 characters.");
      return;
    }
    state.layer = uid();
    commit(
      {
        ...state.page,
        layers: [...state.page.layers, { id: state.layer, name, visible: true, locked: false }],
      },
      [],
    );
  });
  click("Move", () => merge(picked().map((m) => ({ ...m, layer: state.layer }))));
  click("Lock", () => {
    const items = picked(),
      locked = !items.every((m) => m.locked);
    merge(
      items.map((m) => ({ ...m, locked })),
      true,
    );
  });
  click("Group", () => {
    const items = picked(),
      group = items[0]?.group && items.every((m) => m.group === items[0].group) ? undefined : uid();
    merge(items.map((m) => ({ ...m, group })));
  });
  click("Rotate", () => {
    const rotated = rotateMarks(picked(), 90);
    const boxes = rotated.map(rotatedBounds);
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.w)),
      bottom = Math.max(...boxes.map((b) => b.y + b.h));
    if (right - x > sheet.width || bottom - y > sheet.height) {
      status("Rotation would extend beyond the sheet. Resize the selection first.");
      return;
    }
    merge(
      shiftMarks(
        rotated,
        Math.max(-x, Math.min(0, sheet.width - right)),
        Math.max(-y, Math.min(0, sheet.height - bottom)),
      ),
    );
  });
  click("Delete", () => {
    if (writable(picked()))
      commit(
        { ...state.page, marks: state.page.marks.filter((m) => !state.selected.includes(m.id)) },
        [],
      );
  });
  click("All", () => {
    editor.cancel();
    choose(state.page.marks.filter(visible).map((m) => m.id));
  });
  events("List", "change", () => {
    editor.cancel();
    choose([select("List").value]);
  });
  click("Copy", () => {
    clipboard = picked();
    draw();
    status("Copied for this markup session.");
  });
  function paste(items: Mark[]) {
    if (!items.length) return;
    const boxes = items.map(rotatedBounds);
    const x = Math.min(...boxes.map((box) => box.x)),
      y = Math.min(...boxes.map((box) => box.y));
    const r = Math.max(...boxes.map((box) => box.x + box.w)),
      b = Math.max(...boxes.map((box) => box.y + box.h));
    if (r - x > sheet.width || b - y > sheet.height) {
      status("Selection is larger than this page. Resize before copying.");
      return;
    }
    const k = Math.min(20, Math.min(sheet.width, sheet.height) / 40);
    add(
      shiftMarks(
        items,
        Math.max(-x, Math.min(r + k <= sheet.width ? k : -k, sheet.width - r)),
        Math.max(-y, Math.min(b + k <= sheet.height ? k : -k, sheet.height - b)),
      ),
    );
  }
  click("Paste", () => paste(clipboard));
  click("Duplicate", () => paste(picked()));
  events("Library", "change", () => updateLibrary());
  click("Store", () => {
    const name = prompt("Tool name")?.trim();
    if (!name) return;
    const id = uid();
    try {
      book.tab.library = validateLibrary([...book.tab.library, { name, id, marks: picked() }]);
      updateLibrary(id);
      notify();
      status("Saved to this tab’s library. Save a project to keep it.");
    } catch {
      status("Limit of 200 tools, 500 marks each and 100 characters per name.");
    }
  });
  click("Forget", () => {
    if (!confirm("Remove this tool from the library? Existing marks will stay on the drawing.")) return;
    book.tab.library = book.tab.library.filter((p) => p.id !== select("Library").value);
    updateLibrary();
    notify();
  });
  click("Use", () => {
    const item = library().find((p) => p.id === select("Library").value);
    if (!item) return;
    tool("select");
    state.template = item.marks;
    draw();
    status("Click to place " + item.name + ".");
  });
  click("Undo", () => travel(true));
  click("Redo", () => travel(false));
  click("Fit", () => editor.fit());
  click("In", () => editor.zoom(1.35));
  click("Out", () => editor.zoom(1 / 1.35));
  click("Turn", () => editor.rotate());
  click("Finish", () => editor.finish());
  click("Props", () => {
    drawer(el("markInspector").hidden);
    if (small() && el("markInspector").hidden && Object.hasOwn(defaults, state.tool))
      status("Drag on the drawing to place " + labels[state.tool][0].toLowerCase() + ".");
  });
  click("Done", () => dial.close());
  for (const id of ["Snap", "Ortho"]) {
    field(id).checked = false;
    events(id, "change", () => {
      state.snap = field("Snap").checked;
      state.ortho = field("Ortho").checked;
      editor.refresh();
    });
  }
  events("Format", "change", downloadClear);
  click("Export", async () => {
    if (exportJob) {
      exportJob.abort();
      return;
    }
    const job = new AbortController();
    exportJob = job;
    downloadClear();
    const editable = select("Format").value === "editable";
    select("Format").disabled = true;
    button("Export").textContent = "Stop";
    status("Preparing PDF with visible marks…");
    try {
      const file = await exportMarked(book.file, book.pages, editable, job.signal);
      job.signal.throwIfAborted();
      link.href = URL.createObjectURL(file);
      link.download =
        book.file.name.replace(/\.pdf$/i, "") + (editable ? "-editable.pdf" : "-flattened.pdf");
      link.hidden = false;
      status("Download the full PDF before closing or editing. Check all pages. Hidden layers excluded.");
    } catch (err) {
      if (!signal.aborted)
        status(
          job.signal.aborted
            ? "Export cancelled."
            : err instanceof Error && /^(Markup |A markup |Page count)/.test(err.message)
              ? err.message
              : "Could not export this PDF. Keep your edits and save a project.",
        );
    } finally {
      if (!signal.aborted) {
        exportJob = undefined;
        select("Format").disabled = false;
        button("Export").textContent = "Export PDF";
      }
    }
  });
  dial.addEventListener(
    "keydown",
    (e) => {
      if (e.target instanceof Element && e.target.closest("#issueHost")) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      const key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey;
      const shortcuts: Record<string, string> = mod
        ? {
            c: "Copy",
            v: "Paste",
            g: "Group",
            d: "Duplicate",
            a: "All",
            z: e.shiftKey ? "Redo" : "Undo",
            y: "Redo",
          }
        : { delete: "Delete", backspace: "Delete", "0": "Fit", "+": "In", "=": "In", "-": "Out" };
      const action = shortcuts[key];
      if (action) {
        e.preventDefault();
        button(action).click();
        return;
      }
      if (mod || e.altKey) return;
      if (key === "enter" && !button("Finish").hidden && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        editor.finish();
      }
      if (key === "escape" && (state.tool !== "select" || state.template || state.selected.length)) {
        e.preventDefault();
        tool("select");
      }
      if (key === "v" || key === "h") {
        e.preventDefault();
        tool(key === "v" ? "select" : "pan");
      }
      if (key.startsWith("arrow") && writable(picked())) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        let x = dx,
          y = dy;
        for (let d = 0; d < angle; d += 90) [x, y] = [y, -x];
        const moved = shiftMarks(picked(), x, y);
        if (
          moved
            .map(rotatedBounds)
            .every(
              (b) =>
                b.x >= -1e-6 &&
                b.y >= -1e-6 &&
                b.x + b.w <= sheet.width + 1e-6 &&
                b.y + b.h <= sheet.height + 1e-6,
            )
        )
          merge(moved);
        else status("Move would clip the selection at the sheet edge.");
      }
    },
    { signal },
  );
  const dispose = () => {
    if (signal.aborted) return;
    lifetime.abort();
    exportJob?.abort();
    downloadClear();
    editor.dispose();
    host.replaceChildren();
    picker.replaceChildren();
    field("Text").value = "";
    field("File").value = "";
    for (const id of ["List", "Library", "Layer"]) select(id).replaceChildren();
    status("");
    disposePrior = undefined;
  };
  disposePrior = dispose;
  dial.addEventListener(
    "close",
    () => {
      if (!dial.open) dispose();
    },
    { signal },
  );
  picker.replaceChildren(
    ...book.pages.map(
      (s) =>
        new Option(
          "p. " +
            s.page +
            " · " +
            ((!book.original && book.tab.decisions.get(s.page - 1)?.id) ||
              s.label.id ||
              s.title ||
              "Unlabeled"),
          String(s.page),
        ),
    ),
  );
  picker.addEventListener("change", () => start(picker.selectedIndex), { signal });
  el("mScope").textContent =
    (book.original ? "Original" : "Incoming") + " · All " + book.pages.length + " pages · Visible layers";
  select("Format").disabled = false;
  button("Export").textContent = "Export PDF";
  select("Format").value = "editable";
  toolButtons(el("markTools"), tool, signal);
  updateLibrary();
  drawer(!small());
  dial.showModal();
  start(initial);
}
