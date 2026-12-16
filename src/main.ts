import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { icons } from "./icons.js";
import { dimensions, InputError, openDocument, raster, type Sheet } from "./pdf.js";
import {
  compare,
  exportCSV,
  readRegister,
  selectedBase,
  type Decision,
  type Register,
  type Review,
} from "./review.js";
import {
  activeMode,
  btn,
  direction,
  display,
  el,
  fit,
  geometryWarning,
  message,
  narrow,
  zoom,
} from "./viewer.js";

icons();
type SetData = {
  original: Sheet[];
  incoming: Sheet[];
  register?: Register;
  result: ReturnType<typeof compare>;
  tasks: PDFDocumentLoadingTask[];
  demo: boolean;
};
const dialog = (id: string) => el(id) as HTMLDialogElement;
const field = (id: string) => el(id) as HTMLInputElement;
const query = field("search"),
  sheets = el("sheets"),
  importer = dialog("importer");
const decisions = new Map<number, Decision>();
let data: SetData,
  showingBase = false,
  selected = 0,
  lastBase = 0,
  lastIncoming = 0;
let loading = false,
  unsaved = false;
const pages = () => (showingBase ? data.original : data.incoming);
const rows = () => (showingBase ? data.result.base : data.result.list);
const edit = (i: number) => (showingBase ? undefined : decisions.get(i));
const title = (r: Review, i: number) => {
  if (r.id && data.register?.has(r.id)) return data.register.get(r.id)!.title;
  if (data.demo && !showingBase && i === 2) return "Commons lighting";
  if (r.status === "UNREADABLE") return "Image only";
  return (showingBase ? "Original" : "Incoming") + " page " + (i + 1);
};
const identity = (r: Review, i: number) => edit(i)?.id || r.id || "Page " + (i + 1);
function status(r: Review) {
  return (
    (
      {
        DUPLICATE: "Duplicate · Hold",
        NEW: "New sheet",
        STALE: "Stale · Hold",
        AMBIGUOUS: "Check labels",
        CANDIDATE_REVISION: "Revision " + r.rev,
        UNREADABLE: "Manual review",
        CHECK_BASE: "Check base",
        BASE: "Rev " + r.rev,
        UNPAIRED: "Rev " + r.rev,
      } as Record<string, string>
    )[r.status] ?? "Check page"
  );
}
function note(heading: string, text: string) {
  el("noticeTitle").textContent = heading;
  el("noticeText").textContent = text;
  dialog("notice").showModal();
}
function drawer(open: boolean) {
  document.body.classList.toggle("fold", !open);
  el("drawer").setAttribute("aria-expanded", String(open));
  el("veil").hidden = !(open && narrow.matches);
}
narrow.onchange = () => drawer(!narrow.matches);
drawer(!narrow.matches);
btn("drawer").onclick = () => drawer(document.body.classList.contains("fold"));
btn("veil").onclick = () => drawer(false);
btn("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    note("Full screen unavailable", "Use your browser’s full screen command.");
  }
};
btn("help").onclick = () =>
  note(
    "Drawing controls",
    "Drag to pan. Scroll or pinch to zoom. Double-click to enlarge or fit.\n\n← / →    Previous / next sheet\n+ / −    Zoom in / out\nF    Fit sheet\nW    Fit width\nT    Rotate clockwise\nR    Zoom to revision or select area\nI    Toggle index\nEsc    Close or fit\n\nChanges compares pixels on aligned pages. Review each difference against the issued dimensions, notes and revision history.",
  );
for (const button of document.querySelectorAll<HTMLElement>("[data-close]")) {
  button.onclick = () => {
    if (!loading) button.closest("dialog")!.close();
  };
}

