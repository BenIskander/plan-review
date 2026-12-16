import type { PageMarks } from "./mark-types.js";
import type { TakePage } from "./takeoff-types.js";

// A reviewed symbol batch participates in the same per-sheet undo chains as
// manual edits. Histories live only while the source Sheet is reachable.
export type History = { past: PageMarks[]; future: PageMarks[] };
export const histories = new WeakMap<object, History>();
export const historyBySheet = new WeakMap<object, { undo: TakePage[]; redo: TakePage[] }>();
