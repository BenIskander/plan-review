import type { Mark, PageMarks, Style, Tool } from "./mark-types.js";
export type EditorState = {
  page: PageMarks;
  selected: string[];
  tool: Tool | "select" | "pan";
  snap: boolean;
  ortho: boolean;
  style: Style;
  text: string;
  image?: string;
  layer: string;
  template?: Mark[];
};
export type EditorEvents = {
  select: (ids: string[]) => void;
  add: (marks: Mark[]) => void;
  replace: (marks: Mark[]) => void;
  status: (message: string) => void;
  view: (percent: number, angle: number) => void;
};
