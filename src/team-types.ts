/** Share only deliberately authored review content on one byte-identical PDF.
 * Geometry is normalized to the upright page. Pages start at 1. */
export type Role = "owner" | "editor" | "commenter" | "viewer";
export type Tool = "cloud" | "arrow" | "rectangle";
export type Shape = {
  page: number;
  tool: Tool;
  a: { x: number; y: number };
  b: { x: number; y: number };
};
export type Drawing = Shape & { text: string; resolved: boolean };
export type Change =
  | { kind: "add"; drawing: Drawing }
  | { kind: "edit"; id: number; base: number; drawing: Drawing }
  | { kind: "reply"; id: number; text: string }
  | { kind: "rotate"; role: Exclude<Role, "owner"> };
export type Action = { name: string; nonce: string; change: Change };
export type Entry = Action & { seq: number; role: Role; time: number };
export type Item = Drawing & { id: number; rev: number };
export type RoomView = {
  title: string;
  pages: number;
  role: Role;
  entries: Entry[];
  items: Item[];
  /** Guest codes are visible ONLY to the owner. */
  invites?: Record<Exclude<Role, "owner">, string>;
};
export type RequestData = {
  hash: string; // exact lowercase SHA-256 hex of the original local file
  op:
    | { kind: "create"; title: string; pages: number; name: string }
    | { kind: "read"; code: string; since?: number }
    | { kind: "post"; code: string; action: Action }
    | { kind: "end"; code: string };
};
export type ResponseData =
  | { kind: "view"; view: RoomView; ownerCode?: string; conflict?: true }
  | { kind: "unchanged" }
  | { kind: "ended" }
  | { kind: "error"; message: string };
