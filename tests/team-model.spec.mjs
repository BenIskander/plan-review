import { expect, test } from "@playwright/test";
import { transact } from "../dist/team-model.js";

const hash = "37".repeat(32);
const create = { kind: "create", title: "Commons 102", name: "Sam", pages: 8 };
const read = (code) => ({ kind: "read", code });
const end = (code) => ({ kind: "end", code });
const post = (code, change, name = "Lee") => ({
  kind: "post",
  code,
  action: { name, nonce: crypto.randomUUID(), change },
});
const cloud = {
  page: 2,
  tool: "cloud",
  a: { x: 0, y: 1 },
  b: { x: 0.3, y: 0.4 },
  text: "Confirm width against RFI 12",
  resolved: false,
};
const add = (drawing = cloud) => ({ kind: "add", drawing });
const reply = { kind: "reply", id: 1, text: "Check the door.\nRevised per CCD 2." };

// Keep submitted requests, storage records and returned views distinct.
function fixture() {
  const first = transact(undefined, { hash, op: create });
  let current = first.room;
  const keys = { owner: first.result.ownerCode, ...first.result.view.invites };
  return {
    keys,
    current: () => current,
    send(op) {
      const { room, result } = transact(current, { hash, op });
      current = room;
      return result;
    },
    denied(op, fingerprint = hash) {
      const tx = transact(current, { hash: fingerprint, op });
      expect(tx.room === current).toBe(true);
      expect(tx.result.kind).toBe("error");
      return tx.result.message;
    },
  };
}

test("Room · bind capabilities to one PDF, authorize before polling, rotate and end", () => {
  const { keys, current, send, denied } = fixture();
  expect(new Set(Object.values(keys)).size).toBe(4);
  for (const [role, code] of Object.entries(keys)) {
    expect(code).toMatch(/^[a-f0-9]{32}\.[a-f0-9]{64}$/);
    expect(code.slice(0, 32)).toBe(current().id);
    const data = send(read(code));
    expect(data.view.role).toBe(role);
    expect(data.ownerCode).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain(hash);
    if (role !== "owner") {
      expect(data.view.invites).toBeUndefined();
      expect(JSON.stringify(data)).not.toContain(current().id);
      denied(end(code));
      denied(post(code, { kind: "rotate", role: "viewer" }));
    }
  }
  const { owner, editor, viewer, commenter } = keys;
  denied(create);
  const poll = { ...read(editor), since: 0 };
  expect(send(poll)).toEqual({ kind: "unchanged" });
  const wrong = denied(poll, "fc".repeat(32));
  expect(denied(read(fixture().keys.owner))).toBe(wrong);
  denied(post(viewer, add()));
  denied(post(commenter, add()));
  send(post(editor, add()));
  denied(post(viewer, reply));
  denied(post(commenter, { kind: "edit", id: 1, base: 1, drawing: cloud }));
  const rotate = post(owner, { kind: "rotate", role: "editor" });
  const rotated = send(rotate);
  expect(send(rotate)).toEqual(rotated);
  expect(rotated.view.invites.editor === editor).toBe(false);
  expect(denied({ ...poll, since: 2 })).toBe(wrong);
  denied(post(editor, add()));
  expect(send(post(rotated.view.invites.editor, add())).view.items).toHaveLength(2);
  expect(send(post(commenter, reply)).view.entries.at(-1).role).toBe("commenter");
  const visitor = send(read(viewer));
  expect(visitor.view.items).toHaveLength(2);
  expect(JSON.stringify(visitor)).not.toContain(current().id);
  expect(send(end(owner))).toEqual({ kind: "ended" });
  expect(current()).toBeUndefined();
  expect(denied(read(owner))).toBe(wrong);
});

