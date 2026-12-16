import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

test("Takeoff · quarter-inch plan, civil scale, 5 in 12 roof and metric slab", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { measure, calibration } = await import("./takeoff-geometry.js");
    const { presets, toMetres } = await import("./takeoff-model.js");
    // 18 paper points per real foot on a ¼″ = 1′ plan. Offset from the paper origin.
    const ft = (x, y) => ({ x: 1800 + x * 18, y: 1200 + y * 18 });
    const scale = { name: "Diagonal reference", reference: [ft(0, 0), ft(3, 4)], knownMetres: 1.524 };
    scale.ratio = calibration(...scale.reference, scale.knownMetres);
    const plan = { scale, zones: [] };
    const run = (kind, points, options = {}) =>
      measure(plan, { kind, points, holes: [], unit: "ft", ...options });
    const square = (x, y, w, h) => [ft(x, y), ft(x + w, y), ft(x + w, y + h), ft(x, y + h)];
    const outline = [ft(0, 0), ft(12, 0), ft(12, 6), ft(8, 6), ft(8, 10), ft(0, 10)];
    const holes = [square(2, 2, 3, 2), square(6, 7, 1, 2).reverse()];
    const byLabel = Object.fromEntries(presets.flatMap(([, options]) => options));
    const site = { scale: { name: "Civil", ratio: byLabel["1″ = 30′"] }, zones: [] };
    const circle = [ft(0, 0), ft(3, 4)];
    return {
      ratio: scale.ratio,
      ratios: ["⅛″ = 1′", "¼″ = 1′", "⅜″ = 1′", "1 : 100"].map((k) => byLabel[k]),
      length: run("length", [ft(0, 0), ft(12.625, 0)]),
      civil: measure(site, {
        kind: "length",
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 108 },
        ],
        unit: "ft",
        holes: [],
      }),
      route: run("polyline", [ft(0, 0), ft(0, 3), ft(4, 3)]),
      edge: run("perimeter", outline),
      slab: run("area", outline.slice().reverse(), { holes }),
      volume: run("volume", outline, { holes, depth: 6 * toMetres("in") }),
      metric: run("volume", outline, { holes, unit: "m", depth: 125 * toMetres("mm") }),
      roof: run("slope", [ft(0, 0), ft(12, 0)], { depth: 1.524 }),
      angle: run("angle", [ft(3, 0), ft(0, 0), ft(-2, 2)]),
      radius: run("radius", circle),
      diameter: run("diameter", circle),
      count: run("count", [ft(1, 1), ft(7, 6), ft(1, 4)]),
    };
  });
  expect(r.ratio).toBeCloseTo(48, 10);
  expect(r.ratios).toEqual([96, 48, 32, 100]);
  expect(r.length.value).toBeCloseTo(12 + 7.5 / 12, 10);
  expect(r.civil.value).toBe(45);
  expect(r.route.value).toBeCloseTo(7, 10);
  // L-shaped footprint 12×10 less 4×4, then two openings of 6 and 2 ft².
  expect(r.edge.value).toBeCloseTo(44, 10);
  expect(r.slab.vars.gross).toBeCloseTo(104, 10);
  expect(r.slab.vars.deduction).toBeCloseTo(8, 10);
  expect(r.slab.value).toBeCloseTo(96, 10);
  expect(r.slab.vars.perimeter).toBeCloseTo(44 + 10 + 6, 10);
  expect(r.volume.value).toBeCloseTo(48, 10);
  expect(r.metric.value).toBeCloseTo(96 * 0.09290304 * 0.125, 10);
  expect(r.metric.unit).toBe("m³");
  expect(r.roof.value).toBeCloseTo(13, 10);
  expect(r.roof.vars.pitch).toBeCloseTo(5, 10);
  expect(r.roof.vars.slope).toBeCloseTo(500 / 12, 10);
  expect(r.angle.value).toBeCloseTo(135, 10);
  expect(r.radius.vars.diameter).toBeCloseTo(10, 10);
  expect(r.radius.vars.area).toBeCloseTo(25 * Math.PI, 10);
  expect(r.diameter.vars.radius).toBeCloseTo(2.5, 10);
  expect(r.diameter.vars.circumference).toBeCloseTo(5 * Math.PI, 10);
  expect(r.count.value).toBe(3);
});

