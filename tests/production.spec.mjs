import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const ready = (p, id = "#stage") => expect(p.locator(id)).toHaveAttribute("data-ready", "true");
const privateNote = "Private price allowance REF-080, do not include in the field guide.";
const graphic = "Check door opening before installation.";
async function review(p) {
  await p.click("#review");
  await p.selectOption("#action", "Reviewed");
  await p.fill("#note", privateNote);
  await p.getByRole("button", { name: "Save review", exact: true }).click();
  await ready(p);
}
async function openGuide(p, keyboard = false) {
  if (keyboard) {
    await p.locator("#help").focus();
    await p.keyboard.press("Enter");
  } else await p.click("#help");
  await expect(p.locator("#version")).toContainText("v" + version);
  await expect(p.locator("#version")).toContainText("Ben Iskander");
  await expect(p.locator("#version")).toContainText("AI-generated");
  const link = p.locator("#fieldGuide");
  await expect(link).toHaveAttribute("href", "./guide.html");
  await expect(link).toHaveAttribute("rel", /noopener/);
  const [guide] = await Promise.all([p.waitForEvent("popup"), link.click()]);
  await expect(guide.getByRole("heading", { level: 1 })).toHaveText("Plan Review field guide");
  return guide;
}
async function drawingMark(p) {
  await p.click("#markup");
  await ready(p, "#markHost");
  await p.click('[data-tool="cloudCallout"]');
  const box = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(box.x + box.width * 0.445, box.y + box.height * 0.23);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.545, box.y + box.height * 0.465, { steps: 6 });
  await p.mouse.up();
  await p.fill("#mText", graphic);
  await p.locator("#mText").blur();
  await expect(p.locator("#markHost svg[data-paper] [data-id]")).toHaveCount(1);
}
const failures = new WeakMap();
test.beforeEach(async ({ page: p, context, baseURL }) => {
  const errors = [];
  failures.set(p, errors);
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.name)));
  p.on("pageerror", (error) => errors.push(error.name));
  context.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      (!request.url().startsWith(baseURL) || request.method() !== "GET")
    )
      errors.push("Unexpected request");
  });
  await context.route("**/*", (route) => {
    const r = route.request();
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      return route.abort();
    return route.continue();
  });
  await p.goto("./");
  await ready(p);
});
test.afterEach(({ page: p }) => expect(failures.get(p)).toEqual([]));

test("Production · identify the release and read packaged instructions without disclosing the open review", async ({
  page: p,
}) => {
  await expect(p.locator('meta[name="application-version"]')).toHaveAttribute("content", version);
  await review(p);
  await p.locator("#stage").focus();
  const guide = await openGuide(p);
  expect(await guide.evaluate(() => window.opener)).toBeNull();
  await expect(guide.locator("body")).not.toContainText(privateNote);
  await expect(guide.getByRole("heading", { level: 2 }).filter({ hasText: /Recover/ })).toHaveCount(1);
  await expect(guide.locator("script,iframe,object,embed,form")).toHaveCount(0);
  await expect(guide.locator("a[href]")).not.toHaveCount(0);
  await expect(guide.locator("code").filter({ hasText: "ceil(area * 1.10 / 24)" })).toHaveText(
    "ceil(area * 1.10 / 24)",
  );
  await guide.setViewportSize({ width: 390, height: 844 });
  expect(await guide.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const href of await guide.locator("a[href]").evaluateAll((as) => as.map((a) => a.href))) {
    const url = new URL(href);
    expect(url.origin).toBe(new URL(p.url()).origin);
    expect(url.search).toBe("");
    const response = await guide.request.get(href);
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body.length).toBeGreaterThan(0);
    if (url.hash)
      expect(
        await guide.evaluate(
          ({ body, id }) =>
            new DOMParser().parseFromString(body, "text/html").getElementById(id) !== null,
          { body, id: decodeURIComponent(url.hash.slice(1)) },
        ),
      ).toBe(true);
  }
  const setup = guide.getByRole("link", { name: /offline setup/ }).first();
  await setup.click();
  await expect(guide.getByRole("heading", { level: 1 })).toHaveText("Run Plan Review offline");
  await expect(guide.locator("script,iframe,object,embed,form")).toHaveCount(0);
  await expect(guide.locator("body")).toContainText("24.15");
  await guide.close();
  await p.keyboard.press("Escape");
  await expect(p.locator("#notice")).toBeHidden();
  await expect
    .poll(
      () =>
        p.evaluate(() => {
          const active = document.activeElement;
          return (
            active instanceof HTMLElement &&
            ["stage", "help"].includes(active.id) &&
            active.getClientRects().length > 0
          );
        }),
      { message: "Restore focus to a visible drawing control after closing Help" },
    )
    .toBe(true);
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await p.click("#review");
  await expect(p.locator("#note")).toHaveValue(privateNote);
  await expect(p.locator("#action")).toHaveValue("Reviewed");
});

