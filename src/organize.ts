import type { Book } from "./session.js";
import { importMarked } from "./mark-pdf.js";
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

type PDFLib = typeof import("pdf-lib");
class UnsafeCopy extends Error {
  constructor(message = "The PDF contains linked page data that cannot be separated safely.") {
    super("Export stopped. " + message);
  }
}

// copyPages follows indirect references recursively. A link's destination or
// even an annotation's /P backreference could embed an unselected sheet.
// Modify only the temporary export document. Keep drawing streams, shared
// resources, paper geometry and ordinary visual markup.
const drawingKeys = new Set([
  "Type",
  "Parent",
  "Resources",
  "Contents",
  "Group",
  "Rotate",
  "UserUnit",
  "MediaBox",
  "CropBox",
  "TrimBox",
  "BleedBox",
  "ArtBox",
  "Annots",
]);
const interactive = new Set(["Link", "FileAttachment", "RichMedia", "Movie", "Sound", "Screen", "3D"]);
function preparePage(page: import("pdf-lib").PDFPage, { PDFName, PDFDict }: PDFLib) {
  const { node } = page;
  for (const key of node.keys()) if (!drawingKeys.has(key.decodeText())) node.delete(key);
  const annotations = node.Annots();
  if (!annotations) return;
  const keep = node.context.obj([]);
  for (let i = 0; i < annotations.size(); i++) {
    const annot = annotations.lookup(i, PDFDict);
    if (interactive.has(annot.lookup(PDFName.of("Subtype"), PDFName).decodeText())) continue;
    const copy = annot.clone();
    for (const key of ["P", "A", "AA", "Dest", "Popup", "Parent", "Kids", "IRT", "FS", "AF", "Metadata"])
      copy.delete(PDFName.of(key));
    keep.push(node.context.register(copy));
  }
  if (keep.size()) node.set(PDFName.of("Annots"), keep);
  else node.delete(PDFName.of("Annots"));
}

function verifyPages(doc: import("pdf-lib").PDFDocument, { PDFDict, PDFName }: PDFLib) {
  // The visible page count alone cannot detect stray objects. Check all
  // indirect pages against the exact references in the destination tree.
  const expected = new Set(doc.getPages().map((page) => page.ref));
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && object.lookup(PDFName.of("Type")) === PDFName.of("Page")) {
      if (!expected.delete(ref)) throw new UnsafeCopy();
    }
  }
  if (expected.size) throw new UnsafeCopy();
}

// Both the page organizer and revision control assemble from immutable files.
// Sharing the source cache across split outputs avoids parsing each PDF twice.
export async function assemble(
  group: { file: File; index: number }[],
  lib: PDFLib,
  signal?: AbortSignal,
  sources = new Map<File, import("pdf-lib").PDFDocument>(),
) {
  const { PDFDocument } = lib;
  const doc = await PDFDocument.create();
  const copies = new Map<File, ReturnType<typeof doc.getPages>>();
  // Copy each source's selection together to share resources between pages.
  for (const file of new Set(group.map((p) => p.file))) {
    signal?.throwIfAborted();
    let source = sources.get(file);
    if (!source) {
      // Read the same clean drawing as the preview. The raw source may still
      // contain an editable stamp the user has since deleted or hidden.
      const { data } = await importMarked(await file.arrayBuffer(), signal);
      signal?.throwIfAborted();
      source = await PDFDocument.load(data, { updateMetadata: false });
      // Omitting the catalog layer state can expose hidden construction
      // alternates. Do not assemble from optional-content sources.
      if (source.catalog.has(lib.PDFName.of("OCProperties")))
        throw new UnsafeCopy(
          "This PDF has optional layers. Use a verified static copy with the intended layers visible.",
        );
      sources.set(file, source);
    }
    signal?.throwIfAborted();
    const indices = group.filter((p) => p.file === file).map((p) => p.index);
    for (const index of new Set(indices)) preparePage(source.getPage(index), lib);
    copies.set(file, (await doc.copyPages(source, indices)).reverse());
  }
  signal?.throwIfAborted();
  for (const { file } of group) doc.addPage(copies.get(file)!.pop()!);
  verifyPages(doc, lib);
  return doc;
}

async function write(groups: Page[][]) {
  const lib: PDFLib = await import(new URL("./vendor/pages.js", import.meta.url).href);
  const sources = new Map<File, import("pdf-lib").PDFDocument>();
  const result: Blob[] = [];
  for (const group of groups) {
    const doc = await assemble(
      group.map(({ book, index }) => ({ file: book.file, index })),
      lib,
      undefined,
      sources,
    );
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
  outputs.onchange = () => {
    clear();
    preview();
  };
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
    } catch (error) {
      status.textContent =
        error instanceof UnsafeCopy
          ? error.message
          : "Unable to create this PDF. Check the source files. Originals are unchanged.";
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