// Use the visible list as the thumbnail cache. Release offscreen canvases.
let observer: IntersectionObserver | undefined;
const thumbs = new Map<Element, AbortController>();
let queue: Promise<void> = Promise.resolve();
function list() {
  observer?.disconnect();
  for (const task of thumbs.values()) task.abort();
  thumbs.clear();
  sheets.replaceChildren();
  const key = (s: string) => s.toLowerCase().replace(/[\s-]/g, "");
  const filter = key(query.value);
  const current = pages();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const slot = entry.target as HTMLElement;
        if (!entry.isIntersecting) {
          thumbs.get(slot)?.abort();
          thumbs.delete(slot);
          slot.replaceChildren();
          continue;
        }
        if (thumbs.has(slot) || !slot.isConnected) continue;
        const control = new AbortController();
        thumbs.set(slot, control);
        const sheet = current[Number(slot.dataset.i)];
        const scale = Math.min(180 / sheet.width, 130 / sheet.height);
        queue = queue.then(async () => {
          if (control.signal.aborted) return;
          try {
            const canvas = await raster(
              sheet,
              { x: 0, y: 0, w: sheet.width * scale, h: sheet.height * scale, scale, angle: 0 },
              control.signal,
            );
            if (!control.signal.aborted) slot.replaceChildren(canvas);
          } catch {
            if (!control.signal.aborted) slot.textContent = "—";
          }
        });
      }
    },
    { root: sheets },
  );
  const fragment = document.createDocumentFragment();
  rows().forEach((r, i) => {
    const d = edit(i);
    const name = identity(r, i),
      caption = title(r, i);
    if (!key([name, r.id, caption, status(r), "page " + (i + 1)].join(" ")).includes(filter)) return;
    const row = document.createElement("button");
    row.className = "row";
    row.dataset.i = String(i);
    row.setAttribute("aria-current", String(i === selected));
    const thumb = document.createElement("span");
    thumb.className = "thumb";
    thumb.dataset.i = String(i);
    const text = document.createElement("span");
    text.className = "meta";
    const id = document.createElement("strong");
    id.textContent = name;
    const descr = document.createElement("span");
    descr.textContent = caption;
    descr.title = caption;
    const tag = document.createElement("small");
    tag.textContent = status(r) + (d ? " · Edited" : "");
    tag.dataset.state = r.status;
    const page = document.createElement("span");
    page.className = "pageNum";
    page.textContent = "P. " + String(i + 1).padStart(2, "0");
    text.append(id, descr, tag);
    row.append(thumb, text, page);
    row.onclick = () => {
      choose(i);
      if (narrow.matches) drawer(false);
    };
    fragment.append(row);
    observer!.observe(thumb);
  });
  if (!fragment.childElementCount) {
    const p = document.createElement("p");
    p.textContent = "No matching sheets.";
    fragment.append(p);
  }
  sheets.append(fragment);
}
query.oninput = () => {
  if (data) {
    list();
    updateSteps();
  }
};

function describe() {
  const r = rows()[selected],
    d = edit(selected),
    page = pages()[selected];
  const base = selectedBase(r, d);
  const shown = activeMode() === "original" && base !== null ? data.original[base] : page;
  const { w, h } = dimensions(shown, direction());
  const inches = (n: number) => Number((n / 72).toFixed(2));
  el("size").textContent = inches(w) + " × " + inches(h) + " in";
  el("sheet").textContent = identity(r, selected);
  el("caption").textContent =
    activeMode() === "original" && base !== null
      ? "Original p. " + (base + 1) + " · " + (shown.label.id || "Check label")
      : title(r, selected);
  el("validation").textContent = !data.original.length
    ? "Single PDF"
    : data.result.issues.length
      ? "Check base"
      : data.register
        ? "Register matched"
        : "Labels only";
  const rev = d?.rev || r.rev || "?";
  el("revision").textContent =
    base !== null ? "Rev " + (data.original[base].label.rev || "?") + " → " + rev : "Rev " + rev;
  el("findingTitle").textContent =
    (showingBase ? "Original" : "Incoming") + " p. " + (selected + 1) + " · " + status(r);
  let detail = r.reason || "Inspect the original drawing. Choose the incoming set to review changes.";
  if (data.demo && !showingBase && selected === 1 && base === 4)
    detail = "Check the partition between Commons 102 and Storage 103 against original page 5.";
  else if (base !== null) detail += " Original page " + (base + 1) + ".";
  if (d) detail += " Manual edit saved.";
  el("reason").textContent = detail;
  el("pos").textContent = selected + 1 + " / " + pages().length;
  updateSteps();
  btn("details").disabled = btn("review").disabled = showingBase;
  btn("review").hidden = showingBase;
  const warnings: string[] = [];
  if (data.result.issues.length) warnings.push("Base or register incomplete · Verify matches");
  if (geometryWarning()) warnings.push("Geometry differs · Swipe and Changes unavailable");
  btn("warning").textContent = warnings.join(" / ");
  btn("warning").hidden = !warnings.length;
  btn("warning").onclick = () =>
    note(
      "Check before comparing",
      [
        ...data.result.issues,
        ...(geometryWarning()
          ? [
              "The crop box, scale or rotation differs. Compare individually or align copies outside this viewer.",
            ]
          : []),
      ].join("\n"),
    );
}
function choose(index: number, initial = false) {
  if (!data || index < 0 || index >= pages().length) return;
  selected = index;
  if (showingBase) lastBase = index;
  else lastIncoming = index;
  const r = rows()[index],
    pair = selectedBase(r, edit(index));
  const base = showingBase ? pages()[index] : pair === null ? undefined : data.original[pair];
  let point;
  if (data.demo && !showingBase) {
    if (index === 1 && pair === 4) point = { x: 1496 / 3024, y: 715 / 2160 };
    if ((index === 0 || index === 3) && pair === 1) point = { x: 568 / 3024, y: 770 / 2160 };
  }
  display(base, showingBase ? undefined : pages()[index], point, describe, initial);
  for (const row of sheets.querySelectorAll<HTMLElement>(".row")) {
    const active = Number(row.dataset.i) === index;
    row.setAttribute("aria-current", String(active));
    if (active) row.scrollIntoView({ block: "nearest" });
  }
}
function showSet(base: boolean, initial = false) {
  showingBase = base;
  query.value = "";
  el("base").setAttribute("aria-pressed", String(base));
  el("incoming").setAttribute("aria-pressed", String(!base));
  selected = base ? lastBase : lastIncoming;
  list();
  choose(selected, initial);
}
btn("base").onclick = () => showSet(true);
btn("incoming").onclick = () => showSet(false);
function updateSteps() {
  const indices = [...sheets.querySelectorAll<HTMLElement>(".row")].map((b) => Number(b.dataset.i));
  btn("prev").disabled = !indices.some((i) => i < selected);
  btn("next").disabled = !indices.some((i) => i > selected);
}
function step(delta: number) {
  if (!data) return;
  const shown = [...sheets.querySelectorAll<HTMLElement>(".row")].map((b) => Number(b.dataset.i));
  const next = delta > 0 ? shown.find((i) => i > selected) : shown.reverse().find((i) => i < selected);
  if (next !== undefined) choose(next);
}
btn("prev").onclick = () => step(-1);
btn("next").onclick = () => step(1);
const release = (tasks: PDFDocumentLoadingTask[]) => Promise.allSettled(tasks.map((t) => t.destroy()));
async function sample(name: string) {
  const res = await fetch(new URL("./samples/" + name, import.meta.url));
  if (!res.ok) throw Error();
  return res;
}

