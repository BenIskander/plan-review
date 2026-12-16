import type {
  Action,
  Change,
  Drawing,
  Entry,
  Item,
  RequestData,
  ResponseData,
  Role,
  RoomView,
} from "./team-types.js";

// Only the storage adapter sees this state. Never use a Room as a wire response.
export type Room = {
  id: string;
  hash: string;
  title: string;
  pages: number;
  codes: Record<Role, string>;
  entries: Entry[];
  items: Item[];
};
type Transaction = { room?: Room; result: ResponseData };
const accessError = "Check the room code and PDF. The room may have ended or the code changed.";
const roles: Role[] = ["owner", "editor", "commenter", "viewer"];

function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
const issue = (id: string) => `${id}.${randomHex(32)}`;

function reject(room: Room | undefined, message: string): Transaction {
  return { room, result: { kind: "error", message } };
}

function snapshot(room: Room, role: Role, conflict = false): Transaction {
  const { title, pages, items, entries } = room;
  const view: RoomView = structuredClone({ title, pages, items, entries, role });
  if (role === "owner") {
    const { editor, commenter, viewer } = room.codes;
    view.invites = { editor, commenter, viewer };
  }
  return { room, result: { kind: "view", view, ...(conflict ? { conflict: true } : {}) } };
}

// Both adapters pass JSON-shaped inputs. Allow only fields of the protocol,
// then rebuild accepted data to keep caller-owned references outside the log.
function fields(value: unknown, ...names: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

// Keep names and titles on one line. A note may contain line breaks.
function message(text: string, labelLimit?: number) {
  return (
    typeof text === "string" &&
    text.length <= (labelLimit ?? 1000) &&
    !!text.trim() &&
    !/[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(labelLimit ? text : text.replaceAll("\n", "")) &&
    !/[a-f0-9]{32}\.[a-f0-9]{64}/i.test(text)
  );
}

const index = (n: number) => Number.isSafeInteger(n) && n >= 1;
const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
function point(p: Drawing["a"]) {
  return fields(p, "x", "y") && fraction(p.x) && fraction(p.y);
}

function shape(d: Drawing, pages: number): Drawing | undefined {
  if (!fields(d, "page", "tool", "a", "b", "text", "resolved")) return;
  const { page, tool, a, b, text, resolved } = d;
  if (
    !index(page) ||
    page > pages ||
    !["arrow", "cloud", "rectangle"].includes(tool) ||
    !point(a) ||
    !point(b) ||
    (tool === "arrow" ? a.x === b.x && a.y === b.y : a.x === b.x || a.y === b.y) ||
    !message(text) ||
    typeof resolved !== "boolean"
  )
    return;
  return { page, tool, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, text, resolved };
}

function changeOf(c: Change, pages: number): Change | undefined {
  switch (c?.kind) {
    case "add":
    case "edit": {
      const drawing = shape(c.drawing, pages);
      if (!drawing) return;
      if (c.kind === "add") {
        if (fields(c, "kind", "drawing")) return { kind: "add", drawing };
      } else if (fields(c, "kind", "id", "base", "drawing") && index(c.id) && index(c.base)) {
        return { kind: "edit", id: c.id, base: c.base, drawing };
      }
      return;
    }
    case "reply":
      if (fields(c, "kind", "id", "text") && index(c.id) && message(c.text))
        return { kind: "reply", id: c.id, text: c.text };
      return;
    case "rotate":
      if (fields(c, "kind", "role") && ["editor", "commenter", "viewer"].includes(c.role))
        return { kind: "rotate", role: c.role };
  }
}

function post(room: Room, role: Role, action: Action): Transaction {
  if (!fields(action, "name", "nonce", "change") || !message(action.name, 60))
    return reject(room, "Check the display name and review action.");
  const { name, nonce } = action;
  const change = changeOf(action.change, room.pages);
  if (
    !change ||
    typeof nonce !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce)
  )
    return reject(room, "Check the page, markup geometry and text. Keep room codes private.");
  if (
    role === "viewer" ||
    (role === "commenter" && change.kind !== "reply") ||
    (change.kind === "rotate" && role !== "owner")
  )
    return reject(room, "This role cannot make that change.");

  // A connection can fail after a commit. Replay only exactly the same action,
  // even if the item has changed again or the room has reached its limit.
  const prior = room.entries.find((e) => e.nonce === nonce);
  if (prior) {
    if (
      prior.role === role &&
      prior.name === name &&
      JSON.stringify(prior.change) === JSON.stringify(change)
    )
      return snapshot(room, role);
    return reject(room, "That action ID has already been used.");
  }
  const seq = room.entries.length + 1;
  if (seq > 2000)
    return reject(
      room,
      "This room reached 2,000 actions. It is read-only. The owner can end it to revoke access.",
    );
  let { items, codes } = room;
  if (change.kind === "rotate") {
    codes = { ...codes, [change.role]: issue(room.id) };
  } else if (change.kind === "add") {
    if (items.length >= 500) return reject(room, "This room already has 500 markups.");
    items = [...items, { ...change.drawing, id: seq, rev: seq }];
  } else {
    const item = items.find((m) => m.id === change.id);
    if (!item) return reject(room, "Select an existing markup.");
    // An intervening reply or an edit elsewhere never invalidates a draft.
    if (change.kind === "edit") {
      if (change.drawing.page !== item.page) return reject(room, "Keep the markup on its original page.");
      if (change.base !== item.rev) return snapshot(room, role, true);
      items = items.map((m) => (m === item ? { ...change.drawing, id: item.id, rev: seq } : m));
    }
  }
  const entry = { name, nonce, change, seq, role, time: Date.now() };
  return snapshot({ ...room, codes, items, entries: [...room.entries, entry] }, role);
}

// Run the whole transaction inside the adapter's serialized read/write section.
// An unchanged reference needs no write. Only a successful end deletes a room.
export function transact(room: Room | undefined, request: RequestData): Transaction {
  if (
    !fields(request, "hash", "op") ||
    typeof request.hash !== "string" ||
    !/^[a-f0-9]{64}$/.test(request.hash)
  )
    return reject(room, accessError);
  const { hash, op } = request;
  if (op?.kind === "create") {
    if (
      room ||
      !fields(op, "kind", "title", "pages", "name") ||
      !message(op.title, 100) ||
      !message(op.name, 60) ||
      !index(op.pages) ||
      op.pages > 100000
    )
      return reject(room, "Check the room title, display name and page count.");
    const id = randomHex(16);
    const codes = { owner: issue(id), editor: issue(id), commenter: issue(id), viewer: issue(id) };
    const created = snapshot(
      { id, hash, codes, title: op.title, pages: op.pages, items: [], entries: [] },
      "owner",
    );
    if (created.result.kind === "view") created.result.ownerCode = codes.owner;
    return created;
  }
  if (!room || hash !== room.hash || typeof op?.code !== "string") return reject(room, accessError);
  const role = roles.find((r) => op.code === room.codes[r]);
  if (!role) return reject(room, accessError);
  switch (op.kind) {
    case "read":
      if (Object.hasOwn(op, "since")) {
        if (!fields(op, "kind", "code", "since") || (op.since !== 0 && !index(op.since ?? -1))) break;
        if (op.since === room.entries.length) return { room, result: { kind: "unchanged" } };
      } else if (!fields(op, "kind", "code")) break;
      return snapshot(room, role);
    case "post":
      if (fields(op, "kind", "code", "action")) return post(room, role, op.action);
      break;
    case "end":
      if (fields(op, "kind", "code") && role === "owner") return { result: { kind: "ended" } };
  }
  return reject(room, "This room action is invalid or unavailable to your role.");
}
