import { expect, test } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const item = (p, name) => p.locator("#workspaceMenu").getByRole("menuitem", { name, exact: true });
const right = (locator) => locator.click({ button: "right" });
const active = "#sheets .row[aria-current=true]";
const info = async (p, source, file, id) => {
  await ready(p);
  await expect(p.locator("#wsProps")).toBeVisible();
  await expect(p.locator("#wsSource")).toHaveText(source);
  await expect(p.locator("#wsNumber")).toHaveText(id);
  await expect(p.locator("#wsMeta dd").first()).toHaveText(file);
};
const counts = (p, numbers) => expect(p.locator("#wsCounts dd")).toHaveText(numbers.map(String));
async function go(p) {
  await p.goto("./");
  await ready(p);
}

test("Workspace · drawing edits follow the visible revision, index actions follow the named row", async ({
  page: p,
}) => {
  await go(p);
  await p.click("#wsPropsToggle");
  await info(p, "Incoming · Page 2", "addendum.pdf", "A-101");
  await expect(p.locator("#wsMeta")).toContainText("42 × 30 in");
  const original = async () => {
    await p.click('[data-mode="original"]');
    await info(p, "Original · Page 5", "original.pdf", "A-101");
  };
  await original();
  await right(p.locator("#stage"));
  await item(p, "Mark up").click();
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markSheet")).toHaveValue("5");
  await p.click('[data-tool="rectangle"]');
  const b = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.6, { steps: 5 });
  await p.mouse.up();
  await p.click("#mDone");
  await counts(p, [1, 1, 0, 0]);
  await p.click("#wsTakeoff");
  await expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#tSheet option:checked")).toContainText("p. 5 · A-101 · original.pdf");
  await p.click("#tScale");
  await p.selectOption("#sPreset", "48");
  await p.click("#sApply");
  await p.click('[data-measure="count"]');
  await p.click("#takeCanvas svg[data-paper]");
  await expect(p.locator("#tList button")).toContainText("1 ea");
  await p.click("#tDone");
  await counts(p, [1, 1, 1, 1]);
  await expect(p.locator("#wsScale")).toContainText("¼″ = 1′");

  // The highlighted addendum row and the visible original refer to different PDF pages.
  await right(p.locator(active));
  await expect(p.locator("#workspaceMenuTitle")).toContainText("Page 2 · A-101");
  await item(p, "Mark up").click();
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markSheet")).toHaveValue("2");
  await expect(p.locator("#markHost [data-id]")).toHaveCount(0);
  await p.click("#mDone");
  await info(p, "Incoming · Page 2", "addendum.pdf", "A-101");
  await counts(p, [0, 0, 0, 0]);
  await expect(p.locator("#wsScale")).toContainText("uncalibrated");
  await original();
  await counts(p, [1, 1, 1, 1]);
  await right(p.locator(active));
  await item(p, "Measure").click();
  await expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#tSheet option:checked")).toContainText("p. 2 · A-101 · addendum.pdf");
  await expect(p.locator("#tList button")).toHaveCount(0);
  await p.click("#tDone");
  await original();
  await right(p.locator(active));
  await item(p, "Sheet properties").click();
  await info(p, "Incoming · Page 2", "addendum.pdf", "A-101");
});

test("Workspace · filtered sheet actions, keyboard navigation and disabled alignment on a new sheet", async ({
  page: p,
}) => {
  await go(p);
  await p.fill("#search", "E201");
  const row = p.locator("#sheets .row");
  await expect(row).toHaveCount(1);
  await right(row);
  await expect(p.locator("#workspaceMenuTitle")).toContainText("Page 3 · E-201");
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await p.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await right(row);
  await item(p, "Bookmark page").click();
  await expect(p.locator("#sheet")).toHaveText("E-201");
  await expect(row).toHaveClass(/starred/);
  await right(row);
  await item(p, "Sheet properties").click();
  await info(p, "Incoming · Page 3", "addendum.pdf", "E-201");
  await expect(p.locator("#wsAlign")).toBeDisabled();
  await p.focus("#stage");
  await p.keyboard.press("Shift+F10");
  await expect(item(p, "Fit sheet")).toBeFocused();
  await expect(item(p, "Align revisions")).toBeDisabled();
  await p.keyboard.press("End");
  await expect(item(p, "Visual search")).toBeFocused();
  await p.keyboard.press("Home");
  for (const key of ["ArrowDown", "ArrowDown", "Enter"]) await p.keyboard.press(key);
  await expect(p.locator("#workspaceMenu")).toHaveCount(0);
  await expect(p.locator("#wsMeta")).toContainText("90°");
  await expect(p.locator("#wsMeta")).toContainText("30 × 42 in");
  await p.click("#base");
  await ready(p);
  await right(p.locator(active));
  await expect(item(p, "Review incoming page")).toBeDisabled();
  await p.keyboard.press("Escape");
  await expect(p.locator(active)).toBeFocused();
});

