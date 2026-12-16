import { test, expect } from "@playwright/test";

const dialog = (p) => p.locator("#insightDialog");
const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const preview = (p) => p.locator(".diBoard canvas");
const rows = (p) => p.locator(".diRow");
const workers = (p) => p.workers().filter((w) => w.url().endsWith("/insight-worker.js")).length;
const load = async (p, name) => {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  if (name) await p.setInputFiles("#newFile", `tests/fixtures/${name}`);
  else {
    await p.click("#practiceFiles");
    await expect(p.locator("#importMessage")).toContainText("Alder Court");
  }
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
};
const closeCheck = async (p) => {
  await expect(dialog(p)).toHaveCount(0);
  await expect(preview(p)).toHaveCount(0);
  await expect.poll(() => workers(p)).toBe(0);
};
const ask = async (p, q) => {
  await p.fill("#diQuery", q);
  await p.keyboard.press("Enter");
  await expect(p.locator(".diBadge")).toHaveText("Retrieved text");
};

test("Insights · retry a missing worker, cancel a stalled worker and isolate a new review", async ({
  page: p,
}) => {
  await load(p);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  const path = "**/insight-worker.js";
  await p.route(path, (r) => r.fulfill({ status: 404, body: "" }));
  await p.keyboard.press("n");
  await expect(dialog(p).getByRole("status")).toContainText("Unable to finish");
  await expect.poll(() => workers(p)).toBe(0);
  await p.unroute(path);
  await dialog(p).getByRole("button", { name: "Retry" }).click();
  await expect(preview(p)).toBeVisible();
  await expect.poll(() => workers(p)).toBe(1);
  await p.keyboard.press("Escape");
  await closeCheck(p);
  // This mock accepts the request but never sends a result. Closing must terminate it.
  await p.route(path, (r) =>
    r.fulfill({ status: 200, contentType: "text/javascript", body: "self.onmessage = () => {};" }),
  );
  await p.keyboard.press("n");
  await expect.poll(() => workers(p)).toBe(1);
  await expect(dialog(p).getByRole("status")).toContainText("Indexing");
  await p.keyboard.press("Escape");
  await p.unroute(path);
  await closeCheck(p);
  await p.keyboard.press("n");
  await expect(p.locator(".diReview")).toContainText("AP-17");
  await expect(preview(p)).toBeVisible();
  await expect.poll(() => workers(p)).toBe(1);
  await dialog(p).getByRole("button", { name: "Done" }).click();
  await closeCheck(p);
  expect(errors).toEqual([]);
});

test("Insights · keyboard entry, result focus and evidence selection", async ({ page: p }, info) => {
  await load(p);
  await p.keyboard.press("n");
  await expect(preview(p)).toBeVisible();
  await expect(p.locator("#diQuery")).toBeFocused();
  await expect(p.locator(".diCaption")).toContainText("A-601");
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/document-insights.png" });
  const second = rows(p).nth(1);
  await second.focus();
  await p.keyboard.press("Enter");
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("Tab");
  await expect(rows(p).nth(2)).toBeFocused();
  await ask(p, "Who supplies DO-3?");
  await expect(rows(p).first()).toBeFocused();
  await expect(p.locator(".diSources")).toContainText("owner-furnished");
  await expect(p.locator(".diCaption")).toContainText("Section 08 71 00");
  await p.keyboard.press("Escape");
  await closeCheck(p);
});

