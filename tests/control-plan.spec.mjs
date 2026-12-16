import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
});

test("Slip sheets · holds, duplicate identities, manual replacements and stable issue order", async ({
  page,
}) => {
  const r = await page.evaluate(async () => {
    const { choices, plan } = await import("./control-plan.js");
    const { compare, parsePage } = await import("./review.js");
    const pages = (labels) =>
      labels.map(([id, rev], i) => ({
        page: i + 1,
        label: parsePage(id ? [`SHEET ID ${id}`, `REVISION ${rev}`] : []),
      }));
    const original = pages([
      ["A-101", 9],
      ["S-101", 1],
      ["M-101", 2],
      ["C-101", 0],
    ]);
    const incoming = pages([
      ["M-101", 3],
      ["A-101", 10],
      ["C-101", 1],
      ["C-101", 2],
      ["S-101", 1],
      ["P-101", 0],
      [],
    ]);
    const labels = (s) => s.map((p) => p.label);
    const tab = {
      original,
      incoming,
      result: compare(labels(original), labels(incoming)),
      decisions: new Map(),
      alignments: new Map(),
    };
    const suggested = choices(tab);
    const actions = () => choices(tab).map((c) => c.action);
    const blocked = (rows) => plan(tab, rows, "off").errors;
    const apply = (actions) => suggested.map((row, i) => ({ ...row, action: actions[i] }));
    const rows = apply([2, 0, "skip", 3, "skip", "add", "skip"]);
    const before = JSON.stringify([rows, original, incoming, tab.result]);
    const issued = plan(tab, rows, "off");
    const conflict = blocked(apply([2, 0, 3, 3, "skip", "add", "skip"]));
    const stale = plan(tab, apply([2, 0, "skip", 3, 1, "add", "skip"]), "off").warnings;
    const unresolved = blocked(suggested);
    const unchanged = before === JSON.stringify([rows, original, incoming, tab.result]);
    const decision = { id: "", rev: "", action: "Reviewed", pair: "", note: "" };
    tab.decisions.set(1, { ...decision, action: "Hold" });
    tab.decisions.set(0, { ...decision, action: "Verify with issuer" });
    const holds = actions(),
      override = blocked(rows);
    tab.decisions.clear();
    tab.decisions.set(1, { ...decision, id: "m-101" });
    const corrected = actions();
    tab.decisions.set(1, { ...decision, pair: "2" });
    const reassigned = actions();
    tab.decisions.clear();
    const duplicate = [original[0], ...original];
    tab.original = duplicate;
    tab.result = compare(labels(duplicate), labels(incoming));
    return {
      suggestions: suggested.map((c) => c.action),
      unresolved,
      unchanged,
      conflict,
      stale,
      errors: issued.errors,
      current: issued.current.map((p) => [p.original, p.index, p.id, p.rev]),
      superseded: issued.superseded.map((p) => [p.index, p.id, p.rev]),
      holds,
      override,
      corrected,
      reassigned,
      duplicateBase: actions(),
    };
  });
  expect(r.suggestions).toEqual([2, 0, "review", "review", "review", "review", "review"]);
  expect(r.unresolved.length).toBeGreaterThan(0);
  expect(r.conflict.join(" ")).toMatch(/already has a replacement/);
  expect(r.stale.join(" ")).toMatch(/newer/);
  expect(r.holds.slice(0, 2)).toEqual(["skip", "skip"]);
  for (const p of [1, 2])
    expect(r.override.some((s) => s.includes(`p. ${p} `) && s.includes("hold"))).toBe(true);
  expect(r.corrected.slice(0, 2)).toEqual(["review", "review"]);
  expect(r.reassigned[1]).toBe("review");
  expect(r.duplicateBase[1]).toBe("review");
  expect(r.unchanged).toBe(true);
  expect(r.errors).toEqual([]);
  expect(r.current).toEqual([
    [false, 1, "A-101", "10"],
    [true, 1, "S-101", "1"],
    [false, 0, "M-101", "3"],
    [false, 3, "C-101", "2"],
    [false, 5, "P-101", "0"],
  ]);
  expect(r.superseded).toEqual([
    [0, "A-101", "9"],
    [2, "M-101", "2"],
    [3, "C-101", "0"],
  ]);
});

