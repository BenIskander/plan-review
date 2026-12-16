import { bounds } from "./mark-render.js";
import { labels } from "./mark-tools.js";
import type { Mark, Point } from "./mark-types.js";
import {
  allColumns,
  columns,
  type Issue,
  type IssueBook,
  type IssuePage,
  type IssueRow,
  type Space,
} from "./issue-types.js";

const keyOf = (page: number, mark: Mark) => page + ":" + mark.id;
const timestamp = (n: number) => Number.isFinite(n) && n >= 0 && n <= 8.64e15;
const iso = (n: number) => (timestamp(n) ? new Date(n).toISOString() : "");
const levels = ["Building", "Area", "Room"];

function newIssue(mark: Mark, number: number): Issue {
  return {
    number,
    subject: labels[mark.kind][0],
    // Blank overrides continue following edits to the markup and source sheet.
    description: "",
    sheet: "",
    title: "",
    author: "",
    responsible: "",
    category: "",
    spec: "",
    location: "",
    rfi: "",
    submittal: "",
    status: "Open",
    priority: "Normal",
    due: "",
    quantity: 1,
    price: 0,
    punch: false,
    modified: timestamp(mark.updated) ? mark.updated : 0,
    custom: {},
    comments: [],
  };
}

// Number all marks, even those on hidden layers. Retain deleted marks' issue
// records in this editing session so undo can restore the same identity.
export function syncIssues(book: IssueBook, pages: IssuePage[]): IssueBook {
  let { entries, next } = book;
  for (const page of pages) {
    for (const mark of page.marks) {
      const key = keyOf(page.page, mark);
      if (entries.has(key)) continue;
      if (!Number.isSafeInteger(next + 1)) throw Error("Issue number limit reached.");
      if (entries === book.entries) entries = new Map(entries);
      entries.set(key, newIssue(mark, next++));
    }
  }
  return entries === book.entries ? book : { ...book, entries, next };
}

// Persist only attached records. Never reuse a number from a deleted issue.
export function liveIssues(book: IssueBook, pages: IssuePage[]): IssueBook {
  const current = syncIssues(book, pages);
  const entries = new Map<string, Issue>();
  for (const page of pages) {
    for (const mark of page.marks) {
      const key = keyOf(page.page, mark);
      entries.set(key, current.entries.get(key)!);
    }
  }
  return entries.size === current.entries.size ? current : { ...current, entries };
}

function check(valid: unknown, message = "Unsupported or damaged issue data."): asserts valid {
  if (!valid) throw Error(message);
}

function text(value: string, max = 200) {
  check(typeof value === "string" && value.length <= max, "Check issue text and field lengths.");
}

function name(value: string, max = 60) {
  text(value, max);
  check(value && value === value.trim() && !/[\r\n\t]/.test(value), "Enter a name on one line.");
}

const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
const priceLimit = 1e12;
// Match takeoff line pricing. Normalize floating point residue before rounding
// to cents so a value such as 1.005 gives 1.01.
const extended = (i: Issue) => Math.round(Number((i.quantity * i.price * 100).toPrecision(15))) / 100;

function validateEntry(issue: Issue, fields: Set<string>, statuses: Set<string>, mark?: Mark) {
  text(issue.sheet, 300);
  text(issue.title, 300);
  text(issue.description, 5000);
  for (const value of [
    issue.subject,
    issue.author,
    issue.responsible,
    issue.category,
    issue.spec,
    issue.location,
    issue.rfi,
    issue.submittal,
  ])
    text(value);
  check(issue.subject.trim(), "Enter a subject.");
  check(["Low", "Normal", "High", "Urgent"].includes(issue.priority), "Choose a priority.");
  check(statuses.has(issue.status), "Choose an existing status.");
  check(typeof issue.punch === "boolean" && timestamp(issue.modified));
  if (issue.due !== "") {
    text(issue.due, 10);
    const due = Date.parse(issue.due);
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(issue.due) &&
        !issue.due.startsWith("0000") &&
        Number.isFinite(due) &&
        new Date(due).toISOString().slice(0, 10) === issue.due,
      "Enter a valid due date.",
    );
  }
  for (const value of [issue.price, issue.quantity, issue.quantity * issue.price])
    check(
      Number.isFinite(value) && value >= 0 && value <= priceLimit,
      "Use quantities, prices and total costs between zero and one trillion.",
    );
  if (issue.space !== undefined) {
    check(issue.space && levels.includes(issue.space.kind));
    name(issue.space.name, 120);
    check(
      !mark || mark.kind === "rectangle" || mark.kind === "polygon",
      "Define a space using a rectangle or polygon.",
    );
  }
  const custom = issue.custom;
  check(
    custom &&
      (Object.getPrototypeOf(custom) === Object.prototype || Object.getPrototypeOf(custom) === null),
  );
  for (const [field, value] of Object.entries(custom)) {
    check(fields.has(field), "Unknown custom field.");
    text(value, 1000);
  }
  check(
    Array.isArray(issue.comments) && issue.comments.length <= 500,
    "Limit each issue to 500 comments.",
  );
  const ids = new Set<string>();
  for (const reply of issue.comments) {
    check(typeof reply.id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(reply.id) && !ids.has(reply.id));
    check(
      timestamp(reply.created) && (reply.parent === undefined || ids.has(reply.parent)),
      "Select an earlier comment to reply to.",
    );
    text(reply.author);
    text(reply.message, 5000);
    check(reply.message.trim(), "Enter a comment.");
    ids.add(reply.id);
  }
}