test.describe("Insights on a narrow tablet", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, deviceScaleFactor: 2 });
  test("Insights · tap alternate source, preview zoom, dark mode and narrow landscape", async ({
    page: p,
  }) => {
    await load(p);
    await p.tap("#wsOpen");
    await p.selectOption("#wsTheme", "dark");
    await p.tap("#wsDone");
    await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
    await p.tap("#drawer");
    await p.tap("#find");
    await p.tap("#insights");
    await expect(preview(p)).toBeVisible();
    const checkWidth = async () => {
      const horizontal = await dialog(p).evaluate((root) => root.scrollWidth - root.clientWidth);
      expect(horizontal).toBeLessThanOrEqual(1);
    };
    await checkWidth();
    const sources = p.locator(".diSources button");
    await sources.nth(1).tap();
    await expect(p.locator(".diCaption")).toContainText("M-401");
    await expect(preview(p)).toBeVisible();
    await p.setViewportSize({ width: 568, height: 320 });
    await checkWidth();
    await p.getByLabel("Source zoom").selectOption("2");
    await expect(preview(p)).toBeVisible();
    expect(await p.locator(".diBoard").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await sources.first().tap();
    await expect(p.locator(".diCaption")).toContainText("A-601");
    await expect(p.getByLabel("Source zoom")).toHaveValue("1");
    await dialog(p).getByRole("button", { name: "Done" }).tap();
    await closeCheck(p);
  });
});

test("Insights · blank scan warning, then literal OCR source from Find", async ({ page: p }) => {
  await load(p, "scans-next.pdf");
  await expect(p.locator("#pos")).toHaveText("1 / 2");
  await p.keyboard.press("n");
  await expect(p.locator(".diWarning")).toContainText("OCR");
  await p.fill("#diQuery", "ARCHITECTURAL BACKGROUND");
  await p.keyboard.press("Enter");
  await expect(p.locator(".diList")).toContainText("No matching text");
  await expect(preview(p)).toHaveCount(0);
  await dialog(p).getByRole("button", { name: "Done" }).click();
  await closeCheck(p);
  await p.click("#find");
  await p.click("#ocr");
  await expect(p.locator("#readNote")).toContainText("Check against", { timeout: 60000 });
  await p.click("#insights");
  await expect(rows(p).first()).toBeVisible();
  await expect(p.locator(".diWarning")).toBeEmpty();
  await ask(p, "ARCHITECTURAL BACKGROUND");
  await expect(p.locator(".diSources span")).toContainText("ARCHITECTURAL BACKGROUND");
  await expect(p.locator(".diSources em")).toContainText("Check OCR");
  await expect(p.locator(".diCaption")).toHaveText(/scans-next\.pdf.*p\. 1.*OCR line \d+/);
  await expect(preview(p)).toBeVisible();
  await p.keyboard.press("Escape");
  await closeCheck(p);
  await expect(p.locator("#findingTitle")).toContainText("Manual review");
});

test("Insights · query 240 open sheets without connectivity and locate a high-resolution source", async ({
  page: p,
  context,
}) => {
  await load(p, "large.pdf");
  await expect(p.locator("#pos")).toHaveText("1 / 240");
  const start = performance.now();
  await p.keyboard.press("n");
  await expect(rows(p).first()).toBeVisible();
  const indexed = performance.now() - start;
  await expect(p.locator(".diHeader")).toContainText("240 pages");
  expect(await rows(p).count()).toBeLessThanOrEqual(50);
  await expect(preview(p)).toBeVisible();
  const calls = [];
  context.on("request", (r) => {
    if (/^https?:/.test(r.url())) calls.push(r.method());
  });
  await context.setOffline(true);
  try {
    const searchStart = performance.now();
    await ask(p, "Core layout 240");
    await expect(p.locator(".diCaption")).toHaveText(/large\.pdf.*p\. 240.*E-240/);
    await expect(preview(p)).toBeVisible();
    const elapsed = performance.now() - searchStart;
    await p.getByLabel("Source zoom").selectOption("4");
    await expect(preview(p)).toBeVisible();
    const pixels = await preview(p).evaluate((c) => c.width * c.height);
    expect(pixels).toBeLessThanOrEqual(4500000);
    console.log(
      "Insights · 240 sheets · first result " +
        indexed.toFixed(1) +
        " ms · offline query to preview " +
        elapsed.toFixed(1) +
        " ms · 4× pixels " +
        pixels,
    );
    await dialog(p).getByRole("button", { name: "Open source" }).click();
    await closeCheck(p);
    await ready(p);
    await expect(p.locator("#pos")).toHaveText("240 / 240");
    await expect(p.locator("#caption")).toHaveText("Core layout 240");
    expect(calls).toEqual([]);
  } finally {
    await context.setOffline(false);
  }
});
