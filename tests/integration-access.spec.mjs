import { test, expect } from "@playwright/test";

const ready = (page) => expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");

// Tab navigation must reveal both ends of the control. A partially visible
// action can hide the original page number, or even the whole tool label.
async function traverse(page, controls, count) {
  await expect(controls).toHaveCount(count);
  await controls.first().focus();
  for (let i = 0; i < count; i++) {
    if (i) await page.keyboard.press("Tab");
    const control = controls.nth(i);
    await expect(control).toBeFocused();
    await expect(control).toHaveAccessibleName(/\S/);
    const visible = () =>
      control.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const middle = box.top + box.height / 2;
        return (
          element.matches(":focus-visible") &&
          [box.left + 4, box.right - 4].every((x) =>
            element.contains(document.elementFromPoint(x, middle)),
          )
        );
      });
    await expect.poll(visible, { message: `Reveal control ${i + 1} at keyboard focus` }).toBe(true);
  }
}

test("Integration · keyboard access to slip sheet destinations and takeoff tools at narrow widths", async ({
  page,
}) => {
  await page.goto("./");
  await ready(page);
  const drawing = page.getByRole("region", { name: /^Drawing\. Drag/ });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await drawing.focus();
    await page.keyboard.press("d");
    const table = page.getByRole("region", { name: "Incoming sheets" });
    const action = table.getByRole("combobox", { name: "Action for incoming page 2" });
    await expect(action.locator("option:checked")).toHaveText("Replace p. 5 · A-101 r0");
    await traverse(page, table.locator("tbody input, tbody select"), 15);
    await page.keyboard.press("Escape");
    await expect(drawing).toBeFocused();
    await page.keyboard.press("q");
    await expect(page.getByRole("region", { name: /^Takeoff drawing/ })).toBeVisible();
    const tools = page.getByRole("group", { name: "Measurement tools" });
    await traverse(page, tools.getByRole("button"), 12);
    await page.keyboard.press("Escape");
    await expect(drawing).toBeFocused();
  }
});

test.describe("Small drawing workspace", () => {
  test.use({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2, hasTouch: true });

  test("Integration · show save results and retain keyboard focus when the project dialog scrolls", async ({
    page,
  }) => {
    await page.goto("./");
    await ready(page);
    await page.focus("#stage");
    await page.keyboard.press("Control+s");
    const dialog = page.locator("#projectDialog");
    const name = dialog.getByRole("textbox", { name: "Project name" });
    const save = dialog.getByRole("button", { name: "Save new project" });
    const status = dialog.getByRole("status");
    async function submit(title, message) {
      await name.fill(title);
      await page.keyboard.press("Tab");
      await expect(save).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(status).toContainText(message);
      await expect(save).toBeEnabled();
      await expect(status).toBeInViewport({ ratio: 0.98 });
      await expect(save).toBeInViewport({ ratio: 0.98 });
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await submit("  ", "Enter a name");
    await submit("Field review", "Project saved");
    await expect(save).toBeFocused();
    // Simulate a full disk for one write in this disposable context. A failed
    // copy must leave the name of the active autosave target visible.
    await page.evaluate(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (stores, mode, ...args) {
        if (this.name === "plan-review-projects" && mode === "readwrite") {
          IDBDatabase.prototype.transaction = transaction;
          throw new DOMException("Full", "QuotaExceededError");
        }
        return transaction.call(this, stores, mode, ...args);
      };
    });
    await submit("Alternate review", "Autosave still targets “Field review”");
    await expect(save).toBeFocused();
    await expect(dialog.locator("#recent > div")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("#stage")).toBeFocused();
  });

  test("Integration · drawing names and zoom state stay synchronized across touch and keyboard", async ({
    page,
  }) => {
    await page.goto("./");
    await ready(page);
    const drawing = page.getByRole("region", { name: /^Drawing\. Drag/ });
    await drawing.focus();
    await page.keyboard.press("m");
    await expect(page.getByRole("region", { name: "Drawing markup surface" })).toHaveAttribute(
      "data-ready",
      "true",
    );
    await expect(page.getByRole("group", { name: "Markup tools" })).toBeVisible();
    const fit = page.locator("#mFit");
    const view = async (label) => {
      await expect(fit).toHaveText(label);
      await expect(fit).toHaveAccessibleName(new RegExp(`Fit to page.*${label}`));
    };
    await view("100%");
    await page.tap("#mIn");
    await view("135%");
    await fit.tap();
    await view("100%");
    await page.tap("#mTurn");
    await view("100% · 90°");
    await page.keyboard.press("Escape");
    await expect(drawing).toBeFocused();
    await page.keyboard.press("a");
    for (const name of [/^Original drawing/, /^Incoming drawing/])
      await expect(page.getByRole("group", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawing).toBeFocused();
    await page.keyboard.press("v");
    await expect(page.getByRole("region", { name: "Visual search drawing" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawing).toBeFocused();
  });
});
