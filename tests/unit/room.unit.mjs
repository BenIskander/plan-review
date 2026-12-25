import { expect, test } from "@jest/globals";
import { transact } from "../../.verify/unit/team-model.js";

const hash = "a".repeat(64);

function createRoom() {
  return transact(undefined, {
    hash,
    op: { kind: "create", title: "Alder Court", pages: 5, name: "Coordinator" },
  });
}

test("a viewer can read the matching drawing without receiving other roles' codes", () => {
  const { room, result } = createRoom();
  const op = { kind: "read", code: result.view.invites.viewer };
  const read = transact(room, { hash, op });

  expect(read.result).toMatchObject({ kind: "view", view: { role: "viewer", pages: 5 } });
  expect(read.result.view).not.toHaveProperty("invites");
  expect(read.result).not.toHaveProperty("ownerCode");
  expect(transact(room, { hash: "b".repeat(64), op }).result.kind).toBe("error");
});

test("only the owner can replace an invitation and the old code stops working", () => {
  const { room, result } = createRoom();
  const { editor, viewer } = result.view.invites;
  const rotate = (code) =>
    transact(room, {
      hash,
      op: {
        kind: "post",
        code,
        action: {
          name: "Coordinator",
          nonce: crypto.randomUUID(),
          change: { kind: "rotate", role: "viewer" },
        },
      },
    });
  const denied = rotate(editor);
  expect(denied.result.kind).toBe("error");
  expect(denied.room.entries).toHaveLength(0);
  const rotated = rotate(result.ownerCode);
  const read = (code) => transact(rotated.room, { hash, op: { kind: "read", code } }).result;
  expect(read(viewer).kind).toBe("error");
  expect(read(rotated.result.view.invites.viewer).view.role).toBe("viewer");
  expect(read(editor).view.role).toBe("editor");
});
