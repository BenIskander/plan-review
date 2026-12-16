import type { Choice, Plan, PlannedPage, Transfer } from "./control-types.js";
import { angleOf, assess, scaleOf, type Transform } from "./geometry.js";
import { validatePage } from "./mark-model.js";
import { bounds, rotatedBounds } from "./mark-render.js";
import type { Mark, PageMarks } from "./mark-types.js";
import type { Sheet } from "./pdf.js";
import { revision, selectedBase, type Decision } from "./review.js";
import type { Tab } from "./session.js";

const held = (d?: Decision) => d?.action === "Hold" || d?.action === "Verify with issuer";
const key = (id: string) => id.trim().toUpperCase();
function newer(rev: string, previous: string) {
  // Numeric revisions may exceed safe integer precision.
  const a = revision(rev),
    b = revision(previous);
  return /^\d+$/.test(a) && /^\d+$/.test(b) && (a.length > b.length || (a.length === b.length && a > b));
}

// Effective labels may introduce another conflict, but a correction must never
// silently clear the original duplicate finding or select a different base.
export function choices(tab: Tab): Choice[] {
  const counts = new Map<string, number>();
  const labels = tab.result.list.map((r, i) => {
    const d = tab.decisions.get(i);
    const id = (typeof d?.id === "string" ? d.id || r.id : r.id).trim(),
      rev = (typeof d?.rev === "string" ? d.rev || r.rev : r.rev).trim();
    counts.set(key(id), (counts.get(key(id)) ?? 0) + 1);
    return { id, rev };
  });
  return tab.result.list.map((r, i) => {
    const d = tab.decisions.get(i);
    const { id, rev } = labels[i];
    const choose = (action: Choice["action"], reason: string): Choice => ({ id, rev, action, reason });
    if (d && held(d)) return choose("skip", d.action + " · Clear in Review to include");
    if (d && ![d.action, d.id, d.rev, d.pair].every((v) => typeof v === "string"))
      return choose("review", "Check saved review fields");
    if (id && counts.get(key(id))! > 1) return choose("review", "Duplicate incoming sheet ID");
    if (id !== r.id || rev !== r.rev || selectedBase(r, d) !== r.base)
      return choose("review", "Confirm manual correction or pairing");
    if (tab.result.issues.length) return choose("review", "Check original set and register");
    if (!tab.original.length && r.status === "UNPAIRED") return choose("add", "Single document");
    const base = r.base === null ? undefined : tab.result.base[r.base];
    if (
      r.status === "CANDIDATE_REVISION" &&
      r.base !== null &&
      base?.status === "BASE" &&
      base.id === id &&
      newer(rev, base.rev)
    )
      return choose(r.base, "Unique match · higher revision");
    return choose("review", r.reason || "Confirm sheet identity");
  });
}

// A mark stores unrotated vertices and an angle about its bounds center.
// Apply the inverse fit to that center. Rotating raw vertices would deform
// two-corner shapes and rotate their text twice.
function relocate(mark: Mark, fit: Transform): Mark {
  const b = bounds(mark),
    x = b.x + b.w / 2,
    y = b.y + b.h / 2;
  const dx = x - fit.x,
    dy = y - fit.y;
  const scale = 1 / scaleOf(fit);
  const cx = (fit.a * dx + fit.b * dy) * scale * scale;
  const cy = (-fit.b * dx + fit.a * dy) * scale * scale;
  return {
    ...mark,
    points: mark.points.map((p) => ({ x: cx + scale * (p.x - x), y: cy + scale * (p.y - y) })),
    angle: (mark.angle - angleOf(fit)) % 360,
    style: { ...mark.style, weight: mark.style.weight * scale, fontSize: mark.style.fontSize * scale },
  };
}
function inside(m: Mark, p: Sheet) {
  const { x, y, w, h } = rotatedBounds(m);
  return x >= -1e-7 && y >= -1e-7 && x + w <= p.width + 1e-7 && y + h <= p.height + 1e-7;
}

function merge(original: PageMarks, added: Mark[], incoming?: PageMarks): PageMarks {
  const layers = incoming?.layers.slice() ?? [],
    marks = incoming?.marks.slice() ?? [];
  const used = new Set(layers.map((l) => l.id));
  for (const m of marks) {
    used.add(m.id);
    if (m.group) used.add(m.group);
  }
  let serial = 0;
  function fresh() {
    let id: string;
    do id = "transfer-" + ++serial;
    while (used.has(id));
    return id;
  }
  const layerIds = new Map<string, string>(),
    groupIds = new Map<string, string>();
  const needed = new Set(added.map((m) => m.layer));
  for (const layer of original.layers)
    if (needed.has(layer.id)) {
      const id = fresh();
      layerIds.set(layer.id, id);
      layers.push({ ...layer, id });
    }
  for (const m of added) {
    if (m.group && !groupIds.has(m.group)) groupIds.set(m.group, fresh());
    marks.push({
      ...m,
      id: fresh(),
      layer: layerIds.get(m.layer)!,
      group: m.group && groupIds.get(m.group),
    });
  }
  return validatePage({ layers, marks });
}

