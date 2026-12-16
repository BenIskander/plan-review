import type { Choice, PlannedPage, Transfer } from "./control-types.js";
import { field } from "./review.js";
import type { Tab } from "./session.js";

export const kinds = ["Drawing set", "Addendum", "CCD"] as const;
export type Details = {
  kind: (typeof kinds)[number];
  number: string;
  date: string;
  subject: string;
  transfer: Transfer;
  stamp: string;
  labels: boolean;
  flatten: boolean;
};
export type Entry = Omit<PlannedPage, "sheet"> & { title: string; links: number; marks: number };
export type SetVersion = Details & {
  time: number;
  current: File;
  superseded?: File;
  index: Entry[];
  skipped: number[];
};
export const key = (v: Details) => v.kind + " " + v.number;
export const name = (v: Details) =>
  key(v)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
const clean = (s: string, n: number) => typeof s === "string" && s.length <= n && !/\p{Cc}/u.test(s);
export const validDate = (date: string) =>
  typeof date === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;
export function issueError(v: Details, versions: SetVersion[]) {
  if (!kinds.includes(v.kind) || !clean(v.number, 48) || !v.number.trim() || v.number.trim() !== v.number)
    return "Enter a version or instruction number.";
  if (versions.some((old) => key(old).toUpperCase() === key(v).toUpperCase()))
    return "Already recorded. Give each version a unique number.";
  const stem = name(v);
  if (
    versions.some(
      (old) =>
        name(old) === stem || name(old) + "-superseded" === stem || stem + "-superseded" === name(old),
    )
  )
    return "Download names would overlap an earlier version. Choose a different number.";
  if (!validDate(v.date)) return "Enter a valid issue date.";
  if (!clean(v.subject, 200)) return "Use a single line of up to 200 characters for the scope.";
  if (!clean(v.stamp, 48) || /[^ -~]/.test(v.stamp))
    return "Use up to 48 printable ASCII characters for the stamp.";
  if (
    typeof v.labels !== "boolean" ||
    typeof v.flatten !== "boolean" ||
    !["off", "paper", "aligned"].includes(v.transfer)
  )
    return "Check the output settings.";
  return "";
}
export function entry({ sheet, ...info }: PlannedPage, links: number): Entry {
  const visible = new Set(sheet.marks?.layers.filter((l) => l.visible).map((l) => l.id));
  return {
    ...info,
    title: sheet.title,
    links,
    marks: sheet.marks?.marks.filter((m) => visible.has(m.layer)).length ?? 0,
  };
}
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const pdf = (file: File) =>
  file instanceof File && file.type === "application/pdf" && file.size > 0 && /\.pdf$/i.test(file.name);
export function validateVersions(versions: SetVersion[], tab: Tab) {
  const earlier: SetVersion[] = [];
  if (!Array.isArray(versions)) throw Error();
  for (const v of versions) {
    if (
      issueError(v, earlier) ||
      !count(v.time) ||
      v.time > 8640000000000000 ||
      !pdf(v.current) ||
      v.current.name !== name(v) + ".pdf" ||
      (v.superseded && v.superseded.name !== name(v) + "-superseded.pdf") ||
      !Array.isArray(v.index) ||
      !v.index.length ||
      !Array.isArray(v.skipped)
    )
      throw Error();
    const seen = new Set<number>();
    let replacements = 0;
    function incoming(i: number) {
      if (!count(i) || !tab.incoming[i] || seen.has(i)) throw Error();
      seen.add(i);
    }
    for (const [pos, e] of v.index.entries()) {
      if (
        typeof e.original !== "boolean" ||
        !count(e.index) ||
        !clean(e.id, 64) ||
        !clean(e.rev, 32) ||
        !count(e.transferred) ||
        !count(e.marks) ||
        e.transferred > e.marks ||
        !count(e.links)
      )
        throw Error();
      const sheet = (e.original ? tab.original : tab.incoming)[e.index];
      if (!sheet || e.title !== sheet.title) throw Error();
      if (e.original) {
        if (e.index !== pos || e.replaced !== undefined || e.transferred) throw Error();
      } else {
        incoming(e.index);
        if (pos < tab.original.length) {
          if (e.replaced !== pos) throw Error();
          replacements++;
        } else if (e.replaced !== undefined || e.transferred) throw Error();
      }
    }
    for (const i of v.skipped) incoming(i);
    if (
      v.index.length < tab.original.length ||
      seen.size !== tab.incoming.length ||
      (replacements ? !v.superseded || !pdf(v.superseded) : v.superseded !== undefined)
    )
      throw Error();
    earlier.push(v);
  }
  return earlier;
}
export const skipped = (choices: Choice[]) => choices.flatMap((c, i) => (c.action === "skip" ? [i] : []));
export function sheetIndex(tab: Tab, versions: SetVersion[]) {
  const rows = [
    [
      "sheet_id",
      "title",
      "revision",
      "version",
      "date",
      "scope",
      "output_page",
      "source",
      "source_page",
      "action",
      "previous_id",
      "previous_revision",
      "transferred",
      "visible_marks",
      "links",
      "stamp",
      "labels",
      "mark_format",
    ],
  ];
  for (const v of versions) {
    const prefix = [key(v), v.date, v.subject];
    for (const [i, e] of v.index.entries()) {
      const before = e.replaced === undefined ? undefined : tab.original[e.replaced].label;
      rows.push([
        e.id,
        e.title,
        e.rev,
        ...prefix,
        String(i + 1),
        e.original ? "Original" : "Incoming",
        String(e.index + 1),
        e.original ? "Retain" : before ? "Replace" : "Add",
        before?.id ?? "",
        before?.rev ?? "",
        String(e.transferred),
        String(e.marks),
        String(e.links),
        v.stamp,
        v.labels ? "Yes" : "No",
        v.flatten ? "Flattened" : "Editable",
      ]);
    }
  }
  return new Blob(["\uFEFF", rows.map((row) => row.map(field).join(",")).join("\r\n") + "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
}
