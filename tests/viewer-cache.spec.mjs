import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const bitmap = (p) => p.locator("#paper canvas").elementHandle();
const onScreen = (canvas) => canvas.evaluate((node) => node === document.querySelector("#paper canvas"));
async function load(p, files) {
  await p.click("#open");
  await p.setInputFiles("#newFile", files);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
}
async function step(p, selector) {
  await p.click(selector);
  await ready(p);
}
async function pan(p, dx, dy) {
  const area = await p.locator("#stage").boundingBox();
  const x = area.x + area.width / 2,
    y = area.y + area.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx, y + dy, { steps: 4 });
  await p.mouse.up();
  await ready(p);
}
async function viewport(p) {
  return p.evaluate(() => {
    const stage = document.querySelector("#stage").getBoundingClientRect();
    const paper = document.querySelector("#paper").getBoundingClientRect();
    return {
      u: (stage.left + stage.width / 2 - paper.left) / paper.width,
      v: (stage.top + stage.height / 2 - paper.top) / paper.height,
      margin: stage.width - paper.width,
      zoom: document.querySelector("#zoom").textContent,
    };
  });
}
async function resize(p, width, height) {
  await p.setViewportSize({ width, height });
  // Wait through a layout pass so a ready flag from the previous size
  // cannot satisfy the next assertion.
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await ready(p);
}
test.beforeEach(async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
});

test("Viewer · bound whole-page reuse and isolate rotated, switched and replaced drawings", async ({
  page: p,
}) => {
  await load(p, ["tests/fixtures/large.pdf", "tests/fixtures/incoming.pdf"]);
  const first = await bitmap(p);
  await step(p, "#next");
  const second = await bitmap(p);
  await step(p, "#prev");
  expect(await onScreen(first)).toBe(true);
  await step(p, '.row[data-i="2"]');
  await step(p, "#prev");
  await expect(p.locator("#sheet")).toHaveText("A-002");
  expect(await onScreen(second)).toBe(false);
  const beforeTurn = await bitmap(p);
  await step(p, "#rotate");
  expect(await onScreen(beforeTurn)).toBe(false);
  const portrait = await bitmap(p);
  expect(await portrait.evaluate((c) => c.height > c.width)).toBe(true);
  await step(p, "#prev");
  await step(p, "#next");
  expect(await onScreen(beforeTurn)).toBe(false);
  expect(await onScreen(portrait)).toBe(false);
  const beforeSwitch = await bitmap(p);
  await step(p, "#tabList button:last-child");
  await step(p, "#tabList button:first-child");
  expect(await onScreen(beforeSwitch)).toBe(false);
  await expect(p.locator("#sheet")).toHaveText("A-002");
  const file = async (name) => ({
    name: "Issued.pdf",
    mimeType: "application/pdf",
    buffer: await readFile("tests/fixtures/" + name),
  });
  await load(p, await file("symbols-a.pdf"));
  const beforeReplace = await bitmap(p);
  await expect(p.locator("#sheet")).toHaveText("MEP-301");
  await load(p, await file("symbols-b.pdf"));
  await expect(p.locator("#sheet")).toHaveText("MEP-303");
  expect(await onScreen(beforeReplace)).toBe(false);
});
test("Viewer · render current markup state independently of the reused PDF canvas", async ({
  page: p,
}) => {
  await load(p, "tests/fixtures/symbols-a.pdf");
  const raw = await bitmap(p);
  const shapes = p.locator("#paper .userMarks [data-id]");
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.click('[data-tool="rectangle"]');
  const b = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, { steps: 4 });
  await p.mouse.up();
  await p.click("#mDone");
  await expect(shapes).toHaveCount(1);
  await step(p, "#next");
  await expect(shapes).toHaveCount(0);
  await step(p, "#prev");
  expect(await onScreen(raw)).toBe(true);
  await expect(shapes).toHaveCount(1);
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.locator("#markHost").focus();
  await p.keyboard.press("Control+z");
  await p.click("#mDone");
  await step(p, "#next");
  await step(p, "#prev");
  expect(await onScreen(raw)).toBe(true);
  await expect(shapes).toHaveCount(0);
});
test.describe("Viewer at high density", () => {
  test.use({ deviceScaleFactor: 2 });
  test("Reuse a covered tile, refresh exposed edges and retain the inspection point through resize", async ({
    page: p,
  }) => {
    await load(p, "tests/fixtures/symbols-a.pdf");
    const density = await p
      .locator("#paper canvas")
      .evaluate((c) => c.width / c.getBoundingClientRect().width);
    expect(density).toBeCloseTo(2, 2);
    await p.focus("#stage");
    for (let i = 0; i < 16; i++) await p.keyboard.press("=");
    await ready(p);
    await expect(p.locator("#zoom")).toHaveText("2400%");
    const canvas = await bitmap(p);
    const origin = await viewport(p);
    await pan(p, -24, 12);
    expect(await onScreen(canvas)).toBe(true);
    expect((await viewport(p)).u).toBeGreaterThan(origin.u);
    await pan(p, 235, 165);
    expect(await onScreen(canvas)).toBe(false);
    const before = await viewport(p);
    await resize(p, 1140, 760);
    const after = await viewport(p);
    expect(after.zoom).toBe(before.zoom);
    expect(after.u).toBeCloseTo(before.u, 4);
    expect(after.v).toBeCloseTo(before.v, 4);
    const pixels = await p
      .locator("#stage canvas")
      .evaluateAll((cs) => cs.map((c) => c.width * c.height));
    expect(pixels).toHaveLength(2);
    expect(Math.max(...pixels)).toBeLessThan(4010000);
    await step(p, "#width");
    await resize(p, 1440, 900);
    expect((await viewport(p)).margin).toBeCloseTo(16, 0);
    await step(p, "#fit");
    await resize(p, 1210, 810);
    expect((await viewport(p)).zoom).toBe("100%");
    await expect(p.locator("#paperPreview canvas")).toHaveCount(0);
  });
});
