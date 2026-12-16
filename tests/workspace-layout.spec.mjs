import { test, expect } from "@playwright/test";

const ready = async (p) => await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const start = async (p) => {
  await p.goto("./");
  await ready(p);
};
const panels = async (p) =>
  p.evaluate(() => {
    const read = (id) => Math.round(document.getElementById(id).getBoundingClientRect().width);
    return [read("index"), read("stage"), read("wsProps")];
  });
async function resize(p, id, dx) {
  const b = await p.locator(id).boundingBox();
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx, y, { steps: 5 });
  await p.mouse.up();
  await expect(p.locator("html")).not.toHaveClass(/wsResizing/);
  await ready(p);
}
test("Workspace · resize both sides, retain the detail, recover a layout and reset", async ({
  page: p,
}, info) => {
  await start(p);
  const width = (await panels(p))[1];
  await p.keyboard.press("p");
  await ready(p);
  await expect(p.locator("#wsProps")).toBeVisible();
  await expect(p.locator("#wsScale")).toContainText("uncalibrated");
  await expect(p.locator("#wsNumber")).toHaveText("A-101");
  await p.click("#focus");
  await ready(p);
  const before = await p.locator("#zoom").innerText();
  expect(parseInt(before)).toBeGreaterThan(100);
  await resize(p, "#wsLeft", 36);
  await resize(p, "#wsRight", -32);
  const [l, m, r] = await panels(p);
  expect(l).toBe(310);
  expect(r).toBe(318);
  expect(m).toBe(width - r - 36);
  await expect(p.locator("#zoom")).toHaveText(before);
  for (const [side, arrow] of [
    ["Left", "ArrowRight"],
    ["Right", "ArrowLeft"],
  ]) {
    await p.focus("#ws" + side);
    await p.keyboard.press(arrow);
    await ready(p);
    await expect(p.locator("#wsNumber")).toHaveText("A-101");
  }
  expect(await panels(p)).toEqual([320, m - 20, 328]);
  await p.reload();
  await ready(p);
  expect(await panels(p)).toEqual([320, m - 20, 328]);
  await p.click("#wsOpen");
  await p.selectOption("#wsDensity", "compact");
  await p.selectOption("#wsTheme", "dark");
  await p.keyboard.press("Escape");
  expect((await p.locator("#sheets button").first().boundingBox()).height).toBeLessThan(75);
  await p.click("#focus");
  await ready(p);
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: "docs/workspace.png" });
  }
  await p.keyboard.press("p");
  await p.keyboard.press("i");
  await ready(p);
  expect(await panels(p)).toEqual([0, 1440, 0]);
  await p.reload();
  await ready(p);
  expect(await panels(p)).toEqual([0, 1440, 0]);
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await p.keyboard.press("Shift+w");
  await p.click("#wsReset");
  await p.click("#wsDone");
  await ready(p);
  expect(await panels(p)).toEqual([274, width, 0]);
  await expect(p.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(p.locator("#wsNumber")).toHaveText("A-101");
});
test("Workspace · assign, swap and remove shortcuts without changing sheet commands", async ({
  page: p,
}) => {
  await start(p);
  await p.click("#wsOpen");
  const slots = p.locator("#wsSlots select");
  await slots.nth(3).selectOption("projects");
  await slots.first().selectOption("symbols");
  await slots.nth(1).selectOption("");
  const pins = p.locator("#wsPins button");
  await expect(pins).toHaveText(["Visual search", "Mark up", "Projects"]);
  await p.uncheck("#wsKeys");
  await p.click("#wsDone");
  await p.reload();
  await ready(p);
  await expect(pins).toHaveText(["Visual search", "Mark up", "Projects"]);
  await p.focus("#stage");
  for (const key of ["v", "p", "m", "i"]) await p.keyboard.press(key);
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await expect(p.locator("#wsProps")).toBeHidden();
  await expect(p.locator("#index")).toBeVisible();
  await pins.first().click();
  await expect(p.locator("#symbolDialog")).toBeVisible();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Shift+w");
  await p.check("#wsKeys");
  await p.click("#wsDone");
  await p.locator("#search").pressSequentially("imvp");
  await expect(p.locator("#search")).toHaveValue("imvp");
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await p.locator("#search").fill("");
  await p.focus("#stage");
  await p.keyboard.press("m");
  await expect(p.locator("#markDialog")).toBeVisible();
  await p.click("#mDone");
  await p.setViewportSize({ width: 390, height: 844 });
  await expect(p.locator("#wsPins")).toBeHidden();
  await p.click("#wsOpen");
  await p.click('#wsLaunch [data-command="symbols"]');
  await expect(p.locator("#symbolDialog")).toBeVisible();
});
test("Workspace · recovery is explicit, autosave and layout restoration are separate", async ({
  page: p,
}) => {
  await start(p);
  const local = () => p.evaluate(() => localStorage.getItem("plan-review.ui.v1"));
  expect(await local()).toBeNull();
  await expect(p.locator("#wsSavedStatus")).toBeHidden();
  await p.keyboard.press("Control+s");
  await expect(p.locator("#projectDialog")).toBeVisible();
  await expect(p.locator("#storageStatus")).toHaveText("Recovery is off.");
  await p.fill("#projectName", "PRIVATE use · 4015");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.click("#next");
  await ready(p);
  await p.click("#bookmark");
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  await p.keyboard.press("p");
  const settings = await local();
  expect(settings).not.toMatch(/PRIVATE|4015|E-201|pdf|Alder Court|addendum/i);
  await p.reload();
  await ready(p);
  await expect(p.locator("#wsSavedStatus")).toBeHidden();
  await expect(p.locator("#wsNumber")).toHaveText("A-101");
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#wsNumber")).toHaveText("E-201");
  await expect(p.locator("#bookmark")).toHaveAttribute("aria-pressed", "true");
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  await p.keyboard.press("Control+s");
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  await p.click("#wsSavedStatus");
  await expect(p.locator("#storageStatus")).toContainText("Recovery on");
  await expect(p.locator("#recent > div")).toHaveCount(1);
});
test("Workspace · malformed preferences, unsupported commands and denied local storage", async ({
  page: p,
}) => {
  const key = "plan-review.ui.v1";
  await start(p);
  await p.evaluate((key) => localStorage.setItem(key, "{"), key);
  await p.reload();
  await ready(p);
  await expect(p.locator("#wsPins button")).toHaveCount(3);
  await p.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          pins: ["load", "markup", "markup", "forget"],
          theme: "private",
          left: -3029,
          right: 7800,
          properties: true,
        }),
      ),
    key,
  );
  await p.reload();
  await ready(p);
  await expect(p.locator("#wsPins button")).toHaveCount(1);
  await expect(p.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await panels(p)).toEqual([264, 756, 420]);
  await p.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("Storage disabled", "SecurityError");
      },
    }),
  );
  await p.reload();
  await ready(p);
  await p.click("#wsOpen");
  await p.selectOption("#wsTheme", "dark");
  await expect(p.locator("#wsSaved")).toContainText("this tab only");
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await p.click("#wsDone");
  await p.click("#next");
  await ready(p);
  await expect(p.locator("#sheet")).toHaveText("E-201");
});

