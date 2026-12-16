import { expect, test } from "@playwright/test";

const room = (p) => p.locator("#teamRoom");
const click = (p, name) => room(p).getByRole("button", { name, exact: true }).click();
const sketch = async (p, tool, a, b) => {
  await click(p, tool);
  const box = await p.locator(".teamSurface svg[data-paper]").boundingBox();
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y];
  await p.mouse.move(...at(a));
  await p.mouse.down();
  await p.mouse.move(...at(b), { steps: 5 });
  await p.mouse.up();
};

test("Review · offline field coordination, private drafts, delayed recovery and room cleanup", async ({
  page: p,
  context,
}, info) => {
  await p.goto("./");
  await p.waitForSelector("#stage[data-ready=true]");
  await p.click("#projects");
  await p.click("#teamOpen");
  await expect(room(p).locator(".teamWho")).toHaveText("This browser");
  await click(p, "Create room");
  await expect(room(p).getByRole("status")).toHaveText("Enter a display name.");
  await p.fill("#teamName", "Morgan");
  await click(p, "Create room");
  await expect(room(p).getByRole("status")).toHaveText("Enter a new room name.");
  await p.fill("#teamNameNew", "Alder Court · Level 1 coordination");
  const requests = [];
  context.on("request", (r) => {
    if (!r.url().startsWith("blob:") && !r.url().startsWith("data:")) requests.push(r.method());
  });
  await context.setOffline(true);
  await click(p, "Create room");
  await expect(p.locator(".teamSurface")).toHaveAttribute("data-ready", "true");
  await click(p, "Markups");
  await sketch(p, "Cloud", [0.44, 0.245], [0.535, 0.406]);
  await p.fill("#teamText", "RFI 24 · Check revised door swing between Commons 102 and Storage 103.");
  await click(p, "Access");
  await click(p, "End room for everyone");
  await expect(p.locator(".teamFeedback")).toContainText("draft");
  await click(p, "Markups");
  await expect(p.locator("#teamText")).toHaveValue(/RFI 24/);
  p.once("dialog", (d) => d.dismiss());
  await p.keyboard.press("Escape");
  await expect(room(p)).toBeVisible();
  // Simulate an interrupted local write before it can reach the store.
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "rooms") {
        IDBObjectStore.prototype.put = put;
        throw Error("No storage");
      }
      return put.apply(this, args);
    };
  });
  await click(p, "Share markup");
  await expect(room(p).locator(".teamState")).toHaveText("Unconfirmed");
  await click(p, "Retry delivery");
  await expect(p.locator(".teamItem")).toHaveCount(1);
  await expect(room(p).getByRole("button", { name: "Show", exact: true })).toBeFocused();
  await p.fill("#teamReply", "Check the clear opening against the hardware schedule before release.");
  await click(p, "Send reply");
  await expect(p.locator(".teamReplies")).toContainText("hardware schedule");
  await expect(p.locator("#teamReply")).toBeFocused();
  await expect(p.locator(".teamItem")).toHaveCount(1);
  if (process.env.CAPTURE && info.project.name === "prefix")
    await p.screenshot({ path: "docs/review-room.png" });
  await click(p, "Access");
  p.once("dialog", (d) => d.accept());
  await click(p, "End room for everyone");
  await expect(room(p)).toHaveCount(0);
  expect(requests).toEqual([]);
  await context.setOffline(false);
});