test("Production · field guidance, edits and project recovery require no external service", async ({
  page: p,
  context,
  baseURL,
}) => {
  const guide = await openGuide(p);
  await guide.close();
  await p.keyboard.press("Escape");
  // A disconnected local installation still serves its own assets over HTTP.
  // Keep that path available while beforeEach blocks every foreign request.
  const calls = [];
  context.on("request", (request) => {
    if (/^https?:/.test(request.url())) calls.push(request);
  });
  await review(p);
  await drawingMark(p);
  await p.selectOption("#mFormat", "editable");
  await p.click("#mExport");
  await expect(p.locator("#mLink")).toBeVisible();
  const [download] = await Promise.all([p.waitForEvent("download"), p.click("#mLink")]);
  const input = await readFile(await download.path());
  const inspect = String.raw`
from pypdf import PdfReader
import io, json, sys
doc=PdfReader(io.BytesIO(sys.stdin.buffer.read()),strict=True)
marks=[]
for i,page in enumerate(doc.pages,1):
    for ref in page.get("/Annots",[]):
        a=ref.get_object()
        if a.get("/Name")=="/PlanReview":
            marks.append([i,str(a.get("/Contents",""))])
from pypdf.generic import IndirectObject
private=False
for generation,table in doc.xref.items():
    for number in table:
        if not number: continue
        obj=doc.get_object(IndirectObject(number,generation,doc))
        private=private or "REF-080" in str(obj)
        if hasattr(obj,"get_data"): private=private or b"REF-080" in obj.get_data()
print(json.dumps({"pages":len(doc.pages),"marks":marks,"private":private}))
`;
  expect(
    JSON.parse(execFileSync("python", ["-I", "-B", "-c", inspect], { input, encoding: "utf8" })),
  ).toEqual({
    pages: 5,
    marks: [[2, graphic]],
    private: false,
  });
  expect(input.includes(Buffer.from(privateNote))).toBe(false);
  await p.click("#mDone");
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court · Offline field check");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#saveProject")).toBeEnabled();
  await p.keyboard.press("Escape");
  await p.click("#next");
  await expect(p.locator("#sheet")).toHaveText("E-201");
  await ready(p);
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await expect(p.locator("#sheet")).toHaveText("E-201");
  await expect(p.locator("main")).not.toHaveAttribute("inert", "");
  await ready(p);
  await p.click("#prev");
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await ready(p);
  await p.click("#review");
  await expect(p.locator("#note")).toHaveValue(privateNote);
  await expect(p.locator("#action")).toHaveValue("Reviewed");
  await p.getByRole("button", { name: "Save review", exact: true }).click();
  await p.click("#markup");
  await ready(p, "#markHost");
  await expect(p.locator("#markHost svg[data-paper] [data-id]")).toHaveCount(1);
  await expect(p.locator("#markHost svg[data-paper] [data-id]")).toContainText("Check door");
  await p.click("#mDone");
  const reopenedGuide = await openGuide(p, true);
  await expect(reopenedGuide.locator("body")).not.toContainText(privateNote);
  await reopenedGuide.close();
  await p.keyboard.press("Escape");
  await expect(p.locator("#notice")).toBeHidden();
  await expect(p.locator("#help")).toBeFocused();
  await p.keyboard.press("ArrowRight");
  await expect(p.locator("#sheet")).toHaveText("E-201");
  await ready(p);
  await p.keyboard.press("ArrowLeft");
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await ready(p);
  for (const request of calls) {
    expect(request.url().startsWith(baseURL)).toBe(true);
    expect(new URL(request.url()).search).toBe("");
    expect(request.method()).toBe("GET");
    expect(request.postData()).toBeNull();
  }
});