test("Transfer · recheck landmarks, exact pair, paper dimensions and clipped geometry", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { choices, plan } = await import("./control-plan.js");
    const { defaultStyle, newPage } = await import("./mark-types.js");
    const { compare } = await import("./review.js");
    const label = { id: "A-101", rev: "1", status: "", reason: "" };
    const base = { page: 1, width: 1200, height: 1000, label, marks: newPage() };
    const incoming = { page: 1, width: 600, height: 500, label: { ...label, rev: "2" } };
    const tab = {
      original: [base],
      incoming: [incoming],
      result: compare([base.label], [incoming.label]),
      decisions: new Map(),
      alignments: new Map(),
    };
    const p = (x, y) => ({ x, y });
    const mark = {
      id: "wall",
      kind: "rectangle",
      points: [p(360, 300), p(520, 380)],
      style: defaultStyle(),
      text: "",
      layer: "review",
      locked: false,
      created: 1,
      updated: 1,
      angle: 30,
    };
    base.marks.marks = [mark];
    const rows = choices(tab);
    const run = (mode = "aligned") => plan(tab, rows, mode);
    const missing = run().errors,
      mismatch = run("paper").errors;
    // New print uses u=(y-60)/2, v=(900-x)/2. Deliberately store a stale
    // identity matrix to ensure that the planner reconstructs the fit.
    const fit = {
      transform: { a: 1, b: 0, x: 0, y: 0 },
      points: [
        [p(700, 260), p(100, 100)],
        [p(700, 860), p(400, 100)],
        [p(306, 268), p(100, 300)],
      ],
      tolerance: 9.99,
      error: 0,
    };
    tab.alignments.set(0, fit);
    const residual = run().errors;
    fit.tolerance = 10;
    const exact = run();
    tab.decisions.set(0, { pair: "none" });
    const wrongPair = run().errors;
    tab.decisions.clear();
    mark.points = [p(950, 300), p(1050, 400)];
    const outside = run().errors;
    // Both raw vertices fit. The rotated long edge extends above the paper.
    mark.points = [p(50, 12), p(400, 60)];
    mark.angle = 90;
    incoming.width = 1200;
    incoming.height = 1000;
    const clipped = run("paper").errors;
    mark.angle = 0;
    const same = run("paper");
    return {
      missing,
      mismatch,
      residual,
      wrongPair,
      outside,
      clipped,
      exact: exact.current[0].sheet.marks?.marks[0],
      errors: exact.errors,
      paper: same.current[0].sheet.marks?.marks[0].points,
      paperWarnings: same.warnings,
    };
  });
  for (const key of ["missing", "mismatch", "residual", "wrongPair", "outside", "clipped"])
    expect(result[key].length, key).toBeGreaterThan(0);
  expect(result.errors).toEqual([]);
  expect(result.exact).toMatchObject({
    points: [
      { x: 100, y: 210 },
      { x: 180, y: 250 },
    ],
    angle: -60,
    style: { weight: 1.5, fontSize: 12 },
  });
  expect(result.paper).toEqual([
    { x: 50, y: 12 },
    { x: 400, y: 60 },
  ]);
  expect(result.paperWarnings.join(" ")).toMatch(/alignment/);
});

