import { expect, test } from "@playwright/test";

// Reproduce a browser that refuses File storage, then interrupt just the
// first read of the PDF during conversion. A queued second write could
// succeed, so detecting an orphan copy does not depend on a time delay.
async function stallCopy(page) {
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, ...args) {
      if (this.name === "projects" && value.tabs[0].source.incoming instanceof File)
        throw new DOMException("Cannot store Blob/File data", "UnknownError");
      return add.call(this, value, ...args);
    };
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      File.prototype.arrayBuffer = read;
      return new Promise((_, reject) => {
        window.rejectRead = () => reject(new DOMException("Interrupted file read", "AbortError"));
      });
    };
  });
}

for (const existing of [false, true]) {
  const scenario = existing ? "return to prior autosave" : "save a recovery copy";
  test("Integration · queued edits after an interrupted new project · " + scenario, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.name));
    const ready = () => expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
    const save = page.locator("#saveProject");
    const status = page.locator("#wsSavedStatus");
    const recent = page.locator("#recent");
    const bookmark = page.locator("#bookmark");
    const target = existing ? "Base review" : "Recovered review";
    async function saveAs(name) {
      await page.fill("#projectName", name);
      await save.click();
      await expect(page.locator("#storageStatus")).toContainText("Project saved");
      await expect(save).toBeEnabled();
    }
    await page.goto("./");
    await ready();
    await page.click("#projects");
    if (existing) await saveAs(target);
    await stallCopy(page);
    await page.fill("#projectName", "Interrupted copy");
    await save.click();
    await page.waitForFunction(() => typeof window.rejectRead === "function");
    await page.keyboard.press("Escape");
    await expect(page.locator("#projectDialog")).toBeHidden();
    await bookmark.click();
    await expect(bookmark).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => window.rejectRead());

    await expect(save).toBeEnabled();
    await expect(page.locator("#notice")).toBeVisible();
    await expect(page.locator("#notice")).toContainText(/not saved|could not save|save failed/i);
    if (existing) await expect(page.locator("#noticeText")).toContainText(target);
    await page.keyboard.press("Escape");
    await expect(bookmark).toHaveAttribute("aria-pressed", "true");
    // Opening Projects waits for the save queue before showing entries.
    await page.click("#projects");
    await expect(recent).toContainText(existing ? target : "No saved projects");
    await expect(recent.locator(":scope > div")).toHaveCount(existing ? 1 : 0);
    await expect(recent).not.toContainText("Interrupted copy");
    await expect(page.locator("#projects")).not.toHaveAttribute("title", /Interrupted copy/);
    await expect(page.locator("#projectName")).toHaveValue(existing ? target : "");
    if (!existing) await saveAs(target);
    await page.keyboard.press("Escape");
    await page.click("#next");
    await ready();
    await expect(page.locator("#sheet")).toHaveText("E-201");
    await bookmark.click();
    await expect(bookmark).toHaveAttribute("aria-pressed", "true");
    await expect(status).toHaveText("Saved");
    await expect(page.locator("#projects")).toHaveAttribute("title", "Saved on this device · " + target);

    await page.reload();
    await ready();
    await page.click("#projects");
    await expect(recent).toContainText(target);
    await expect(recent.locator(":scope > div")).toHaveCount(1);
    await recent.locator("button").first().click();
    await expect(page.locator("#projectDialog")).toBeHidden();
    await ready();
    await expect(page.locator("#sheet")).toHaveText("E-201");
    await expect(page.locator("#sheets .starred strong")).toHaveText(["A-101", "E-201"]);
    expect(errors).toEqual([]);
  });
}