async function open(demo: boolean, incoming?: File, base?: File, csv?: File) {
  if (loading) return;
  if (unsaved && !confirm("Replace this set and discard unexported review edits?")) return;
  loading = true;
  const tasks: PDFDocumentLoadingTask[] = [];
  const update = (s: string) => {
    if (demo) message(s);
    else el("importMessage").textContent = s;
  };
  for (const b of importer.querySelectorAll("button,input")) (b as HTMLButtonElement).disabled = true;
  btn("example").disabled = btn("open").disabled = true;
  try {
    update("Loading drawings…");
    let register: Register | undefined;
    if (demo || csv) {
      const text = demo ? await (await sample("register.csv")).text() : await csv!.text();
      try {
        register = readRegister(text);
      } catch (err) {
        throw new InputError((err as Error).message);
      }
    }
    const original =
      demo || base
        ? await openDocument(
            await (demo ? await sample("original.pdf") : base!).arrayBuffer(),
            tasks,
            update,
            "base",
          )
        : [];
    const pages = await openDocument(
      await (demo ? await sample("addendum.pdf") : incoming!).arrayBuffer(),
      tasks,
      update,
      "incoming",
    );
    const result = compare(
      original.map((p) => p.label),
      pages.map((p) => p.label),
      register,
    );
    const previous = data;
    data = { original, incoming: pages, register, result, tasks, demo };
    decisions.clear();
    unsaved = false;
    lastBase = 0;
    const first = result.list.findIndex((r) => r.status === "CANDIDATE_REVISION");
    lastIncoming = first < 0 ? 0 : first;
    document.body.classList.toggle("local", !demo);
    el("kind").textContent = demo ? "Demo" : "Local";
    el("project").textContent = demo
      ? "Alder Court Learning Center"
      : original.length
        ? "Drawing comparison"
        : "Single document";
    btn("example").hidden = demo;
    btn("base").disabled = !original.length;
    btn("incoming").disabled = false;
    for (const [key, title, count] of [
      ["base", demo ? "Bid set" : "Original", original.length],
      ["incoming", demo ? "Addendum 01" : "Incoming", pages.length],
    ] as const) {
      el(key).querySelector("span")!.textContent = title;
      el(key).querySelector("b")!.textContent = String(count);
    }
    btn("export").disabled = false;
    importer.close();
    (el("importForm") as HTMLFormElement).reset();
    el("importMessage").textContent = "";
    el("noticeText").textContent = "";
    el("detected").textContent = "";
    btn("reset").click();
    el("pair").replaceChildren();
    drawer(!narrow.matches);
    showSet(false, demo);
    if (previous) void release(previous.tasks);
  } catch (error) {
    await release(tasks);
    update(
      error instanceof InputError
        ? error.message
        : "Unable to open this set. Check the files and try again.",
    );
  } finally {
    loading = false;
    for (const b of importer.querySelectorAll("button,input")) (b as HTMLButtonElement).disabled = false;
    btn("example").disabled = btn("open").disabled = false;
  }
}
importer.oncancel = (e) => {
  if (loading) e.preventDefault();
};
btn("open").onclick = () => {
  (el("importForm") as HTMLFormElement).reset();
  el("importMessage").textContent = "";
  importer.showModal();
};
btn("example").onclick = () => void open(true);
el("importForm").onsubmit = (e) => {
  e.preventDefault();
  const file = (id: string) => field(id).files?.[0];
  if (file("regFile") && !file("oldFile")) {
    el("importMessage").textContent = "Choose the base PDF to check this register.";
    return;
  }
  void open(false, file("newFile"), file("oldFile"), file("regFile"));
};
function inspect() {
  if (!data || showingBase) return;
  const r = rows()[selected],
    d = decisions.get(selected);
  el("inspectTitle").textContent = "Review incoming page " + (selected + 1);
  el("detected").textContent =
    "Detected · " +
    (r.id || "Unknown ID") +
    " · Rev " +
    (r.rev || "?") +
    " · " +
    r.status.replaceAll("_", " ") +
    "\n" +
    r.reason +
    (data.original.length
      ? "\n" + el("validation").textContent + ". Check all visual differences manually."
      : "");
  const pair = el("pair") as HTMLSelectElement;
  pair.replaceChildren(
    new Option(
      r.base === null ? "Automatic · No match" : "Automatic · Original page " + (r.base + 1),
      "",
    ),
    new Option("No comparison", "none"),
  );
  data.original.forEach((p, i) =>
    pair.add(
      new Option(
        "Page " + p.page + " · " + (p.label.id || "Unknown") + " · Rev " + (p.label.rev || "?"),
        String(i + 1),
      ),
    ),
  );
  pair.disabled = !data.original.length;
  for (const [key, val] of Object.entries({
    manualId: d?.id,
    manualRev: d?.rev,
    pair: d?.pair,
    action: d?.action,
    note: d?.note,
  })) {
    field(key).value = val || "";
  }
  dialog("inspector").showModal();
}
btn("review").onclick = btn("details").onclick = inspect;
btn("reset").onclick = () => {
  for (const key of ["manualId", "manualRev", "pair", "action", "note"]) field(key).value = "";
};
el("inspectForm").onsubmit = (e) => {
  e.preventDefault();
  const d = {
    id: field("manualId").value.trim(),
    rev: field("manualRev").value.trim(),
    pair: field("pair").value,
    action: field("action").value,
    note: field("note").value,
  };
  if (Object.values(d).some(Boolean)) decisions.set(selected, d);
  else decisions.delete(selected);
  unsaved = true;
  dialog("inspector").close();
  query.value = "";
  list();
  choose(selected);
  if (narrow.matches) drawer(false);
};
btn("export").onclick = () => {
  const csv = exportCSV(data.result.list, decisions, data.result.issues);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "plan-review.csv";
  a.click();
  unsaved = false;
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
window.onbeforeunload = (e) => {
  if (unsaved) {
    e.preventDefault();
    e.returnValue = true;
  }
};
document.addEventListener("keydown", (e) => {
  if (
    !data ||
    document.querySelector("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target instanceof HTMLInputElement
  )
    return;
  const commands: Record<string, () => void> = {
    arrowleft: () => step(-1),
    arrowright: () => step(1),
    f: () => fit(),
    w: () => fit(true),
    t: () => btn("rotate").click(),
    i: () => btn("drawer").click(),
    r: () => btn("focus").click(),
    "?": () => btn("help").click(),
    "0": () => fit(),
    "+": () => zoom(1.25),
    "=": () => zoom(1.25),
    "-": () => zoom(0.8),
    escape: () => (narrow.matches && !document.body.classList.contains("fold") ? drawer(false) : fit()),
  };
  const run = commands[e.key.toLowerCase()];
  if (run) {
    e.preventDefault();
    run();
  }
});
void open(true);
