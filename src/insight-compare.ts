import type { Line, Suggestion } from "./insight-types.js";

// Compare only explicit tag + attribute + single value assignments. Never
// infer scale or a governing revision from graphical distances or nearby text.
const assignment =
  /^(?:(?:[a-z]|\d+)[.)]\s+)?(?:tag\s+)?([a-z]{1,8}[- ]\d{1,6}[a-z]?)(?:\s*[:|,]\s*|\s+)(clear width|width|height|depth|diameter|thickness|length|voltage|airflow|capacity|flow|rating)\s*(?:=|:|is\b)\s*(\d{1,9}(?:\.\d{1,6})?)\s*(mm|cm|m|in(?:ch(?:es)?)?|ft|feet|foot|["'′″]|v(?:olts?)?|cfm|l\/s|gpm|kw|w|hr|minutes?|min|a|amps?)(?:\.|\s*\.)?$/i;

type Value = { literal: string; comparable: number; source: Line };
function equivalent(unit: string) {
  const u = unit.toLowerCase();
  if (["in", "inch", "inches", '"', "″"].includes(u)) return ["mm", 25.4] as const;
  if (["ft", "feet", "foot", "'", "′"].includes(u)) return ["mm", 304.8] as const;
  if (u === "m" || u === "cm") return ["mm", u === "m" ? 1000 : 10] as const;
  if (u === "kw") return ["w", 1000] as const;
  if (u.startsWith("volt")) return ["v", 1] as const;
  if (u.startsWith("amp")) return ["a", 1] as const;
  if (u.startsWith("minute")) return ["min", 1] as const;
  if (u === "hr") return ["min", 60] as const;
  return [u, 1] as const;
}
export function compareRequirements(lines: Line[], limit: number): Suggestion[] {
  const first = new Map<string, Value>();
  const alternative = new Map<string, Value>();
  const equal = (a: Value, b: Value) => Math.abs(a.comparable - b.comparable) <= 1e-8;
  const seen = new Set<string>();
  const rows: Suggestion[] = [];
  for (const source of lines) {
    if (rows.length >= limit) break;
    const match = assignment.exec(source.text.trim());
    if (!match) continue;
    const [, tag, property, number, measure] = match;
    const [unit, factor] = equivalent(measure);
    const name = tag.toUpperCase().replace(" ", "-") + " " + property.toLowerCase();
    const key = name + " " + unit;
    const current: Value = {
      literal: number + " " + measure,
      comparable: Number(number) * factor,
      source,
    };
    let previous = first.get(key);
    if (!previous) {
      first.set(key, current);
      continue;
    }
    if (previous.source.doc === source.doc && previous.source.page === source.page) {
      if (!equal(previous, current) && !alternative.has(key)) alternative.set(key, current);
      continue;
    }
    // Two locations on the anchor sheet may reuse a tag. Retain a distinct
    // assignment in case a later page agrees with only the first value.
    if (equal(previous, current)) {
      previous = alternative.get(key);
      if (!previous) continue;
    }
    const pair = [key, current.comparable, source.doc, source.page].join("/");
    if (seen.has(pair)) continue;
    seen.add(pair);
    const value = previous.literal + " vs " + current.literal;
    rows.push({
      category: "discrepancy",
      title: "Check " + name,
      value,
      question:
        "The cited pages give different values for " +
        name +
        " (" +
        value +
        "). Please confirm the applicable location, revision and required value before fabrication.",
      evidence: [previous.source, source],
    });
  }
  return rows;
}