test("Workspace · stale windows keep unrelated preferences", async ({ page: p, context }) => {
  await start(p);
  const other = await context.newPage();
  await start(other);
  await p.click("#wsOpen");
  await p.selectOption("#wsTheme", "dark");
  await p.locator("#wsSlots select").first().selectOption("projects");
  await p.uncheck("#wsKeys");
  await p.click("#wsDone");
  await other.click("#drawer");
  await p.reload();
  await ready(p);
  await expect(p.locator("#index")).toBeHidden();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(p.locator("#wsPins button").first()).toHaveText("Projects");
  await p.focus("#stage");
  await p.keyboard.press("m");
  await expect(p.locator("#markDialog")).toBeHidden();
  await other.close();
});
test("Workspace · failed new copy identifies the active autosave target", async ({ page: p }) => {
  await start(p);
  await p.click("#projects");
  await p.fill("#projectName", "Base review");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#saveProject")).toBeEnabled();
  await p.evaluate(() => {
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
      if (mode === "readwrite" && this.name === "plan-review-projects") {
        IDBDatabase.prototype.transaction = tx;
        throw new DOMException("No free space", "QuotaExceededError");
      }
      return tx.call(this, stores, mode, ...rest);
    };
  });
  await p.fill("#projectName", "Separate bid");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Autosave still targets “Base review”");
  await expect(p.locator("#wsSavedStatus")).toHaveText("Save failed");
  await expect(p.locator("#recent > div")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await p.click("#next");
  await ready(p);
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  await p.click("#wsSavedStatus");
  await expect(p.locator("#storageStatus")).toContainText("Recovery on · Base review");
});
