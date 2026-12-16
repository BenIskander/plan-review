import type { Mark } from "./mark-types.js";
export type Status = { name: string; closed: boolean; color: string };
export type Reply = { id: string; author: string; message: string; created: number; parent?: string };
export type Space = { kind: "Building" | "Area" | "Room"; name: string };
export type Issue = {
  number: number;
  subject: string;
  description: string;
  author: string;
  responsible: string;
  category: string;
  spec: string;
  location: string;
  rfi: string;
  submittal: string;
  priority: "Low" | "Normal" | "High" | "Urgent";
  status: string;
  due: string;
  quantity: number;
  price: number;
  punch: boolean;
  custom: Record<string, string>;
  modified: number;
  comments: Reply[];
  space?: Space;
  sheet: string;
  title: string;
};
export type IssueBook = {
  next: number;
  entries: Map<string, Issue>;
  statuses: Status[];
  fields: string[];
  columns: string[];
  legend: { title: string; by: string };
};
// Issue.sheet and Issue.title are optional user overrides ("" uses effective source). columns=[] means defaults.
// A key is the one-based page plus ":" plus markup ID. New IDs are local to this source PDF.
// Rows are always derived from page marks. No quantities or locations are inferred from takeoffs.
export type IssuePage = {
  page: number;
  sheet: string;
  title: string;
  marks: Mark[];
  visible: Set<string>;
}; // visible layer IDs
export type IssueRow = {
  key: string;
  page: number;
  mark: Mark;
  issue: Issue;
  closed: boolean;
  color: string;
  cells: Record<string, string | number>;
};
export type Column = { key: string; label: string };
export const columns: Column[] = [
  ["number", "ID"],
  ["page", "Page"],
  ["sheet", "Sheet"],
  ["title", "Sheet title"],
  ["subject", "Subject"],
  ["description", "Description"],
  ["author", "Author"],
  ["created", "Created"],
  ["modified", "Modified"],
  ["responsible", "Responsible contractor"],
  ["category", "Bid category"],
  ["spec", "Specification"],
  ["location", "Location"],
  ["spaces", "Spaces"],
  ["rfi", "RFI"],
  ["submittal", "Submittal"],
  ["priority", "Priority"],
  ["status", "Status"],
  ["due", "Due date"],
  ["punch", "Punch list"],
  ["quantity", "Quantity"],
  ["price", "Unit cost (USD)"],
  ["total", "Total cost (USD)"],
  ["comments", "Discussion"],
].map(([key, label]) => ({ key, label }));
export const allColumns = (book: IssueBook) => [
  ...columns,
  ...book.fields.map((name) => ({ key: "custom:" + name, label: name })),
];
export const defaultColumns = [
  "number",
  "sheet",
  "subject",
  "description",
  "responsible",
  "priority",
  "status",
  "due",
  "spaces",
  "total",
];
export const blankIssues = (): IssueBook => ({
  next: 1,
  entries: new Map(),
  fields: [],
  columns: [],
  legend: { title: "Issue legend", by: "status" },
  statuses: [
    { name: "Open", closed: false, color: "#b64624" },
    { name: "In progress", closed: false, color: "#1563b4" },
    { name: "Closed", closed: true, color: "#107253" },
  ],
});
export type IssueView = {
  book: IssueBook;
  rows: IssueRow[];
  selected: string[];
  page: number;
  file: string;
};
export type Report = {
  file: string;
  rows: IssueRow[];
  columns: Column[];
  legend: { title: string; by: string };
  filter: string;
};
export type IssueActions = {
  edit: (key: string) => void;
  locate: (key: string) => void;
  status: (key: string, name: string) => void;
  settings: () => void;
  filterChanged: () => void;
  columns: (keys: string[]) => void;
  export: (format: "pdf" | "csv" | "xml", report: Report) => void;
  close: () => void;
};