test("Workspace · context switch between PDFs preserves their separate sheet selections", async ({
  page: p,
}) => {
  await go(p);
  await p.click("#open");
  await p.setInputFiles("#newFile", ["tests/fixtures/symbols-a.pdf", "tests/fixtures/symbols-b.pdf"]);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
  await p.locator("#sheets .row").last().click();
  await ready(p);
  const tabs = p.locator("#tabList button");
  await expect(tabs).toHaveCount(2);
  await right(tabs.last());
  await expect(tabs.first()).toHaveAttribute("aria-pressed", "true");
  await item(p, "Sheet properties").click();
  await info(p, "Incoming · Page 1", "symbols-b.pdf", "MEP-303");
  await expect(tabs.last()).toHaveAttribute("aria-pressed", "true");
  await tabs.first().focus();
  await p.keyboard.press("ContextMenu");
  await expect(item(p, "Switch to document")).toBeFocused();
  await p.keyboard.press("Enter");
  await info(p, "Incoming · Page 2", "symbols-a.pdf", "MEP-302");
  await expect(p.locator("#stage")).toBeFocused();
  await p.click("#wsSymbols");
  await expect(p.locator("#symSheet option:checked")).toContainText("MEP-302");
  await p.click("#symClose");
  await right(tabs.last());
  await item(p, "Organize pages").click();
  await expect(p.locator("#organizer")).toBeVisible();
  await expect(p.locator("#fromBook option:checked")).toContainText("symbols-b.pdf");
  await expect(p.locator("#outputRows option:checked")).toContainText("symbols-b.pdf / p. 1 MEP-303");
  await expect(tabs.last()).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("Escape");
  await info(p, "Incoming · Page 1", "symbols-b.pdf", "MEP-303");
  await right(tabs.first());
  await item(p, "Split view").click();
  await expect(p.locator("#splitPanels select option:checked")).toContainText([
    "symbols-a.pdf · p. 2 MEP-302",
    "symbols-b.pdf · p. 1 MEP-303",
  ]);
  await p.keyboard.press("Escape");
  await info(p, "Incoming · Page 2", "symbols-a.pdf", "MEP-302");
});

test.describe("Workspace · touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  test("long press previews the selected action before changing the active sheet", async ({
    page: p,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Touch injection uses the Chromium protocol.");
    await go(p);
    const client = await p.context().newCDPSession(p);
    const hold = async (locator) => {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      const touchPoints = [
        { x: Math.floor(box.x + box.width / 2), y: Math.floor(box.y + box.height / 2) },
      ];
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
      try {
        await expect(p.locator("#workspaceMenu")).toBeVisible({ timeout: 4000 });
      } finally {
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      const menu = await p.locator("#workspaceMenuHost").boundingBox();
      expect(menu.x).toBeGreaterThanOrEqual(0);
      expect(menu.y).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width).toBeLessThanOrEqual(390);
      expect(menu.y + menu.height).toBeLessThanOrEqual(844);
    };
    await p.tap("#drawer");
    await hold(p.locator("#sheets .row").nth(2));
    await expect(p.locator("#sheet")).toHaveText("A-101");
    await item(p, "Open sheet").tap();
    await ready(p);
    await expect(p.locator("#index")).toBeHidden();
    await expect(p.locator("#sheet")).toHaveText("E-201");
    await hold(p.locator("#stage"));
    await item(p, "Sheet properties").tap();
    await info(p, "Incoming · Page 3", "addendum.pdf", "E-201");
    await p.tap("#wsHide");
    await expect(p.locator("#wsProps")).toBeHidden();
  });
});