function transferMarks(tab: Tab, page: PlannedPage, mode: Transfer, result: Plan) {
  const base = tab.original[page.replaced!],
    next = page.sheet;
  if (!base.marks?.marks.length) return;
  const visible = new Set(base.marks.layers.filter((l) => l.visible).map((l) => l.id));
  const marks = base.marks.marks.filter((m) => visible.has(m.layer));
  if (!marks.length) return;
  const label = "Incoming p. " + next.page + " · ";
  if (mode === "off") {
    result.warnings.push(
      label + marks.length + " original markup(s) will stay on the superseded sheet only.",
    );
    return;
  }
  const shown = new Set(next.marks?.layers.filter((l) => l.visible).map((l) => l.id));
  const existing = new Set(next.marks?.marks.filter((m) => shown.has(m.layer)).map((m) => m.id));
  if (marks.some((m) => existing.has(m.id)))
    result.warnings.push(label + "Some markup IDs already exist. Check both copies before issue.");
  let moved = marks;
  if (mode === "aligned") {
    const i = page.index,
      pair = selectedBase(tab.result.list[i], tab.decisions.get(i));
    const saved = tab.alignments.get(i);
    const check = saved && pair === page.replaced && assess(saved.points, [base, next], saved.tolerance);
    if (!check || !check.valid || !check.fit) {
      result.errors.push(label + "Align and verify this exact pair before transferring markups.");
      return;
    }
    const fit = check.fit;
    moved = marks.map((m) => relocate(m, fit.transform));
    result.warnings.push(
      label + "Check transferred positions. Point 3 error " + fit.error.toFixed(3) + " pt.",
    );
  } else {
    if (!(Math.abs(base.width - next.width) < 0.01 && Math.abs(base.height - next.height) < 0.01)) {
      result.errors.push(label + "Paper dimensions differ. Align the pair or disable transfer.");
      return;
    }
    result.warnings.push(label + "Verify paper positions. Equal size does not guarantee alignment.");
  }
  // Do not expose clipped content on a larger sheet or lose it on a smaller one.
  if (moved.some((m, i) => !inside(marks[i], base) || !inside(m, next))) {
    result.errors.push(
      label + "A transferred markup crosses a sheet edge. Check the marks and alignment.",
    );
    return;
  }
  try {
    page.sheet = { ...next, marks: merge(base.marks, moved, next.marks) };
    page.transferred = moved.length;
  } catch {
    result.errors.push(label + "Transferred geometry, styles or layers exceed markup limits.");
  }
}

const validLabel = (s: string, limit: number) =>
  typeof s === "string" && s.length <= limit && !/\p{Cc}/u.test(s);
function assemble(tab: Tab, rows: Choice[], transfer: Transfer): Plan {
  const current = tab.original.map<PlannedPage>((sheet, index) => ({
    sheet,
    index,
    original: true,
    id: sheet.label.id,
    rev: sheet.label.rev,
    transferred: 0,
  }));
  const result: Plan = { current, superseded: [], errors: [], warnings: [...tab.result.issues] };
  if (
    !Array.isArray(rows) ||
    rows.length !== tab.incoming.length ||
    !["off", "paper", "aligned"].includes(transfer)
  )
    throw Error();
  for (const [index, row] of rows.entries()) {
    const sheet = tab.incoming[index],
      label = "Incoming p. " + sheet.page + " · ";
    if (row.action === "skip") continue;
    if (row.action === "review") {
      result.errors.push(label + "Choose a replacement, add or skip.");
      continue;
    }
    if (held(tab.decisions.get(index))) {
      result.errors.push(label + "Clear the hold in Review before including this page.");
      continue;
    }
    if (!validLabel(row.id, 64) || !validLabel(row.rev, 32)) {
      result.errors.push(label + "Use printable labels up to 64 characters for ID and 32 for revision.");
      continue;
    }
    const page: PlannedPage = {
      index,
      sheet,
      original: false,
      id: row.id.trim(),
      rev: row.rev.trim(),
      transferred: 0,
    };
    const target = row.action;
    if (target === "add") {
      current.push(page);
      continue;
    }
    if (!Number.isInteger(target) || !tab.original[target]) {
      result.errors.push(label + "Choose an existing original page.");
      continue;
    }
    const old = current[target];
    if (!old.original) {
      result.errors.push(label + "Original p. " + (target + 1) + " already has a replacement.");
      continue;
    }
    if (!page.id || page.id !== old.id)
      result.warnings.push(label + "Verify replacement with different or unknown sheet ID.");
    if (!newer(page.rev, old.rev))
      result.warnings.push(label + "Revision not confirmed newer than original.");
    page.replaced = target;
    transferMarks(tab, page, transfer, result);
    result.superseded.push(old);
    current[target] = page;
  }
  result.superseded.sort((a, b) => a.index - b.index);
  const ids = new Set<string>();
  for (const [i, page] of current.entries()) {
    const id = key(page.id),
      label = "Output p. " + (i + 1) + " · ";
    if (page.original && !validLabel(page.rev, 32))
      result.errors.push(label + "Original revision exceeds 32 characters. Check the original file.");
    if (!id || !page.rev) result.warnings.push(label + "Incomplete sheet ID or revision.");
    if (id && ids.has(id)) result.warnings.push(label + "Duplicate sheet ID. Verify before issue.");
    ids.add(id);
  }
  if (!current.length) result.errors.push("Include at least one page.");
  return result;
}
export function plan(tab: Tab, rows: Choice[], transfer: Transfer): Plan {
  try {
    return assemble(tab, rows, transfer);
  } catch {
    return {
      current: [],
      superseded: [],
      errors: ["Invalid sheet plan. Check choices and source data."],
      warnings: [],
    };
  }
}
