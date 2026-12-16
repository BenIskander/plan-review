/** One literal, nonblank line of already indexed PDF text or opt-in OCR.
 * doc is an index into the frozen list of Books, page and line are one based.
 * Each Evidence field points to the actual line rather than generated prose. */
export type Line = {
  doc: number;
  page: number;
  line: number;
  ocr: boolean;
  sheet: string;
  rev: string;
  text: string;
  section?: string;
  detail?: string;
};
export const categories = {
  search: "Search",
  link: "References",
  discrepancy: "Discrepancies",
  coordination: "Coordination",
  constructability: "Constructability",
  scope: "Scope gaps",
  cost: "Cost",
  schedule: "Schedule",
  submittal: "Submittals",
  procurement: "Procurement",
  lead: "Long lead",
  responsibility: "Responsibilities",
  owner: "Owner furnished",
  note: "Drawing notes",
} as const;
export type Category = keyof typeof categories;
export type Suggestion = {
  category: Category;
  title: string;
  question: string;
  evidence: Line[];
  // Only use value for a concise extracted schedule, responsibility or cost cue.
  value?: string;
};
export type InputPage = {
  doc: number;
  page: number;
  sheet: string;
  rev: string;
  text: string;
  ocr: string;
};
export type Analysis = { findings: Suggestion[]; examined: number; skipped: number; truncated: boolean };
