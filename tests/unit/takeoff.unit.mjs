import { expect, test } from "@jest/globals";
import { priceRow, summarize } from "../../.verify/unit/takeoff-cost.js";

function trim(metres, overrides = {}) {
  const item = { name: "Baseboard", price: 2.335, formula: "", material: "", ...overrides };
  return priceRow("House.pdf", 1, "A101", item, { value: metres, unit: "m", vars: {} });
}

test("rounds each run to cents and keeps stock lengths separate from installed metres", () => {
  const stock = trim(8.5, { formula: "ceil(base * 1.1 / 3)", material: "boards", price: 9.5 });
  // Each 3 m run costs $7.005 before line rounding.
  expect(summarize([trim(3), trim(3), stock])).toEqual([
    { name: "Baseboard", unit: "m", quantity: 6, cost: 14.02 },
    { name: "Baseboard", unit: "boards", quantity: 4, cost: 38 },
  ]);
});

test("counts exactly three 200 mm intervals after deducting 25 m of installed trim", () => {
  const row = trim(25.6, { formula: "ceil((base - 25) / 0.2)", material: "clips", price: 0.15 });
  expect(row).toMatchObject({ quantity: 3, unit: "clips", cost: 0.45 });
  expect(row.warning).toBeUndefined();
});

test("warns when displayed length hides the need for another board", () => {
  const row = trim(30.000003, { formula: "ceil(base / 3)", material: "boards", price: 9.5 });
  expect(row).toMatchObject({ quantity: 11, cost: 104.5 });
  expect(row.warning).toContain("Rounded inputs give 10 boards");
});

test.each([
  [{ price: -1 }, /Unit price/],
  [{ formula: "base / 3" }, /output unit/],
  [{ formula: "base / 0", material: "boards" }, /divide by zero/],
  [{ formula: "base - 4", material: "m" }, /Quantity/],
  [{ formula: "area / 2", material: "boxes" }, /Unknown variable/],
])("rejects invalid pricing inputs %j", (overrides, reason) => {
  expect(() => trim(3, overrides)).toThrow(reason);
});