test("Takeoff · isolate viewports and refuse ambiguous or inconsistent references", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { measure, calibration, validateScales } = await import("./takeoff-geometry.js");
    const p = (x, y) => ({ x, y });
    const a = { name: "Drain", a: p(180, 180), b: p(90, 90), scale: { name: "Detail", ratio: 24 } };
    const b = { name: "Roof", a: p(210, 100), b: p(310, 200), scale: { name: "Roof detail", ratio: 96 } };
    const plan = { zones: [a, b], scale: { name: "Sheet", ratio: 48 } };
    const dimension = (kind, points, source = plan) =>
      measure(source, { kind, points, unit: "ft", holes: [] }).value;
    const refusal = (fn) => {
      try {
        fn();
        return "";
      } catch (e) {
        return e.message;
      }
    };
    const outside = [p(5, 20), p(41, 20)];
    const crossing = [p(10, 120), p(200, 120)];
    const reference = { reference: crossing, knownMetres: (190 / 18) * 0.3048, ratio: 48 };
    return {
      lengths: [
        dimension("length", outside),
        dimension("length", [p(100, 100), p(136, 100)], { zones: [a] }),
        dimension("length", [p(220, 120), p(256, 120)]),
      ],
      unscaled: [
        dimension("count", [p(10, 10)], { zones: [] }),
        dimension("angle", [p(0, 1), p(0, 0), p(2, 0)], { zones: [] }),
      ],
      missing: refusal(() => dimension("length", outside, { zones: [a] })),
      conflicts: [
        refusal(() => dimension("length", crossing)),
        refusal(() => dimension("polyline", [p(0, 0), p(90, 90), p(20, 160)])),
        refusal(() => dimension("area", [p(0, 0), p(200, 0), p(200, 200), p(0, 200)])),
        refusal(() => dimension("perimeter", [p(10, 120), p(10, 10), p(200, 10), p(200, 120)])),
        refusal(() => dimension("radius", [p(50, 120), p(50, 80)])),
        refusal(() => dimension("diameter", [p(20, 120), p(200, 120)])),
        refusal(() => validateScales({ zones: [a], scale: reference })),
        refusal(() => validateScales({ zones: [{ ...a, scale: reference }] })),
        refusal(() => validateScales({ zones: [a, { ...b, a: p(180, 100) }] })),
        refusal(() => validateScales({ zones: [a, { ...b, a: p(130, 100) }] })),
      ],
      invalid: [
        refusal(() => validateScales({ zones: [], scale: { ...reference, ratio: 50 } })),
        refusal(() => calibration(p(0, 0), p(0.1, 0.1), 1)),
        ...[NaN, 0, -10, Infinity].map((n) => refusal(() => calibration(...outside, n))),
      ],
    };
  });
  expect(r.lengths).toEqual([2, 1, 4]);
  expect(r.unscaled).toEqual([1, 90]);
  expect(r.missing).toMatch(/uncalibrated/i);
  for (const message of r.conflicts) expect(message).toMatch(/viewport/i);
  for (const message of r.invalid) expect(message).toMatch(/distance|reference|scale/i);
});

test("Takeoff · reject broken footprints, unsafe deductions and hidden count locations", async ({
  page,
}) => {
  const errors = await page.evaluate(async () => {
    const { validateTakeoff } = await import("./takeoff-model.js");
    const p = (x, y) => ({ x, y });
    const box = (x, y, w) => [p(x, y), p(x + w, y), p(x + w, y + w), p(x, y + w)];
    const outer = box(10, 10, 300),
      inner = box(40, 40, 120);
    const check = (kind, points, holes = [], depth = 0) => {
      const item = {
        id: crypto.randomUUID(),
        name: "Slab",
        unit: "ft",
        kind,
        points,
        holes,
        depth,
        formula: "",
        material: "",
        price: 0,
      };
      validateTakeoff(
        { scale: { name: "Plan", ratio: 48 }, items: [item], zones: [] },
        { width: 400, height: 400 },
      );
    };
    // Positive controls include both circles tangent to the crop on every side.
    check("area", outer, [inner]);
    check("radius", [p(200, 200), p(400, 200)]);
    check("diameter", [p(0, 200), p(400, 200)]);
    check("count", [p(30, 30)]);
    const cases = {
      radius: ["radius", [p(2, 5), p(260, 5)]],
      diameter: ["diameter", [p(2, 5), p(260, 5)]],
      count: ["count", [p(2, 5), p(260, 5)]],
      crop: ["length", [p(-1, 10), p(20, 10)]],
      duplicate: ["length", [p(12, 6), p(12, 6)]],
      angle: ["angle", [p(0, 0), p(10, 10), p(5, 5)]],
      crossing: ["area", [outer[0], outer[2], outer[1], outer[3]]],
      doubledBack: ["perimeter", [p(0, 0), p(20, 0), p(10, 0), p(0, 10)]],
      openHole: ["area", outer, [box(285, 285, 50)]],
      notch: [
        "area",
        [p(0, 0), p(100, 0), p(100, 40), p(40, 40), p(40, 100), p(0, 100)],
        [[p(10, 10), p(95, 20), p(20, 95)]],
      ],
      touching: ["area", outer, [box(10, 20, 20)]],
      nested: ["area", outer, [inner, box(60, 60, 20)]],
      overlapping: ["volume", outer, [inner, box(120, 120, 50)], 0.125],
      noDepth: ["volume", outer],
      noRise: ["slope", [p(0, 0), p(12, 0)]],
      excessive: ["polyline", Array.from({ length: 513 }, (_, i) => p(i / 2, 40))],
    };
    return Object.fromEntries(
      Object.entries(cases).map(([name, args]) => {
        try {
          check(...args);
          return [name, ""];
        } catch (e) {
          return [name, e.message];
        }
      }),
    );
  });
  expect(errors.radius).toMatch(/circle/i);
  expect(errors.diameter).toMatch(/circle/i);
  expect(errors.count).toMatch(/one point/i);
  for (const [key, message] of Object.entries(errors)) {
    expect(message, key).toBeTruthy();
    expect(message, key).not.toMatch(/undefined|null|is not a function/i);
  }
});

