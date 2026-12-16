import { extract } from "./insight-rules.js";
import { compareRequirements } from "./insight-compare.js";
import { references, search } from "./insight-search.js";
import { indexPages, keyOf } from "./insight-source.js";
import type { InputPage, Line, Suggestion } from "./insight-types.js";

type Request = { id: number } & ({ kind: "index"; pages: InputPage[] } | { kind: "ask"; query: string });
let corpus: Line[] = [];
let needed: Set<Line>;
function unique(rows: Suggestion[]) {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (!row.evidence.length || !row.evidence.every((l) => needed.has(l))) throw Error("Missing source.");
    const key = keyOf(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  const { id } = data;
  try {
    if (data.kind === "index") {
      const { lines, skipped, withoutText, truncated } = indexPages(data.pages);
      corpus = lines;
      needed = new Set(lines);
      const changes = compareRequirements(lines, 401);
      const links = references(lines, 801);
      const notes = extract(lines, 1801);
      const findings = unique([
        ...changes.slice(0, 400),
        ...links.slice(0, 800),
        ...notes.slice(0, 1800),
      ]);
      self.postMessage({
        id,
        findings,
        examined: lines.length,
        skipped,
        withoutText,
        truncated: truncated || changes.length > 400 || links.length > 800 || notes.length > 1800,
      });
    } else {
      const findings = unique(search(corpus, data.query, 101));
      self.postMessage({ id, findings: findings.slice(0, 100), truncated: findings.length > 100 });
    }
  } catch {
    self.postMessage({ id, failed: true });
  }
};
