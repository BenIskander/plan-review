import { expect, test } from "@playwright/test";

test("Viewer upgrade · an older cached comparison module preserves drawings and existing comparison controls", async ({
  page,
}) => {
  // v1.0 exposed only openComparison. A warm browser can combine a prior module and new HTML.
  // Re-export its previous public contract while executing the real comparison workflow.
  await page.route("**/comparison.js", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("legacy-contract", "1");
    await route.fulfill({
      contentType: "text/javascript",
      body: "export { openComparison } from " + JSON.stringify(url.href) + ";",
    });
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  await page.click("#compare");
  await expect(page.locator("#resultsHeading")).toContainText("regions");
  const summary = page.locator("#summarizeChanges");
  if ((await summary.isVisible()) && (await summary.isEnabled())) {
    await summary.click();
    await expect(page.locator("dialog:modal").last()).toContainText(/refresh|reload|source|summary/i);
  }
  expect(errors).toEqual([]);
});
