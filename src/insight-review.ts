import type { Book } from "./session.js";
import { limits, pageLines, keyOf, pin, ref } from "./insight-source.js";
import type { InputPage, Suggestion, Line } from "./insight-types.js";

export const states = ["Unreviewed", "Follow up", "Source checked", "Dismissed"] as const;
export type Decision = { status: (typeof states)[number]; question?: string };
export type Journal = Map<string, Decision>;
export const pending: Decision = { status: "Unreviewed" };

export function collect(books: Book[]) {
  const pages: InputPage[] = [];
  let chars = 0,
    total = 0;
  for (const [doc, book] of books.entries()) {
    total += book.pages.length;
    for (const sheet of book.pages) {
      const text = sheet.text,
        ocr = sheet.ocr ?? "";
      if (pages.length === limits.pages || chars + text.length + ocr.length > limits.chars) continue;
      chars += text.length + ocr.length;
      pages.push({ doc, page: sheet.page, sheet: sheet.label.id, rev: sheet.label.rev, text, ocr });
    }
  }
  return { pages, omitted: total - pages.length };
}

function digest(bytes: BufferSource) {
  return crypto.subtle
    .digest("SHA-256", bytes)
    .then((b) => Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(""));
}
// Read original PDF bytes one at a time, only for an explicit review save/load.
// Include indexed text, labels and OCR. A changed input must not inherit decisions.
export async function signature(books: Book[], pages: InputPage[], signal: AbortSignal) {
  const files = [];
  for (const book of books) {
    signal.throwIfAborted();
    files.push({ original: book.original, hash: await digest(await book.file.arrayBuffer()) });
  }
  signal.throwIfAborted();
  return digest(new TextEncoder().encode(JSON.stringify([files, pages])));
}
const version = "plan-review-insights/1";
export function serialize(hash: string, pins: Suggestion[], journal: Journal) {
  return new Blob(
    [
      JSON.stringify({
        version,
        hash,
        pins: pins.map((s) => ref(s.evidence[0])),
        decisions: Array.from(journal),
      }),
    ],
    { type: "application/json" },
  );
}
export function restore(raw: string, hash: string, pages: InputPage[], findings: Suggestion[]) {
  const data = JSON.parse(raw);
  if (
    !data ||
    data.version !== version ||
    data.hash !== hash ||
    !Array.isArray(data.pins) ||
    data.pins.length > 500 ||
    !Array.isArray(data.decisions) ||
    data.decisions.length > 5000
  )
    throw Error();
  const lines = new Map<string, Line>();
  const needed = new Set(data.pins);
  if (needed.size !== data.pins.length) throw Error();
  if (needed.size) {
    for (const page of pages) {
      for (const l of pageLines(page).lines) {
        const id = ref(l);
        if (needed.has(id)) lines.set(id, l);
      }
    }
  }
  const pins: Suggestion[] = data.pins.map((id: string) => {
    const line = lines.get(id);
    if (!line) throw Error();
    return pin(line);
  });
  const valid = new Set([...pins, ...findings].map(keyOf));
  const journal: Journal = new Map();
  for (const row of data.decisions) {
    if (!Array.isArray(row) || row.length !== 2) throw Error();
    const [key, d] = row;
    if (
      !valid.has(key) ||
      journal.has(key) ||
      !d ||
      !states.includes(d.status) ||
      (d.question !== undefined && (typeof d.question !== "string" || d.question.length > 3500))
    )
      throw Error();
    journal.set(key, { status: d.status, question: d.question });
  }
  return { pins, journal };
}
