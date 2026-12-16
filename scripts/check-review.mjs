// Exercise the opt-in server from the packaged UI, in two isolated profiles.
// Deliver a change, then interrupt its acknowledgement. Retrying must be safe.
import { chromium, expect } from "@playwright/test";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const folder = process.argv[2] || "dist";
const { startTeam } = await import(pathToFileURL(resolve(folder, "team-server.mjs")));
const host = startTeam({ port: 0 });
await once(host, "listening");
const base = "http://127.0.0.1:" + host.address().port;
const button = (p, name) =>
  p.locator("#teamRoom").getByRole("button", { name, exact: true }).first().click();
const problems = [];
const posts = [];
let browser;
try {
  browser = await chromium.launch();
  const start = async (path, name, filename) => {
    const p = await browser.newPage({ baseURL: base + path });
    p.on("pageerror", () => problems.push("script error"));
    p.on("request", (r) => {
      if (r.url().startsWith("blob:") || r.url().startsWith("data:")) return;
      if (new URL(r.url()).origin !== base || r.url().includes("?") || r.url().includes(filename))
        problems.push("unexpected URL");
      if (r.method() !== "POST") return;
      const body = r.postData();
      if (
        !r.url().endsWith("/team-room") ||
        body.includes(filename) ||
        body.includes("Private notes") ||
        body.length > 1024
      )
        problems.push("unexpected content");
      posts.push(r.postDataJSON().op.kind);
    });
    await p.goto("./");
    await p.waitForSelector("#stage[data-ready=true]");
    await p.click("#open");
    await p.setInputFiles("#newFile", {
      name: filename,
      mimeType: "application/pdf",
      buffer: await readFile(resolve(folder, "samples/addendum.pdf")),
    });
    await p.locator("#load").click();
    await p.waitForSelector("#stage[data-ready=true]");
    await p.click("#projects");
    await p.fill("#projectName", "Private notes");
    await p.click("#saveProject");
    await p.waitForSelector("#recent button");
    await p.click("#teamOpen");
    await p.fill("#teamName", name);
    return p;
  };
  const a = await start("/", "Estimator", "Estimate-confidential.pdf");
  const b = await start("/plan-review/", "Superintendent", "Field-confidential.pdf");
  assert.equal(posts.length, 0);
  await a.fill("#teamNameNew", "Door coordination");
  await button(a, "Create room");
  await a.waitForSelector("#team-editor");
  const key = await a.inputValue("#team-editor");
  await button(a, "Markups");
  await b.locator("#teamCode").evaluate((el, value) => {
    el.value = value;
  }, key);
  await button(b, "Join room");
  await expect(b.locator(".teamWho")).toContainText("Private host");
  await button(b, "Arrow");
  const surface = b.locator(".teamSurface");
  await expect(surface).toHaveAttribute("data-ready", "true");
  await surface.focus();
  await b.keyboard.press("Enter");
  await b.keyboard.press("Shift+ArrowRight");
  await b.keyboard.press("Shift+ArrowDown");
  await b.keyboard.press("Enter");
  await b.fill("#teamText", "Check door hardware in field");
  let pending = true;
  const receipts = [];
  await b.route("**/team-room", async (route) => {
    const op = route.request().postDataJSON().op;
    if (op.kind === "post") receipts.push(op.action.nonce);
    if (pending && op.kind === "post") {
      const result = await route.fetch();
      assert.equal(result.status(), 200);
      return route.abort();
    }
    if (pending || (op.kind === "read" && receipts.length < 2)) return route.abort();
    await route.continue();
  });
  await button(b, "Share markup");
  await expect(b.locator(".teamState")).toHaveText("Unconfirmed");
  await expect(a.locator(".teamItem")).toHaveCount(1, { timeout: 10000 });
  await expect(b.locator("#teamText")).toHaveValue("Check door hardware in field");
  pending = false;
  // Keep automatic reconciliation from racing the explicit retry.
  await button(b, "Retry delivery");
  await expect(b.locator(".teamState")).toHaveText("Live");
  await expect(b.locator(".teamItem")).toHaveCount(1);
  assert.equal(receipts.length, 2);
  assert.equal(new Set(receipts).size, 1);
  await b.unroute("**/team-room");
  await a.locator(".teamItem").click();
  await a.context().setOffline(true);
  await expect(a.locator(".teamState")).toHaveText("Offline", { timeout: 12000 });
  await b.fill("#teamReply", "RFI 102 issued");
  await button(b, "Send reply");
  await expect(b.locator(".teamReplies")).toContainText("RFI 102 issued");
  await a.context().setOffline(false);
  await expect(a.locator(".teamReplies")).toContainText("RFI 102 issued", { timeout: 12000 });
  await expect(a.locator(".teamState")).toHaveText("Live");
  await button(a, "Activity");
  await expect(a.locator(".teamPanel")).toContainText("Activity · 2");
  await button(a, "Access");
  a.once("dialog", (d) => d.accept());
  await button(a, "End room for everyone");
  await expect(a.locator("#teamRoom")).toHaveCount(0);
  await expect(b.locator(".teamState")).toHaveText("Disconnected", { timeout: 10000 });
  assert.deepEqual(problems, []);
  console.log(
    "Independent profiles passed private file matching, live updates, identical retry, offline recovery and closure.",
  );
} finally {
  await browser?.close();
  host.closeAllConnections();
  await new Promise((done) => host.close(done));
}
