import type { InputPage, Line, Suggestion } from "./insight-types.js";

// Each line index refers to the original extracted page string, including blanks.
// Track explicit heading context separately from references in running text.
export const limits = { chars: 8000000, lines: 80000, width: 4096, pages: 5000 };
export function pageLines(page: InputPage) {
  const lines: Line[] = [];
  let skipped = 0;
  for (const ocr of [false, true]) {
    let section: string | undefined;
    const value = ocr ? page.ocr : page.text;
    if (!value) continue;
    const pattern = /[^\r\n]*(?:\r\n?|\n|$)/g;
    let line = 0;
    while (pattern.lastIndex < value.length) {
      const raw = pattern.exec(value)![0];
      const text = raw.replace(/(?:\r\n?|\n)$/, "");
      line++;
      if (!text.trim()) continue;
      if (text.length > limits.width) {
        skipped++;
        section = undefined;
        continue;
      }
      const heading =
        /^\s*(?:specification\s+)?section\s+(\d{2})[ .-]?(\d{2})[ .-]?(\d{2})(?=$|\s|[-–—:])/i.exec(text);
      if (heading) section = heading.slice(1).join(" ");
      const detail = /^\s*detail\s+(\d{1,3}[a-z]?)(?=\s|$|[–—:-])(?!\s*\/)/i.exec(text)?.[1];
      const { doc, page: number, sheet, rev } = page;
      lines.push({ doc, page: number, line, ocr, sheet, rev, text, section, detail });
      if (/^\s*end of section\b/i.test(text)) section = undefined;
      if (lines.length >= limits.lines) {
        if (pattern.lastIndex < value.length || (!ocr && page.ocr)) skipped++;
        return { lines, skipped };
      }
    }
  }
  return { lines, skipped };
}

export function indexPages(pages: InputPage[]) {
  let skipped = 0,
    withoutText = 0,
    truncated = false;
  const lines: Line[] = [];
  for (const page of pages) {
    const parsed = pageLines(page);
    skipped += parsed.skipped;
    if (!parsed.lines.length) withoutText++;
    for (const l of parsed.lines) {
      if (lines.length >= limits.lines) {
        truncated = true;
        break;
      }
      lines.push(l);
    }
    if (truncated) break;
  }
  return { lines, skipped, withoutText, truncated };
}
export const ref = (l: Line) => [l.doc, l.page, l.ocr ? 1 : 0, l.line].join("/");
export const keyOf = (f: Suggestion) =>
  JSON.stringify([f.category, f.title, f.value, ...f.evidence.map(ref)]);
export function pin(line: Line): Suggestion {
  return {
    category: "search",
    title: "Saved source excerpt",
    question:
      "Please confirm the applicable requirement and its effect on the work described in the cited text.",
    evidence: [line],
  };
}
