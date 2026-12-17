import { pageLines } from "./insight-source.js";
import type { Line, InputPage } from "./insight-types.js";
import type { Review, Decision } from "./review.js";
import type { ComparisonPage } from "./comparison-types.js";

export type Citation = {
  role: "Original" | "Incoming";
  file: string;
  page: number;
  sheet: string;
  rev: string;
  fingerprint: string;
  rotation: number;
  crop: number[];
  line?: Line;
};
export type Fact = { id: string; text: string; sources: Citation[] };
export type SummarySheet = {
  page: ComparisonPage;
  rev: string;
  statement: Fact;
  details: Fact[];
  cautions: string[];
  registration: string;
  compared: boolean;
  status: string;
};
export const bounds = { findingsPerPage: 50, textPerPage: 250000, meeting: 6 };
export function sourceLabel(c: Citation) {
  return [
    c.role + " · " + c.file + " p. " + c.page,
    c.sheet,
    c.rev && "rev " + c.rev,
    c.line && (c.line.ocr ? "OCR" : "Text") + " line " + c.line.line,
    c.line?.section && "§ " + c.line.section,
    c.line?.detail && "detail " + c.line.detail,
  ]
    .filter(Boolean)
    .join(" · ");
}
function key(text: string) {
  const t = text.trim();
  // Require an explicit identifier and field. Compare the complete literal
  // value, including qualifications, units, dates and negations.
  const labeled =
    /^(?:(?:general\s+)?note|keynote|clause|schedule(?:\s+(?:entry|item))?|item|dimension|detail)\s+[a-z0-9][\w.-]{0,24}(?=\s*[:=]|\s+-\s)/i.exec(
      t,
    );
  const tagged =
    /^(?:tag\s+)?[a-z]{1,8}-\d{1,6}[a-z]?\s+(?:clear width|width|height|depth|diameter|thickness|length|voltage|airflow|capacity|flow|rating)\s*(?=[:=]|is\b)/i.exec(
      t,
    );
  return (labeled ?? tagged)?.[0].trim().toUpperCase();
}
const directive =
  /^(?:(?:written\s+)?(?:addendum\s+)?directive|addendum\s+instruction|written\s+instruction)(?:\s+[\w.-]{1,24})?\s*[:–-]\s*\S/i;
function unique(lines: Line[]) {
  const refs = new Map<string, Line | null>();
  for (const l of lines) {
    const id = key(l.text);
    if (id) {
      const k = JSON.stringify([l.section || "", l.detail || "", id]);
      refs.set(k, refs.has(k) ? null : l);
    }
  }
  return refs;
}
export function textFacts(
  original: InputPage | undefined,
  incoming: InputPage | undefined,
  before: Citation | undefined,
  after: Citation,
  allowPair: boolean,
) {
  const facts: Fact[] = [],
    cautions: string[] = [];
  const parse = (p?: InputPage) => {
    if (!p) return [];
    if (p.text.length + p.ocr.length > bounds.textPerPage) {
      cautions.push("Page text exceeds summary limits. Inspect the complete source.");
      return [];
    }
    const result = pageLines(p);
    if (result.skipped) cautions.push("Some source lines exceed indexing limits.");
    if (result.lines.some((l) => l.ocr)) cautions.push("OCR text requires a visual check.");
    return result.lines;
  };
  const lines = parse(incoming);
  if (!lines.length) cautions.push("No indexed incoming text. Inspect the sheet or run OCR in Find.");
  const left = unique(allowPair ? parse(original) : []),
    right = unique(lines);
  let omitted = 0;
  function add(f: Fact) {
    if (facts.length === bounds.findingsPerPage) omitted++;
    else facts.push(f);
  }
  for (const l of lines)
    if (directive.test(l.text.trim()))
      add({
        id: "P" + after.page + "-D" + (l.ocr ? "O" : "N") + l.line,
        text: "Written instruction · " + l.text,
        sources: [{ ...after, line: l }],
      });
  if (allowPair && before)
    for (const [k, b] of right) {
      const a = left.get(k);
      if (left.has(k) && (!a || !b)) {
        cautions.push("Repeated note or schedule identifiers need manual matching.");
        continue;
      }
      if (a && b && a.text.trim() !== b.text.trim())
        add({
          id: "P" + after.page + "-T" + (b.ocr ? "O" : "N") + b.line,
          text: after.sheet + " text changed · Original “" + a.text + "” → Incoming “" + b.text + "”",
          sources: [
            { ...before, line: a },
            { ...after, line: b },
          ],
        });
    }
  if (omitted) cautions.push(omitted + " additional text findings omitted. Inspect the source.");
  return { facts, cautions: [...new Set(cautions)] };
}
export function classify(row: Review, decision: Decision | undefined, p: ComparisonPage, skip: string) {
  const name = p.id === "Unlabeled" ? "Incoming page " + p.incomingPage : p.id;
  if (decision?.action === "Hold" || decision?.action === "Verify with issuer")
    return {
      status: "Hold",
      text: name + " is on hold. " + decision.action + ".",
    };
  if (row.status === "DUPLICATE" || skip === "Duplicate sheet")
    return {
      status: "Duplicate",
      text: name + " is on hold for duplicate sheet identity.",
    };
  if (!skip)
    return {
      status: "Compared",
      text:
        "Compare " +
        name +
        " revision " +
        (decision?.rev || row.rev) +
        " with original page " +
        p.originalPage +
        ".",
    };
  if (row.status === "NEW" && !decision?.pair && (!decision?.id || decision.id === row.id))
    return {
      status: "Appears new",
      text: name + " appears new. Confirm the addition.",
    };
  if (!row.id || row.status === "UNREADABLE" || row.status === "AMBIGUOUS")
    return {
      status: "Check ID",
      text: "Incoming page " + p.incomingPage + " needs a manual sheet ID check.",
    };
  if (row.status === "STALE" && !decision?.pair && !decision?.rev && (!decision?.id || decision.id === row.id))
    return {
      status: "Check revision",
      text: name + " has the same or an earlier printed revision. Check before comparing.",
    };
  return { status: "Check pair", text: name + " needs review. " + skip + "." };
}
export function meeting(rows: SummarySheet[]) {
  const result: Fact[] = [];
  const duplicates = new Set<string>();
  for (const r of rows) {
    if (r.status === "Duplicate") {
      if (duplicates.has(r.page.id)) continue;
      duplicates.add(r.page.id);
      const copies = rows.filter((s) => s.status === "Duplicate" && s.page.id === r.page.id);
      result.push({
        ...r.statement,
        id: "G-" + r.statement.id,
        text: copies.length + " incoming copies of " + r.page.id + " are on hold.",
        sources: copies.flatMap((c) => c.statement.sources.filter((s) => s.role === "Incoming")),
      });
    } else if (r.details.length) result.push(...r.details, r.statement);
    else result.push(r.statement);
  }
  return result;
}