test("Room · conflicting revisions, independent replies, restoration and exact retries", () => {
  const { keys, current, send, denied } = fixture();
  const { owner, editor, commenter } = keys;
  const initial = post(editor, add(structuredClone(cloud)));
  const first = send(initial);
  const before = current();
  initial.action.change.drawing.a.x = 0.1;
  first.view.items[0].b.y = 0.1;
  expect(before.items[0]).toEqual({ ...cloud, id: 1, rev: 1 });
  expect(before.entries[0].change.drawing).toEqual(cloud);

  const second = { ...cloud, page: 3, tool: "arrow", b: { x: 0.7, y: 1 } };
  send(post(owner, add(second)));
  const answer = post(commenter, reply);
  send(answer);
  const revised = { ...cloud, text: "Confirmed", resolved: true };
  const edit = (base, drawing) => ({ kind: "edit", id: 1, base, drawing });
  const update = post(editor, edit(1, revised));
  const accepted = send(update);
  expect(accepted.view.items[0]).toEqual({ ...revised, id: 1, rev: 4 });
  expect(before.entries).toHaveLength(1);
  const committed = current();
  const stale = send(post(owner, edit(1, { ...cloud, text: "Another change" })));
  expect(stale.conflict).toBe(true);
  expect(stale.view.items).toEqual(accepted.view.items);
  expect(current() === committed).toBe(true);
  denied(post(owner, edit(4, second)));
  denied(post(commenter, { ...reply, id: 3 }));
  const now = send(post(owner, edit(4, stale.view.entries[0].change.drawing)));
  expect(now.view.items).toEqual([
    { ...cloud, id: 1, rev: 5 },
    { ...second, id: 2, rev: 2 },
  ]);
  expect(now.view.entries.map((e) => [e.seq, e.change.kind])).toEqual([
    [1, "add"],
    [2, "add"],
    [3, "reply"],
    [4, "edit"],
    [5, "edit"],
  ]);
  expect(now.view.entries[2].change).toEqual(reply);
  expect(now.view.entries[3].change.drawing).toEqual(revised);
  expect(now.view.entries.every((e) => Number.isSafeInteger(e.time) && e.time > 0)).toBe(true);
  expect(send(answer).view.entries).toEqual(now.view.entries);
  expect(send(update).view.items).toEqual(now.view.items);
  denied({ ...answer, code: editor });
  denied({ ...update, action: { ...update.action, change: edit(5, revised) } });
  expect(send({ ...read(editor), since: 5 })).toEqual({ kind: "unchanged" });
});

test("Room · reject malformed input, hidden fields and degenerate markups before commit", () => {
  const { keys, current, denied, send } = fixture();
  const { owner } = keys;
  const clean = structuredClone(current());
  for (const op of [
    null,
    {},
    [],
    false,
    1,
    "end",
    { ...read(owner), since: -1 },
    { ...end(owner), data: 0 },
  ])
    denied(op);
  for (const pages of [null, true, -1, 0, 3.5, 100001])
    expect(transact(undefined, { hash, op: { ...create, pages } }).result.kind).toBe("error");
  for (const bad of [
    null,
    { hash, op: create, filename: "original.pdf" },
    { hash: hash.slice(0, 63), op: create },
    { hash, op: { ...create, title: "  " } },
    { hash, op: { ...create, name: "Casey\nOwner" } },
  ])
    expect(transact(undefined, bad).result.kind).toBe("error");
  denied(post(owner, { kind: "rotate", role: "owner" }));
  denied(post(owner, { kind: "rotate", role: "unknown" }));
  denied(post(owner, { ...add(), stamp: 0 }));
  denied(post(owner, null));
  const good = post(owner, add());
  for (const bad of [{ name: "J".repeat(61) }, { nonce: "bad" }, { role: "owner" }, { seq: 4 }])
    denied({ ...good, action: { ...good.action, ...bad } });
  for (const text of [" ", "\u0000", "A\u202e", owner, "x".repeat(1001), null, {}])
    denied(post(owner, add({ ...cloud, text })));
  for (const bad of [
    { page: 0 },
    { page: 9 },
    { page: "2" },
    { tool: "pen" },
    { resolved: 0 },
    { extra: { value: 1 } },
    { a: null },
    { a: { x: 0, y: 1, z: 0 } },
    { a: { x: 0, y: 1.01 } },
    { a: { x: Number.NaN, y: 1 } },
    { a: { x: 0, y: -0.1 } },
    { b: { x: 0, y: 0.8 } },
    { tool: "rectangle", b: { x: 0.5, y: 1 } },
    { tool: "arrow", b: cloud.a },
  ])
    denied(post(owner, add({ ...cloud, ...bad })));
  expect(current()).toEqual(clean);
  expect(send(good).view.items[0].rev).toBe(1);
});

test("Room · a full room preserves history, allows retries and can still be closed", () => {
  const { keys, current, send, denied } = fixture();
  const { owner, editor, commenter } = keys;
  // Seed the penultimate state to avoid repeatedly cloning the full log in CI.
  send(post(editor, add()));
  const state = current();
  for (let seq = 2; seq < 500; seq++) {
    state.items.push({ ...cloud, id: seq, rev: seq });
    state.entries.push({ ...state.entries[0], seq, nonce: crypto.randomUUID() });
  }
  expect(send(post(editor, add())).view.items).toHaveLength(500);
  denied(post(editor, add()));
  const response = post(commenter, reply);
  send(response);
  const log = current().entries;
  for (let seq = 502; seq < 2000; seq++) log.push({ ...log[500], seq, nonce: crypto.randomUUID() });
  const last = post(commenter, reply);
  expect(send(last).view.entries).toHaveLength(2000);
  denied(post(commenter, reply));
  expect(denied(post(owner, { kind: "rotate", role: "editor" }))).toContain("end");
  expect(send(last).view.entries).toHaveLength(2000);
  expect(send(read(keys.viewer)).view.entries[0].change.drawing).toEqual(cloud);
  expect(send(end(owner))).toEqual({ kind: "ended" });
});
