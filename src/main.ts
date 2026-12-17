import {
  books,
  readTab,
  release,
  save,
  recent,
  recover,
  forget,
  ProjectConflict,
  revisionOf,
  type Revision,
  type Book,
  type Project,
  type IssuedIndex,
  type Tab,
} from "./session.js";
import { jobControls } from "./team-projects.js";
import { insights } from "./insights.js";
import { openRoom } from "./team.js";
import { symbols } from "./symbols.js";
import { control } from "./control.js";
import { find } from "./find.js";
import { split } from "./split.js";
import { organize } from "./organize.js";
import { installWorkspace } from "./workspace.js";
import { installMenus } from "./workspace-menu.js";
import { icons } from "./icons.js";
import { openTakeoff } from "./takeoff.js";
import { openMarkups } from "./markups.js";
import * as comparisonModule from "./comparison.js";
import { openComparison } from "./comparison.js";
import { startAlignment } from "./alignment.js";
import type { Registration } from "./geometry.js";
import { dimensions, InputError, raster } from "./pdf.js";
import { exportCSV, selectedBase, type Decision, type Review } from "./review.js";
import {
  activeMode,
  refreshMarks,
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
let tabs: Tab[] = [];
const dialog = (id: string) => el(id) as HTMLDialogElement;
const field = (id: string) => el(id) as HTMLInputElement;
const query = field("search"),
  sheets = el("sheets"),
  importer = dialog("importer");
let decisions = new Map<number, Decision>();
let alignments = new Map<number, Registration>();
let data: Tab,
  showingBase = false,
  selected = 0,
  lastBase = 0,
  lastIncoming = 0;
let loading = false;
const pages = () => (showingBase ? data.original : data.incoming);
const rows = () => (showingBase ? data.result.base : data.result.list);
const edit = (i: number) => (showingBase ? undefined : decisions.get(i));
const title = (r: Review, i: number) => {
  if (r.id && data.register?.has(r.id)) return data.register.get(r.id)!.title;
  if (pages()[i].title) return pages()[i].title;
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
// A cached earlier HTML page can load the current module during a deployment.
// Build the optional help details without requiring the new template nodes.
function aboutBox() {
  let box = document.getElementById("about");
  if (!box) {
    box = document.createElement("div");
    box.id = "about";
    const version = document.createElement("p");
    version.id = "version";
    const link = document.createElement("a");
    link.id = "fieldGuide";
    link.href = "./guide.html";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Open field guide";
    box.append(version, link);
    dialog("notice").insertBefore(box, el("noticeText"));
  }
  return box;
}
function note(heading: string, text: string) {
  el("noticeTitle").textContent = heading;
  el("noticeText").textContent = text;
  aboutBox().hidden = true;
  dialog("notice").showModal();
}
const workspaceUI = installWorkspace();
const drawer = workspaceUI.drawer;
btn("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    note("Full screen unavailable", "Use your browser’s full screen command.");
  }
};
btn("help").onclick = () => {
  // Give native dialog focus restoration an explicit, visible invoker.
  // WebKit does not focus a pointer-clicked button before its click handler.
  btn("help").focus({ preventScroll: true });
  note(
    "Drawing controls",
    "Drag to pan. Scroll or pinch to zoom. Double-click to enlarge or fit.\n\n← / →    Previous / next sheet\n+ / −    Zoom in / out\nF    Fit sheet\nW    Fit width\nT    Rotate clockwise\nA    Align a pair (two references plus one independent check)\nR    Zoom to revision or select area\nM    Mark up\nQ    Measure and estimate\nD    Document control\nV    Visual search\nN    Document insights\nJ    Review room\nI    Toggle index\nP    Sheet properties\nShift+W    Workspace settings\nShift+F10    Context menu\nCtrl/Cmd+S    Save project\nEsc    Close or fit\n\nAlign with widely spaced fixed landmarks. In either pane, click or press Enter at center, then use arrows to adjust by 0.1 pt (Shift for 1 pt).\n\nChanges compares pixels on aligned pages. Review each difference against the issued dimensions, notes and revision history.",
  );
  const version = document.querySelector<HTMLMetaElement>('meta[name="application-version"]')?.content;
  el("version").textContent = version
    ? "Plan Review v" +
      version +
      " · Maintained by Ben Iskander. MIT license. Includes AI-generated contributions."
    : "Save or export your work, then reload this page to verify the application version. Maintained by Ben Iskander. MIT license. Includes AI-generated contributions.";
  aboutBox().hidden = false;
};
for (const button of document.querySelectorAll<HTMLElement>("[data-close]")) {
  button.onclick = () => {
    if (!loading) button.closest("dialog")!.close();
  };
}

// Use the visible list as the thumbnail cache. Release offscreen canvases.
let observer: IntersectionObserver | undefined;
const thumbs = new Map<Element, AbortController>();
let queue: Promise<void> = Promise.resolve();
function releaseThumbnail(slot: Element) {
  thumbs.get(slot)?.abort();
  thumbs.delete(slot);
  // Drop the pixel buffer immediately, even if a queued callback retains the node.
  const canvas = slot.firstElementChild;
  if (canvas instanceof HTMLCanvasElement) canvas.width = 0;
  slot.replaceChildren();
}
function list() {
  observer?.disconnect();
  for (const slot of thumbs.keys()) releaseThumbnail(slot);
  sheets.replaceChildren();
  const current = pages();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const slot = entry.target as HTMLElement;
        if (!entry.isIntersecting) {
          releaseThumbnail(slot);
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
  filterList();
}
function filterList() {
  const key = (s: string) => s.toLowerCase().replace(/[\s-]/g, "");
  const filter = key(query.value);
  const current = pages();
  // Filtering preserves page order. Walk the existing rows once, leaving
  // unchanged thumbnails and their in-flight renders in place. Only list()
  // handles changes to the underlying document or review metadata.
  sheets.querySelector(":scope > p")?.remove();
  let cursor = sheets.firstElementChild;
  rows().forEach((r, i) => {
    const d = edit(i);
    const name = identity(r, i),
      caption = title(r, i);
    const matches = key([name, r.id, caption, status(r), "page " + (i + 1)].join(" ")).includes(filter);
    if (cursor?.getAttribute("data-i") === String(i)) {
      const row = cursor;
      cursor = row.nextElementSibling;
      if (!matches) {
        const thumb = row.querySelector(".thumb")!;
        observer!.unobserve(thumb);
        releaseThumbnail(thumb);
        row.remove();
      }
      return;
    }
    if (!matches) return;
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
    if (current[i].bookmark) row.classList.add("starred");
    const descr = document.createElement("span");
    descr.textContent = caption;
    descr.title = caption;
    const tag = document.createElement("small");
    tag.textContent =
      status(r) + (d ? " · Edited" : "") + (!showingBase && alignments.has(i) ? " · Aligned" : "");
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
    sheets.insertBefore(row, cursor);
    observer!.observe(thumb);
  });
  if (!sheets.childElementCount) {
    const p = document.createElement("p");
    p.textContent = "No matching sheets.";
    sheets.append(p);
  }
}
query.oninput = () => {
  if (data) {
    filterList();
    updateSteps();
  }
};

function describe() {
  const r = rows()[selected],
    d = edit(selected),
    page = pages()[selected];
  const base = selectedBase(r, d);
  const shown = activeMode() === "original" && base !== null ? data.original[base] : page;
  const count = shown.marks?.marks.length ?? 0;
  btn("takeoff").title =
    "Measure " + (activeMode() === "original" ? "original" : "incoming") + " p. " + shown.page + " (Q)";
  btn("takeoff").classList.toggle("quantified", !!shown.takeoff);
  btn("markup").textContent = count ? "Markups (" + count + ")" : "Mark up";
  btn("markup").title =
    "Mark up " +
    (activeMode() === "original" ? "original" : "incoming") +
    " p. " +
    shown.page +
    " (M) · Open Issues in Mark up for assignments and punch lists";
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
  btn("bookmark").textContent = page.bookmark ? "★" : "☆";
  btn("bookmark").setAttribute("aria-pressed", String(!!page.bookmark));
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
  const alignment = !showingBase && alignments.get(selected);
  if (alignment) detail += " Aligned · Point 3 error " + alignment.error.toFixed(3) + " pt.";
  el("reason").textContent = detail;
  el("pos").textContent = selected + 1 + " / " + pages().length;
  updateSteps();
  btn("details").disabled = btn("review").disabled = showingBase;
  btn("review").hidden = showingBase;
  const original = activeMode() === "original";
  const take = shown.takeoff;
  workspaceUI.details({
    role: original ? "Original" : "Incoming",
    file: original ? (data.source.original?.name ?? "") : data.source.incoming.name,
    name: original
      ? shown.title || data.register?.get(shown.label.id)?.title || "Original drawing"
      : title(r, selected),
    id: original ? shown.label.id || "Unlabeled" : identity(r, selected),
    page: shown.page,
    revision: original ? shown.label.rev || "Unknown" : rev,
    rotation: direction(),
    mode: { original: "Original", incoming: "Incoming", swipe: "Swipe", changes: "Changes" }[
      activeMode()
    ],
    fit: alignment
      ? "Point 3 · " + alignment.error.toFixed(3) + " pt"
      : showingBase || base === null
        ? "No pair"
        : "Unchecked",
    note:
      original && !showingBase
        ? "Paired to incoming page " + (selected + 1) + ". Review edits apply to the incoming page."
        : detail,
    marks: count,
    layers: shown.marks?.layers.length ?? 0,
    items: take?.items.length ?? 0,
    counts: take?.items.filter((item) => item.kind === "count").length ?? 0,
    scale: take?.scale?.name,
    zones: take?.zones.length ?? 0,
  });
  const warnings: string[] = [];
  if (data.result.issues.length) warnings.push("Base or register incomplete · Verify matches");
  if (geometryWarning()) warnings.push("Geometry differs · Choose Align to compare");
  btn("warning").textContent = warnings.join(" / ");
  btn("warning").hidden = !warnings.length;
  btn("warning").onclick = () =>
    note(
      "Check before comparing",
      [
        ...data.result.issues,
        ...(geometryWarning()
          ? [
              "The crop box, scale or rotation differs. Choose Align and match two references, then check a third point to enable Swipe and Changes.",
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
  data.lastBase = lastBase;
  data.lastIncoming = lastIncoming;
  data.showingBase = showingBase;
  // Reading a stored project must not invalidate another open copy's token.
  if (!loading) void record();
  const r = rows()[index],
    pair = selectedBase(r, edit(index));
  const base = showingBase ? pages()[index] : pair === null ? undefined : data.original[pair];
  let point: { x: number; y: number } | undefined;
  if (data.demo && !showingBase) {
    if (index === 1 && pair === 4) point = { x: 1496 / 3024, y: 715 / 2160 };
    if ((index === 0 || index === 3) && pair === 1) point = { x: 568 / 3024, y: 770 / 2160 };
  }
  const alignment = showingBase ? undefined : alignments.get(index);
  const align = btn("align");
  align.disabled = !base || showingBase;
  align.querySelector("span")!.textContent = alignment ? "Aligned" : "Align";
  align.dataset.applied = String(!!alignment);
  align.title = align.disabled
    ? "Pair an incoming sheet with an original to align"
    : alignment
      ? "Edit alignment (A) · Point 3 error " + alignment.error.toFixed(3) + " pt"
      : "Align drawings (A)";
  display(base, showingBase ? undefined : pages()[index], point, describe, initial, alignment);
  const active = sheets.querySelector<HTMLElement>('.row[data-i="' + index + '"]');
  const prev = sheets.querySelector<HTMLElement>(".row[aria-current=true]");
  if (prev && prev !== active) prev.setAttribute("aria-current", "false");
  if (active) {
    active.setAttribute("aria-current", "true");
    active.scrollIntoView({ block: "nearest" });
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
btn("align").onclick = () => {
  if (!data || showingBase || loading) return;
  const index = selected;
  const base = selectedBase(rows()[index], decisions.get(index));
  if (base === null) return;
  startAlignment(data.original[base], data.incoming[index], alignments.get(index), (value) => {
    if (value) alignments.set(index, value);
    else alignments.delete(index);
    data.dirty = true;
    list();
    choose(index, !!value);
  });
};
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
type ActiveProject = { id: string; name: string; revision: Revision; conflict?: boolean };
let project: ActiveProject | undefined;
const conflictMessage =
  "Another tab updated or removed this project. Your edits are still open. Use Projects to save a new copy or reopen the latest saved version.";
let queued = Promise.resolve(),
  generation = 0;
let pending = 0,
  failed = false;
function saveIndicator() {
  const badge = btn("wsSavedStatus");
  badge.hidden = !project && !failed;
  const error = failed || project?.conflict;
  badge.dataset.error = String(!!error);
  const label = error ? "Save failed" : pending ? "Saving…" : "Saved";
  badge.querySelector("span")!.textContent = label;
  badge.title = error
    ? "Save failed. Use Projects to save a new copy."
    : pending
      ? "Saving to this browser"
      : "Saved on this device · Open Projects";
  badge.setAttribute("aria-label", "Project recovery · " + label);
}
btn("wsSavedStatus").onclick = () => btn("projects").click();
btn("wsSavedStatus").hidden = true;
function record(manual = false) {
  if (!project || project.conflict || !data) return Promise.resolve();
  const current = project,
    turn = ++generation,
    active = data,
    openTabs = tabs;
  pending++;
  saveIndicator();
  btn("projects").title = "Saving on this device…";
  queued = queued.then(async () => {
    try {
      // Only the explicit save may create a project. Edits queued while
      // that first write is pending must never recreate a failed copy.
      if (current.conflict || (!manual && current.revision === null)) return;
      current.revision = await save(current.id, current.name, openTabs, active, current.revision);
      if (project === current && (generation === turn || manual)) {
        failed = false;
        btn("projects").title = "Saved on this device · " + current.name;
        btn("projects").classList.remove("failed");
        if (manual) el("storageStatus").textContent = "Project saved. Recovery is on.";
      }
    } catch (error) {
      if (project === current) {
        failed = true;
        btn("projects").classList.add("failed");
        if (error instanceof ProjectConflict) {
          current.conflict = true;
          btn("projects").title = "Project changed. Save a new copy.";
          el("storageStatus").textContent = conflictMessage;
          if (!dialog("notice").open) note("Project changed", conflictMessage);
          return;
        }
        btn("projects").title = "Save failed. Keep this tab open.";
        el("storageStatus").textContent = "Could not save. Check browser storage. Keep this tab open.";
        if (!manual && !dialog("notice").open)
          note(
            "Save failed",
            "Keep this tab open. Export your review and check available browser storage.",
          );
      }
    } finally {
      pending--;
      saveIndicator();
    }
  });
  return queued;
}
function changed() {
  data.dirty = true;
  void record();
}
const hasNotes = (tab: Tab) =>
  tab.dirty ||
  !!tab.versions?.length ||
  !!tab.incomingIssues ||
  !!tab.originalIssues ||
  tab.library.length > 0 ||
  [...tab.incoming, ...tab.original].some((p) => p.marks || p.takeoff) ||
  tab.original.some((p) => p.ocr || p.bookmark) ||
  tab.incoming.some((p) => p.ocr || p.bookmark);
const atRisk = () => !!pending || failed || (!project && tabs.some(hasNotes));
const allBooks = () => books(tabs);
function refreshTabs() {
  const strip = el("tabList");
  strip.replaceChildren();
  el("tabs").hidden = tabs.length === 1 && data.demo;
  for (const t of tabs) {
    const button = document.createElement("button");
    button.dataset.index = String(tabs.indexOf(t));
    button.textContent = t.source.incoming.name;
    button.title = t.source.incoming.name;
    button.setAttribute("aria-pressed", String(t === data));
    button.onclick = () => {
      if (!loading && data !== t) activate(t);
    };
    strip.append(button);
    if (t === data) button.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
function activate(tab: Tab, initial = false) {
  data = tab;
  decisions = tab.decisions;
  alignments = tab.alignments;
  lastBase = tab.lastBase;
  lastIncoming = tab.lastIncoming;
  const { demo, original, incoming } = tab;
  document.body.classList.toggle("local", !demo);
  el("kind").textContent = demo ? "Demo" : "Local";
  el("project").textContent = demo
    ? "Alder Court Learning Center"
    : original.length
      ? "Drawing comparison"
      : "Single document";
  btn("example").hidden = demo && tabs.length === 1;
  btn("base").disabled = !original.length;
  btn("compare").disabled = !original.length;
  btn("incoming").disabled = false;
  for (const [key, caption, count] of [
    ["base", demo ? "Bid set" : "Original", original.length],
    ["incoming", demo ? "Addendum 01" : "Incoming", incoming.length],
  ] as const) {
    el(key).querySelector("span")!.textContent = caption;
    el(key).querySelector("b")!.textContent = String(count);
  }
  btn("export").disabled = false;
  btn("markup").disabled = false;
  btn("takeoff").disabled = false;
  el("noticeText").textContent = "";
  el("detected").textContent = "";
  btn("reset").click();
  el("pair").replaceChildren();
  refreshTabs();
  workspaceUI.restore();
  showSet(tab.showingBase, initial && demo);
}
function navigate(book: Book, i: number) {
  book.tab.showingBase = book.original;
  if (book.original) book.tab.lastBase = i;
  else book.tab.lastIncoming = i;
  activate(book.tab);
}
async function sample(name: string) {
  const res = await fetch(new URL("./samples/" + name, import.meta.url));
  if (!res.ok) throw Error();
  return new File([await res.blob()], name);
}
async function open(
  demo: boolean,
  files: File[] = [],
  base?: File,
  csv?: File,
  append = false,
  saved?: Project,
  issued?: IssuedIndex,
) {
  if (loading) return;
  if (!append && atRisk() && !confirm("Replace this workspace and discard unsaved changes?")) return;
  loading = true;
  const next: Tab[] = [];
  const update = (s: string) => {
    if (importer.open) el("importMessage").textContent = s;
    else message(s);
  };
  for (const b of importer.querySelectorAll("button,input")) (b as HTMLButtonElement).disabled = true;
  btn("example").disabled = btn("open").disabled = true;
  // Example, recovery and Add can load outside the modal importer. A review
  // opened during that interval would point at a different sheet on completion.
  const workspace = document.querySelectorAll<HTMLElement>(
    "main, footer, #wsOpen, #wsPins, #wsPropsToggle, #wsSavedStatus, #drawer",
  );
  for (const area of workspace) area.inert = true;
  btn("add").disabled = btn("closeTab").disabled = true;
  try {
    update("Loading drawings…");
    if (demo) {
      files = [await sample("addendum.pdf")];
      base = await sample("original.pdf");
      csv = await sample("register.csv");
    }
    const sources = saved
      ? saved.tabs.map((t) => t.source)
      : files.map((incoming, i) => ({
          incoming,
          original: i ? undefined : base,
          issued: i ? undefined : issued,
          csv: i ? undefined : csv,
          demo,
        }));
    if (!sources.length) throw new InputError("Choose a PDF.");
    for (const [i, source] of sources.entries()) {
      try {
        next.push(await readTab(source, update, saved?.tabs[i]));
      } catch (err) {
        if (source.csv && err instanceof Error && !(err instanceof InputError) && !saved)
          throw new InputError(err.message);
        throw err;
      }
    }
    const previous = tabs;
    tabs = append ? [...tabs, ...next] : next;
    if (!append) {
      generation++;
      project = saved ? { id: saved.id, name: saved.name, revision: revisionOf(saved) } : undefined;
      failed = false;
      btn("projects").classList.remove("failed");
      btn("projects").title = saved
        ? "Saved on this device · " + saved.name
        : "Recent projects and session recovery";
    }
    importer.close();
    (el("importForm") as HTMLFormElement).reset();
    el("importMessage").textContent = "";
    saveIndicator();
    activate(next[saved?.active ?? 0], !saved);
    if (append) void record();
    if (!append) for (const t of previous) void release(t.tasks);
  } catch (error) {
    for (const t of next) void release(t.tasks);
    const reason =
      error instanceof InputError
        ? error.message
        : "Unable to open this set. Check the files and try again.";
    if (importer.open) update(reason);
    else {
      message();
      note("Could not open documents", reason);
    }
  } finally {
    loading = false;
    for (const b of importer.querySelectorAll("button,input")) (b as HTMLButtonElement).disabled = false;
    btn("example").disabled =
      btn("open").disabled =
      btn("add").disabled =
      btn("closeTab").disabled =
        false;
    for (const area of workspace) area.inert = false;
  }
}
btn("closeTab").onclick = () => {
  if (loading || !data) return;
  if (tabs.length === 1) {
    void open(true);
    return;
  }
  if (
    (project || hasNotes(data)) &&
    !confirm("Remove this tab and its review from this workspace? Original PDFs stay intact.")
  )
    return;
  const old = data,
    index = tabs.indexOf(old);
  tabs = tabs.filter((t) => t !== old);
  activate(tabs[Math.min(tabs.length - 1, index)]);
  void release(old.tasks);
};
btn("add").onclick = () => field("moreFiles").click();
field("moreFiles").onchange = () => {
  const files = Array.from(field("moreFiles").files ?? []);
  field("moreFiles").value = "";
  if (files.length) void open(false, files, undefined, undefined, true);
};
window.ondragover = (e) => {
  if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
};
window.ondrop = (e) => {
  e.preventDefault();
  if (loading || document.querySelector("dialog[open]:not(#importer)") || !e.dataTransfer) return;
  const input =
    e.target instanceof HTMLInputElement && e.target.type === "file" ? e.target : field("newFile");
  const files = new DataTransfer();
  for (const f of e.dataTransfer.files)
    if (input.id === "regFile" ? /\.csv$/i.test(f.name) : /\.pdf$/i.test(f.name)) files.items.add(f);
  if (!importer.open) btn("open").click();
  if (!files.files.length || (!input.multiple && files.files.length > 1)) {
    el("importMessage").textContent =
      "Drop PDFs on Incoming, one base on Original or a CSV on Base register.";
    return;
  }
  input.files = files.files;
  el("importMessage").textContent = "Ready to open " + files.files.length + " file(s).";
};
btn("symbols").onclick = () => {
  if (!data || loading) return;
  dialog("finder").close();
  const pair = showingBase ? selected : selectedBase(rows()[selected], decisions.get(selected));
  const source = activeMode() === "original" && pair !== null ? data.original[pair] : pages()[selected];
  symbols(
    allBooks(),
    source,
    () => {
      refreshMarks();
      describe();
      void record();
    },
    navigate,
  );
};
function analyzeDocuments() {
  if (!data || loading) return;
  dialog("finder").close();
  insights(allBooks(), (book, index) => {
    navigate(book, index);
    // A source citation should never leave a blended comparison on screen.
    if (!book.original && activeMode() !== "incoming")
      document.querySelector<HTMLButtonElement>('button[data-mode="incoming"]')!.click();
  });
}
btn("insights").onclick = analyzeDocuments;
btn("find").onclick = () => {
  if (data) {
    const owner = data;
    find(allBooks(), pages()[selected], navigate, () => {
      if (tabs.includes(owner)) {
        owner.dirty = true;
        void record();
      }
    });
  }
};
btn("takeoff").onclick = () => {
  if (!data || loading) return;
  const original = activeMode() === "original";
  const pair = showingBase ? selected : selectedBase(rows()[selected], decisions.get(selected));
  const book = allBooks().find((b) => b.tab === data && b.original === original);
  if (book && (!original || pair !== null))
    openTakeoff(book, original ? pair! : selected, () => {
      changed();
      describe();
    });
};
function startRoom() {
  if (
    !data ||
    loading ||
    btn("saveProject").disabled ||
    (btn("saveProject").inert && dialog("projectDialog").open)
  )
    return;
  const original = activeMode() === "original";
  const pair = showingBase ? selected : selectedBase(rows()[selected], decisions.get(selected));
  const book = allBooks().find((b) => b.tab === data && b.original === original);
  if (!book || (original && pair === null)) return;
  if (dialog("projectDialog").open) dialog("projectDialog").close();
  openRoom(book, (original ? pair! : selected) + 1, () => {
    changed();
    refreshMarks();
    describe();
  });
}
btn("teamOpen").onclick = startRoom;
btn("markup").onclick = () => {
  if (!data || loading) return;
  const original = activeMode() === "original";
  const pair = showingBase ? selected : selectedBase(rows()[selected], decisions.get(selected));
  const book = allBooks().find((b) => b.tab === data && b.original === original);
  if (!book || (original && pair === null)) return;
  let edited = false;
  openMarkups(book, original ? pair! : selected, () => {
    edited = true;
    changed();
    refreshMarks();
    describe();
  });
  dialog("markDialog").addEventListener(
    "close",
    () => {
      // Comparisons intentionally exclude markups. Reveal the edited layer.
      if (edited && (activeMode() === "changes" || activeMode() === "swipe")) {
        document.querySelector<HTMLButtonElement>('button[data-mode="incoming"]')!.click();
      }
    },
    { once: true },
  );
};
btn("pagesTool").onclick = () => {
  if (!data) return;
  const docs = allBooks();
  el("sourceWarning").hidden = !docs.some((b) => b.pages.some((p) => p.marks));
  organize(
    docs,
    docs.find((b) => b.pages === pages())!,
    selected,
  );
};
btn("split").onclick = () => {
  if (!data) return;
  const pair = selectedBase(rows()[selected], edit(selected));
  if (!showingBase && pair !== null) split(allBooks(), data.original[pair], pages()[selected]);
  else split(allBooks(), pages()[selected]);
};
btn("control").onclick = () => {
  if (!data || loading) return;
  control(
    data,
    changed,
    (v, file) =>
      void open(false, [file ?? v.current], file ? v.current : undefined, undefined, true, undefined, {
        name: v.kind + " " + v.number,
        labels: v.index.map(({ id, rev }) => ({ id, rev })),
      }),
    () => compareAll(true),
  );
};
btn("compare").onclick = () => compareAll(false);
const summaryButton = document.getElementById("summarizeChanges");
if (summaryButton && typeof comparisonModule.describeComparison === "function" &&
    typeof comparisonModule.summaryRaster === "function") summaryButton.hidden = false;
summaryButton?.addEventListener("click", async () => {
  if (!data || loading) return;
  const owner = data;
  let summary: typeof import("./summary.js");
  try {
    summary = await import("./summary.js");
  } catch {
    note("Summary needs a refresh", "Save or export your work, then reload the viewer to finish updating.");
    return;
  }
  if (data !== owner || !dialog("comparison").open) return;
  // WebKit does not focus a button on pointer activation. The modal restores this invoker on close.
  summaryButton.focus({ preventScroll: true });
  summary.openSummary(owner, (original, index) => {
    if (data !== owner) return;
    dialog("comparison").close();
    if (original) lastBase = index;
    else lastIncoming = index;
    showSet(original);
    if (!original && activeMode() !== "incoming")
      document.querySelector<HTMLButtonElement>('button[data-mode="incoming"]')!.click();
  });
});
function compareAll(batch: boolean) {
  if (!data || loading || !data.original.length) return;
  openComparison(
    data,
    lastIncoming,
    (index) => {
      lastIncoming = index;
      showSet(false);
      if (narrow.matches) drawer(false);
      btn("align").click();
    },
    batch,
  );
}
btn("bookmark").onclick = () => {
  if (!data) return;
  const p = pages()[selected];
  p.bookmark = !p.bookmark;
  changed();
  sheets.querySelector('.row[data-i="' + selected + '"]')?.classList.toggle("starred", p.bookmark);
  describe();
};
// A late IndexedDB read must never replace a sheet being edited behind a dismissed dialog.
let recentEpoch = 0;
const projectDialog = dialog("projectDialog");
const currentRead = (id: number) => projectDialog.open && recentEpoch === id;
async function listRecent() {
  if (!projectDialog.open) return;
  const epoch = ++recentEpoch;
  const recentList = el("recent");
  recentList.inert = btn("saveProject").inert = false;
  recentList.replaceChildren();
  try {
    await queued;
    if (!currentRead(epoch)) return;
    const items = await recent();
    if (!currentRead(epoch)) return;
    const groups = jobControls(
      items,
      () => currentRead(epoch) && !recentList.inert && !btn("saveProject").disabled,
      listRecent,
    );
    for (const item of items) {
      const div = document.createElement("div"),
        resume = document.createElement("button"),
        remove = document.createElement("button");
      resume.textContent = item.name + " · " + new Date(item.updated).toLocaleString();
      resume.onclick = async () => {
        if (!currentRead(epoch) || recentList.inert || btn("saveProject").disabled) return;
        recentList.inert = btn("saveProject").inert = true;
        el("storageStatus").textContent = "Opening saved project… Escape cancels.";
        try {
          await queued;
          if (!currentRead(epoch)) return;
          const stored = await recover(item.id);
          if (!currentRead(epoch)) return;
          projectDialog.close();
          await open(false, [], undefined, undefined, false, stored);
        } catch {
          if (currentRead(epoch)) el("storageStatus").textContent = "Unable to read this saved project.";
        } finally {
          if (epoch === recentEpoch) recentList.inert = btn("saveProject").inert = false;
        }
      };
      remove.textContent = "Forget";
      remove.onclick = async () => {
        if (!currentRead(epoch) || recentList.inert || btn("saveProject").disabled) return;
        if (
          !confirm("Remove this saved copy from this browser? Open tabs and original files stay intact.")
        )
          return;
        try {
          await queued;
          await forget(item);
          if (project?.id === item.id) {
            project = undefined;
            failed = false;
            btn("projects").classList.remove("failed");
            saveIndicator();
            btn("projects").title = "Recent projects";
            el("storageStatus").textContent = "Recovery is off.";
          }
          await listRecent();
        } catch (error) {
          el("storageStatus").textContent =
            error instanceof ProjectConflict
              ? "The saved copy changed. Check the refreshed list before removing it."
              : "Unable to remove this saved copy.";
          await listRecent();
        }
      };
      div.append(resume);
      div.append(groups.move(item, div), remove);
      recentList.append(div);
    }
    groups.filter();
  } catch {
    if (currentRead(epoch)) el("storageStatus").textContent = "Browser storage unavailable.";
  }
}
btn("projects").onclick = () => {
  if (!data) return;
  field("jobFind").value = "";
  (el("jobFilter") as HTMLSelectElement).value = "";
  field("projectName").value = project?.name ?? "";
  el("storageStatus").textContent = project?.conflict
    ? conflictMessage
    : failed
      ? "Last save failed. Save another copy."
      : project
        ? "Recovery on · " + project.name
        : "Recovery is off.";
  dialog("projectDialog").showModal();
  void listRecent();
};
function showSaveResult() {
  if (!projectDialog.open) return;
  const saveButton = btn("saveProject");
  const focused = document.activeElement;
  if (focused === document.body || focused === projectDialog) saveButton.focus({ preventScroll: true });
  if (document.activeElement === saveButton || document.activeElement === field("projectName"))
    el("storageStatus").scrollIntoView({ block: "nearest", inline: "nearest" });
}
btn("saveProject").onclick = async () => {
  if (!projectDialog.open || btn("saveProject").inert) return;
  const name = field("projectName").value.trim();
  if (!name) {
    el("storageStatus").textContent = "Enter a name for this project.";
    showSaveResult();
    return;
  }
  const prior = project;
  const copy: ActiveProject = { id: crypto.randomUUID(), name, revision: null };
  project = copy;
  btn("saveProject").disabled = true;
  await record(true);
  if (copy.revision === null && project === copy) {
    project = prior;
    if (prior && !prior.conflict) {
      const warning = "The new copy was not saved. Autosave still targets “" + prior.name + "”.";
      el("storageStatus").textContent = warning;
      if (!projectDialog.open && !dialog("notice").open) note("Could not save a copy", warning);
    } else if (!projectDialog.open && !dialog("notice").open) {
      note("Save failed", "The project was not saved. Keep this tab open and save a new copy.");
    }
    saveIndicator();
  }
  if (!failed) {
    field("jobFind").value = "";
    (el("jobFilter") as HTMLSelectElement).value = "";
  }
  await listRecent();
  btn("saveProject").disabled = false;
  showSaveResult();
};

importer.oncancel = (e) => {
  if (loading) e.preventDefault();
};
btn("open").onclick = () => {
  (el("importForm") as HTMLFormElement).reset();
  el("importMessage").textContent = "";
  importer.showModal();
};
btn("example").onclick = () => void open(true);
let practiceRequest = 0;
importer.addEventListener("close", () => {
  practiceRequest++;
  btn("practiceFiles").disabled = false;
});
btn("practiceFiles").onclick = async () => {
  const fields = ["newFile", "oldFile", "regFile"].map(field);
  const chosen = () => fields.some((f) => f.files?.length);
  const id = ++practiceRequest;
  if (chosen()) {
    el("importMessage").textContent = "Clear the file selection before using the coordination example.";
    return;
  }
  btn("practiceFiles").disabled = true;
  try {
    const files = await Promise.all(["coordination.pdf", "requirements.pdf"].map(sample));
    if (id !== practiceRequest || !importer.open || loading || chosen()) return;
    const transfer = new DataTransfer();
    for (const f of files) transfer.items.add(f);
    field("newFile").files = transfer.files;
    el("importMessage").textContent =
      "Alder Court · drawings and specifications. Choose Open set, then press N for Document insights.";
  } catch {
    if (id === practiceRequest && importer.open)
      el("importMessage").textContent = "Example files unavailable. Try again or select local PDFs.";
  } finally {
    if (id === practiceRequest && !loading) btn("practiceFiles").disabled = false;
  }
};
el("importForm").onsubmit = (e) => {
  e.preventDefault();
  const file = (id: string) => field(id).files?.[0];
  if (file("regFile") && !file("oldFile")) {
    el("importMessage").textContent = "Choose the base PDF to check this register.";
    return;
  }
  void open(false, Array.from(field("newFile").files ?? []), file("oldFile"), file("regFile"));
};
function inspect() {
  if (!data || showingBase || loading) return;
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
  data.original.forEach((p, i) => {
    pair.add(
      new Option(
        "Page " + p.page + " · " + (p.label.id || "Unknown") + " · Rev " + (p.label.rev || "?"),
        String(i + 1),
      ),
    );
  });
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
  const row = rows()[selected];
  if (selectedBase(row, d) !== selectedBase(row, decisions.get(selected))) alignments.delete(selected);
  if (Object.values(d).some(Boolean)) decisions.set(selected, d);
  else decisions.delete(selected);
  data.dirty = true;
  dialog("inspector").close();
  query.value = "";
  list();
  choose(selected);
  if (narrow.matches) drawer(false);
};
btn("export").onclick = () => {
  const csv = exportCSV(data.result.list, decisions, data.result.issues, alignments);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "plan-review.csv";
  a.click();
  data.dirty = false;
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
window.onbeforeunload = (e) => {
  if (atRisk()) {
    e.preventDefault();
    e.returnValue = true;
  }
};
installMenus(({ kind, index }) => {
  if (loading || !data) return [];
  const owner = data;
  const page = kind === "sheet" ? pages()[index] : pages()[selected];
  const tab = kind === "tab" ? tabs[index] : owner;
  if (!tab || !page) return [];
  const run = (action: () => void) => () => {
    if (loading || data !== owner || !tabs.includes(tab)) return;
    if (tab !== data) activate(tab);
    if (kind === "sheet") {
      if (pages()[index] !== page) return;
      // A row names its own revision, even when the viewer shows its paired original.
      if (selected !== index || (!showingBase && activeMode() === "original")) choose(index);
      if (narrow.matches) drawer(false);
    }
    action();
  };
  const tool = (label: string, id: string, shortcut?: string, disabled = false) => ({
    label,
    shortcut: workspaceUI.shortcuts() ? shortcut : undefined,
    disabled,
    run: run(() => btn(id).click()),
  });
  const show = {
    label: kind === "tab" ? "Switch to document" : "Open sheet",
    run: run(() => el("stage").focus()),
  };
  const properties = {
    label: "Sheet properties",
    shortcut: workspaceUI.shortcuts() ? "P" : undefined,
    run: run(() => workspaceUI.properties(true, true)),
  };
  if (kind === "tab")
    return [
      show,
      properties,
      tool("Find across documents", "find"),
      tool("Organize pages", "pagesTool"),
      tool("Split view", "split"),
    ];
  const bookmark = tool(page.bookmark ? "Remove bookmark" : "Bookmark page", "bookmark");
  if (kind === "sheet")
    return [
      show,
      bookmark,
      properties,
      tool("Review incoming page", "review", undefined, showingBase),
      tool("Mark up", "markup", "M"),
      tool("Measure", "takeoff", "Q"),
    ];
  return [
    tool("Fit sheet", "fit", "F"),
    tool("Fit width", "width", "W"),
    tool("Rotate clockwise", "rotate", "T"),
    properties,
    tool("Mark up", "markup", "M"),
    tool("Measure", "takeoff", "Q"),
    tool("Visual search", "symbols", "V"),
    tool("Align revisions", "align", "A", btn("align").disabled),
  ];
});
document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  if (
    data &&
    !loading &&
    !document.querySelector("dialog[open]") &&
    (e.metaKey || e.ctrlKey) &&
    !e.altKey &&
    e.key.toLowerCase() === "s"
  ) {
    e.preventDefault();
    if (e.repeat) return;
    if (!project || failed || project.conflict || e.shiftKey) btn("projects").click();
    else void record();
    return;
  }
  if (
    !data ||
    loading ||
    document.querySelector("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target instanceof HTMLSelectElement ||
    e.target instanceof HTMLTextAreaElement ||
    e.target instanceof HTMLInputElement
  )
    return;
  if (e.shiftKey && e.key.toLowerCase() === "w") {
    e.preventDefault();
    btn("wsOpen").click();
    return;
  }
  if (!workspaceUI.shortcuts() && e.key.length === 1) return;
  const commands: Record<string, () => void> = {
    p: () => btn("wsPropsToggle").click(),
    arrowleft: () => step(-1),
    arrowright: () => step(1),
    f: () => fit(),
    w: () => fit(true),
    t: () => btn("rotate").click(),
    a: () => btn("align").click(),
    m: () => btn("markup").click(),
    q: () => btn("takeoff").click(),
    d: () => btn("control").click(),
    v: () => btn("symbols").click(),
    j: startRoom,
    n: analyzeDocuments,
    i: () => btn("drawer").click(),
    r: () => btn("focus").click(),
    "?": () => btn("help").click(),
    "0": () => fit(),
    "+": () => zoom(1.25),
    "=": () => zoom(1.25),
    "-": () => zoom(0.8),
    escape: () => {
      if (!workspaceUI.escape()) fit();
    },
  };
  const run = commands[e.key.toLowerCase()];
  if (run) {
    e.preventDefault();
    run();
  }
});
void open(true);
