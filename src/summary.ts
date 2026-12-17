import { describeComparison, summaryRaster } from "./comparison.js";
import type { Settings } from "./comparison-types.js";
import { collect, signature, states } from "./insight-review.js";
import type { Sheet } from "./pdf.js";
import { books, type Tab } from "./session.js";
import {
  classify,
  meeting,
  bounds,
  sourceLabel,
  textFacts,
  type SummarySheet,
  type Citation,
  type Fact,
} from "./summary-evidence.js";
import { summaryCSV, summaryPDF } from "./summary-output.js";
import { btn, el } from "./viewer.js";

const journals = new WeakMap<Tab, { signature: string; decisions: Map<string, string> }>();
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(name: string, action: () => void) {
  const b = make("button", name);
  b.onclick = action;
  return b;
}
function citation(s: Sheet, role: Citation["role"], file: File): Citation {
  return {
    role,
    file: file.name,
    fingerprint: s.doc.fingerprints.filter(Boolean).join("/"),
    page: s.page,
    sheet: s.label.id,
    rev: s.label.rev,
    crop: s.box,
    rotation: s.rotation,
  };
}
const comparisonOptions = (): Settings => ({
  original: true,
  incoming: true,
  opacity: 1,
  clouds: true,
  threshold: (el("threshold") as HTMLInputElement).valueAsNumber,
  minPixels: (el("minPixels") as HTMLInputElement).valueAsNumber,
});
export function openSummary(tab: Tab, navigate: (original: boolean, index: number) => void) {
  const dialog = el("addendumSummary") as HTMLDialogElement;
  if (!dialog || dialog.open) return;
  const status = el("summaryStatus"),
    brief = el("meetingBrief"),
    register = el("summaryRows"),
    stop = btn("summaryStop"),
    csv = btn("summaryCSV"),
    pdf = btn("summaryPDF"),
    download = el("summaryDownload") as HTMLAnchorElement;
  const controller = new AbortController(),
    signal = controller.signal;
  let rendering: AbortController | undefined,
    model: AbortController | undefined,
    saving: AbortController | undefined;
  const drawings = books([tab]),
    { pages, omitted } = collect(drawings);
  const index = new Map(pages.map((p) => [p.doc + "/" + p.page, p]));
  const originalDoc = drawings.findIndex((b) => b.original),
    incomingDoc = drawings.findIndex((b) => !b.original);
  const options = comparisonOptions();
  const configKey = () =>
    JSON.stringify([Array.from(tab.decisions), Array.from(tab.alignments), tab.result, comparisonOptions()]);
  const initialKey = configKey();
  // A queued OCR operation can finish while this modal is open. Retain value
  // references so checking for a changed source does not rehash large PDFs.
  const inputs = [...tab.original, ...tab.incoming].map((p) => [p, p.ocr, p.text] as const);
  const source = tab.source;
  const current = () =>
    tab.source === source &&
    inputs.every(([p, ocr, text]) => p.ocr === ocr && p.text === text) &&
    configKey() === initialKey;
  const rows: SummarySheet[] = [];
  let highlights: Fact[] = [];
  let headline: Fact[] = [],
    decisions = new Map<string, string>(),
    complete = false,
    modelLine = "";
  function clearDownload() {
    if (download.hasAttribute("href")) URL.revokeObjectURL(download.href);
    download.removeAttribute("href");
    download.hidden = true;
  }
  function expire() {
    if (signal.aborted) return;
    controller.abort();
    model?.abort();
    rendering?.abort();
    saving?.abort();
    brief.replaceChildren();
    register.replaceChildren();
    clearDownload();
    complete = false;
    stop.hidden = true;
    csv.disabled = pdf.disabled = true;
    status.textContent = "Source evidence changed. Close and summarize the current drawings again.";
  }
  function valid() {
    if (!current()) expire();
    return dialog.open && !signal.aborted;
  }
  function resetExport() {
    saving?.abort();
    clearDownload();
    csv.disabled = pdf.disabled = !complete;
  }
  function showSource(c: Citation) {
    if (!valid()) return;
    dialog.close();
    navigate(c.role === "Original", c.page - 1);
  }
  function refs(f: Fact, parent: HTMLElement) {
    for (const c of f.sources) {
      const wrap = make("div");
      wrap.className = "summarySource";
      wrap.append(button(sourceLabel(c), () => showSource(c)));
      if (c.line) wrap.append(make("blockquote", c.line.text));
      parent.append(wrap);
    }
  }
  function review(f: Fact) {
    const control = make("select");
    control.setAttribute("aria-label", "Review " + f.id);
    for (const s of states) control.add(new Option(s, s));
    control.value = decisions.get(f.id) ?? states[0];
    control.onchange = () => {
      if (valid()) {
        decisions.set(f.id, control.value);
        resetExport();
      }
    };
    return control;
  }
  async function showRegion(row: SummarySheet, holder: HTMLElement, regionIndex: number) {
    if (!valid()) return;
    rendering?.abort();
    const task = new AbortController();
    rendering = task;
    holder.textContent = "Rendering source crop…";
    try {
      const { overlay, page } = await summaryRaster(
        describeComparison(tab, row.page.incomingPage - 1, true),
        options,
        task.signal,
        true,
      );
      if (!valid() || task.signal.aborted || !overlay) return;
      const r = page.regions[regionIndex];
      if (!r) throw Error();
      const margin = Math.max(60, Math.ceil(Math.max(r.w, r.h) * 0.25)),
        x = Math.max(0, r.x - margin),
        y = Math.max(0, r.y - margin);
      const crop = make("canvas");
      crop.width = Math.min(overlay.width - x, r.x + r.w + margin - x);
      crop.height = Math.min(overlay.height - y, r.y + r.h + margin - y);
      crop.getContext("2d")!.drawImage(overlay, -x, -y);
      overlay.width = overlay.height = 0;
      crop.setAttribute(
        "aria-label",
        "Original and incoming overlay, " + r.kind.toLowerCase() + " linework, region " + (regionIndex + 1),
      );
      holder.replaceChildren(
        crop,
        make("p", row.page.alignment + " · Blue added / red removed. Compare the issued sheets."),
      );
    } catch {
      if (valid() && !task.signal.aborted)
        holder.textContent = "Source crop unavailable. Open the original and incoming pages.";
    } finally {
      if (rendering === task) rendering = undefined;
    }
  }
  function showRegister() {
    register.replaceChildren(make("h3", "Sheet register"));
    for (const r of rows) {
      const article = make("article"),
        header = make("div");
      header.className = "summaryRowHead";
      const title = make("h4", r.page.id + " · " + r.status);
      header.append(make("span", "p. " + r.page.incomingPage), title, review(r.statement));
      article.append(header, make("p", r.statement.text));
      if (r.cautions.length) article.append(make("p", r.cautions.join(" ")));
      const details = make("details"),
        summary = make("summary", "Inspect source · " + r.statement.id);
      details.append(summary);
      refs(r.statement, details);
      if (r.page.regions.length) {
        const select = make("select");
        select.setAttribute("aria-label", "Change region for " + r.page.id);
        let largest = 0;
        r.page.regions.forEach((g, i) => {
          select.add(new Option("Region " + (i + 1) + " · " + g.kind + " linework", String(i)));
          const prior = r.page.regions[largest];
          if (g.added + g.removed > prior.added + prior.removed) largest = i;
        });
        select.selectedIndex = largest;
        const preview = make("div");
        preview.className = "summaryCrop";
        select.onchange = () => void showRegion(r, preview, select.selectedIndex);
        details.append(select, preview);
        details.ontoggle = () => {
          if (details.open && !preview.querySelector("canvas"))
            void showRegion(r, preview, select.selectedIndex);
        };
      }
      article.append(details);
      for (const f of r.details) {
        const group = make("details"),
          name = make("summary", f.text);
        group.append(name, review(f));
        refs(f, group);
        article.append(group);
      }
      article.dataset.page = String(r.page.incomingPage);
      register.append(article);
    }
  }
  function meetingList(facts: Fact[], heading: string) {
    brief.append(make("h3", heading));
    const ul = make("ul");
    for (const f of facts) {
      const li = make("li"),
        source = f.sources.find((s) => s.role === "Incoming")!;
      const link = button(f.text, () => {
        const row = register.querySelector<HTMLElement>('article[data-page="' + source.page + '"]');
        const target =
          Array.from(row?.querySelectorAll("details") ?? []).find(
            (d) => d.querySelector("summary")?.textContent === f.text,
          ) ?? row?.querySelector("details");
        if (target) {
          target.open = true;
          target.querySelector("summary")?.focus();
          target.scrollIntoView({ block: "nearest" });
        }
      });
      li.append(link);
      ul.append(li);
    }
    brief.append(ul);
  }
  const coverage = () =>
    rows.length +
    (rows.length === 1 ? " incoming page · " : " incoming pages · ") +
    rows.filter((r) => r.compared).length +
    " visually compared · " +
    rows.filter((r) => !r.compared).length +
    " skipped. " +
    (omitted ? omitted + " source pages outside the text index. " : "");
  async function useModel(candidates: Fact[]) {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="plan-review-local-ai"]');
    if (
      !meta?.content ||
      location.protocol !== "http:" ||
      !["localhost", "127.0.0.1"].includes(location.hostname)
    ) {
      modelLine = "Standard evidence report. Local AI is available in the Windows AI editions.";
      return;
    }
    model = new AbortController();
    const modelSignal = model.signal;
    stop.hidden = false;
    stop.textContent = "Stop local AI";
    const usable = candidates
      .map((f) => ({
        id: f.id,
        text:
          f.text +
          f.sources
            .filter((s) => s.line && !f.text.includes(s.line.text))
            .map((s) => " · " + s.role + ": " + s.line!.text)
            .join(""),
      }))
      .filter((f) => f.text.length <= 400);
    const eligible = usable.slice(0, 18);
    const selected: Fact[] = [];
    let verifySource = false;
    try {
      for (let offset = 0; offset < eligible.length; offset += 6) {
        if (!valid()) return;
        const batch = eligible.slice(offset, offset + 6);
        status.textContent =
          coverage() +
          "Preparing local AI highlights · batch " +
          (offset / 6 + 1) +
          " of " +
          Math.ceil(eligible.length / 6);
        const response = await fetch("/local-ai", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Plan-Review-Session": meta.content,
          },
          body: JSON.stringify({ action: "summarize", evidence: batch }),
          signal: modelSignal,
          redirect: "error",
          cache: "no-store",
          credentials: "omit",
        });
        if (!response.ok)
          throw Error(
            response.status === 409
              ? "Local AI is busy."
              : response.status === 422
                ? "Local AI returned unverified references."
                : "Local AI is unavailable.",
          );
        const result = await response.json();
        if (
          !Array.isArray(result.sourceIds) ||
          !result.sourceIds.length ||
          result.sourceIds.length > batch.length ||
          new Set(result.sourceIds).size !== result.sourceIds.length ||
          result.sourceIds.some((id: unknown) => !batch.some((f) => f.id === id))
        )
          throw Error("Local AI returned unverified references.");
        const ids: string[] = result.sourceIds;
        if (
          result.summary !== ids.map((id) => batch.find((f) => f.id === id)!.text).join(" ") ||
          !["", "Verify the cited source on the issued drawing."].includes(result.fieldCheck)
        )
          throw Error("Local AI returned unverified references.");
        verifySource ||= result.fieldCheck !== "";
        for (const id of ids) selected.push(candidates.find((f) => f.id === id)!);
      }
      if (!valid() || modelSignal.aborted) return;
      if (selected.length) meetingList(selected.slice(0, 6), "Qwen3 · meeting highlights");
      if (verifySource)
        brief.append(make("p", "Field check · Verify the cited source on the issued drawing."));
      highlights = selected.slice(0, 6);
      modelLine =
        "Qwen3 selected highlights from " + eligible.length + " of " + candidates.length + " evidence items.";
      resetExport();
    } catch (e) {
      modelLine =
        (modelSignal.aborted
          ? "Local AI cancelled."
          : e instanceof Error && e.message.startsWith("Local AI")
            ? e.message
            : "Local AI unavailable.") + " Standard evidence report ready.";
    } finally {
      stop.hidden = true;
      model = undefined;
    }
  }
  async function generate() {
    const hash = await signature(drawings, pages, signal);
    if (!valid()) return;
    const key = hash + initialKey,
      prior = journals.get(tab);
    decisions = prior?.signature === key ? prior.decisions : new Map();
    journals.set(tab, { signature: key, decisions });
    for (let i = 0; i < tab.incoming.length; i++) {
      signal.throwIfAborted();
      status.textContent = "Checking incoming page " + (i + 1) + " of " + tab.incoming.length + "…";
      const d = describeComparison(tab, i, true);
      let p = d.page,
        skip = d.skip;
      try {
        p = (await summaryRaster(d, options, signal)).page;
      } catch {
        signal.throwIfAborted();
        skip = "Visual comparison unavailable. Inspect both source pages";
      }
      const after = citation(d.next, "Incoming", tab.source.incoming);
      // A skipped duplicate may carry an original candidate from the review UI.
      // Do not present that proposed original as a verified source pair.
      const before =
        d.base && tab.source.original && d.identityChecked
          ? citation(d.base, "Original", tab.source.original)
          : undefined;
      const { facts, cautions } = textFacts(
        before ? index.get(originalDoc + "/" + before.page) : undefined,
        index.get(incomingDoc + "/" + after.page),
        before,
        after,
        d.identityChecked,
      );
      const state = classify(tab.result.list[i], tab.decisions.get(i), p, skip);
      if (skip) cautions.push("Visual comparison skipped · " + skip + ".");
      else
        cautions.push(
          p.alignment +
            ". " +
            (p.regions.length
              ? p.regions.length + (p.truncated ? "+" : "") + " changed regions."
              : "No linework differences above the current filters."),
        );
      if (p.truncated) cautions.push("Region list truncated.");
      const comparisonSource =
        before ??
        (state.status === "Check revision" && d.base && tab.source.original
          ? citation(d.base, "Original", tab.source.original)
          : undefined);
      const statement = {
        id: "P" + (i + 1),
        text: state.text,
        sources: comparisonSource ? [comparisonSource, after] : [after],
      };
      const row: SummarySheet = {
        page: p,
        status: state.status,
        compared: !skip,
        statement,
        details: facts,
        cautions,
        rev: tab.decisions.get(i)?.rev || d.next.label.rev,
        registration: JSON.stringify({
          fit: d.fit ?? null,
          threshold: options.threshold,
          minPixels: options.minPixels,
        }),
      };
      rows.push(row);
      if (i % 12 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!valid()) return;
    complete = true;
    const statements = meeting(rows);
    headline = statements.filter((f) => f.text.length <= 400).slice(0, bounds.meeting);
    meetingList(headline, "Meeting summary");
    if (statements.length > headline.length)
      brief.append(make("p", "Additional evidence appears in the sheet register."));
    showRegister();
    stop.hidden = true;
    resetExport();
    await useModel(statements);
    if (valid()) status.textContent = coverage() + modelLine;
  }
  async function report(asPDF: boolean) {
    if (!complete || !valid() || saving) return;
    clearDownload();
    const task = new AbortController();
    saving = task;
    csv.disabled = pdf.disabled = true;
    try {
      const blob = asPDF
        ? await summaryPDF(rows, decisions, headline, highlights, task.signal)
        : summaryCSV(rows, decisions, headline, highlights);
      if (!valid() || task.signal.aborted) return;
      download.href = URL.createObjectURL(blob);
      download.download = "addendum-change-brief." + (asPDF ? "pdf" : "csv");
      download.textContent = "Download " + (asPDF ? "PDF brief" : "CSV");
      download.hidden = false;
      download.focus();
    } catch {
      if (valid() && !task.signal.aborted) status.textContent = "Export failed. Retry or use CSV.";
    } finally {
      if (saving === task) {
        saving = undefined;
        if (valid()) csv.disabled = pdf.disabled = false;
      }
    }
  }
  brief.replaceChildren();
  register.replaceChildren();
  clearDownload();
  csv.disabled = pdf.disabled = true;
  stop.hidden = false;
  stop.textContent = "Cancel";
  stop.onclick = () => {
    if (model) model.abort();
    else dialog.close();
  };
  csv.onclick = () => void report(false);
  pdf.onclick = () => void report(true);
  btn("summaryClose").onclick = () => dialog.close();
  dialog.showModal();
  status.textContent = "Reading source identities…";
  const watcher = window.setInterval(() => {
    if (!signal.aborted && !current()) expire();
  }, 750);
  dialog.onclose = () => {
    clearInterval(watcher);
    controller.abort();
    rendering?.abort();
    model?.abort();
    saving?.abort();
    clearDownload();
    register.replaceChildren();
    brief.replaceChildren();
    csv.onclick = pdf.onclick = stop.onclick = btn("summaryClose").onclick = null;
    dialog.onclose = null;
  };
  void generate().catch(() => {
    if (valid()) {
      status.textContent = "Unable to finish the source check. Close and retry.";
      stop.hidden = true;
    }
  });
}
