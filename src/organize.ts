import type { Book } from "./session.js";
import { raster } from "./pdf.js";
import { el, btn } from "./viewer.js";

type Page = { book: Book; index: number };
const dialog = el("organizer") as HTMLDialogElement;
const select = (id: string) => el(id) as HTMLSelectElement;
const outputs = select("outputRows"),
  source = select("fromBook"),
  range = el("ranges") as HTMLInputElement;
const status = el("planStatus"),
  links = el("downloads");
export function parseRange(raw: string, count: number) {
  const pages: number[] = [];
  for (const term of raw.split(",")) {
    const match = term.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw Error();
    const from = Number(match[1]),
      to = Number(match[2] ?? from);
    if (from < 1 || to < from || to > count) throw Error();
    for (let p = from; p <= to; p++) pages.push(p - 1);
  }
  return pages;
}

async function write(groups: Page[][]) {
  const { PDFDocument }: typeof import("pdf-lib") = await import(
    new URL("./vendor/pages.js", import.meta.url).href
  );
  const sources = new Map<Book, import("pdf-lib").PDFDocument>();
  for (const { book } of groups.flat())
    if (!sources.has(book)) {
      sources.set(book, await PDFDocument.load(await book.file.arrayBuffer(), { updateMetadata: false }));
    }
  const result: Blob[] = [];
  for (const group of groups) {
    const doc = await PDFDocument.create();
    // Batch repeated source pages to avoid embedding the same resources per page.
    const copies = new Map<Book, ReturnType<typeof doc.getPages>>();
    for (const book of new Set(group.map((p) => p.book))) {
      const indices = group.filter((p) => p.book === book).map((p) => p.index);
      copies.set(book, (await doc.copyPages(sources.get(book)!, indices)).reverse());
    }
    for (const { book } of group) doc.addPage(copies.get(book)!.pop()!);
    const bytes = await doc.save();
    result.push(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  }
  return result;
}
export function organize(books: Book[], active: Book, current: number) {
  let rows: Page[] = active.pages.map((_, index) => ({ book: active, index }));
  let render: AbortController | undefined,
    working = false;
  const history: Page[][] = [];
  const chosen = () => Array.from(outputs.selectedOptions, (o) => o.index);
  const clear = () => {
    for (const a of links.querySelectorAll("a")) URL.revokeObjectURL(a.href);
    links.replaceChildren();
  };
  source.replaceChildren(
    ...books.map((b, i) => new Option(b.name + " · " + b.pages.length + " pp.", String(i))),
  );
  const sourceBook = () => books[source.selectedIndex];
  const defaults = () => {
    range.value = "1-" + sourceBook().pages.length;
  };
  source.selectedIndex = books.indexOf(active);
  source.onchange = defaults;
  defaults();
  function preview() {
    const indices = chosen();
    const [first] = indices;
    const selected = rows[first];
    status.textContent = rows.length + " pages · " + indices.length + " selected";
    btn("moveUp").disabled = !selected || !first;
    btn("moveDown").disabled = !selected || indices.at(-1) === rows.length - 1;
    for (const id of ["removePages", "extract", "insertPages", "replacePages"])
      btn(id).disabled = !selected;
    btn("separate").disabled = indices.length !== 1 || first === 0;
    btn("undoPlan").disabled = !history.length;
    btn("assemble").disabled = !rows.length;
    render?.abort();
    el("proof").replaceChildren();
    if (!selected) return;
    const p = selected.book.pages[selected.index];
    const scale = Math.min(700 / p.width, 530 / p.height);
    render = new AbortController();
    const signal = render.signal;
    void raster(p, { w: p.width * scale, h: p.height * scale, x: 0, y: 0, scale, angle: 0 }, signal)
      .then((canvas) => {
        if (!signal.aborted) el("proof").replaceChildren(canvas);
      })
      .catch(() => {
        if (!signal.aborted) el("proof").textContent = "Preview unavailable.";
      });
  }
  function draw(indices: number[]) {
    clear();
    const marked = new Set(indices);
    outputs.replaceChildren(
      ...rows.map(
        ({ book, index }, i) =>
          new Option(
            i + 1 + " · " + book.name + " / p. " + (index + 1) + " " + book.pages[index].label.id,
            "",
            false,
            marked.has(i),
          ),
      ),
    );
    outputs.selectedOptions[0]?.scrollIntoView({ block: "nearest" });
    preview();
  }
  function edit(action: string) {
    const indices = chosen(),
      at = indices[0],
      marked = new Set(indices);
    let next = rows.slice(),
      selection: number[] = [];
    if (action === "undoPlan") {
      rows = history.pop()!;
      draw([0]);
      return;
    }
    if (action === "moveUp" || action === "moveDown") {
      const delta = action === "moveUp" ? -1 : 1;
      selection = indices.map((i) => i + delta);
      for (const i of delta < 0 ? indices : indices.reverse())
        [next[i], next[i + delta]] = [next[i + delta], next[i]];
    } else {
      if (action === "removePages" || action === "replacePages")
        next = next.filter((_, i) => !marked.has(i));
      if (action === "removePages") selection = [Math.min(at, next.length - 1)];
      else {
        const book = sourceBook();
        let add: Page[];
        try {
          add = parseRange(range.value, book.pages.length).map((index) => ({ book, index }));
        } catch {
          status.textContent =
            "Use page numbers or ascending ranges from 1 to " + book.pages.length + ".";
          return;
        }
        const start = action === "appendPages" ? next.length : at;
        next = [...next.slice(0, start), ...add, ...next.slice(start)];
        selection = add.map((_, i) => i + start);
      }
    }
    history.push(rows);
    if (history.length > 30) history.shift();
    rows = next;
    draw(selection);
  }
  for (const id of [
    "appendPages",
    "insertPages",
    "replacePages",
    "removePages",
    "moveUp",
    "moveDown",
    "undoPlan",
  ])
    btn(id).onclick = () => edit(id);
  outputs.onchange = preview;
  async function exportPlan(action: string) {
    if (working) return;
    const indices = chosen();
    const split = action === "separate";
    const groups = split
      ? [rows.slice(0, indices[0]), rows.slice(indices[0])]
      : [action === "extract" ? indices.map((i) => rows[i]) : rows];
    clear();
    status.textContent = "Preparing a new copy…";
    working = dialog.inert = true;
    try {
      const docs = await write(groups);
      docs.forEach((file, i) => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download =
          (split ? "part-" + (i + 1) : action === "extract" ? "extract" : "drawing-set") + ".pdf";
        link.textContent = "Download " + link.download + " · " + groups[i].length + " pp.";
        links.append(link);
      });
      status.textContent = "Ready to download. Save before closing.";
    } catch {
      status.textContent = "Unable to create this PDF. Check the source files. Originals are unchanged.";
    } finally {
      working = dialog.inert = false;
    }
  }
  for (const id of ["extract", "separate", "assemble"]) btn(id).onclick = () => exportPlan(id);
  dialog.oncancel = (e) => {
    if (working) e.preventDefault();
  };
  dialog.onclose = () => {
    render?.abort();
    clear();
    source.replaceChildren();
    outputs.replaceChildren();
    el("proof").replaceChildren();
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("button[id]")) b.onclick = null;
    source.onchange = outputs.onchange = dialog.onclose = dialog.oncancel = null;
  };
  dialog.showModal();
  draw([current]);
}