test("Production · cached drawing HTML keeps Help and storage warnings usable during an upgrade", async ({
  page: p,
}) => {
  const pageURL = p.url();
  const response = await p.request.get(pageURL);
  expect(response.status()).toBe(200);
  const legacy = await p.evaluate(
    (html) => {
      const old = new DOMParser().parseFromString(html, "text/html");
      old.querySelector('meta[name="application-version"]')?.remove();
      old.querySelector("#about")?.remove();
      return "<!doctype html>" + old.documentElement.outerHTML;
    },
    await response.text(),
  );
  // A fresh script with the prior release's page shape must preserve the
  // running review. Route only the page, keeping actual modules and workers.
  await p.route(pageURL, (route) => route.fulfill({ contentType: "text/html", body: legacy }));
  await p.reload();
  await ready(p);
  await expect(p.locator("#about")).toHaveCount(0);
  await expect(p.locator('meta[name="application-version"]')).toHaveCount(0);
  await review(p);

  await p.evaluate(() => {
    document.documentElement.requestFullscreen = async () => {
      throw new DOMException("Unavailable", "NotAllowedError");
    };
  });
  await p.click("#full");
  await expect(p.locator("#notice")).toBeVisible();
  await expect(p.locator("#noticeTitle")).toHaveText("Full screen unavailable");
  await expect(p.locator("#noticeText")).toContainText("browser");
  await expect(p.locator("#fieldGuide:visible")).toHaveCount(0);
  await p.keyboard.press("Escape");

  for (let i = 0; i < 2; i++) {
    await p.click("#help");
    await expect(p.locator("#notice")).toBeVisible();
    await expect(p.locator("#noticeTitle")).toHaveText("Drawing controls");
    await expect(p.locator("#version")).toHaveText(
      /unknown|unavailable|unverified|not verified|(?:reload|refresh).*verify|cannot verify/i,
    );
    await expect(p.locator("#version")).not.toContainText("v" + version);
    await expect(p.locator("#about")).toContainText(/refresh|reload/i);
    await expect(p.locator("#about")).toContainText(/save|export|preserve/i);
    await expect(p.locator("#about")).toContainText("Ben Iskander");
    for (const id of ["about", "version", "fieldGuide"]) await expect(p.locator("#" + id)).toHaveCount(1);
    const [guide] = await Promise.all([p.waitForEvent("popup"), p.click("#fieldGuide")]);
    await expect(guide.getByRole("heading", { level: 1 })).toHaveText("Plan Review field guide");
    await expect(guide.locator("body")).not.toContainText(privateNote);
    await guide.close();
    await p.keyboard.press("Escape");
  }
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await p.click("#review");
  await expect(p.locator("#note")).toHaveValue(privateNote);
  await expect(p.locator("#action")).toHaveValue("Reviewed");
  await p.getByRole("button", { name: "Save review", exact: true }).click();
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court · Cached release handoff");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#saveProject")).toBeEnabled();
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, ...args) {
      if (mode === "readwrite" && this.name === "plan-review-projects") {
        IDBDatabase.prototype.transaction = transaction;
        throw new DOMException("No room", "QuotaExceededError");
      }
      return transaction.call(this, stores, mode, ...args);
    };
  });
  await p.click("#bookmark");
  await expect(p.locator("#notice")).toBeVisible();
  await expect(p.locator("#noticeTitle")).toHaveText("Save failed");
  await expect(p.locator("#noticeText")).toContainText("Keep this tab open");
  await expect(p.locator("#fieldGuide:visible")).toHaveCount(0);
  await expect(p.locator("#wsSavedStatus")).toHaveText("Save failed");
  await p.keyboard.press("Escape");
  await p.click("#review");
  await expect(p.locator("#note")).toHaveValue(privateNote);
  await expect(p.locator("#action")).toHaveValue("Reviewed");
  await p.getByRole("button", { name: "Save review", exact: true }).click();
  const [exported] = await Promise.all([p.waitForEvent("download"), p.click("#export")]);
  const input = await readFile(await exported.path());
  const parse =
    "import csv,io,json,sys\nprint(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8-sig'))))))";
  const rows = JSON.parse(execFileSync("python", ["-I", "-B", "-c", parse], { input, encoding: "utf8" }));
  expect(rows[1]).toMatchObject({ sheet_id: "A-101", decision: "Reviewed", note: privateNote });
});
