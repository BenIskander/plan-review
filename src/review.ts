import { angleOf, scaleOf, type Registration } from "./geometry.js";

export interface Label {
  id: string;
  rev: string;
  status: string;
  reason: string;
}
export interface Review extends Label {
  base: number | null;
  baseRev: string;
}
export interface Decision {
  id: string;
  rev: string;
  pair: string;
  action: string;
  note: string;
}
export type Register = Map<string, { title: string; rev: string }>;
export const idPattern = /^[A-Z]{1,3}-[0-9]{3}$/;
export const revision = (s: string) => s.replace(/^0+(?=\d)/, "");

export function parsePage(lines: string[]): Label {
  const text = lines.map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
  const ids = text.filter((s) => /^SHEET ID\b/.test(s)).map((s) => s.slice(8).trim());
  const revs = text.filter((s) => /^REVISION\b/.test(s)).map((s) => s.slice(8).trim());
  if (!text.length)
    return { id: "", rev: "", status: "UNREADABLE", reason: "No extractable text. Inspect page image." };
  if (ids.length !== 1 || !idPattern.test(ids[0])) {
    return { id: "", rev: "", status: "AMBIGUOUS", reason: "Expected one labeled sheet ID." };
  }
  if (revs.length !== 1 || !/^\d+$/.test(revs[0])) {
    return { id: ids[0], rev: "", status: "AMBIGUOUS", reason: "Expected one integer revision." };
  }
  return { id: ids[0], rev: revision(revs[0]), status: "", reason: "" };
}

// A quoted field may contain a comma, an escaped quote or a line break.
export function parseCSV(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const invalid = () => new Error("Malformed register CSV. Check quotes and column counts.");
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\n") {
      row.push(cell.trim());
      cell = "";
      closed = false;
      if (c === "\n") {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
      }
    } else if (closed) throw invalid();
    else if (c === '"') {
      if (cell) throw invalid();
      quoted = true;
    } else cell += c;
  }
  if (quoted) throw invalid();
  return rows;
}

export function readRegister(raw: string): Register {
  const [head, ...rows] = parseCSV(raw);
  const required = ["sheet_id", "title", "revision"];
  if (!head || new Set(head).size !== head.length || !required.every((k) => head.includes(k))) {
    throw Error("Use unique CSV headers including sheet_id, title and revision.");
  }
  const result: Register = new Map();
  for (const [index, row] of rows.entries()) {
    const [id, title, rev] = required.map((k) => row[head.indexOf(k)]);
    if (
      row.length !== head.length ||
      !idPattern.test(id) ||
      !title ||
      !/^\d+$/.test(rev) ||
      result.has(id)
    ) {
      throw Error(
        "Check register row " + (index + 2) + " for a duplicate, invalid label or missing field.",
      );
    }
    result.set(id, { title, rev: revision(rev) });
  }
  return result;
}

function counts(labels: Label[]) {
  const map = new Map<string, number>();
  for (const { id } of labels) if (id) map.set(id, (map.get(id) ?? 0) + 1);
  return map;
}

export function compare(original: Label[], incoming: Label[], register?: Register) {
  const oldCounts = counts(original),
    newCounts = counts(incoming);
  const issues: string[] = [];
  const unique = new Map<string, number>();
  const base = original.map((label, i) => {
    const { id, rev } = label;
    let reason = label.reason;
    if (id && oldCounts.get(id)! > 1) reason = "Duplicate base ID. Pair manually.";
    if (!reason) {
      unique.set(id, i);
      if (register && register.get(id)?.rev !== rev)
        reason = "Base ID or revision does not match the register.";
    }
    if (reason) issues.push("Base p. " + (i + 1) + " · " + reason);
    return { ...label, status: reason ? "CHECK_BASE" : "BASE", reason, base: null, baseRev: "" };
  });
  if (register) {
    const missing = [...register.keys()].filter((id) => !oldCounts.has(id)).length;
    if (missing) issues.push(missing + " register sheet(s) absent from the base.");
    if (!original.length) issues.push("A base PDF is required to validate a register.");
  }
  const list: Review[] = incoming.map(({ id, rev, status, reason }) => {
    const index = unique.get(id) ?? null;
    const baseRev = index === null ? "" : original[index].rev;
    const n = newCounts.get(id) ?? 0;
    if (n > 1) {
      status = "DUPLICATE";
      reason = (n + " pages share this ID. Hold all. " + reason).trim();
    } else if (!status) {
      if (!original.length) {
        status = "UNPAIRED";
        reason = "Single document. No base PDF to compare.";
      } else if (index === null) {
        if (issues.length) {
          status = "CHECK_BASE";
          reason = "Base set unverified. Check identity and pair manually.";
        } else {
          status = "NEW";
          reason = "Absent from original. Confirm addition.";
        }
      } else if (rev.length < baseRev.length || (rev.length === baseRev.length && rev <= baseRev)) {
        status = "STALE";
        reason = "Same or earlier revision. Hold.";
      } else {
        status = "CANDIDATE_REVISION";
        reason = "Higher revision. Compare before approval.";
      }
    }
    return { id, rev, status, reason, base: index, baseRev };
  });
  return { base, list, issues };
}

export function selectedBase(row: Review, decision?: Decision) {
  if (!decision?.pair) return row.base;
  return decision.pair === "none" ? null : Number(decision.pair) - 1;
}

export function field(value: string) {
  // Guard leading control characters and operators even after whitespace.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: CSV protection covers leading control bytes.
  const safe = /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value; // eslint-disable-line no-control-regex -- Detect control bytes before formulas.
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

export function exportCSV(
  rows: Review[],
  decisions: Map<number, Decision>,
  warnings: string[] = [],
  alignments: ReadonlyMap<number, Registration> = new Map(),
) {
  const head = [
    "addendum_page",
    "sheet_id",
    "revision",
    "original_page",
    "original_revision",
    "status",
    "reason",
  ];
  if (decisions.size)
    head.push("manual_sheet_id", "manual_revision", "manual_original_page", "decision", "note");
  if (warnings.length) head.push("base_validation");
  const columns = [
    "alignment_original_page",
    "alignment_scale",
    "rotation_clockwise_deg",
    "check_error_pt",
    "tolerance_pt",
    "reference_1_pt",
    "reference_2_pt",
    "check_3_pt",
  ];
  if (alignments.size) head.push(...columns);
  const body = rows.map((r, i) => {
    const d = decisions.get(i);
    const cells = [
      String(i + 1),
      r.id,
      r.rev,
      r.base === null ? "" : String(r.base + 1),
      r.baseRev,
      r.status,
      r.reason,
    ];
    if (decisions.size)
      cells.push(d?.id ?? "", d?.rev ?? "", d?.pair ?? "", d?.action ?? "", d?.note ?? "");
    if (warnings.length) cells.push("Unverified. Check base and register before using matches.");
    const safe = cells.map(field);
    if (alignments.size) {
      const fit = alignments.get(i),
        base = selectedBase(r, d);
      if (fit && base !== null) {
        // Only internally generated numeric values. Pairs list original x y / incoming x y.
        safe.push(
          String(base + 1),
          scaleOf(fit.transform).toFixed(8),
          angleOf(fit.transform).toFixed(6),
          fit.error.toFixed(6),
          String(fit.tolerance),
          ...fit.points.map((pair) => pair.map((p) => p.x.toFixed(5) + " " + p.y.toFixed(5)).join(" / ")),
        );
      } else safe.push(...columns.map(() => ""));
    }
    return safe.join(",");
  });
  return [head.join(","), ...body, ""].join("\r\n");
}
