import type { Line, Suggestion } from "./insight-types.js";

// The result is an excerpt, never a generated answer. Normalize a copy only.
// Match inflections and trade vocabulary, but never merge supply with install.
const skip = new Set(
  (
    "a an the what which who whom whose where when how why is are was were be been being this that these those " +
    "at by for from in into of on or and to with under i me we you can could do does did should would will shall " +
    "must need needs required require requirements requirement responsible find show tell give list please " +
    "spec specifications specification section sheet detail about regarding any all there project per " +
    "it they take get needed much many have has if happen happens specified shown " +
    "related covers governs apply applies covered around"
  ).split(" "),
);
const variants = new Map<string, string>();
for (const group of [
  "supply supplies supplied supplying furnish furnishes furnished furnishing provide provides provided providing",
  "install installs installing installed installation installations installer installers",
  "submit submits submitted submitting submission submissions submittal submittals",
  "order ordering ordered orders procurement procure procures purchasing purchase purchases buy",
  "delivery deliveries deliver delivers delivered",
  "coordinate coordinates coordinated coordinating coordination",
  "cost costs price prices pricing",
  "approve approves approved approval approvals",
  "connect connected connections connection",
  "schedule scheduling scheduled schedules",
  "inspect inspected inspection inspections",
  "clearance clearances clear",
  "delay delays delayed delaying",
  "mount mounts mounting mounted",
  "width widths wide",
  "height heights tall high",
  "depth depths deep",
  "electrical electric",
  "ft feet foot",
  "inches inch",
]) {
  const words = group.split(" ");
  for (const word of words) variants.set(word, words[0]);
}

function stem(word: string) {
  const known = variants.get(word);
  if (known) return known;
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && /(?:ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !/(?:ss|is|us)$/.test(word)) return word.slice(0, -1);
  return word;
}

const canonical = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\b([a-z]{1,4})\s*-\s*(?=\d)/g, "$1-")
    .replace(/\b(\d{2})[ .-]?(\d{2})[ .-]?(\d{2})\b/g, "$1$2$3");

