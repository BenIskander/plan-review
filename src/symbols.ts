import { btn, el } from "./viewer.js";
import { raster, type Sheet } from "./pdf.js";
import type { Book } from "./session.js";
import type { Region, MatchSettings } from "./symbol-types.js";
import { SymbolCanvas } from "./symbol-canvas.js";
import { searchSymbols } from "./symbol-search.js";
import {
  prepareCounts,
  resultsCSV,
  sheetCaption,
  type Finding,
  type Target,
  type Destination,
} from "./symbol-counts.js";

const host = el("symCanvas"),
  dialog = el("symbolDialog") as HTMLDialogElement;
const b = (id: string) => btn("sym" + id);
const select = (id: string) => el("sym" + id) as HTMLSelectElement;
const input = (id: string) => el("sym" + id) as HTMLInputElement;
const settings = el("symSettings") as HTMLFieldSetElement;
const list = el("symList"),
  panel = el("symPanel"),
  picker = select("Sheet"),
  filter = select("Filter");
const defaultHelp = el("symHelp").textContent;
const limit = 50;
const words = { pending: "Pending", accepted: "Accepted", rejected: "Rejected", counted: "Counted" };
type Sample = Target & { box: Region };
type Mode = "select" | "pan" | "review";
let dispose: (() => void) | undefined;
const options = (): MatchSettings => {
  const step = Number(select("Rotation").value);
  const span = Number(select("Size").value) / 5;
  return {
    threshold: Number(input("Similarity").value) / 100,
    angles: step ? Array.from({ length: 360 / step }, (_, i) => i * step) : [0],
    scales: Array.from({ length: 1 + span * 2 }, (_, i) => (100 + (i - span) * 5) / 100),
  };
};
const summary = () =>
  [
    input("Similarity").value + "%",
    ...["Scope", "Rotation", "Size"].map((id) => select(id).selectedOptions[0].text),
  ].join(" · ");