export function validateIssues(book: IssueBook, pages: IssuePage[]): void {
  check(
    book &&
      book.entries instanceof Map &&
      Number.isSafeInteger(book.next) &&
      book.next > 0 &&
      book.next < Number.MAX_SAFE_INTEGER,
  );
  check(
    Array.isArray(book.statuses) && book.statuses.length > 0 && book.statuses.length <= 64,
    "Keep between one and 64 statuses.",
  );
  check(book.statuses[0].name === "Open" && !book.statuses[0].closed, "Keep Open as the initial status.");
  const statuses = new Set<string>(),
    names = new Set<string>();
  for (const status of book.statuses) {
    name(status.name);
    check(
      typeof status.closed === "boolean" &&
        typeof status.color === "string" &&
        /^#[\da-f]{6}$/i.test(status.color),
      "Choose a valid status color and state.",
    );
    const key = normalized(status.name);
    check(!names.has(key), "Each status needs a different name.");
    names.add(key);
    statuses.add(status.name);
  }
  check(Array.isArray(book.fields) && book.fields.length <= 32, "Use up to 32 custom fields.");
  // Reports add these source and state columns alongside the selected fields.
  const headings = new Set(["document", "filter", "state", ...columns.map((c) => normalized(c.label))]);
  for (const field of book.fields) {
    name(field);
    const key = normalized(field);
    check(
      !headings.has(key) && !["__proto__", "constructor", "prototype"].includes(key),
      "Choose a unique custom field name different from the standard columns.",
    );
    headings.add(key);
  }
  const fields = new Set(book.fields);
  const keys = new Set(allColumns(book).map((c) => c.key));
  check(Array.isArray(book.columns) && new Set(book.columns).size === book.columns.length);
  for (const key of book.columns) check(keys.has(key), "Choose an available column.");
  check(book.legend && keys.has(book.legend.by), "Choose an available legend field.");
  name(book.legend.title, 120);
  const marks = new Map<string, Mark>(),
    pageNumbers = new Set<number>();
  for (const page of pages) {
    check(Number.isSafeInteger(page.page) && page.page > 0 && !pageNumbers.has(page.page));
    pageNumbers.add(page.page);
    for (const mark of page.marks) {
      const key = keyOf(page.page, mark);
      check(!marks.has(key) && book.entries.has(key), "Missing or duplicate markup identity.");
      marks.set(key, mark);
    }
  }
  const ids = new Set<number>();
  for (const [key, issue] of book.entries) {
    check(
      typeof key === "string" &&
        /^[1-9]\d*:[A-Za-z0-9_-]{1,100}$/.test(key) &&
        pageNumbers.has(Number.parseInt(key, 10)),
      "Unknown markup page or ID.",
    );
    check(
      issue &&
        Number.isSafeInteger(issue.number) &&
        issue.number > 0 &&
        issue.number < book.next &&
        !ids.has(issue.number),
      "Invalid or duplicate issue number.",
    );
    ids.add(issue.number);
    validateEntry(issue, fields, statuses, marks.get(key));
  }
}

function center(mark: Mark) {
  const box = bounds(mark);
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

function rotate(p: Point, pivot: Point, degrees: number) {
  const radians = (degrees * Math.PI) / 180,
    c = Math.cos(radians),
    s = Math.sin(radians);
  const dx = p.x - pivot.x,
    dy = p.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dy * c + dx * s };
}