test("Transfer · reopen a rotated, scaled and cropped revision with colliding layer and group IDs", async ({
  page,
}) => {
  const input = await Promise.all(
    ["reference", "offset"].map((id) => readFile(`tests/fixtures/${id}.pdf`, "base64")),
  );
  const result = await page.evaluate(async (files) => {
    const { readTab, release } = await import("./session.js");
    const { openDocument } = await import("./pdf.js");
    const { defaultStyle, newPage } = await import("./mark-types.js");
    const { plan } = await import("./control-plan.js");
    const { produce } = await import("./control-pdf.js");
    const [original, incoming] = files.map(
      (bytes, i) =>
        new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], i ? "new.pdf" : "old.pdf", {
          type: "application/pdf",
        }),
    );
    const tab = await readTab({ original, incoming, demo: false }, () => {});
    const tasks = tab.tasks.slice();
    const p = (x, y) => ({ x, y });
    try {
      tab.decisions.set(0, { id: "A-101", rev: "1", pair: "1", action: "Reviewed", note: "" });
      tab.alignments.set(0, {
        points: [
          [p(100, 100), p(180, 145)],
          [p(600, 100), p(580, 245)],
          [p(100, 380), p(124, 369)],
        ],
        tolerance: 0.1,
      });
      const mark = {
        id: "same",
        kind: "rectangle",
        points: [p(300, 200), p(400, 280)],
        style: { ...defaultStyle(), weight: 6 },
        text: "Curtain wall",
        layer: "review",
        group: "transfer-1",
        locked: false,
        created: 1,
        updated: 1,
        angle: 0,
      };
      const prior = newPage();
      prior.layers[0].locked = true;
      prior.layers.push({ id: "internal", name: "Internal", visible: false, locked: true });
      prior.marks.push(
        mark,
        { ...mark, id: "line", kind: "line", text: "Grid line" },
        { ...mark, id: "private", layer: "internal", group: undefined, text: "Internal draft" },
      );
      const revised = newPage();
      revised.marks.push({ ...mark, text: "New", points: [p(110, 230), p(150, 330)] });
      tab.original[0].marks = prior;
      tab.incoming[0].marks = revised;
      const before = JSON.stringify([prior, revised]);
      const rows = [{ action: 0, id: "A-101", rev: "1", reason: "Manual match" }];
      const off = plan(tab, rows, "off");
      const issue = plan(tab, rows, "aligned");
      if (issue.errors.length) throw Error(issue.errors.join(" "));
      const blob = await produce(
        tab,
        issue.current,
        { stamp: "", labels: true, flatten: false, links: [] },
        new AbortController().signal,
      );
      const [sheet] = await openDocument(await blob.arrayBuffer(), tasks, () => {}, "issued");
      const annotations = await (await sheet.doc.getPage(1)).getAnnotations();
      const reopened = await readTab(
        { incoming: new File([blob], "issued.pdf", { type: "application/pdf" }), demo: false },
        () => {},
      );
      tasks.push(...reopened.tasks);
      return {
        off: off.current[0].sheet.marks.marks.map((m) => m.text),
        issue: issue.current[0].transferred,
        same: before === JSON.stringify([prior, revised]),
        warnings: issue.warnings,
        rect: annotations.find((a) => a.contentsObj.str === "Curtain wall")?.rect,
        texts: annotations.map((a) => a.contentsObj.str),
        saved: reopened.incoming[0].marks,
      };
    } finally {
      await release(tasks);
    }
  }, input);
  expect(result.off).toEqual(["New"]);
  expect(result.issue).toBe(2);
  expect(result.same).toBe(true);
  expect(result.warnings.join(" ")).toMatch(/already exist/);
  expect(result.texts).toEqual(["New", "Curtain wall", "Grid line"]);
  const { marks, layers } = result.saved;
  expect(new Set(marks.map((m) => m.id)).size).toBe(3);
  expect(layers).toHaveLength(2);
  expect(marks[1].group).toBeTruthy();
  expect(marks[1].group).toBe(marks[2].group);
  expect(marks[1].group).not.toBe(marks[0].group);
  expect(marks[1].layer).not.toBe(marks[0].layer);
  expect(layers.find((l) => l.id === marks[1].layer)).toMatchObject({ locked: true, visible: true });
  // The fixture projects (x,y) to (.8x-.2y+120, .2x+.8y+45). Its four
  // displayed corners bound [304,265,400,349]. The PDF crop starts at x=10
  // and ends at y=680, with 1 pt extra around the scaled stroke.
  const scale = Math.sqrt(0.68);
  const pad = 3 * scale + 1;
  expect(marks[1].angle).toBeCloseTo((Math.atan(0.25) * 180) / Math.PI, 9);
  expect(marks[1].style.weight).toBeCloseTo(6 * scale, 9);
  expect(marks[1].points[0].x).toBeCloseTo(352 - 50 * scale, 9);
  expect(marks[1].points[0].y).toBeCloseTo(307 - 40 * scale, 9);
  for (const [i, edge] of [314 - pad, 331 - pad, 410 + pad, 415 + pad].entries())
    expect(result.rect[i]).toBeCloseTo(edge, 5);
});

test("Slip sheets · correcting a large set shows that the previous pairing needs review", async ({
  page,
}) => {
  await page.click("#open");
  await page.setInputFiles("#newFile", "tests/fixtures/incoming.pdf");
  await page.setInputFiles("#oldFile", "tests/fixtures/large.pdf");
  await page.locator("#importForm").evaluate((form) => form.requestSubmit());
  await expect(page.locator("#importer")).toBeHidden();
  await page.click("#control");
  const row = page.locator("#dcRows tr").first();
  const menu = row.locator("select");
  for (const [i, label] of ["A-002", "2"].entries()) {
    await menu.focus();
    await menu.selectOption("1");
    const input = row.locator("input").nth(i);
    await input.focus();
    await expect(menu.locator("option:checked")).toContainText("Replace p. 2");
    await input.fill(label);
    await expect(row).toHaveAttribute("data-mode", "review");
    await expect(menu).toHaveValue("review");
    await expect(menu.locator("option:checked")).toContainText("Review required");
  }
});
