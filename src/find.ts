import { raster, type Sheet } from "./pdf.js";
import { field } from "./review.js";
import type { Book } from "./session.js";
import { btn, el } from "./viewer.js";

const dialog = el("finder") as HTMLDialogElement;
const input = el("allText") as HTMLInputElement;
const note = el("readNote");
let running: Sheet | undefined;
let refresh: ((source: Sheet, message: string) => void) | undefined;

// The OCR worker receives a bounded bitmap. Never trust its output as an ID.
export async function recognize(page: Sheet, signal = new AbortController().signal) {
  const scale = Math.min(
    4,
    3400 / Math.max(page.width, page.height),
    Math.sqrt(6200000 / (page.width * page.height)),
  );
  const canvas = await raster(
    page,
    { scale, w: page.width * scale, h: page.height * scale, x: 0, y: 0, angle: 0 },
    signal,
  );
  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), "image/png");
  });
  // Own the OCR worker tree even when Tesseract cannot return an initialization
  // handle (for example, interrupted model downloads or missing language data).
  signal.throwIfAborted();
  const worker = new Worker(new URL("./ocr.js", import.meta.url), { type: "module" });
  let timer: number | undefined;
  let stop: () => void;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(Error());
      stop = fail;
      signal.addEventListener("abort", stop, { once: true });
      timer = window.setTimeout(fail, 120000);
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => (typeof data === "string" ? resolve(data) : fail());
      worker.postMessage({ image, dpi: Math.max(72, Math.round(scale * 72)) });
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop!);
    worker.terminate();
  }
}

function register(books: Book[]) {
  const rows = [
    [
      "sheet_id",
      "title",
      "revision",
      "document",
      "page",
      "status",
      "bookmark",
      "manual_id",
      "manual_revision",
    ],
  ];
  for (const book of books) {
    const { tab, original, pages } = book;
    const lookup = original ? tab.result.base : tab.result.list;
    const ids = new Set<string>();
    pages.forEach((p, i) => {
      const { id, rev, status } = lookup[i],
        d = original ? undefined : tab.decisions.get(i);
      ids.add(id);
      rows.push([
        id,
        p.title || tab.register?.get(id)?.title || "",
        rev,
        book.name,
        String(p.page),
        status,
        p.bookmark ? "Yes" : "",
        d?.id || "",
        d?.rev || "",
      ]);
    });
    if (original && tab.register)
      for (const [id, item] of tab.register) {
        if (!ids.has(id))
          rows.push([id, item.title, item.rev, book.name, "", "MISSING_BASE", "", "", ""]);
      }
  }
  const csv = rows.map((row) => row.map(field).join(",")).join("\r\n") + "\r\n";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "drawing-register.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function find(
  books: Book[],
  page: Sheet,
  navigate: (book: Book, i: number) => void,
  save: () => void,
) {
  let stars = false;
  function results() {
    const query = input.value.trim().toLowerCase();
    const list = el("hits");
    list.replaceChildren();
    btn("stars").setAttribute("aria-pressed", String(stars));
    for (const book of books) {
      book.pages.forEach((p, i) => {
        if (stars && !p.bookmark) return;
        const r = (book.original ? book.tab.result.base : book.tab.result.list)[i];
        const manual = book.original ? undefined : book.tab.decisions.get(i);
        const title = p.title || book.tab.register?.get(r.id)?.title || "";
        const caption = [
          p.bookmark ? "★" : "",
          book.name,
          "· p. " + p.page,
          r.id,
          manual?.id,
          title,
          r.status,
        ]
          .filter(Boolean)
          .join(" ");
        const lines = [p.text, manual?.note || "", p.ocr ? "OCR · " + p.ocr.replace(/\s+/g, " ") : ""]
          .join("\n")
          .split("\n");
        const line = lines.find((l) => l && l.toLowerCase().includes(query));
        if (!line && !caption.toLowerCase().includes(query)) return;
        const hit = document.createElement("button");
        const head = document.createElement("strong"),
          detail = document.createElement("span");
        head.textContent = caption;
        const text = (!query && p.ocr ? "OCR · " + p.ocr : line || "").replace(/\s+/g, " ");
        const start = Math.max(0, text.toLowerCase().indexOf(query) - 45);
        detail.textContent = (start ? "…" : "") + text.slice(start, start + 170);
        if (p.ocr && query && p.ocr.toLowerCase().includes(query) && start)
          detail.textContent = "OCR · " + detail.textContent;
        hit.append(head, detail);
        hit.onclick = () => {
          dialog.close();
          navigate(book, i);
        };
        list.append(hit);
      });
    }
    if (!list.childElementCount) list.textContent = "No matching pages.";
  }
  btn("stars").onclick = () => {
    stars = !stars;
    results();
  };
  btn("registerOut").onclick = () => register(books);
  const message =
    "English OCR runs locally on the current page. Verify recognized text against the drawing.";
  note.textContent = !running ? message : running === page ? "Reading page…" : "Reading another page…";
  refresh = (source, result) => {
    // The user may have closed Find, switched documents or reopened it.
    // Only show the previous page's excerpt if it is still the active page.
    note.textContent = source === page ? result : message;
    results();
  };
  btn("ocr").onclick = async () => {
    if (running) return;
    running = page;
    const previous = page.ocr;
    btn("ocr").disabled = true;
    note.textContent = "Reading page…";
    let result = "OCR unavailable. Check the local language files or try a smaller page.";
    try {
      const text = await recognize(page);
      if (page.ocr !== previous) result = "Newer OCR was applied. The earlier result was discarded.";
      else if (!text.trim())
        result = "No text recognized. Existing text preserved. Check the scan manually.";
      else {
        page.ocr = text;
        save();
        result = "OCR · Check against the drawing. " + text.slice(0, 220);
      }
    } catch {
      // Keep the previous text searchable if a second attempt failed.
    } finally {
      running = undefined;
      btn("ocr").disabled = false;
      if (dialog.open) refresh?.(page, result);
    }
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    refresh = undefined;
    btn("stars").onclick = btn("registerOut").onclick = btn("ocr").onclick = null;
    input.oninput = dialog.onclose = null;
    input.value = "";
    note.textContent = "";
    el("hits").replaceChildren();
  };
  input.oninput = results;
  input.value = "";
  results();
  dialog.showModal();
  input.focus();
}
