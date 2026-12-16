import type { Mark } from "./mark-types.js";
import { issuePages, type Book } from "./session.js";
import { issueRows, syncIssues, validateIssues } from "./issue-model.js";
import { issueReport } from "./issue-reports.js";
import { IssuePanel } from "./issue-panel.js";
import { issueSettings, issueProperties } from "./issue-forms.js";
import { blankIssues, type Issue, type IssueBook, type IssueRow, type Report } from "./issue-types.js";
import { btn, el } from "./viewer.js";

type Hooks = {
  selection: () => { page: number; ids: string[] };
  locate: (page: number, mark: Mark) => void;
  message: (text: string) => void;
  changed: () => void;
};
// Keep provisional numbering across modal reopenings without upgrading a project
// just for reading it. A successful export or edit commits this sequence.
const previews = new WeakMap<Book["pages"], IssueBook>();
export function issueRegister(source: Book, hooks: Hooks, signal: AbortSignal) {
  const prop = source.original ? "originalIssues" : "incomingIssues";
  const pages = () => issuePages(source.tab, source.original);
  const host = el("issueHost"),
    toggle = btn("mIssues"),
    stop = btn("mStopIssues");
  let panel: IssuePanel | undefined, job: AbortController | undefined;
  let lastPage = 0;
  let book = source.tab[prop] ?? previews.get(source.pages) ?? blankIssues(),
    cache: IssueRow[] | undefined;
  function list() {
    cache ??= issueRows(book, pages());
    return cache;
  }
  function lookup(key: string) {
    const row = list().find((r) => r.key === key);
    if (!row) throw Error("The selected markup is no longer visible.");
    return row;
  }
  function view() {
    const selected = hooks.selection();
    return {
      book,
      rows: list(),
      page: selected.page,
      selected: selected.ids.map((id) => selected.page + ":" + id),
      file: source.name,
    };
  }
  function cancel() {
    if (job) {
      job.abort();
      job = undefined;
      stop.hidden = true;
    }
  }
  function filterChanged() {
    if (!job) return;
    cancel();
    hooks.message("Report canceled after a change. Check the filters before exporting again.");
  }
  function save(next: IssueBook) {
    validateIssues(next, pages());
    cancel();
    previews.delete(source.pages);
    source.tab[prop] = book = next;
    cache = undefined;
    hooks.changed();
    panel?.refresh();
    hooks.message(
      "Issue register updated. Save through Projects to keep it. Reports include all fields and comments.",
    );
  }
  function update(key: string, i: Issue) {
    const entries = new Map(book.entries);
    entries.set(key, i);
    save({ ...book, entries });
  }
  function guard(act: () => void) {
    try {
      act();
    } catch (e) {
      hooks.message(e instanceof Error ? e.message : "Could not apply the change.");
      panel?.refresh();
    }
  }
  async function download(format: "csv" | "xml" | "pdf", report: Report) {
    cancel();
    const token = new AbortController();
    job = token;
    stop.hidden = false;
    hooks.message("Preparing a report with all fields and comments from matching visible markups…");
    try {
      const blob = await issueReport(format, report, token.signal);
      if (token.signal.aborted) return;
      if (!source.tab[prop]) {
        job = undefined;
        stop.hidden = true;
        save(book);
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "plan-review-issues." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      hooks.message(
        "Prepared " +
          report.rows.length +
          " issue(s) with all fields and comments. Save a project to retain IDs.",
      );
    } catch (e) {
      if (!token.signal.aborted)
        hooks.message(e instanceof Error ? e.message : "Could not export the issue list.");
    } finally {
      if (job === token) cancel();
    }
  }
  stop.addEventListener(
    "click",
    () => {
      cancel();
      hooks.message("Report canceled.");
    },
    { signal },
  );
  function close() {
    cancel();
    panel?.destroy();
    panel = undefined;
    cache = undefined;
    host.hidden = true;
    toggle.setAttribute("aria-pressed", "false");
    if (!signal.aborted) toggle.focus();
  }
  function open() {
    // Read-only inspection must not upgrade a v1–3 project. Keep provisional
    // IDs local until an issue, status or register setting is saved.
    book = syncIssues(book, pages());
    if (!source.tab[prop] && book.entries.size) previews.set(source.pages, book);
    host.hidden = false;
    toggle.setAttribute("aria-pressed", "true");
    panel = new IssuePanel(host, view, {
      close,
      edit: (key) => guard(() => issueProperties(book, lookup(key), (next) => update(key, next))),
      locate: (key) =>
        guard(() => {
          const row = lookup(key);
          if (host.classList.contains("expanded")) btn("iExpand").click();
          hooks.locate(row.page, row.mark);
          hooks.message("Issue #" + row.issue.number + " · " + row.issue.subject + " · p. " + row.page);
        }),
      settings: () => issueSettings(book, save),
      filterChanged,
      columns: (columns) => guard(() => save({ ...book, columns })),
      status: (key, status) =>
        guard(() => update(key, { ...lookup(key).issue, status, modified: Date.now() })),
      export: (format, report) => void download(format, report),
    });
    hooks.message("Visible layers only. Reports include all fields and comments. Save with Projects.");
  }
  toggle.addEventListener(
    "click",
    () =>
      guard(() => {
        if (panel) close();
        else open();
      }),
    { signal },
  );
  signal.addEventListener("abort", close, { once: true });
  return {
    refresh: () => {
      const page = hooks.selection().page;
      if (page !== lastPage) {
        lastPage = page;
        filterChanged();
      }
      panel?.refresh();
    },
    drawingChanged() {
      cancel();
      cache = undefined;
      if (panel || source.tab[prop] || previews.has(source.pages)) {
        book = syncIssues(book, pages());
        previews.delete(source.pages);
        source.tab[prop] = book;
      }
    },
  };
}
