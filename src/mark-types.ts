import type { Point } from "./geometry.js";
export type { Point };
export const tools = [
  "line",
  "arrow",
  "polyline",
  "polygon",
  "rectangle",
  "ellipse",
  "cloud",
  "pen",
  "highlight",
  "text",
  "callout",
  "cloudCallout",
  "note",
  "stamp",
  "image",
  "dimension",
] as const;
export type Tool = (typeof tools)[number];
export type Style = {
  color: string;
  fill: string;
  weight: number;
  opacity: number;
  fontSize: number;
  font: "sans-serif" | "serif" | "monospace";
};
export type Mark = {
  id: string;
  kind: Tool;
  points: Point[];
  style: Style;
  text: string;
  layer: string;
  locked: boolean;
  group?: string;
  image?: string;
  created: number;
  updated: number;
  angle: number;
};
export type Layer = { id: string; name: string; visible: boolean; locked: boolean };
export type PageMarks = { marks: Mark[]; layers: Layer[] };
export type Preset = { id: string; name: string; marks: Mark[] };
export const newPage = (): PageMarks => ({
  marks: [],
  layers: [{ id: "review", name: "Review", visible: true, locked: false }],
});
export const defaultStyle = (): Style => ({
  color: "#c11f35",
  fill: "none",
  weight: 3,
  opacity: 1,
  fontSize: 24,
  font: "sans-serif",
});
// Upright paper points. Line, arrow, dimension: two endpoints. Rectangle, ellipse,
// text, note, stamp, cloud, image: two opposite corners. Callout: leader tip
// then two box corners. CloudCallout: cloud corners then label box corners.
// Other paths use vertices. Rotate around the axis-aligned bounds center in
// clockwise degrees. Images are validated local PNG data URLs.
