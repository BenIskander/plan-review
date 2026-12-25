import { expect, test } from "@jest/globals";
import { movable } from "../../.verify/unit/mark-model.js";
import { compare, parsePage } from "../../.verify/unit/review.js";

function sheet(id, rev) {
  return parsePage([`SHEET ID ${id}`, `REVISION ${rev}`]);
}

test("matches reordered sheets by ID and treats zero-padded equal revisions as stale", () => {
  const original = [sheet("A-101", "2"), sheet("S-201", "9")];
  const incoming = [sheet("S-201", "10"), sheet("A-101", "002")];

  expect(compare(original, incoming).list).toMatchObject([
    { base: 1, status: "CANDIDATE_REVISION" },
    { base: 0, status: "STALE" },
  ]);
});

test("does not pick a base page when two originals share a sheet ID", () => {
  const original = [sheet("A-101", "1"), sheet("A-101", "2")];
  const { list } = compare(original, [sheet("A-101", "3")]);

  expect(list).toMatchObject([{ base: null, status: "CHECK_BASE" }]);
});

test.each([
  ["visible and unlocked", {}, {}, true],
  ["locked markup", { locked: true }, {}, false],
  ["locked layer", {}, { locked: true }, false],
  ["hidden layer", {}, { visible: false }, false],
])("markup movement when %s", (_, mark, layer, allowed) => {
  const layers = [
    { id: "notes", visible: true, locked: false, ...layer },
    { id: "other", visible: true, locked: false },
  ];
  expect(movable({ layers }, { layer: "notes", locked: false, ...mark })).toBe(allowed);
});
