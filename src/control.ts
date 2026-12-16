import {
  entry,
  issueError,
  key,
  name,
  skipped,
  validateVersions,
  type Details,
  type SetVersion,
} from "./control-history.js";
import { references } from "./control-links.js";
import { batchOCR } from "./control-ocr.js";
import { produce } from "./control-pdf.js";
import { plan, choices } from "./control-plan.js";
import { outputReview } from "./control-preview.js";
import type { Choice, PickAction, Transfer } from "./control-types.js";
import type { Tab } from "./session.js";
import { btn, el } from "./viewer.js";

const input = (id: string) => el("dc" + id) as HTMLInputElement;
const select = (id: string) => el("dc" + id) as HTMLSelectElement;
const dialog = el("dc") as HTMLDialogElement;
const rows = el("dcRows") as HTMLTableSectionElement;
type Mode = "Plan" | "Inspect" | "History" | "Ocr";
function status(message: string, error = false) {
  el("dcStatus").dataset.error = String(error);
  el("dcStatus").textContent = message;
}
function details(): Details {
  return {
    kind: select("Kind").value as Details["kind"],
    number: input("Number").value.trim(),
    date: input("Date").value,
    subject: input("Scope").value.trim(),
    transfer: select("Transfer").value as Transfer,
    stamp: input("Stamp").value.trim(),
    labels: input("Labels").checked,
    flatten: input("Flatten").checked,
  };
}
function setDetails(v?: Details) {
  const now = new Date();
  select("Kind").value = v?.kind ?? "Drawing set";
  input("Number").value = v?.number ?? "";
  input("Date").value =
    v?.date ?? new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  input("Scope").value = v?.subject ?? "";
  select("Transfer").value = v?.transfer ?? "off";
  input("Stamp").value = v?.stamp ?? "";
  input("Labels").checked = v?.labels ?? true;
  input("Flatten").checked = v?.flatten ?? false;
}
function resolution(row: HTMLTableRowElement, action: PickAction) {
  row.dataset.mode = typeof action === "number" ? "replace" : action;
}
function reviewRows(tab: Tab, items: Choice[]) {
  rows.replaceChildren();
  const targets = tab.original.map(
    (p, i) => "Replace p. " + (i + 1) + " · " + (p.label.id || "—") + " r" + (p.label.rev || "—"),
  );
  for (const [i, c] of items.entries()) {
    const row = rows.insertRow(),
      num = String(i + 1);
    row.insertCell().textContent = num;
    const menu = document.createElement("select");
    menu.setAttribute("aria-label", "Action for incoming page " + num);
    for (const k of ["id", "rev"] as const) {
      const box = document.createElement("input");
      box.maxLength = k === "id" ? 64 : 32;
      box.setAttribute(
        "aria-label",
        (k === "id" ? "Sheet ID" : "Revision") + " for incoming page " + num,
      );
      box.value = c[k];
      box.autocomplete = "off";
      box.oninput = () => {
        c[k] = box.value;
        c.action = "review";
        if (targets.length > 60) collapse();
        else menu.value = "review";
        resolution(row, c.action);
        stats(items);
      };
      row.insertCell().append(box);
    }
    const populate = () => {
      menu.replaceChildren(
        new Option("Review required", "review"),
        new Option("Skip", "skip"),
        new Option("Add to end", "add"),
      );
      for (const [j, label] of targets.entries()) menu.add(new Option(label, String(j)));
      menu.value = String(c.action);
    };
    const collapse = () => {
      const a = c.action;
      menu.replaceChildren(
        new Option(
          typeof a === "number"
            ? targets[a]
            : a === "add"
              ? "Add to end"
              : a === "skip"
                ? "Skip"
                : "Review required",
          String(a),
        ),
      );
    };
    if (targets.length > 60) {
      // Avoid a quadratic option list on large sets. Expand one on focus.
      collapse();
      menu.onfocus = populate;
      menu.onblur = collapse;
    } else populate();
    menu.onchange = () => {
      const v = menu.value;
      c.action = /^\d+$/.test(v) ? Number(v) : (v as PickAction);
      resolution(row, c.action);
      stats(items);
    };
    row.insertCell().append(menu);
    row.insertCell().textContent = c.reason;
    resolution(row, c.action);
  }
  stats(items);
}
function stats(items: Choice[]) {
  const review = items.filter((c) => c.action === "review").length;
  const add = items.filter((c) => c.action === "add").length,
    skip = skipped(items).length;
  el("dcStats").textContent =
    items.length -
    add -
    skip -
    review +
    " replace · " +
    add +
    " add · " +
    skip +
    " skip · " +
    review +
    " to review";
  btn("dcSkip").disabled = !review;
  status(
    review
      ? "Resolve the highlighted rows or skip them to keep the originals."
      : "Ready to preview. Check any warnings before recording.",
  );
}

