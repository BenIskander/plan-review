import type { Book } from "./session.js";
import { field } from "./review.js";
import { categories, type Line, type Suggestion } from "./insight-types.js";
import { keyOf } from "./insight-source.js";
import { pending, type Journal, type Decision } from "./insight-review.js";

export function cite(books: Book[], l: Line) {
  const b = books[l.doc];
  return [
    "Document " + (l.doc + 1),
    b.name,
    b.original ? "Original" : "Incoming",
    "p. " + l.page,
    l.sheet,
    l.rev && "Rev " + l.rev,
    l.section && "Section " + l.section,
    l.detail && "Detail " + l.detail,
    (l.ocr ? "OCR" : "PDF") + " line " + l.line,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function summary(books: Book[], items: Suggestion[], journal: Journal) {
  const rows = [
    [
      "review_id",
      "category",
      "suggestion",
      "cue",
      "human_status",
      "draft_question",
      "question_source",
      "document_index",
      "file",
      "set",
      "page",
      "sheet",
      "revision",
      "section",
      "detail",
      "text_origin",
      "line",
      "source_text",
    ],
  ];
  items.forEach((f) => {
    const location = f.evidence
      .map((l) => [l.doc + 1, l.page, l.ocr ? "OCR" : "PDF", l.line].join("."))
      .join("+");
    const reviewId = f.category + "/" + location + (f.category === "link" ? "/" + f.value : "");
    const state = journal.get(keyOf(f)) ?? pending;
    for (const l of f.evidence) {
      const book = books[l.doc];
      rows.push([
        reviewId,
        categories[f.category],
        f.title,
        f.value ?? "",
        state.status,
        state.question ?? f.question,
        state.question === undefined ? "Local suggestion" : "Reviewer draft",
        String(l.doc + 1),
        book.name,
        book.original ? "Original" : "Incoming",
        String(l.page),
        l.sheet,
        l.rev,
        l.section ?? "",
        l.detail ?? "",
        l.ocr ? "OCR - check image" : "PDF",
        String(l.line),
        l.text,
      ]);
    }
  });
  return new Blob(["\uFEFF", rows.map((row) => row.map(field).join(",")).join("\r\n"), "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
}
export function draft(books: Book[], item: Suggestion, d: Decision) {
  const body = [
    "REQUEST FOR INFORMATION · DRAFT FOR REVIEW",
    "",
    item.title,
    "Discipline or topic · " + categories[item.category],
    "Review status · " + d.status,
    "",
    "Question",
    d.question ?? item.question,
    "",
    "Supporting excerpts",
  ];
  for (const [i, l] of item.evidence.entries())
    body.push("", i + 1 + ". " + cite(books, l), "> " + l.text.replace(/\n/g, "\n> "));
  body.push(
    "",
    "Verify these excerpts and any OCR against the issued drawings and specifications. Confirm scope, cost and schedule with the responsible parties before issuing. No request has been sent.",
  );
  return new Blob([body.join("\r\n")], { type: "text/plain;charset=utf-8" });
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
