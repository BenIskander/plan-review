import { histories } from "./editor-history.js";
import { issuePages, type Book } from "./session.js";
import type { Sheet } from "./pdf.js";
import { newPage, type PageMarks } from "./mark-types.js";
import { syncIssues, validateIssues } from "./issue-model.js";

// Reserve issue numbers for staged, cross-sheet edits. Validate every sheet
// before mutating either the register or an undo stack.
export function reserveIssues(book: Book, planned: (sheet: Sheet) => PageMarks | undefined) {
  const key = book.original ? "originalIssues" : "incomingIssues";
  const prior = book.tab[key];
  if (!prior || !book.pages.some(planned)) return () => {};
  const pages = issuePages(book.tab, book.original);
  for (const [i, page] of pages.entries()) {
    const pending = planned(book.pages[i]);
    if (pending) {
      page.marks = pending.marks;
      page.visible = new Set(pending.layers.filter((l) => l.visible).map((l) => l.id));
    }
  }
  const updated = syncIssues(prior, pages);
  validateIssues(updated, pages);
  return () => {
    book.tab[key] = updated;
  };
}

export function commitMarks(sheet: Sheet, marks: PageMarks) {
  const history = histories.get(sheet) ?? { past: [], future: [] };
  history.past.push(sheet.marks ?? newPage());
  if (history.past.length > 80) history.past.shift();
  history.future = [];
  histories.set(sheet, history);
  sheet.marks = marks;
}