function anchor(mark: Mark) {
  const pivot = center(mark);
  const [a, b] = mark.points;
  if (mark.kind === "callout") return rotate(a, pivot, mark.angle);
  if (mark.kind === "arrow") return rotate(b, pivot, mark.angle);
  if (mark.kind === "cloudCallout")
    return rotate({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pivot, mark.angle);
  return pivot;
}

// Match SVG's nonzero winding rule. Include points on shared boundaries in
// both spaces, so ambiguous assignments stay visible for human review.
const epsilon = 1e-7;
function inside(point: Point, ring: Point[]) {
  let winding = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const cross = dx * (point.y - a.y) - dy * (point.x - a.x);
    if (
      Math.abs(cross) <= epsilon * (Math.abs(dx) + Math.abs(dy)) &&
      point.x >= Math.min(a.x, b.x) - epsilon &&
      point.x <= Math.max(a.x, b.x) + epsilon &&
      point.y >= Math.min(a.y, b.y) - epsilon &&
      point.y <= Math.max(a.y, b.y) + epsilon
    )
      return true;
    if (a.y <= point.y && b.y > point.y && cross > 0) winding++;
    if (a.y > point.y && b.y <= point.y && cross < 0) winding--;
  }
  return winding !== 0;
}

function boundary(mark: Mark, space: Space) {
  const b = bounds(mark);
  const pivot = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return {
    mark,
    level: levels.indexOf(space.kind),
    label: space.kind + " · " + space.name,
    contains(anchor: Point) {
      const p = mark.angle ? rotate(anchor, pivot, -mark.angle) : anchor;
      if (
        p.x < b.x - epsilon ||
        p.y < b.y - epsilon ||
        p.x > b.x + b.w + epsilon ||
        p.y > b.y + b.h + epsilon
      )
        return false;
      return mark.kind === "rectangle" || inside(p, mark.points);
    },
  };
}

function discussion(issue: Issue) {
  const index = new Map<string, number>();
  return issue.comments
    .map((reply, i) => {
      index.set(reply.id, i + 1);
      const parent = reply.parent ? " reply to #" + index.get(reply.parent) : "";
      return (
        "#" +
        (i + 1) +
        parent +
        " · " +
        iso(reply.created) +
        " · " +
        (reply.author.trim() || "Unassigned") +
        " · " +
        reply.message
      );
    })
    .join("\n");
}

export function issueRows(book: IssueBook, pages: IssuePage[]): IssueRow[] {
  const rows: IssueRow[] = [];
  const statuses = new Map(book.statuses.map((s) => [s.name, s]));
  for (const page of pages) {
    const visible = page.marks.filter((m) => page.visible.has(m.layer));
    const spaces = visible
      .flatMap((mark) => {
        const space = book.entries.get(keyOf(page.page, mark))?.space;
        return space ? [boundary(mark, space)] : [];
      })
      .sort((a, b) => a.level - b.level);
    for (const mark of visible) {
      const key = keyOf(page.page, mark);
      const issue = book.entries.get(key);
      check(issue, "Register markups before opening the issue list.");
      const status = statuses.get(issue.status);
      check(status, "Unknown issue status.");
      const level = issue.space ? levels.indexOf(issue.space.kind) : levels.length;
      const point = spaces.length ? anchor(mark) : undefined;
      const matched = point
        ? spaces.filter((s) => s.mark === mark || (s.level < level && s.contains(point)))
        : [];
      const modified = issue.comments.reduce(
        (n, r) => Math.max(n, r.created),
        Math.max(
          issue.modified,
          timestamp(mark.updated) ? mark.updated : 0,
          timestamp(mark.created) ? mark.created : 0,
        ),
      );
      const cells: IssueRow["cells"] = {
        number: issue.number,
        page: page.page,
        sheet: issue.sheet.trim() || page.sheet,
        title: issue.title.trim() || page.title,
        subject: issue.subject,
        description: issue.description.trim() || mark.text,
        author: issue.author,
        created: iso(mark.created),
        modified: iso(modified),
        responsible: issue.responsible,
        category: issue.category,
        spec: issue.spec,
        location: issue.location,
        spaces: matched.map((s) => s.label).join(" / "),
        rfi: issue.rfi,
        submittal: issue.submittal,
        priority: issue.priority,
        status: issue.status,
        due: issue.due,
        punch: issue.punch ? "Yes" : "No",
        quantity: issue.quantity,
        price: issue.price,
        total: extended(issue),
        comments: discussion(issue),
      };
      for (const field of book.fields)
        cells["custom:" + field] = Object.hasOwn(issue.custom, field) ? issue.custom[field] : "";
      rows.push({ key, page: page.page, mark, issue, cells, closed: status.closed, color: status.color });
    }
  }
  return rows;
}
