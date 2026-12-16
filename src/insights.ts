import { raster } from "./pdf.js";
import type { Book } from "./session.js";
import { categories, type Analysis, type Suggestion, type Line } from "./insight-types.js";
import { keyOf, pin, ref } from "./insight-source.js";
import {
  collect,
  pending,
  restore,
  serialize,
  signature,
  states,
  type Decision,
  type Journal,
} from "./insight-review.js";
import { cite, download, draft, summary } from "./insight-output.js";
import { train } from "./insight-rank.js";

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", name = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = name;
  return el;
}
function button(title: string, onClick: () => void, primary = false) {
  const b = make("button", title, primary ? "primary" : "");
  b.onclick = onClick;
  return b;
}
function select(label: string, values: [string, string][]) {
  const control = make("select");
  control.setAttribute("aria-label", label);
  control.append(...values.map(([value, name]) => new Option(name, value)));
  return control;
}

export function insights(books: Book[], navigate: (book: Book, index: number) => void) {
  const dialog = make("dialog");
  dialog.id = "insightDialog";
  dialog.setAttribute("aria-labelledby", "insightHeading");
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const { pages, omitted } = collect(books);
  let worker: Worker | undefined;
  let timeout = 0,
    serial = 0,
    disposed = false,
    dirty = false,
    busy = false;
  let base: Suggestion[] = [],
    pins: Suggestion[] = [],
    results: Suggestion[] | null = null;
  let selected: Suggestion | undefined;
  let journal: Journal = new Map();
  let hash: string | undefined;
  let render: AbortController | undefined;
  let showing = 50;
  let scores: Map<string, number> | null = null;
  const all = () => [...pins, ...base];
  const record = (f: Suggestion) => journal.get(keyOf(f)) ?? pending;
  const header = make("div", "", "diHeader");
  const title = make("h2", "Document insights");
  title.id = "insightHeading";
  const overview = make("div");
  const coverage = make("span", "Reading local text…");
  overview.append(title, coverage);
  const load = make("input");
  load.type = "file";
  load.hidden = true;
  load.accept = ".json";
  load.setAttribute("aria-label", "Open review JSON");
  const open = button("Open review", () => load.click());
  const save = button("Save review", () => void persist());
  const csv = button("Export CSV", () => {
    const list = filtered();
    if (!list.length) {
      say("No rows to export.");
      return;
    }
    download(summary(books, list, journal), "document-insights.csv");
    say(
      "Requested CSV for " +
        list.length +
        " results, one row per source. Check the download before sharing.",
    );
  });
  const done = button("Done", () => leave());
  header.append(overview, open, save, load, csv, done);
  const state = make("div", "", "diState");
  const caveat = make("div", "", "diWarning");
  const info = make("span", "Local suggestions · Verify against the issued documents.");
  const feedback = make("span");
  feedback.setAttribute("role", "status");
  const restart = button("Retry", start);
  const received = button("File received", () => {
    dirty = false;
    save.textContent = "Save review";
    received.hidden = true;
    say("Download confirmed by reviewer.");
  });
  received.hidden = true;
  state.append(info, feedback, received, restart);
  const tools = make("div", "", "diTools");
  const query = make("input");
  query.type = "search";
  query.spellcheck = false;
  query.maxLength = 240;
  query.autocomplete = "off";
  query.id = "diQuery";
  query.setAttribute("aria-label", "Ask about open documents");
  query.placeholder = "What is the lead time for EF-7?";
  const ask = button("Search", askQuestion, true);
  const clear = button("All findings", reset);
  const category = select("Finding category", [
    ["", "All categories"],
    ["search", "Saved excerpts"],
    ...Object.entries(categories).filter(([id]) => id !== "search"),
  ]);
  const status = select("Review status", [
    ["", "All decisions"],
    ...states.map((s): [string, string] => [s, s]),
  ]);
  const priority = button("Learn priorities", () => {
    if (scores) {
      scores = null;
      priority.setAttribute("aria-pressed", "false");
      say("Restored the standard order.");
      show();
      return;
    }
    scores = train(all(), journal);
    if (!scores) {
      say("Mark at least two findings Follow up and two Dismissed to train on this device.");
      return;
    }
    status.value = "Unreviewed";
    category.value = "";
    priority.setAttribute("aria-pressed", "true");
    say("Ranked unreviewed suggestions by similarity to your examples. No findings were removed.");
    show();
  });
  priority.setAttribute("aria-pressed", "false");
  priority.title =
    "Train a local relevance model from Follow up and Dismissed examples. Select again to reset.";
  tools.append(query, ask, clear, category, status, priority);
  const area = make("div", "", "diArea");
  const rail = make("section", "", "diRail");
  const count = make("strong");
  const list = make("div", "", "diList");
  list.setAttribute("aria-label", "Findings");
  rail.append(count, list);
  const review = make("section", "", "diReview");
  const paper = make("section", "", "diPaper");
  const board = make("div", "", "diBoard");
  const caption = make("div", "", "diCaption");
  const viewBar = make("div", "", "diView");
  const zoom = select("Source zoom", [
    ["1", "Fit page"],
    ["2", "2×"],
    ["4", "4×"],
  ]);
  const openSheet = button("Open source", () => {
    if (source && leave()) navigate(books[source.doc], source.page - 1);
  });
  const paperNote = make("span", "Source page");
  viewBar.append(paperNote, zoom, openSheet);
  paper.append(viewBar, board, caption);
  let source: Line | undefined;
  zoom.onchange = () => {
    if (source) void draw(source);
  };
  area.append(rail, review, paper);
  const footer = make(
    "div",
    "Review files contain decisions and draft questions. Keep them private. Projects do not save this review.",
    "diFooter",
  );
  dialog.append(header, tools, state, caveat, area, footer);
  document.body.append(dialog);
  function say(text: string) {
    feedback.textContent = text;
  }
  function guard(e: BeforeUnloadEvent) {
    if (dirty) {
      e.preventDefault();
      e.returnValue = true;
    }
  }
  window.addEventListener("beforeunload", guard);
  function cleanup() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener("beforeunload", guard);
    clearTimeout(timeout);
    worker?.terminate();
    render?.abort();
    lifetime.abort();
    dialog.remove();
  }
  function leave() {
    if (
      dirty &&
      !confirm(
        received.hidden
          ? "Leave without saving your latest review edits? Save review first to keep them."
          : "Confirm that your review download finished before leaving. Leave and discard the open copy?",
      )
    )
      return false;
    dialog.close();
    cleanup();
    return true;
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  dialog.onclose = cleanup;
  function lock(wait: boolean) {
    busy = wait;
    area.inert = wait;
    received.disabled = wait;
    open.disabled = save.disabled = csv.disabled = tools.inert = wait;
  }
  function problem() {
    if (disposed) return;
    worker?.terminate();
    worker = undefined;
    clearTimeout(timeout);
    lock(false);
    restart.hidden = false;
    ask.disabled = true;
    if (!base.length && !pins.length) {
      coverage.textContent = "Analysis interrupted";
      save.disabled = open.disabled = csv.disabled = true;
    }
    say(
      "Unable to finish local analysis. Retry or use a smaller set. Save existing review edits before leaving.",
    );
  }
  function request(input: object) {
    if (!worker) return;
    lock(true);
    const id = ++serial;
    clearTimeout(timeout);
    timeout = window.setTimeout(problem, 30000);
    try {
      worker.postMessage({ ...input, id });
    } catch {
      problem();
    }
  }
  function start() {
    if (disposed) return;
    worker?.terminate();
    restart.hidden = true;
    ask.disabled = false;
    say("Indexing locally…");
    try {
      const job = new Worker(new URL("./insight-worker.js", import.meta.url), { type: "module" });
      worker = job;
      job.onerror = job.onmessageerror = () => {
        if (job === worker) problem();
      };
      job.onmessage = ({
        data,
      }: {
        data: Analysis & { id: number; failed?: boolean; withoutText?: number };
      }) => {
        if (disposed || worker !== job || data.id !== serial) return;
        clearTimeout(timeout);
        if (data.failed) {
          problem();
          return;
        }
        lock(false);
        if (data.withoutText !== undefined) {
          base = data.findings;
          coverage.textContent =
            books.length +
            (books.length === 1 ? " PDF · " : " PDFs · ") +
            pages.length +
            (pages.length === 1 ? " page · " : " pages · ") +
            data.examined.toLocaleString() +
            (data.examined === 1 ? " text line" : " text lines");
          const warnings = [];
          if (omitted)
            warnings.push(
              omitted + (omitted === 1 ? " page" : " pages") + " omitted at the input limit.",
            );
          if (data.skipped)
            warnings.push(
              data.skipped + (data.skipped === 1 ? " text segment" : " text segments") + " skipped.",
            );
          if (data.truncated)
            warnings.push("Reached a result or line limit. Analyze fewer documents for full coverage.");
          if (data.withoutText)
            warnings.push(
              data.withoutText +
                (data.withoutText === 1 ? " page lacks" : " pages lack") +
                " usable text. Run OCR in Find and reopen insights.",
            );
          caveat.textContent = warnings.join(" ");
          reset();
          if (document.activeElement !== done) query.focus();
        } else {
          results = data.findings;
          say(
            data.truncated
              ? "Showing the first 100 matches. Narrow your question."
              : "Ranked excerpts from local text. Save an excerpt to draft an RFI.",
          );
          show();
          // A fast worker can reply before the browser blurs the inert search
          // field. Only Done remains interactive while the request is pending.
          if (document.activeElement !== done)
            (list.querySelector<HTMLButtonElement>(".diRow") ?? query).focus();
        }
      };
      request({ kind: "index", pages });
    } catch {
      problem();
    }
  }
  function askQuestion() {
    if (busy || !worker) return;
    const text = query.value.trim();
    if (!text) {
      reset();
      return;
    }
    say("Searching indexed text…");
    request({ kind: "ask", query: text });
  }
  query.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      askQuestion();
    }
  };
  query.oninput = () => {
    if (!query.value && results && !busy) reset();
  };
  function reset() {
    results = null;
    query.value = "";
    category.value = status.value = "";
    scores = null;
    priority.setAttribute("aria-pressed", "false");
    say("");
    show();
  }
  function filtered() {
    if (results) return results;
    const visible = all().filter(
      (f) =>
        (!category.value || category.value === f.category) &&
        (!status.value || record(f).status === status.value),
    );
    const cache = scores;
    if (cache) visible.sort((a, b) => (cache.get(keyOf(b)) ?? 0) - (cache.get(keyOf(a)) ?? 0));
    return visible;
  }
  function show(preferred?: Suggestion) {
    category.disabled = status.disabled = priority.disabled = !!results;
    showing = 50;
    list.scrollTop = 0;
    const items = filtered();
    selectItem(preferred && items.includes(preferred) ? preferred : items[0]);
  }
  category.onchange = status.onchange = () => show();
  function refreshList() {
    const rows = filtered();
    const focusedRow = list.contains(document.activeElement);
    const offset = list.scrollTop;
    count.textContent = (results ? "Search results" : "Review queue") + " · " + rows.length;
    list.replaceChildren();
    for (const f of rows.slice(0, showing)) {
      const l = f.evidence[0];
      const row = button("", () => selectItem(f));
      row.className = "diRow";
      row.setAttribute("aria-pressed", String(f === selected));
      const meta = make("div", categories[f.category] + (results ? "" : " · " + record(f).status));
      const compact = [
        l.sheet || (l.section && "§ " + l.section),
        books[l.doc].original ? "Original" : "Incoming",
        "p. " + l.page,
        l.ocr ? "OCR" : "",
        books[l.doc].name,
      ]
        .filter(Boolean)
        .join(" · ");
      const location = make("span", compact);
      location.title = cite(books, l);
      row.append(meta, make("strong", f.title), location);
      list.append(row);
    }
    if (rows.length > showing)
      list.append(
        button("Show more", () => {
          showing += 50;
          refreshList();
        }),
      );
    if (!rows.length)
      list.append(
        make(
          "p",
          results
            ? "No matching text. Check identifiers, simplify the question or review OCR coverage."
            : "No matching findings. Try another filter or search the source text.",
        ),
      );
    list.scrollTop = offset;
    if (focusedRow)
      list.querySelector<HTMLButtonElement>(".diRow[aria-pressed=true]")?.focus({ preventScroll: true });
  }
  async function draw(l: Line) {
    render?.abort();
    const lifetime = new AbortController();
    render = lifetime;
    const sheet = books[l.doc].pages[l.page - 1];
    source = l;
    paper.hidden = false;
    openSheet.disabled = false;
    caption.textContent = cite(books, l);
    board.textContent = "Rendering…";
    const multiplier = Number(zoom.value);
    const scale = Math.min(
      3,
      (1300 * multiplier) / Math.max(sheet.width, sheet.height),
      Math.sqrt(4390000 / (sheet.width * sheet.height)),
    );
    try {
      const canvas = await raster(
        sheet,
        { scale, w: sheet.width * scale, h: sheet.height * scale, x: 0, y: 0, angle: 0 },
        lifetime.signal,
      );
      if (disposed || lifetime.signal.aborted) return;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "Preview of " + caption.textContent);
      canvas.style.width = canvas.style.height = multiplier * 100 + "%";
      board.replaceChildren(canvas);
      board.scrollTo(0, 0);
    } catch {
      if (!disposed && !lifetime.signal.aborted)
        board.textContent = "Preview unavailable. Open the source page to inspect it.";
    }
  }
  function modified() {
    dirty = true;
    received.hidden = true;
    save.textContent = "Save review *";
  }
  function selectItem(item?: Suggestion) {
    selected = item;
    refreshList();
    review.replaceChildren();
    review.scrollTop = 0;
    render?.abort();
    source = undefined;
    zoom.value = "1";
    if (!item) {
      caption.textContent = "";
      board.replaceChildren();
      openSheet.disabled = true;
      review.append(
        make("h3", "Review local text"),
        make(
          "p",
          "Search open documents or choose All findings. A scan may need OCR. Absence of a suggestion does not establish compliance.",
        ),
      );
      return;
    }
    const subject = make(
      "div",
      results
        ? "Retrieved text"
        : item.category === "search"
          ? "Saved excerpt"
          : "Suggestion · " + categories[item.category],
      "diBadge",
    );
    review.append(subject, make("h3", item.title));
    if (item.value && item.category !== "link") review.append(make("p", item.value, "diCue"));
    const sources = make("div", "", "diSources");
    function activate(index: number) {
      for (const [i, b] of Array.from(sources.children).entries())
        b.setAttribute("aria-pressed", String(i === index));
      zoom.value = "1";
      void draw(item!.evidence[index]);
    }
    for (const [i, line] of item.evidence.entries()) {
      const citeButton = button("", () => activate(i));
      citeButton.append(make("strong", cite(books, line)), make("span", line.text));
      if (line.ocr) citeButton.append(make("em", "Check OCR against the page image."));
      sources.append(citeButton);
    }
    review.append(make("h4", "Source text · Select to preview"), sources);
    activate(0);
    if (results) {
      const line = item.evidence[0];
      const saved = pins.find((s) => ref(s.evidence[0]) === ref(line));
      const add = button(
        saved ? "Review saved excerpt" : "Save excerpt to queue",
        () => {
          if (!saved && pins.length >= 500) {
            say("500 saved excerpts reached. Start a separate review.");
            return;
          }
          const finding = saved ?? pin(line);
          if (!saved) {
            pins.unshift(finding);
            modified();
          }
          reset();
          show(finding);
          say("Excerpt is in the review queue. Save review to keep it.");
        },
        true,
      );
      review.append(add);
      return;
    }
    const form = make("div", "", "diForm");
    const id = keyOf(item);
    const initial = record(item);
    const choice = select(
      "Decision",
      states.map((s) => [s, s]),
    );
    choice.value = initial.status;
    choice.id = "diDecision";
    const decision = make("label", "Your decision");
    decision.append(choice);
    const label = make("label", "RFI question · Draft for review");
    const question = make("textarea");
    question.id = "diQuestion";
    question.spellcheck = false;
    question.autocomplete = "off";
    question.rows = 4;
    question.maxLength = 3500;
    question.value = initial.question ?? item.question;
    label.append(question);
    const submit = button(
      "Download RFI draft",
      () => download(draft(books, item, record(item)), "draft-rfi.txt"),
      true,
    );
    const revert = button("Reset question", () => {
      question.value = item.question;
      change();
    });
    submit.disabled = !question.value.trim();
    function change() {
      const next: Decision = { status: choice.value as Decision["status"] };
      if (question.value !== item!.question) next.question = question.value;
      if (next.status === pending.status && next.question === undefined) journal.delete(id);
      else journal.set(id, next);
      modified();
      submit.disabled = !question.value.trim();
    }
    question.oninput = change;
    choice.onchange = () => {
      change();
      if (scores) scores = train(all(), journal);
      priority.setAttribute("aria-pressed", String(!!scores));
      if (status.value && choice.value !== status.value) show();
      else refreshList();
    };
    const actions = make("div", "", "diActions");
    actions.append(submit, revert);
    form.append(
      decision,
      label,
      actions,
      make("p", "Check the wording, evidence and scope before issuing. Nothing is sent."),
    );
    review.append(form);
  }
  async function persist(file?: File) {
    if (busy || disposed) return;
    if (file && dirty && !confirm("Replace the current review decisions, drafts and saved excerpts?"))
      return;
    lock(true);
    say("Verifying source documents locally…");
    try {
      if (file && file.size > 80 * 1024 * 1024) throw Error();
      hash ??= await signature(books, pages, signal);
      signal.throwIfAborted();
      if (file) {
        const raw = await file.text();
        signal.throwIfAborted();
        const restored = restore(raw, hash, pages, base);
        journal = restored.journal;
        pins = restored.pins;
        dirty = false;
        save.textContent = "Save review";
        received.hidden = true;
        reset();
        say("Review restored. Check imported decisions and draft questions against the sources.");
      } else {
        const blob = serialize(hash, pins, journal);
        if (blob.size > 80 * 1024 * 1024) throw Error();
        download(blob, "plan-review-insights.json");
        received.hidden = !dirty;
        say(
          "Review download requested. Check the file before leaving. Reopen with the same PDFs and OCR in the same order.",
        );
      }
    } catch {
      if (!disposed)
        say(
          file
            ? "Cannot restore this review. Check file format, PDF order, revision and OCR. Current work is unchanged."
            : "Could not save the review. Keep this window open and check the source files.",
        );
    } finally {
      if (!disposed) lock(false);
    }
  }
  load.onchange = () => {
    const file = load.files?.[0];
    load.value = "";
    if (file) void persist(file);
  };
  dialog.showModal();
  start();
}