test("Takeoff · material formulas, item cents and 5,000 measured line items", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { pageRows } = await import("./takeoff-model.js");
    const { summarize } = await import("./takeoff-cost.js");
    const base = {
      id: crypto.randomUUID(),
      name: "Concrete",
      kind: "volume",
      unit: "ft",
      price: 185.255,
      depth: 0.1524,
      points: [
        { x: 0, y: 0 },
        { x: 180, y: 0 },
        { x: 180, y: 180 },
        { x: 0, y: 180 },
      ],
      holes: [],
      formula: "ceil(volume / 27 * 1.10)",
      material: "yd³",
    };
    const plan = { zones: [], scale: { name: "Plan", ratio: 48 } };
    const bill = (items) =>
      pageRows("Alder Court", { page: 3, label: { id: "S-101" } }, { ...plan, items });
    const [concrete, panels, exact] = bill([
      base,
      { ...base, formula: "floor((area + 5) / 10) - 2 * 2", material: "panels" },
      { ...base, formula: "ceil(0.1 + 0.2 + 0.7)" },
    ]);
    const small = Array.from({ length: 5000 }, () => ({
      ...base,
      id: crypto.randomUUID(),
      kind: "length",
      points: [
        { x: 0, y: 0 },
        { x: 1.8, y: 0 },
      ],
      name: "Trim",
      formula: "",
      price: 0.05,
    }));
    const bad = [
      ...[
        "base / 0",
        "missing",
        "ceil()",
        "base *",
        "2 3",
        "base - 101",
        "1e5",
        "constructor",
        "area.length",
        "() => 2",
        "ceil(1,2)",
        `${"1 + ".repeat(60)}2`,
        "1000000 * 10000000",
      ].map((formula) => ({ formula })),
      { material: "" },
      { price: -1 },
      { price: NaN },
      { price: Infinity },
    ];
    const accepted = bad.filter((spec) => {
      try {
        bill([{ ...base, ...spec }]);
        return true;
      } catch {
        return false;
      }
    });
    return {
      concrete,
      panels,
      exact: exact.quantity,
      groups: summarize([concrete, panels]),
      trim: summarize(bill(small)),
      accepted,
    };
  });
  // 100 ft² × 6 in is 50 ft³. Add 10% waste, then round 55/27 up to three yards.
  expect(r.concrete).toMatchObject({ page: 3, sheet: "S-101", quantity: 3, unit: "yd³", cost: 555.77 });
  expect(r.panels.quantity).toBe(6);
  expect(r.exact).toBe(1);
  expect(r.groups).toHaveLength(2);
  expect(r.trim).toEqual([{ name: "Trim", unit: "ft", quantity: 500, cost: 50 }]);
  expect(r.accepted).toEqual([]);
});

test("Takeoff · decimal spacing after a deduction never bills a phantom interval", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { calibration } = await import("./takeoff-geometry.js");
    const { pageRows } = await import("./takeoff-model.js");
    const points = [
      { x: 60, y: 40 },
      { x: 860, y: 40 },
    ];
    const quantity = (knownMetres, formula) => {
      const ratio = calibration(...points, knownMetres);
      const plan = {
        zones: [],
        scale: { name: "Survey", reference: points, ratio, knownMetres },
        items: [
          {
            id: crypto.randomUUID(),
            name: "Spacing",
            kind: "length",
            unit: "m",
            points,
            holes: [],
            depth: 0,
            formula,
            material: "intervals",
            price: 38,
          },
        ],
      };
      return pageRows("Alder Court", { page: 1, label: { id: "C-101" } }, plan)[0].quantity;
    };
    return [
      quantity(25.6, "ceil((base - 25)/0.2)"),
      quantity(25.4, "floor((base - 25)/0.2)"),
      quantity(25.6, "ceil(base - 25 - 0.6)"),
      quantity(25.6, "ceil(0.1 + 0.2 - 0.3)"),
      quantity(25.600000001, "ceil((base - 25)/0.2)"),
      quantity(25.399999999, "floor((base - 25)/0.2)"),
      quantity(25.5, "4 + floor((base - 25) / -0.2)"),
      quantity(25.5, "4 + ceil((25 - base) / 0.2)"),
    ];
  });
  expect(results).toEqual([3, 2, 0, 0, 4, 1, 1, 2]);
});