function tokens(text: string) {
  const words =
    canonical(text)
      .replace(/[’']s\b/g, "")
      .replace(/\b(?:long[ -])?lead[ -]times?\b/g, "lead")
      .replace(/\bhow long\b/g, "lead")
      .replace(/\bset aside\b/g, " ")
      .replace(/\bassigned to\b/g, " ")
      .replace(/\b(?:clear space|clear access)\b/g, "clearance")
      .replace(/\bdetail\s+(\d{1,3}[a-z]?)\b/g, "detail$1")
      .replace(/\b(\d{1,3}[a-z]?)\s*\/\s*(?=[a-z]{1,3}-\d{3}\b)/g, "detail$1 ")
      .match(/[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu) ?? [];
  const out: string[] = [];
  for (const word of words) {
    if (/\d/.test(word)) out.push(word);
    else for (const part of word.split(/[.-]/)) if (!skip.has(part)) out.push(stem(part));
  }
  return out;
}

type Hit = { line: Line; terms: number[]; direct: number; length: number; score: number };
const actions = new Set([
  "supply",
  "install",
  "submit",
  "order",
  "delivery",
  "coordinate",
  "cost",
  "approve",
  "schedule",
  "inspect",
  "lead",
  "long",
  "time",
  "duration",
]);

// Weight matched terms by rarity among indexed lines. Explicit identifiers
// constrain the search. Metadata can qualify text but cannot generate a hit
// on every unrelated line of a requested sheet or section.
export function search(lines: Line[], query: string, limit: number): Suggestion[] {
  if (!Number.isSafeInteger(limit) || limit < 1 || query.length > 240) return [];
  const terms = [...new Set(tokens(query))];
  if (!terms.length) return [];
  const ids = terms.filter((t) => /\d/.test(t));
  const subjects = terms.filter((t) => !ids.includes(t) && !actions.has(t));
  const index = new Map(terms.map((t, i) => [t, i]));
  const counts = terms.map(() => 0);
  const hits: Hit[] = [];
  const found = new Set<string>();
  for (const line of lines) {
    const words = tokens(line.text);
    found.clear();
    for (const word of words) if (index.has(word)) found.add(word);
    const direct = found.size;
    if (!direct) continue;
    if (ids.length) {
      if (line.sheet) found.add(canonical(line.sheet));
      if (line.section) found.add(canonical(line.section));
      if (line.detail) found.add("detail" + line.detail.toLowerCase());
      if (!ids.every((t) => found.has(t))) continue;
    }
    if (subjects.length && !subjects.some((t) => found.has(t))) continue;
    const keys: number[] = [];
    for (const t of found) {
      const i = index.get(t);
      if (i !== undefined) {
        counts[i]++;
        keys.push(i);
      }
    }
    if (keys.length < Math.ceil(terms.length * 0.6)) continue;
    hits.push({ line, terms: keys, direct, length: words.length, score: 0 });
  }
  const weights = counts.map((n) => 1 + Math.log((lines.length + 1) / (n + 1)));
  const people = /\b(?:who|which trade|which contractor|responsible)\b/i.test(query);
  const supply = /\b(?:furnish|suppl)\w*/i;
  const directSupply = people && supply.test(query);
  const sections = /\b(?:which|what)\s+(?:spec(?:ification)?\s+)?section\b/i.test(query);
  const specOnly = terms.length === 1 && /^\d{6}$/.test(terms[0]);
  const detailOnly = terms.length === 2 && terms.some((t) => /^detail\d/.test(t));
  for (const h of hits) {
    const weight = h.terms.reduce((sum, i) => sum + weights[i], 0);
    // A short title or callout can share all the terms of a longer obligation.
    // Prefer the clause for scope questions and the heading for a detail lookup.
    const { text } = h.line;
    let relevance = 1;
    if (
      people &&
      /\b(?:owner|tenant|contractor|installer|by others|vendor|supplier|architect|engineer)\b/i.test(text)
    )
      relevance += 0.3;
    if (directSupply && supply.test(text)) relevance += 0.15;
    if (sections && /\bsection\s+\d/i.test(text)) relevance += 0.4;
    if (specOnly && sectionHeading.test(text)) relevance += 0.4;
    if (detailOnly && h.line.detail) relevance += 0.4;
    if (terms.includes("submit") && /\b(?:submit|submits|submitting|shall)\b/i.test(text))
      relevance += 0.25;
    h.score =
      (weight * relevance * (0.85 + (0.15 * h.direct) / terms.length)) /
      (1 + 0.004 * Math.min(h.length, 30));
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ line }) => ({
      category: "search",
      title: line.text.length > 112 ? line.text.slice(0, 111) + "…" : line.text,
      question: "Please confirm which requirement governs the work described in the cited excerpt.",
      evidence: [line],
    }));
}

type Targets = Map<string, Line[]>;
const sheetId = (line: Line) => line.sheet.trim().toUpperCase();
const pageId = (line: Line) => line.doc + "/" + line.page;
const sectionId = (digits: string) =>
  digits.replace(/[ .-]/g, "").replace(/(\d{2})(\d{2})(\d{2})/, "$1 $2 $3");
const sectionHeading = /^\s*(?:specification\s+)?section\s+(\d{2}[ .-]?\d{2}[ .-]?\d{2})(?=$|\s|[-–—:])/i;
const sheetHeading = /^\s*(?:sheet|drawing)\s+(?:id|number|no\.?)\b/i;
const detailHeading =
  /^\s*(detail|section)\s+([a-z0-9]{1,4})\b(?!\s*\/|[.-]\w|\s+(?:on\s+)?(?:sheet\s+)?[a-z]{1,3}\s*-\s*\d{3})/i;

// Two distinct locations already prove ambiguity. Keep those two for review
// instead of multiplying large lists of duplicate headings by every callout.
function remember(map: Targets, key: string, line: Line) {
  const prior = map.get(key);
  if (!prior) map.set(key, [line]);
  else if (prior.length === 1) {
    const first = prior[0];
    if (
      pageId(first) === pageId(line) &&
      first.ocr !== line.ocr &&
      first.text.trim() === line.text.trim()
    )
      return;
    prior.push(line);
  }
}

function targets(lines: Line[]) {
  const sheets: Targets = new Map(),
    details: Targets = new Map(),
    sections: Targets = new Map();
  const labels = new Map<string, Line>();
  for (const line of lines) {
    const printed = sectionHeading.exec(line.text);
    if (printed) remember(sections, sectionId(printed[1]), line);
    if (!line.sheet) continue;
    const id = pageId(line);
    if (!labels.has(id) || (!line.ocr && sheetHeading.test(line.text))) labels.set(id, line);
    const heading = !printed && detailHeading.exec(line.text);
    if (heading) {
      const key = heading[2].toUpperCase() + "/" + sheetId(line);
      remember(details, key, line);
      remember(details, heading[1].toUpperCase() + " " + key, line);
    }
  }
  for (const line of labels.values()) remember(sheets, sheetId(line), line);
  return { sheets, details, sections };
}

const specCall =
  /\b(?:spec(?:ification)?s?\.?(?:\s+section)?|section)\s+(\d{2}[ .-]?\d{2}[ .-]?\d{2})(?!\w|[.-]\w)/gi;
const sheetCall =
  /(?<![\w.-])(?:(?:(DETAIL|SECTION)\s+)?([A-Z0-9]{1,4})\s*\/\s*|(DETAIL|SECTION)\s+([A-Z0-9]{1,4})\s+(?:ON\s+)?(?:SHEET\s+)?)?([A-Z]{1,3}\s*-\s*\d{3})(?!\w|[.-]\w)/gi;
const explicitSheet = /\b(?:see|refer to|ref\.?|sheets?|drawings?|dwg\.?)\s*$/i;

export function references(lines: Line[], limit: number): Suggestion[] {
  if (!Number.isSafeInteger(limit) || limit < 1) return [];
  const { sheets, details, sections } = targets(lines);
  const out: Suggestion[] = [];
  for (const line of lines) {
    const text = line.text;
    const printed = sectionHeading.exec(text);
    const seen = new Set<string>();
    function link(value: string, matches: Line[] = [], fallback: Line[] = []) {
      if (seen.has(value) || matches.includes(line)) return;
      seen.add(value);
      const missing = !matches.length;
      const ambiguous = matches.length > 1;
      const status = missing ? "Missing" : ambiguous ? "Ambiguous" : "Reference";
      const question = missing
        ? "Could you provide the referenced " +
          value +
          " or confirm the correct identifier? It was not located in the indexed text."
        : ambiguous
          ? "Which location and revision govern " + value + "? Multiple targets were found."
          : "Please confirm that " + value + " applies to the work in the cited note.";
      out.push({
        category: "link",
        title: status + " · " + value,
        question,
        value,
        evidence: [line, ...(missing ? fallback : matches).filter((target) => target !== line)],
      });
    }
    for (const m of text.matchAll(specCall)) {
      if (printed && m.index < printed[0].length) continue;
      const number = sectionId(m[1]);
      link("Section " + number, sections.get(number));
      if (out.length >= limit) return out;
    }
    if (sheetHeading.test(text)) continue;
    for (const m of text.matchAll(sheetCall)) {
      const before = text.slice(0, m.index).trimEnd();
      if (
        before.endsWith("/") ||
        text
          .slice(m.index + m[0].length)
          .trimStart()
          .startsWith("/")
      )
        continue;
      const id = m[5].replace(/\s/g, "").toUpperCase();
      const label = (m[1] || m[3])?.toUpperCase();
      const detail = (m[2] || m[4])?.toUpperCase();
      const candidates = sheets.get(id);
      if (detail && detail !== "SET") {
        const key = (label ? label + " " : "") + detail + "/" + id;
        // Never pick a single detail to break a tie between sheet revisions.
        const value = (label === "SECTION" ? "Section " : "") + detail + "/" + id;
        if (candidates?.length === 1) link(value, details.get(key), candidates);
        else link(value, candidates);
      } else if (id !== sheetId(line) && (candidates || explicitSheet.test(before))) {
        // Unqualified tags can also be equipment IDs. Only flag a missing
        // whole sheet when the text explicitly identifies it as a reference.
        link("Sheet " + id, candidates);
      }
      if (out.length >= limit) return out;
    }
  }
  return out;
}
