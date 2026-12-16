import { histories, historyBySheet } from "./editor-history.js";
import type { Sheet } from "./pdf.js";
import { issuePages, type Book } from "./session.js";
import { syncIssues, validateIssues } from "./issue-model.js";
import type { Marker, Match, Region } from "./symbol-types.js";
import { defaultStyle, newPage, type PageMarks } from "./mark-types.js";
import { validatePage } from "./mark-model.js";
import { validateTakeoff } from "./takeoff-model.js";
import { emptyTakePage, type TakePage, type Point } from "./takeoff-types.js";
import { field } from "./review.js";

export type Target = { book: Book; sheet: Sheet };
export type Finding = Target & Marker & Match & { added?: string; group?: string };
export type Destination = "markup" | "estimate" | "both";
const center = (r: Region) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const label = (r: Target) =>
  (!r.book.original && r.book.tab.decisions.get(r.sheet.page - 1)?.id) || r.sheet.label.id;
export const sheetCaption = (target: Target) =>
  "P. " + target.sheet.page + " · " + (label(target) || "Unlabeled");
type Edit = { marks?: PageMarks; take?: TakePage };
const tolerance = (r: Region) => Math.max(0.5, Math.min(r.width, r.height) * 0.2);
const midpoint = ([a, b]: Point[]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const normalized = (s: string) => s.trim().toLowerCase();

// A cell spans twice the largest tolerance on this sheet. Only its eight
// neighbors can also contain duplicates. Each hit keeps its own exact radius.
function centerIndex(size: number) {
  const buckets = new Map<string, Point[]>();
  const cell = (v: number) => Math.floor(v / size);
  return {
    add(p: Point) {
      const key = cell(p.x) + "," + cell(p.y);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(p);
      else buckets.set(key, [p]);
    },
    near(p: Point, radius: number) {
      const x = cell(p.x),
        y = cell(p.y);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = buckets.get(x + dx + "," + (y + dy));
          if (bucket?.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= radius)) return true;
        }
      return false;
    },
  };
}

