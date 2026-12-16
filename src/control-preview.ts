import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { openDocument, raster, type Sheet } from "./pdf.js";
import { release, type Tab } from "./session.js";
import { key, name, sheetIndex, type SetVersion } from "./control-history.js";
import type { References } from "./control-types.js";
import { btn, el } from "./viewer.js";

export function outputReview(
  tab: Tab,
  open: (v: SetVersion, incoming?: File) => void,
  status: (text: string, error?: boolean) => void,
  signal: AbortSignal,
) {
  const view = el("dcView") as HTMLSelectElement,
    page = el("dcPage") as HTMLSelectElement,
    paper = el("dcPaper"),
    index = el("dcIndex");
  const problems = btn("dcProblems");
  const record = btn("dcRecord"),
    previous = btn("dcPrev"),
    next = btn("dcNext"),
    zoom = btn("dcZoom");
  const urls: string[] = [];
  const back = btn("dcReturn");
  type Visit = { index: number; large: boolean; left: number; top: number };
  const trail: Visit[] = [];
  function enlarge(large: boolean) {
    paper.classList.toggle("large", large);
    zoom.setAttribute("aria-pressed", String(large));
    zoom.textContent = large ? "Fit" : "Enlarge";
  }
  function forgetTrail() {
    trail.length = 0;
    back.hidden = true;
  }
  let run: AbortController | undefined, rendered: AbortController | undefined;
  let tasks: PDFDocumentLoadingTask[] = [];
  let sheets: Sheet[] = [];
  let version: SetVersion | undefined;
  let saved = false;
  function clear() {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    stop();
    for (const id of [
      "dcEntries",
      "dcLog",
      "dcFiles",
      "dcIndex",
      "dcLinkList",
      "dcScopeText",
      "dcSummary",
      "dcWarnings",
      "dcLinkSummary",
    ])
      el(id).replaceChildren();
    version = undefined;
    problems.hidden = true;
  }
  function stop() {
    forgetTrail();
    run?.abort();
    rendered?.abort();
    void release(tasks);
    tasks = [];
    sheets = [];
    page.replaceChildren();
    paper.replaceChildren();
    previous.disabled = next.disabled = page.disabled = zoom.disabled = record.disabled = true;
    enlarge(false);
  }
  function file(container: HTMLElement, label: string, blob: Blob, filename: string) {
    const a = document.createElement("a");
    a.download = filename;
    a.href = URL.createObjectURL(blob);
    urls.push(a.href);
    a.textContent = label;
    container.append(a);
  }
  function downloads(container: HTMLElement, v: SetVersion) {
    file(container, "Current PDF", v.current, v.current.name);
    if (v.superseded) file(container, "Superseded PDF", v.superseded, v.superseded.name);
    file(container, "Index CSV", sheetIndex(tab, [v]), name(v) + "-index.csv");
    const reopen = document.createElement("button");
    reopen.textContent = "Open copy in new tab";
    reopen.onclick = () => open(v);
    const revise = document.createElement("button"),
      incoming = document.createElement("input");
    revise.textContent = "Revise this set";
    revise.title = "Choose an incoming PDF for a new tab using this version as the original";
    incoming.type = "file";
    incoming.accept = ".pdf,application/pdf";
    incoming.hidden = true;
    revise.onclick = () => incoming.click();
    incoming.onchange = () => {
      const file = incoming.files?.[0];
      if (file && !signal.aborted && container.contains(incoming)) open(v, file);
    };
    container.append(reopen, revise, incoming);
  }
  function history(inspect: (v: SetVersion) => void) {
    const versions = tab.versions ?? [],
      entries = el("dcEntries");
    if (!versions.length) {
      entries.textContent = "No recorded versions yet. Preview a set to create the first one.";
      return;
    }
    file(el("dcLog"), "Full revision log · CSV", sheetIndex(tab, versions), "revision-log.csv");
    for (const [n, v] of [...versions].reverse().entries()) {
      const card = document.createElement("article"),
        title = document.createElement("strong"),
        facts = document.createElement("p"),
        row = document.createElement("div"),
        show = document.createElement("button");
      title.textContent =
        (n ? "" : "Latest · ") + key(v) + " · " + v.date + " · " + v.index.length + " sheets";
      facts.textContent = [
        v.subject,
        "Recorded " + new Date(v.time).toLocaleString(),
        v.index.filter((e) => e.replaced !== undefined).length + " replaced",
        v.skipped.length + " skipped",
      ]
        .filter(Boolean)
        .join(" · ");
      row.className = "dcRow";
      show.textContent = "Inspect";
      show.onclick = () => inspect(v);
      row.append(show);
      downloads(row, v);
      card.append(title, facts, row);
      entries.append(card);
    }
  }
  // Read actual internal annotations from the generated PDF. Do not execute
  // actions or navigate to URLs supplied by drawings.
  async function hotspots(sheet: Sheet, host: HTMLElement, signal: AbortSignal) {
    const proxy = await sheet.doc.getPage(sheet.page);
    const vp = proxy.getViewport({ scale: 1 });
    const annotations = await proxy.getAnnotations();
    const destinations = new Map<number, number>();
    for (const { subtype, rect, dest, contentsObj } of annotations) {
      if (subtype !== "Link" || !Array.isArray(dest) || !dest[0]?.num) continue;
      signal.throwIfAborted();
      const to = destinations.get(dest[0].num) ?? (await sheet.doc.getPageIndex(dest[0]));
      destinations.set(dest[0].num, to);
      signal.throwIfAborted();
      if (!sheets[to]) throw Error();
      const [x, y] = vp.convertToViewportPoint(rect[0], rect[1]),
        [u, v] = vp.convertToViewportPoint(rect[2], rect[3]);
      const jump = document.createElement("button");
      jump.className = "dcJump";
      jump.title = (contentsObj?.str || "Reference") + " → p. " + (to + 1);
      jump.setAttribute("aria-label", jump.title);
      jump.style.left = (100 * Math.min(x, u)) / vp.width + "%";
      jump.style.top = (100 * Math.min(y, v)) / vp.height + "%";
      jump.style.width = (100 * Math.abs(u - x)) / vp.width + "%";
      jump.style.height = (100 * Math.abs(v - y)) / vp.height + "%";
      jump.onclick = () => {
        trail.push({
          index: page.selectedIndex,
          large: paper.classList.contains("large"),
          left: paper.scrollLeft,
          top: paper.scrollTop,
        });
        back.hidden = false;
        page.selectedIndex = to;
        const point = dest[1]?.name === "XYZ" ? dest.slice(2, 4) : undefined;
        back.focus();
        if (!point) enlarge(false);
        void draw(point);
      };
      host.append(jump);
    }
  }
  async function draw(point?: number[], visit?: Visit) {
    rendered?.abort();
    rendered = new AbortController();
    const signal = rendered.signal;
    const i = page.selectedIndex,
      sheet = sheets[i];
    previous.disabled = i <= 0;
    next.disabled = i >= sheets.length - 1;
    paper.replaceChildren();
    record.disabled = true;
    if (!sheet) return;
    const archive = view.value === "old";
    for (const [j, row] of Array.from(index.children).entries())
      row.setAttribute("aria-current", String(!archive && i === j));
    status("Rendering preview…");
    const scale = Math.min(
      3,
      2800 / Math.max(sheet.width, sheet.height),
      Math.sqrt(4800000 / (sheet.width * sheet.height)),
    );
    try {
      const canvas = await raster(
        sheet,
        { scale, x: 0, y: 0, angle: 0, w: sheet.width * scale, h: sheet.height * scale },
        signal,
      );
      signal.throwIfAborted();
      const frame = document.createElement("div");
      frame.className = "dcFrame";
      frame.style.setProperty("--ratio", String(canvas.width / canvas.height));
      frame.style.setProperty("--full", canvas.width + "px");
      frame.append(canvas);
      if (!archive && version!.index[i].links) {
        await hotspots(sheet, frame, signal);
        signal.throwIfAborted();
      }
      let x = 0,
        y = 0;
      if (point) {
        const proxy = await sheet.doc.getPage(sheet.page);
        signal.throwIfAborted();
        [x, y] = proxy.getViewport({ scale }).convertToViewportPoint(point[0], point[1]);
        enlarge(true);
      }
      paper.replaceChildren(frame);
      if (visit) {
        enlarge(visit.large);
        paper.scrollTo(visit.left, visit.top);
      } else paper.scrollTo(Math.max(0, x - 32), Math.max(0, y - 32));
      record.disabled = false;
      status(
        saved
          ? "Recorded copy · Use Projects to save history on this device."
          : "Check page order, links, stamps and transferred markups before recording. Originals stay intact.",
      );
    } catch {
      if (!signal.aborted) status("Page preview failed. Check this sheet before proceeding.", true);
    }
  }
  async function load(first = 0) {
    stop();
    const v = version!;
    const archive = view.value === "old";
    const file = archive ? v.superseded! : v.current;
    run = new AbortController();
    const signal = run.signal,
      active = tasks;
    status("Opening preview…");
    try {
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      const pages = await openDocument(
        bytes,
        active,
        (message) => {
          if (!signal.aborted) status(message);
        },
        "preview",
      );
      signal.throwIfAborted();
      // Archive order follows the original slots, even when incoming sheets
      // were out of order. Printed labels can disagree with a controlled ID.
      const index = archive
        ? v.index.flatMap((e) => (e.replaced === undefined ? [] : [tab.original[e.replaced].label]))
        : v.index;
      if (pages.length !== index.length) throw Error();
      sheets = pages;
      page.replaceChildren(
        ...pages.map((p, i) => {
          const { id, rev } = index[i];
          const conflict = id !== p.label.id || rev !== p.label.rev;
          return new Option(
            "P. " +
              p.page +
              " · " +
              (id || "Unlabeled") +
              (conflict
                ? " r" +
                  (rev || "—") +
                  " · printed " +
                  (p.label.id || "unlabeled") +
                  " r" +
                  (p.label.rev || "—")
                : ""),
          );
        }),
      );
      page.selectedIndex = first;
      zoom.disabled = page.disabled = false;
      await draw();
    } catch {
      if (!signal.aborted) status("Cannot reopen the generated PDF. No changes made.", true);
    }
  }
  function inspect(v: SetVersion, draft?: { warnings: string[]; refs: References; linked: boolean }) {
    version = v;
    saved = !draft;
    record.hidden = saved;
    view.replaceChildren(new Option("Current set", "new"));
    if (v.superseded) view.add(new Option("Superseded", "old"));
    el("dcSummary").textContent = key(v) + " · " + v.date;
    el("dcScopeText").textContent = [
      v.subject,
      v.index.length + " sheets",
      v.index.filter((e) => e.replaced !== undefined).length + " replaced",
      v.index.filter((e) => !e.original && e.replaced === undefined).length + " added",
      v.skipped.length ? "Skipped incoming p. " + v.skipped.map((i) => i + 1).join(", ") : "",
      v.stamp ? "Stamp · " + v.stamp : "",
      v.labels ? "Sheet ID labels" : "Page numbers",
      v.flatten ? "Flattened" : "Editable",
    ]
      .filter(Boolean)
      .join(" · ");
    if (saved) downloads(el("dcFiles"), v);
    const warnings = draft?.warnings.slice() ?? [];
    if (draft?.refs.unresolved.length)
      warnings.push("Unresolved references have been omitted. Check the link list.");
    el("dcWarnings").textContent = warnings.join("\n");
    problems.hidden = !warnings.length;
    problems.textContent = warnings.length + (warnings.length === 1 ? " warning" : " warnings");
    el("dcWarnings").parentElement!.scrollTop = 0;
    const details = el("dcLinkDetails") as HTMLDetailsElement;
    details.hidden = !draft?.linked;
    details.open = false;
    if (draft?.linked) {
      const { links, unresolved } = draft.refs;
      el("dcLinkSummary").textContent =
        links.length +
        (links.length === 1 ? " link · " : " links · ") +
        unresolved.length +
        " unresolved";
      el("dcLinkList").textContent = [
        "Embedded text only. Select blue references in the preview. Turn off linking to omit all generated links.",
        ...unresolved.map((r) => "P. " + (r.from + 1) + " · " + r.text + " · " + r.reason),
        ...links.map(
          (r) =>
            "P. " +
            (r.from + 1) +
            " · " +
            r.text +
            " → p. " +
            (r.to + 1) +
            (r.at ? " · detail / section" : ""),
        ),
      ].join("\n");
    }
    for (const [i, e] of v.index.entries()) {
      const row = document.createElement("button");
      const old = e.replaced === undefined ? undefined : tab.original[e.replaced].label;
      row.textContent =
        i +
        1 +
        ". " +
        (e.id || "—") +
        " · Rev " +
        (e.rev || "—") +
        " · " +
        (e.original ? "Retain" : old ? "Replace" : "Add") +
        "\n" +
        [
          e.title,
          (e.original ? "Original" : "Incoming") + " p. " + (e.index + 1),
          old ? "was " + (old.id || "—") + " r" + (old.rev || "—") : "",
          e.marks ? e.marks + " marks" : "",
          e.transferred ? e.transferred + " moved" : "",
          e.links ? e.links + (e.links === 1 ? " link" : " links") : "",
        ]
          .filter(Boolean)
          .join(" · ");
      row.onclick = () => {
        el("dcBody").scrollTop = 0;
        paper.focus({ preventScroll: true });
        if (view.value === "old" || !sheets.length) {
          view.value = "new";
          void load(i);
        } else {
          page.selectedIndex = i;
          void draw();
        }
      };
      index.append(row);
    }
    void load();
    view.focus();
  }
  view.addEventListener("change", () => void load(), { signal });
  page.addEventListener("change", () => void draw(), { signal });
  previous.addEventListener(
    "click",
    () => {
      page.selectedIndex--;
      void draw();
    },
    { signal },
  );
  next.addEventListener(
    "click",
    () => {
      page.selectedIndex++;
      void draw();
    },
    { signal },
  );
  zoom.addEventListener("click", () => enlarge(!paper.classList.contains("large")), { signal });
  back.addEventListener(
    "click",
    () => {
      const last = trail.pop();
      if (last === undefined) return;
      back.hidden = !trail.length;
      page.selectedIndex = last.index;
      if (back.hidden) page.focus();
      void draw(undefined, last);
    },
    { signal },
  );
  problems.addEventListener(
    "click",
    () => {
      el("dcWarnings").scrollIntoView({ block: "center" });
      el("dcWarnings").focus({ preventScroll: true });
    },
    { signal },
  );
  signal.addEventListener("abort", clear, { once: true });
  return { clear, history, inspect };
}