// Keep an unrecorded plan in this tab only. Reevaluate matching if Review changes.
const drafts = new WeakMap<Tab, { items: Choice[]; version: Details; links: boolean; basis: string[] }>();
let releasePrevious: (() => void) | undefined;
export function control(
  tab: Tab,
  save: () => void,
  open: (v: SetVersion, incoming?: File) => void,
  compare: () => void,
) {
  if (dialog.open) return;
  releasePrevious?.();
  const lifetime = new AbortController(),
    signal = lifetime.signal;
  const on = (id: string, fn: () => void) => btn("dc" + id).addEventListener("click", fn, { signal });
  let mode: Mode = "Plan";
  let draft: SetVersion | undefined;
  let busy: AbortController | undefined;
  const last = drafts.get(tab);
  const fresh = choices(tab);
  // Review notes do not change a match. Only reset affected rows on new
  // pairing, corrections, holds or changes to automatic duplicate checks.
  const basis = fresh.map((item, i) => {
    const d = tab.decisions.get(i);
    return JSON.stringify([item, d?.pair || "", d?.action || ""]);
  });
  const items = fresh.map((item, i) => (last && last.basis[i] === basis[i] ? last.items[i] : item));
  const output = outputReview(
    tab,
    (v, file) => {
      close();
      open(v, file);
    },
    status,
    signal,
  );
  const ocr = batchOCR(tab, status, save, signal);
  function close(native = false) {
    if (signal.aborted) return;
    if (!native && mode === "Ocr" && !busy && ocr.pending() && !confirm("Discard unapplied OCR results?"))
      return;
    drafts.set(tab, { basis, items, version: details(), links: input("Links").checked });
    busy?.abort();
    lifetime.abort();
    releasePrevious = undefined;
    if (dialog.open) dialog.close();
    setDetails();
    input("Links").checked = true;
    for (const id of ["dcOcrRows", "dcSource", "dcStatus", "dcRows", "dcStats"]) el(id).replaceChildren();
    working(false);
  }
  function working(value: boolean) {
    el("dcBody").inert = el("dcModes").inert = value;
    btn("dcBuild").disabled = value;
    if (value) btn("dcRecognize").disabled = true;
    btn("dcCancel").hidden = !value;
  }
  function change(next: Mode) {
    const leavingPreview = mode === "Inspect";
    output.clear();
    draft = undefined;
    if (mode === "Ocr" && next !== "Ocr") ocr.discard();
    mode = next;
    for (const key of ["Plan", "Inspect", "History", "Ocr"]) el("dc" + key).hidden = next !== key;
    for (const [id, view] of [
      ["Setup", "Plan"],
      ["Versions", "History"],
      ["Read", "Ocr"],
    ])
      btn("dc" + id).setAttribute("aria-pressed", String(next === view));
    btn("dcBuild").hidden = next !== "Plan";
    btn("dcBack").hidden = next !== "Inspect";
    btn("dcRecord").hidden = btn("dcRecognize").hidden = btn("dcApply").hidden = true;
    el("dcBody").scrollTop = 0;
    if (next === "Plan") stats(items);
    if (next === "History") {
      output.history((v) => {
        change("Inspect");
        output.inspect(v);
      });
      status("Version history is local to this document tab.");
    }
    if (next === "Ocr") ocr.populate();
    if (leavingPreview && next !== "Inspect") btn(next === "Plan" ? "dcBuild" : "dcVersions").focus();
  }
  function go(next: Mode) {
    if (mode === next) return;
    if (mode === "Ocr" && ocr.pending() && !confirm("Discard unapplied OCR results?")) return;
    change(next);
  }
  async function build(token: AbortSignal) {
    const v = details(),
      error = issueError(v, tab.versions ?? []);
    if (error) {
      status(error, true);
      return;
    }
    const result = plan(tab, items, v.transfer);
    if (result.errors.length) {
      status(result.errors.join("\n"), true);
      return;
    }
    status("Checking drawing references…");
    const linked = input("Links").checked;
    const refs = linked ? await references(result.current, token) : { links: [], unresolved: [] };
    token.throwIfAborted();
    status("Preparing current set…");
    const current = await produce(tab, result.current, { ...v, links: refs.links }, token);
    token.throwIfAborted();
    status("Preparing superseded sheets…");
    const old = result.superseded.length
      ? await produce(tab, result.superseded, { ...v, stamp: "SUPERSEDED", links: [] }, token)
      : undefined;
    token.throwIfAborted();
    const counts = result.current.map(() => 0);
    for (const link of refs.links) counts[link.from]++;
    const options = { type: "application/pdf" };
    const version: SetVersion = {
      ...v,
      time: Date.now(),
      current: new File([current], name(v) + ".pdf", options),
      superseded: old ? new File([old], name(v) + "-superseded.pdf", options) : undefined,
      index: result.current.map((p, i) => entry(p, counts[i])),
      skipped: skipped(items),
    };
    validateVersions([version], tab);
    change("Inspect");
    draft = version;
    output.inspect(version, { warnings: result.warnings, refs, linked });
  }
  async function execute(job: (token: AbortSignal) => Promise<void>) {
    if (busy) return;
    busy = new AbortController();
    working(true);
    try {
      await job(busy.signal);
    } catch (error) {
      if (signal.aborted) return;
      if (busy.signal.aborted) {
        if (mode === "Ocr") ocr.populate();
        status("Cancelled. No changes applied.");
      } else {
        if (mode === "Ocr") ocr.populate();
        const message = error instanceof Error ? error.message : "";
        const safe =
          /^(?:Use up to 48|A reference is outside|Too many drawing references|Markup export too large|Markup outside|Export stopped)/.test(
            message,
          );
        status(
          safe
            ? message
            : "Cannot build this batch. Check the sources, page labels and output size. Originals are unchanged.",
          true,
        );
      }
    } finally {
      busy = undefined;
      if (!signal.aborted) {
        working(false);
        if (mode === "Inspect") select("View").focus();
        else if (mode === "Ocr") btn(btn("dcApply").hidden ? "dcRecognize" : "dcApply").focus();
        else btn("dcBuild").focus();
      }
    }
  }
  function record() {
    if (!draft || busy || btn("dcRecord").disabled) return;
    const error = issueError(draft, tab.versions ?? []);
    if (error) {
      status(error, true);
      return;
    }
    const v = { ...draft, time: Date.now() };
    tab.versions = [...(tab.versions ?? []), v];
    save();
    change("Inspect");
    output.inspect(v);
    setDetails();
    items.splice(0, items.length, ...choices(tab));
    reviewRows(tab, items);
    status(key(v) + " recorded in this tab. Download copies and save the project.");
  }
  function dismissControl() {
    if (busy) busy.abort();
    else if (mode === "Inspect") change(draft ? "Plan" : "History");
    else close();
  }
  // A repeated native dialog dismissal may be non-cancelable. Keep the
  // back/cancel command local and dispose state even on a platform close.
  releasePrevious = () => close(true);
  dialog.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) dismissControl();
    },
    { signal },
  );
  dialog.addEventListener(
    "cancel",
    (e) => {
      if (e.cancelable) {
        e.preventDefault();
        dismissControl();
      } else close(true);
    },
    { signal },
  );
  dialog.addEventListener(
    "close",
    () => {
      if (!dialog.open) close(true);
    },
    { signal },
  );
  on("Cancel", () => busy?.abort());
  on("Close", () => close());
  on("Setup", () => go("Plan"));
  on("Versions", () => go("History"));
  on("Read", () => go("Ocr"));
  on("Compare", () => {
    close();
    if (signal.aborted) compare();
  });
  on("Skip", () => {
    for (const c of items) if (c.action === "review") c.action = "skip";
    reviewRows(tab, items);
  });
  on("Build", () => void execute(build));
  on("Record", record);
  on("Back", () => change(draft ? "Plan" : "History"));
  on("Recognize", () => void execute(ocr.run));
  setDetails(last?.version);
  input("Links").checked = last?.links ?? true;
  btn("dcCompare").disabled = !tab.original.length;
  el("dcSource").textContent = [
    tab.source.issued?.name,
    tab.source.original?.name,
    tab.source.incoming.name,
  ]
    .filter(Boolean)
    .join("  /  ");
  el("dcCarry").hidden = !tab.original.length;
  change("Plan");
  reviewRows(tab, items);
  dialog.showModal();
}