export function prepareCounts(findings: Finding[], value: string, output: Destination) {
  const name = value.trim();
  if (!name || name.length > 70 || /\p{Cc}/u.test(name))
    throw Error("Give the count a name of 1–70 characters.");
  const rows = findings.filter((r) => r.state === "accepted");
  if (!rows.length) throw Error("Accept at least one match first.");
  const grouping = new Map<Sheet, Finding[]>();
  for (const row of rows) {
    const list = grouping.get(row.sheet) ?? [];
    list.push(row);
    grouping.set(row.sheet, list);
  }
  const plan = new Map<Sheet, Edit>();
  const result = new Map<Finding, string>();
  const key = normalized(name);
  let marks = 0,
    counts = 0,
    skipped = 0;
  for (const [sheet, hits] of grouping) {
    const edit: Edit = {};
    const page = sheet.marks ?? newPage(),
      take = sheet.takeoff ?? emptyTakePage();
    const layerName = "Count · " + name;
    let layer = page.layers.find((l) => normalized(l.name) === normalized(layerName));
    const layers = page.layers.slice(),
      items = take.items.slice(),
      circles = page.marks.slice();
    const size = 2 * hits.reduce((max, hit) => Math.max(max, tolerance(hit)), 0);
    const markup = centerIndex(size),
      estimate = centerIndex(size);
    if (output !== "estimate")
      for (const m of circles)
        if (m.kind === "ellipse" && normalized(m.text) === key) markup.add(midpoint(m.points));
    if (output !== "markup")
      for (const m of items)
        if (m.kind === "count" && normalized(m.name) === key) estimate.add(m.points[0]);
    for (const r of hits) {
      const p = center(r);
      const additions: string[] = [];
      if (output !== "estimate") {
        if (markup.near(p, tolerance(r))) skipped++;
        else {
          if (layer && (!layer.visible || layer.locked))
            throw Error(
              "Show and unlock " + layer.name + " on " + sheetCaption(r) + " before adding counts.",
            );
          if (!layer) {
            layer = { name: layerName, id: crypto.randomUUID(), visible: true, locked: false };
            layers.push(layer);
          }
          const radius = Math.min(
            Math.max(2, Math.max(r.width, r.height) * 0.55),
            p.x,
            p.y,
            sheet.width - p.x,
            sheet.height - p.y,
          );
          if (!(radius > 0)) throw Error("Check the count location near the sheet edge.");
          const now = Date.now();
          const points = [
            { x: p.x - radius, y: p.y - radius },
            { x: p.x + radius, y: p.y + radius },
          ];
          markup.add(midpoint(points));
          circles.push({
            kind: "ellipse",
            id: crypto.randomUUID(),
            points,
            angle: 0,
            style: {
              ...defaultStyle(),
              weight: Math.max(0.5, Math.min(3, radius / 9)),
              color: "#00776a",
            },
            locked: false,
            layer: layer.id,
            created: now,
            updated: now,
            text: name,
          });
          marks++;
          additions.push("Markup");
        }
      }
      if (output !== "markup") {
        if (estimate.near(p, tolerance(r))) skipped++;
        else {
          estimate.add(p);
          items.push({
            kind: "count",
            id: crypto.randomUUID(),
            name,
            unit: "ft",
            points: [p],
            holes: [],
            depth: 0,
            price: 0,
            formula: "",
            material: "",
          });
          counts++;
          additions.push("Measure");
        }
      }
      result.set(r, additions.join(" + ") || "Already present");
    }
    if (page.marks.length !== circles.length) {
      try {
        edit.marks = validatePage({ layers, marks: circles });
      } catch {
        throw Error("Markup or layer limit reached on " + sheetCaption(hits[0]) + ". Reduce this batch.");
      }
    }
    if (items.length !== take.items.length) {
      edit.take = { ...take, items };
      validateTakeoff(edit.take, sheet);
    }
    if (edit.marks || edit.take) plan.set(sheet, edit);
  }
  // Assign issue numbers in this batch, even when a later change adds
  // marks on earlier pages. Keep detached entries for per-sheet undo.
  const documents = new Set(rows.map((r) => r.book));
  const commitRegisters: (() => void)[] = [];
  if (marks)
    for (const book of documents) {
      const key = book.original ? "originalIssues" : "incomingIssues";
      const prior = book.tab[key];
      if (!prior || !book.pages.some((sheet) => plan.get(sheet)?.marks)) continue;
      const pages = issuePages(book.tab, book.original);
      for (const [i, page] of pages.entries()) {
        const pending = plan.get(book.pages[i])?.marks;
        if (pending) {
          page.marks = pending.marks;
          page.visible = new Set(pending.layers.filter((l) => l.visible).map((l) => l.id));
        }
      }
      const updated = syncIssues(prior, pages);
      validateIssues(updated, pages);
      commitRegisters.push(() => {
        book.tab[key] = updated;
      });
    }
  // Complete every validation before changing any sheet or undo queue.
  return {
    marks,
    counts,
    skipped,
    sheets: plan.size,
    documents: documents.size,
    apply() {
      for (const [sheet, { marks, take }] of plan) {
        if (marks) {
          const history = histories.get(sheet) ?? { past: [], future: [] };
          history.past.push(sheet.marks ?? newPage());
          if (history.past.length > 80) history.past.shift();
          history.future = [];
          histories.set(sheet, history);
          sheet.marks = marks;
        }
        if (take) {
          const history = historyBySheet.get(sheet) ?? { undo: [], redo: [] };
          history.undo.push(sheet.takeoff ?? emptyTakePage());
          if (history.undo.length > 60) history.undo.shift();
          history.redo = [];
          historyBySheet.set(sheet, history);
          sheet.takeoff = take;
        }
      }
      for (const commit of commitRegisters) commit();
      for (const [r, description] of result) {
        r.state = "counted";
        r.added = description;
        r.group = name;
        if (plan.has(r.sheet)) r.book.tab.dirty = true;
      }
    },
  };
}

export function resultsCSV(
  findings: Finding[],
  books: Book[],
  sample: Target,
  region: Region,
  settings: string,
) {
  const columns = [
    "document",
    "document_index",
    "source",
    "page",
    "sheet_id",
    "result",
    "decision",
    "group",
    "output",
    "score_percent",
    "angle_deg",
    "scale",
    "center_x_pt",
    "center_y_pt",
    "width_pt",
    "height_pt",
    "template_document",
    "template_index",
    "template_page",
    "sample_x_pt",
    "sample_y_pt",
    "sample_width_pt",
    "sample_height_pt",
    "settings",
  ];
  const data = findings.map((r) => {
    const point = center(r);
    return [
      r.book.name,
      books.indexOf(r.book) + 1,
      r.book.original ? "Original" : "Incoming",
      r.sheet.page,
      label(r),
      r.id,
      r.state,
      r.group ?? "",
      r.added ?? "",
      (r.score * 100).toFixed(2),
      r.angle,
      r.scale,
      point.x,
      point.y,
      r.width,
      r.height,
      sample.book.name,
      books.indexOf(sample.book) + 1,
      sample.sheet.page,
      region.x,
      region.y,
      region.width,
      region.height,
      settings,
    ];
  });
  return new Blob(
    [
      "\uFEFF",
      [columns, ...data].map((row) => row.map((v) => field(String(v))).join(",")).join("\r\n") + "\r\n",
    ],
    { type: "text/csv;charset=utf-8" },
  );
}
