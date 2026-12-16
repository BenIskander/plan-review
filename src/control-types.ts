import type { Sheet } from "./pdf.js";
export type PickAction = "review" | "skip" | "add" | number; // base page index
export type Choice = { action: PickAction; id: string; rev: string; reason: string };
export type PlannedPage = {
  original: boolean;
  index: number;
  sheet: Sheet;
  id: string;
  rev: string;
  replaced?: number; // previous base page index
  transferred: number;
};
export type Plan = {
  current: PlannedPage[];
  superseded: PlannedPage[];
  errors: string[];
  warnings: string[];
};
export type Transfer = "off" | "aligned" | "paper";
// from/to are output page indices. Rect and destination coordinates are in PDF user space.
export type CrossLink = {
  from: number;
  to: number;
  text: string;
  rect: [number, number, number, number];
  at?: [number, number];
};
export type References = {
  links: CrossLink[];
  unresolved: { from: number; text: string; reason: string }[];
};
export type OutputSettings = { stamp: string; labels: boolean; flatten: boolean; links: CrossLink[] };