export function symbols(
  books: Book[],
  initial: Sheet,
  save: () => void,
  navigate: (book: Book, i: number) => void,
) {
  if (dialog.open) return;
  dispose?.();
  const lifetime = new AbortController(),
    signal = lifetime.signal;
  const on = (id: string, fn: () => void) => b(id).addEventListener("click", fn, { signal });
  const all = books.flatMap((book) => book.pages.map((sheet) => ({ book, sheet })));
  let current = all.find((p) => p.sheet === initial) ?? all[0];
  let sample: Sample | undefined, thumb: AbortController | undefined, job: AbortController | undefined;
  let results: Finding[] = [],
    active: Finding | undefined;
  let searched = "",
    offset = 0,
    download = "";
  const documentName = (book: Book) =>
    books.indexOf(book) + 1 + ". " + (book.original ? "Original" : "Incoming") + " · " + book.name;
  const title = (target: Target) => documentName(target.book) + " · " + sheetCaption(target);
  function status(text: string, error = false) {
    if (signal.aborted) return;
    el("symStatus").textContent = text;
    el("symStatus").dataset.error = String(error);
  }
  const canvas = new SymbolCanvas(host, {
    select: sampleBox,
    navigate: (delta) => {
      const rows = visible();
      if (!rows.length || job) return;
      const index = active ? rows.indexOf(active) : -1;
      focus(
        rows[index < 0 ? (delta > 0 ? 0 : rows.length - 1) : (index + delta + rows.length) % rows.length],
      );
    },
    pick: (id) => {
      const hit = results.find((r) => r.id === id);
      if (hit && !job) {
        if (filter.value !== hit.state) filter.value = "all";
        focus(hit, false);
      }
    },
    status: (text, error) => {
      if (!job) status(text, error);
    },
    zoom: (p) => {
      el("symZoom").textContent = p + "%";
    },
  });
  function draw() {
    canvas.paint(
      current.sheet === sample?.sheet ? sample.box : undefined,
      results.filter((r) => r.sheet === current.sheet),
      active?.id ?? "",
    );
  }
  function mode(value: Mode) {
    canvas.mode(value);
    b("Draw").setAttribute("aria-pressed", String(value === "select"));
    b("Pan").setAttribute("aria-pressed", String(value === "pan"));
    b("Review").setAttribute("aria-pressed", String(value === "review"));
    el("symHelp").textContent =
      value === "select"
        ? defaultHelp
        : value === "pan"
          ? "Drag to pan. Scroll or pinch to zoom. Choose Review to pick a result."
          : "Select a box or result to inspect it. A accepts and R rejects. Verify each suggested match before counting.";
  }
  function show(target: Target, reveal?: Region) {
    if (target.sheet !== current.sheet) canvas.show(target.sheet);
    current = target;
    picker.selectedIndex = all.findIndex((p) => p.sheet === current.sheet);
    draw();
    if (reveal) canvas.reveal(reveal);
  }
  function reset() {
    for (const id of ["Scope", "Rotation", "Size", "Destination", "Filter"])
      select(id).selectedIndex = id === "Scope" ? 1 : 0;
    input("Name").value = "";
    input("Similarity").value = input("Similarity").defaultValue;
    el("symPct").textContent = input("Similarity").value + "%";
    b("Run").disabled = b("Source").disabled = b("Review").disabled = true;
    b("Options").hidden = el("symResults").hidden = el("symCounts").hidden = true;
    b("Options").textContent = "Match settings";
    b("Convert").textContent = "Add counts";
    el("symWhere").textContent = "Select a symbol on the drawing";
    for (const id of ["Sheet", "List", "Thumb", "Totals", "Status", "Range", "Total"])
      el("sym" + id).replaceChildren();
    el("symHelp").textContent = defaultHelp;
    fold(false);
  }
  function busy(running: boolean) {
    host.inert =
      picker.disabled =
      settings.disabled =
      b("Options").disabled =
      el("symResults").inert =
      el("symCounts").inert =
        running;
    (dialog.querySelector(".symBar") as HTMLElement).inert = running;
    b("Stop").hidden = !running;
    if (running) b("Stop").focus();
  }
  function close(force = false) {
    if (signal.aborted) return;
    if (!force && !discard()) return;
    job?.abort();
    thumb?.abort();
    lifetime.abort();
    dispose = undefined;
    canvas.destroy();
    if (dialog.open) dialog.close();
    busy(false);
    if (download) URL.revokeObjectURL(download);
    reset();
  }
  function discard() {
    return (
      !results.some((r) => r.state === "accepted") ||
      confirm("Discard accepted matches that have not been added? Existing counts stay on the sheets.")
    );
  }
  function fold(folded: boolean) {
    settings.hidden = folded;
    b("Options").setAttribute("aria-expanded", String(!folded));
  }
  function sampleBox(box: Region) {
    if (job || signal.aborted) return;
    if (!discard()) {
      draw();
      return;
    }
    input("Name").value = "";
    sample = { ...current, box };
    active = undefined;
    results = [];
    searched = "";
    b("Source").disabled = b("Run").disabled = false;
    b("Review").disabled = true;
    el("symWhere").textContent = title(current);
    el("symThumb").replaceChildren();
    b("Options").hidden = el("symResults").hidden = el("symCounts").hidden = true;
    fold(false);
    panel.scrollTop = 0;
    draw();
    status("Check the sample and scope. Rotation and scale ranges add search time.");
    thumb?.abort();
    thumb = new AbortController();
    const token = thumb.signal,
      scale = Math.min(12, 120 / Math.max(box.width, box.height));
    void raster(
      current.sheet,
      {
        x: box.x * scale,
        y: box.y * scale,
        w: box.width * scale,
        h: box.height * scale,
        scale,
        angle: 0,
      },
      token,
    )
      .then((c) => {
        if (!token.aborted) el("symThumb").replaceChildren(c);
      })
      .catch(() => {
        if (!token.aborted) status("Cannot display the sample. Choose another region.", true);
      });
  }
  const visible = () => results.filter((r) => filter.value === "all" || filter.value === r.state);
  function focus(hit: Finding, reveal = true) {
    active = hit;
    offset = Math.max(0, Math.floor(visible().indexOf(hit) / limit) * limit);
    mode("review");
    show(hit, reveal ? hit : undefined);
    refresh();
  }
  function refresh() {
    const previousFocus = document.activeElement;
    const shown = visible();
    const count = (state: string) => results.filter((r) => r.state === state).length;
    const accepted = count("accepted"),
      pending = count("pending");
    el("symTotal").textContent = results.length + " " + (results.length === 1 ? "match" : "matches");
    el("symTotals").textContent =
      accepted + " accepted · " + count("rejected") + " rejected · " + count("counted") + " counted";
    el("symResults").hidden = !results.length;
    el("symCounts").hidden = !results.length;
    b("Review").disabled = !results.length;
    b("All").disabled = !pending;
    b("Convert").disabled = accepted === 0;
    b("Convert").textContent = "Add counts (" + accepted + ")";
    buttons();
    b("Go").disabled = !active;
    list.replaceChildren();
    if (offset >= shown.length) offset = Math.max(0, Math.floor((shown.length - 1) / limit) * limit);
    for (const r of shown.slice(offset, offset + limit)) {
      const button = document.createElement("button");
      button.dataset.state = r.state;
      button.dataset.result = r.id;
      button.setAttribute("aria-current", String(r === active));
      button.title = title(r);
      for (const text of [
        "#" + r.id + " · " + sheetCaption(r),
        (r.score * 100).toFixed(1) + "%",
        documentName(r.book) + " · " + r.angle + "° · " + Math.round(r.scale * 100) + "%",
        words[r.state],
      ]) {
        const span = document.createElement("span");
        span.textContent = text;
        button.append(span);
      }
      button.onclick = () => {
        focus(r);
        host.focus({ preventScroll: true });
      };
      list.append(button);
    }
    if (!shown.length) list.textContent = "No matches in this filter.";
    const selected = list.querySelector<HTMLElement>('[aria-current="true"]');
    if (selected) list.scrollTop = selected.offsetTop - list.clientHeight / 2;
    el("symPagination").hidden = shown.length <= limit;
    el("symRange").textContent =
      offset + 1 + "–" + Math.min(offset + limit, shown.length) + " of " + shown.length;
    b("Previous").disabled = offset === 0;
    b("Next").disabled = offset + limit >= shown.length;
    if (
      previousFocus instanceof HTMLButtonElement &&
      (previousFocus.disabled || !previousFocus.isConnected)
    )
      host.focus({ preventScroll: true });
    draw();
  }
  function buttons() {
    const unavailable = host.dataset.ready !== "true" || !active || active.state === "counted";
    b("Yes").disabled = unavailable || active?.state === "accepted";
    b("No").disabled = unavailable || active?.state === "rejected";
  }
  const readyObserver = new MutationObserver(buttons);
  readyObserver.observe(host, { attributes: true, attributeFilter: ["data-ready"] });
  signal.addEventListener("abort", () => readyObserver.disconnect(), { once: true });
  function decide(state: "accepted" | "rejected") {
    if (!active || active.state === "counted" || job) return;
    if (host.dataset.ready !== "true" || active.state === state) return;
    const marker = host
      .querySelector<HTMLElement>('[data-marker][data-active="true"]')
      ?.getBoundingClientRect();
    const viewport = host.getBoundingClientRect();
    if (
      !marker ||
      marker.x + marker.width / 2 < viewport.left ||
      marker.x + marker.width / 2 > viewport.right ||
      marker.y + marker.height / 2 < viewport.top ||
      marker.y + marker.height / 2 > viewport.bottom
    ) {
      focus(active);
      status("The active match was outside the view. Inspect it here, then accept or reject it.", true);
      return;
    }
    const before = visible();
    const index = before.indexOf(active);
    active.state = state;
    const next = [...before.slice(index + 1), ...before.slice(0, index)].find(
      (r) => r.state === "pending" && (filter.value === "all" || filter.value === "pending"),
    );
    if (next) focus(next);
    else {
      if (!visible().includes(active)) active = undefined;
      refresh();
    }
    status("Review each result. Export decisions or add accepted matches before closing.");
  }
  async function run() {
    if (!sample || job || !discard()) return;
    const origin = sample;
    const scope = select("Scope").value;
    const pages = all.filter(
      (p) => scope === "all" || (scope === "page" ? p.sheet === origin.sheet : p.book === origin.book),
    );
    const params = options(),
      caption = summary();
    job = new AbortController();
    const token = job.signal;
    busy(true);
    try {
      const matches = await searchSymbols(origin, origin.box, pages, params, token, (n, total, found) =>
        status("Searching " + n + " / " + total + " · " + found + " matches"),
      );
      token.throwIfAborted();
      results = matches;
      searched = caption;
      b("Options").textContent = "Settings · " + caption;
      b("Options").hidden = !matches.length;
      fold(!!matches.length);
      filter.value = "all";
      offset = 0;
      active = results.find((r) => current.sheet === r.sheet) ?? results[0];
      if (active) {
        mode("review");
        show(active);
        canvas.fit();
        offset = limit * Math.floor(results.indexOf(active) / limit);
        status(
          "Check " +
            pages.length +
            (pages.length === 1 ? " page" : " pages") +
            ". Only accepted matches can become counts.",
        );
      } else {
        mode("select");
        status("No matches. Try a tighter sample or lower similarity.");
      }
      refresh();
      panel.scrollTop = 0;
    } catch (error) {
      if (!signal.aborted)
        status(
          (token.aborted
            ? "Search cancelled."
            : error instanceof Error
              ? error.message
              : "Search failed.") + (results.length ? " Previous results retained." : ""),
          !token.aborted,
        );
    } finally {
      job = undefined;
      if (!signal.aborted) {
        busy(false);
        if (settings.hidden) b("Options").focus({ preventScroll: true });
        else b("Run").focus({ preventScroll: true });
      }
    }
  }
  function count() {
    if (job) return;
    try {
      const output = select("Destination").value as Destination;
      const batch = prepareCounts(results, input("Name").value, output);
      const message =
        batch.marks +
        (batch.marks === 1 ? " count circle and " : " count circles and ") +
        batch.counts +
        (batch.counts === 1 ? " Measure item on " : " Measure items on ") +
        batch.sheets +
        (batch.sheets === 1 ? " sheet. " : " sheets. ") +
        batch.skipped +
        (batch.skipped === 1 ? " same-name nearby item skipped." : " same-name nearby items skipped.");
      if (
        batch.sheets &&
        !confirm(
          "Add " +
            message +
            "\n\nAll accepted matches in " +
            batch.documents +
            (batch.documents === 1 ? " PDF" : " PDFs") +
            " are included, even in filtered rows. Check for duplicate revisions." +
            (results.some((r) => r.state === "accepted" && r.book.original)
              ? " This includes matches in Original drawings."
              : "") +
            (output === "both" ? " Markup and estimate copies must be edited separately." : ""),
        )
      )
        return;
      batch.apply();
      if (batch.sheets) save();
      if (active && !visible().includes(active)) active = undefined;
      refresh();
      status(message + " Use Projects to keep your changes.");
    } catch (error) {
      status(error instanceof Error ? error.message : "Count batch failed.", true);
    }
    el("symStatusBox").scrollIntoView({ block: "nearest" });
  }
  function exportData() {
    if (!sample || job || !results.length) return;
    const csv = resultsCSV(results, books, sample, sample.box, searched);
    if (download) URL.revokeObjectURL(download);
    download = URL.createObjectURL(csv);
    const link = document.createElement("a");
    link.href = download;
    link.download = "symbol-results.csv";
    link.click();
    status(
      "CSV includes all results, decisions and source names. Coordinates are upright paper points from the top left.",
    );
  }
  reset();
  picker.replaceChildren(...all.map((target, i) => new Option(title(target), String(i))));
  picker.selectedIndex = all.indexOf(current);
  picker.addEventListener(
    "change",
    () => {
      active = undefined;
      show(all[picker.selectedIndex]);
      refresh();
    },
    { signal },
  );
  settings.addEventListener(
    "input",
    () => {
      el("symPct").textContent = input("Similarity").value + "%";
      if (results.length)
        status("Search again to apply new settings. The current results still use " + searched + ".");
    },
    { signal },
  );
  filter.addEventListener(
    "change",
    () => {
      offset = 0;
      const first = visible()[0];
      if (first) focus(first);
      else {
        active = undefined;
        refresh();
      }
    },
    { signal },
  );
  on("Previous", () => focus(visible()[offset - limit]));
  on("Next", () => focus(visible()[offset + limit]));
  on("Run", () => void run());
  on("Options", () => fold(!settings.hidden));
  on("Stop", () => job?.abort());
  on("Yes", () => decide("accepted"));
  on("No", () => decide("rejected"));
  on("All", () => {
    const pending = results.filter((r) => r.state === "pending");
    if (
      !pending.length ||
      !confirm(
        "Accept all " +
          pending.length +
          " pending matches across every page, including filtered results? Verify symbol identity before counting.",
      )
    )
      return;
    for (const r of pending) r.state = "accepted";
    filter.value = "all";
    refresh();
  });
  on("Convert", count);
  on("Export", exportData);
  on("Go", () => {
    if (!active) return;
    const hit = active;
    close();
    if (signal.aborted) navigate(hit.book, hit.sheet.page - 1);
  });
  on("Source", () => {
    if (sample) {
      active = undefined;
      show(sample, sample.box);
      refresh();
    }
  });
  on("Fit", () => canvas.fit());
  on("Minus", () => canvas.zoom(0.8));
  on("Plus", () => canvas.zoom(1.25));
  on("Draw", () => {
    mode("select");
    host.focus();
  });
  on("Pan", () => mode("pan"));
  on("Review", () => {
    mode("review");
    host.focus();
  });
  dispose = () => close(true);
  on("Close", () => close());
  dialog.addEventListener(
    "cancel",
    (event) => {
      if (event.cancelable) {
        event.preventDefault();
        if (job) job.abort();
        else close();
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
  dialog.addEventListener(
    "keydown",
    (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          if (job) job.abort();
          else close();
        }
      } else if (
        !job &&
        host.dataset.mode === "review" &&
        !e.repeat &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) &&
        active
      ) {
        if (e.key.toLowerCase() === "a") decide("accepted");
        if (e.key.toLowerCase() === "r") decide("rejected");
      }
    },
    { signal },
  );
  dialog.showModal();
  busy(false);
  mode("select");
  canvas.show(current.sheet);
  panel.scrollTop = 0;
  status("Matches are suggestions. Check each sheet before counting.");
  host.focus();
}
