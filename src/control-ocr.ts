import { recognize } from "./find.js";
import type { Sheet } from "./pdf.js";
import type { Tab } from "./session.js";
import { btn, el } from "./viewer.js";

type Job = {
  page: Sheet;
  check: HTMLInputElement;
  result: HTMLTableCellElement;
  text?: string;
  previous?: string;
};
export function batchOCR(
  tab: Tab,
  status: (message: string, error?: boolean) => void,
  save: () => void,
  lifetime: AbortSignal,
) {
  const source = el("dcOcrSource") as HTMLSelectElement,
    filter = el("dcOcrFilter") as HTMLSelectElement;
  const start = btn("dcRecognize"),
    apply = btn("dcApply"),
    rows = el("dcOcrRows");
  source.value = "incoming";
  source.disabled = !tab.original.length;
  filter.value = "scan";
  let jobs: Job[] = [];
  let ready = false;
  const pending = () => ready && jobs.some((j) => !!j.text);
  function discard() {
    jobs = [];
    ready = false;
    rows.replaceChildren();
  }
  let lastSource = source.value,
    lastFilter = filter.value;
  function update() {
    const count = jobs.filter((j) => j.check.checked).length;
    start.disabled = !count;
    apply.disabled = !count;
    if (ready)
      status(
        count +
          " of " +
          jobs.length +
          " selected. Verify text before applying. Existing OCR is replaced on selected pages.",
      );
    else
      status(
        jobs.length
          ? count + " page(s) selected for local recognition."
          : "No pages match. Choose another document or filter.",
      );
  }
  function populate() {
    ready = false;
    apply.hidden = true;
    start.hidden = false;
    rows.replaceChildren();
    jobs = [];
    for (const [role, pages] of [
      ["incoming", tab.incoming],
      ["original", tab.original],
    ] as const) {
      if (source.value !== "both" && source.value !== role) continue;
      for (const page of pages) {
        if (filter.value === "scan" && (page.text.trim() || page.ocr?.trim())) continue;
        const row = document.createElement("tr"),
          check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        check.setAttribute("aria-label", "Use " + role + " page " + page.page);
        check.onchange = update;
        row.insertCell().append(check);
        row.insertCell().textContent =
          (role === "original" ? "Original" : "Incoming") + " p. " + page.page;
        row.insertCell().textContent = page.label.id || "—";
        const result = row.insertCell();
        result.textContent = page.ocr
          ? "Has OCR · replace after review"
          : page.text.trim()
            ? "Embedded text"
            : "No searchable text";
        rows.append(row);
        jobs.push({ page, check, result, previous: page.ocr });
      }
    }
    update();
  }
  function select(all: boolean) {
    for (const job of jobs) if (!job.check.disabled) job.check.checked = all;
    update();
  }
  for (const input of [source, filter])
    input.addEventListener(
      "change",
      () => {
        if (pending() && !confirm("Discard unapplied OCR results?")) {
          source.value = lastSource;
          filter.value = lastFilter;
          return;
        }
        lastSource = source.value;
        lastFilter = filter.value;
        populate();
      },
      { signal: lifetime },
    );
  btn("dcOcrPick").addEventListener("click", () => select(true), { signal: lifetime });
  btn("dcOcrClear").addEventListener("click", () => select(false), { signal: lifetime });
  apply.addEventListener(
    "click",
    () => {
      if (!ready) return;
      const selected = jobs.filter((j) => j.check.checked && j.text);
      if (!selected.length) return;
      if (selected.some((j) => j.page.ocr !== j.previous)) {
        status("Page text changed. Run OCR again before applying.", true);
        return;
      }
      for (const j of selected) j.page.ocr = j.text;
      save();
      populate();
      status("Search updated for " + selected.length + " page(s). Use Find to check the results.");
    },
    { signal: lifetime },
  );
  async function run(signal: AbortSignal) {
    const selected = jobs.filter((j) => j.check.checked);
    let done = 0,
      found = 0;
    for (const j of jobs) {
      j.check.disabled = true;
      if (!j.check.checked) j.result.textContent = "Skipped";
    }
    for (const j of selected) {
      signal.throwIfAborted();
      status("Recognizing " + ++done + " / " + selected.length + "…");
      j.result.textContent = "Reading…";
      try {
        const text = await recognize(j.page, signal);
        signal.throwIfAborted();
        if (text.trim()) {
          found++;
          j.text = text;
          j.check.disabled = false;
          const more = document.createElement("details"),
            title = document.createElement("summary"),
            full = document.createElement("pre");
          title.textContent = text.replace(/\s+/g, " ").slice(0, 85) + (text.length > 85 ? "…" : "");
          full.textContent = text;
          more.append(title, full);
          j.result.replaceChildren(more);
          continue;
        }
        j.result.textContent = "No text found. Previous OCR preserved.";
      } catch {
        signal.throwIfAborted();
        j.result.textContent = "OCR failed. Check local language files.";
      }
      j.check.checked = false;
    }
    ready = true;
    start.hidden = true;
    apply.hidden = false;
    update();
    if (!found) status("No usable text. No changes. Change the filter to retry.", true);
  }
  return { populate, run, pending, discard };
}
