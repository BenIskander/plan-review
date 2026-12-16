import { test, expect } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const rows = (p) => p.locator("#sheets .row");
const first = (p) => p.locator('#sheets [data-i="0"] canvas').first();
const thumbnails = (p) => p.locator("#sheets .thumb canvas");
const heldPixels = (nodes) => nodes.evaluate((cs) => cs.reduce((sum, c) => sum + c.width * c.height, 0));
async function load(p) {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  await p.setInputFiles("#newFile", ["tests/fixtures/large.pdf", "tests/fixtures/incoming.pdf"]);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
  await expect(rows(p)).toHaveCount(240);
  await expect(first(p)).toBeVisible();
}

test("Index · bookmark and filter without replacing unchanged drawings", async ({ page: p }) => {
  await load(p);
  const original = await first(p).elementHandle();
  const search = p.locator("#search");
  for (let i = 0; i < 4; i++) {
    await p.click("#bookmark");
    await expect(p.locator("#sheets .starred")).toHaveCount(i % 2 ? 0 : 1);
    expect(await original.evaluate((c) => c.isConnected)).toBe(true);
  }
  await search.pressSequentially("Core layout 1");
  await expect(search).toBeFocused();
  await expect(rows(p)).toHaveCount(111);
  expect(await original.evaluate((c) => c.isConnected)).toBe(true);
  await search.fill("Core layout 240");
  await expect(rows(p)).toHaveCount(1);
  await expect(rows(p).locator("strong")).toHaveText("E-240");
  await p.click("#bookmark"); // A-001 is still selected, but excluded by the filter.
  await expect(p.locator("#sheets .starred")).toHaveCount(0);
  await search.fill("Core layout 2");
  const indices = await rows(p).evaluateAll((buttons) => buttons.map((b) => Number(b.dataset.i)));
  const all = Array.from({ length: 240 }, (_, i) => i);
  expect(indices).toEqual(all.filter((i) => String(i + 1).startsWith("2")));
  await p.click("#next");
  await ready(p);
  await expect(p.locator("#pos")).toHaveText("2 / 240");
  await search.fill("unmatched");
  await expect(p.locator("#sheets")).toHaveText("No matching sheets.");
  await expect(p.locator("#next")).toBeDisabled();
  await expect(p.locator("#prev")).toBeDisabled();
  await search.fill("");
  await expect(p.locator("#sheets .starred strong")).toHaveText("A-001");
  await expect(p.locator('#sheets [aria-current="true"] strong')).toHaveText("A-002");
  expect(await rows(p).evaluateAll((buttons) => buttons.map((b) => Number(b.dataset.i)))).toEqual(all);
});

test("Index · retire thumbnail pixels on scroll, filter and document replacement", async ({
  page: p,
}) => {
  await load(p);
  const capture = async () => {
    const canvases = await p.evaluateHandle(() => [
      ...document.querySelectorAll("#sheets .thumb canvas"),
    ]);
    const pixels = await heldPixels(canvases);
    expect(pixels).toBeGreaterThan(0);
    expect(pixels).toBeLessThan(20 * 180 * 130);
    return canvases;
  };
  const retired = async (canvases) => {
    // Hold references past removal so the test is independent of garbage collection.
    await expect.poll(() => heldPixels(canvases)).toBe(0);
    expect(await canvases.evaluate((cs) => cs.every((c) => !c.isConnected))).toBe(true);
    await canvases.dispose();
  };
  for (let cycle = 0; cycle < 3; cycle++) {
    await expect(first(p)).toBeVisible();
    const top = await capture();
    await p.locator("#sheets").evaluate((index) => {
      index.scrollTop = index.scrollHeight;
    });
    await expect(rows(p).last().locator("canvas")).toBeVisible();
    await retired(top);
    const bottom = await capture();
    await p.fill("#search", "A-001");
    await expect(rows(p)).toHaveCount(1);
    await expect(first(p)).toBeVisible();
    await retired(bottom);
    await p.fill("#search", "");
    await expect(rows(p)).toHaveCount(240);
  }
  const beforeSwitch = await capture();
  await p.locator("#tabList button").last().click();
  await ready(p);
  await expect(rows(p)).toHaveCount(8);
  await expect(thumbnails(p).first()).toBeVisible();
  await retired(beforeSwitch);
});
