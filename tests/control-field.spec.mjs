import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const row = (p, n) => p.locator("#dcRows tr").nth(n - 1);
const action = (p, n) => row(p, n).locator("select");
const entries = (p) => p.locator("#dcEntries article");
const index = (p, n) => p.locator("#dcIndex button").nth(n - 1);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function issue(p, kind, number, scope) {
  await p.selectOption("#dcKind", kind);
  await p.fill("#dcNumber", number);
  await p.fill("#dcDate", "2026-12-16");
  await p.fill("#dcScope", scope);
}
async function preview(p) {
  await p.click("#dcBuild");
  await expect(p.locator("#dcPaper canvas")).toBeVisible();
  await expect(p.locator("#dcRecord")).toBeEnabled();
  await expect(p.locator("#dcFiles a")).toHaveCount(0);
}
async function record(p) {
  await p.click("#dcRecord");
  await expect(p.locator("#dcRecord")).toBeHidden();
  await expect(p.locator("#dcFiles a").first()).toBeVisible();
  await expect(p.locator("#dcPaper canvas")).toBeVisible();
}
async function download(p, link) {
  const [file] = await Promise.all([p.waitForEvent("download"), link.click()]);
  return readFile(await file.path());
}
async function csv(p, link) {
  const raw = await download(p, link);
  return JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        "import csv,io,json,sys\nprint(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8-sig'))))))",
      ],
      { input: raw, encoding: "utf8" },
    ),
  );
}

async function saveAndReopen(p) {
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court · field issues");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await ready(p);
}
test.beforeEach(async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
  await expect(p.locator("#sheet")).toHaveText("A-101");
});

test("Control · require field decisions for duplicates and block conflicting replacements and review holds", async ({
  page: p,
}) => {
  await p.keyboard.press("d");
  await expect(p.locator("#dcRows tr")).toHaveCount(5);
  for (const i of [1, 3, 4, 5]) await expect(action(p, i)).toHaveValue("review");
  await expect(action(p, 2)).toHaveValue("4");
  await issue(p, "Addendum", "01", "Hold civil and unidentified sheets");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("Incoming p. 1");
  await expect(p.locator("#dcStatus")).toContainText("Incoming p. 5");
  await expect(p.locator("#dcInspect")).toBeHidden();
  await action(p, 1).selectOption("1");
  await action(p, 4).selectOption("1");
  await p.click("#dcSkip");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("already has a replacement");
  await expect(p.locator("#dcRecord")).toBeHidden();
  await action(p, 4).selectOption("skip");
  await row(p, 2).locator("input").first().fill("A-105");
  await expect(action(p, 2)).toHaveValue("review");
  await action(p, 2).selectOption("4");
  await preview(p);
  await expect(p.locator("#dcWarnings")).toContainText("different or unknown sheet ID");
  await expect(index(p, 5)).toContainText("A-105");
  await p.keyboard.press("Escape");
  await expect(p.locator("#dcPlan")).toBeVisible();
  await p.click("#dcVersions");
  await expect(entries(p)).toHaveCount(0);
  await p.click("#dcClose");
  await p.click("#review");
  await p.selectOption("#action", "Hold");
  await p.getByText("Save review").click();
  await p.click("#control");
  await expect(action(p, 2)).toHaveValue("skip");
  await expect(row(p, 2)).toContainText("Hold");
  await expect(action(p, 1)).toHaveValue("1");
  await expect(action(p, 4)).toHaveValue("skip");
  await action(p, 2).selectOption("4");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("Clear the hold");
  await expect(p.locator("#dcInspect")).toBeHidden();
  await p.click("#dcVersions");
  await expect(entries(p)).toHaveCount(0);
});

test("Control · retain manual scan labels and field decisions after an unrelated Review note", async ({
  page: p,
}) => {
  await p.click("#control");
  await issue(p, "CCD", "02", "Field verification");
  const scan = row(p, 5).locator("input");
  await scan.first().fill("R-119");
  await scan.last().fill("2");
  await action(p, 5).selectOption("add");
  await action(p, 3).selectOption("add");
  await p.click("#dcSkip");
  await p.click("#dcClose");
  await p.click("#review");
  await p.fill("#note", "Check rough opening in wing A");
  await p.getByText("Save review").click();
  await p.click("#control");
  await expect(p.locator("#dcNumber")).toHaveValue("02");
  await expect(scan.first()).toHaveValue("R-119");
  await expect(scan.last()).toHaveValue("2");
  for (const i of [3, 5]) await expect(action(p, i)).toHaveValue("add");
  for (const i of [1, 4]) await expect(action(p, i)).toHaveValue("skip");
  await preview(p);
  await expect(index(p, 14)).toContainText("R-119 · Rev 2 · Add");
});

test("Control · keep Addendum and CCD history, exact PDF copies and a spreadsheet-safe revision log through project recovery", async ({
  page: p,
}) => {
  await p.click("#control");
  await issue(p, "Addendum", "01A", '=Review "lighting", wing A');
  await action(p, 3).selectOption("add");
  await p.click("#dcSkip");
  await p.fill("#dcStamp", "FOR COORDINATION");
  await preview(p);
  await expect(p.locator("#dcIndex button")).toHaveCount(13);
  await expect(index(p, 5)).toContainText("A-101 · Rev 1 · Replace");
  await expect(index(p, 13)).toContainText("E-201 · Rev 0 · Add");
  await expect(p.locator("#dcScopeText")).toContainText("Skipped incoming p. 1, 4, 5");
  await index(p, 5).click();
  await expect(p.locator("#dcPage option:checked")).toContainText("A-101");
  await p.selectOption("#dcView", "old");
  await expect(p.locator("#dcPage option")).toHaveCount(1);
  await expect(p.locator("#dcPage option:checked")).toContainText("A-101");
  await record(p);
  const get = (parent, name) => parent.getByRole("link", { name, exact: true });
  const files = p.locator("#dcFiles");
  const current = digest(await download(p, get(files, "Current PDF")));
  const retired = digest(await download(p, get(files, "Superseded PDF")));
  expect(current).not.toBe(retired);
  await p.click("#dcSetup");
  await issue(p, "Addendum", "01a", "Duplicate reference");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("Already recorded");
  await issue(p, "CCD", "01A", "Revised partition at Commons 102");
  await p.click("#dcSkip");
  await p.check("#dcFlatten");
  await preview(p);
  await record(p);
  await p.click("#dcClose");
  await saveAndReopen(p);
  await p.click("#control");
  await p.click("#dcVersions");
  await expect(entries(p)).toHaveCount(2);
  await expect(entries(p).first()).toContainText("CCD 01A");
  const first = entries(p).last();
  await expect(first).toContainText("Addendum 01A");
  expect(digest(await download(p, get(first, "Current PDF")))).toBe(current);
  expect(digest(await download(p, get(first, "Superseded PDF")))).toBe(retired);
  const log = await csv(p, p.locator("#dcLog a"));
  const addendum = log.filter((x) => x.version === "Addendum 01A");
  const ccd = log.filter((x) => x.version === "CCD 01A");
  expect(addendum).toHaveLength(13);
  expect(addendum[4]).toMatchObject({
    sheet_id: "A-101",
    revision: "1",
    date: "2026-12-16",
    scope: `'=Review "lighting", wing A`,
    output_page: "5",
    source: "Incoming",
    source_page: "2",
    action: "Replace",
    previous_id: "A-101",
    previous_revision: "0",
    stamp: "FOR COORDINATION",
    labels: "Yes",
    mark_format: "Editable",
  });
  expect(addendum[12]).toMatchObject({ sheet_id: "E-201", source_page: "3", action: "Add" });
  expect(ccd[4]).toMatchObject({
    sheet_id: "A-101",
    scope: "Revised partition at Commons 102",
    mark_format: "Flattened",
  });
  expect(await csv(p, get(first, "Index CSV"))).toEqual(addendum);
  await first.getByRole("button", { name: "Inspect" }).click();
  await expect(p.locator("#dcPaper canvas")).toBeVisible();
  await expect(p.locator("#dcRecord")).toBeHidden();
  await expect(p.locator("#dcIndex button")).toHaveCount(13);
  await p.getByRole("button", { name: "Open copy in new tab" }).click();
  await expect(p.locator("#tabList button")).toHaveCount(2);
  await ready(p);
  await expect(p.locator(".row strong")).toHaveCount(13);
  await expect(p.locator(".row strong").last()).toHaveText("E-201");
  await p.click("#control");
  await p.click("#dcVersions");
  await expect(entries(p)).toHaveCount(0);
  await p.click("#dcClose");
  await p.locator("#tabList button").first().click();
  await ready(p);
  await expect(p.locator(".row strong")).toHaveCount(5);
  await p.click("#control");
  await p.click("#dcVersions");
  await expect(entries(p)).toHaveCount(2);
  await p.click("#dcClose");
  // A recorded PDF is now both an attachment and an open tab. Exercise the
  // second save after reopening and verify both roles against the download.
  const verifyCopies = async () => {
    await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
    const copies = await p.evaluate(async () => {
      const { recent, recover } = await import("./session.js");
      const [entry] = await recent();
      const { tabs } = await recover(entry.id);
      const hash = async (file) =>
        Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
      return Promise.all(
        [tabs[0].versions[0].current, tabs[1].source.incoming, tabs[0].versions[0].superseded].map(hash),
      );
    });
    expect(copies).toEqual([current, current, retired]);
  };
  await verifyCopies();
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready(p);
  await expect(p.locator("#tabList button")).toHaveCount(2);
  for (const i of [1, 0]) {
    await p.locator("#tabList button").nth(i).click();
    await ready(p);
    await verifyCopies();
  }
});

// The incoming title block still says A-101. The reviewed index takes precedence
// when reusing this recorded version, including when the PDF labels are disabled.
test("Control · reviewed labels survive Open copy, Revise this set and project recovery", async ({
  page: p,
}) => {
  await p.click("#control");
  await issue(p, "Addendum", "02", "West wing renumbered and scanned detail confirmed");
  await row(p, 2).locator("input").first().fill("A-105");
  await action(p, 2).selectOption("4");
  await row(p, 5).locator("input").first().fill("R-119");
  await row(p, 5).locator("input").last().fill("2");
  await action(p, 5).selectOption("add");
  await p.click("#dcSkip");
  await p.uncheck("#dcLabels");
  await preview(p);
  await expect(index(p, 5)).toContainText("A-105 · Rev 1");
  await expect(index(p, 13)).toContainText("R-119 · Rev 2");
  await record(p);

  const tabs = p.locator("#tabList button");
  async function checkCopy() {
    await ready(p);
    await p.click("#control");
    for (const [number, id, rev] of [
      [5, "A-105", "1"],
      [13, "R-119", "2"],
    ]) {
      const fields = row(p, number).locator("input");
      await expect(fields.first()).toHaveValue(id);
      await expect(fields.last()).toHaveValue(rev);
    }
    await p.click("#dcClose");
  }
  async function checkRevision() {
    await ready(p);
    await p.click("#control");
    const options = action(p, 1);
    await expect(row(p, 1).locator("input").first()).toHaveValue("A-101");
    await expect(row(p, 1).locator("input").last()).toHaveValue("2");
    await expect(options).toHaveValue("review");
    await expect(options.locator('option[value="4"]')).toContainText("A-105 r1");
    await expect(options.locator('option[value="12"]')).toContainText("R-119 r2");
    await p.click("#dcClose");
  }
  await p.getByRole("button", { name: "Open copy in new tab" }).click();
  await expect(tabs).toHaveCount(2);
  await checkCopy();
  await tabs.first().click();
  await ready(p);
  await p.click("#control");
  await p.click("#dcVersions");

  // Relabel only the generated Q-401 rev 2 text run. Identical length keeps
  // every PDF cross-reference offset intact. Leave the fixture on disk unchanged.
  const incoming = await readFile("tests/fixtures/base.pdf");
  const offset = incoming.indexOf("Q-401");
  expect(offset).toBeGreaterThan(0);
  incoming.write("A-101", offset);
  const [chooser] = await Promise.all([
    p.waitForEvent("filechooser"),
    entries(p).first().getByRole("button", { name: "Revise this set" }).click(),
  ]);
  await chooser.setFiles({ name: "wing-revision.pdf", mimeType: "application/pdf", buffer: incoming });
  await expect(tabs).toHaveCount(3);
  await checkRevision();
  await saveAndReopen(p);
  await expect(tabs).toHaveCount(3);
  await checkRevision();
  await p.click("#control");
  await issue(p, "CCD", "03", "Manually reconcile the previous sheet renumbering");
  await action(p, 1).selectOption("4");
  await p.click("#dcSkip");
  await preview(p);
  await p.selectOption("#dcView", "old");
  await expect(p.locator("#dcPage option")).toHaveCount(1);
  const archived = p.locator("#dcPage option:checked");
  await expect(archived).toHaveText(/^P\. 1 · A-105\b/);
  await expect(archived).toContainText("printed A-101");
  await p.click("#dcClose");
  await tabs.nth(1).click();
  await checkCopy();
});

// The flattened file must paint the same pixels as the editable annotation appearances.
const readMarks = String.raw`
import hashlib, io, json, sys
from pypdf import PdfReader
reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
page = reader.pages[int(sys.argv[1]) - 1]
def ink(image):
    return hashlib.sha256(image.get_data()).hexdigest()
stamps = [ref.get_object() for ref in page.get("/Annots", [])
          if ref.get_object().get("/Name") == "/PlanReview"]
resources = page["/Resources"].get("/XObject", {})
painted = [resources[args[0]] for args, op in page.get_contents().operations
           if op == b"Do" and resources[args[0]]["/Subtype"] == "/Image"]
print(json.dumps({
    "labels": sorted(str(stamp["/Contents"]) for stamp in stamps),
    "appearances": sorted(ink(stamp["/AP"]["/N"]["/Resources"]["/XObject"]["/Ink"]) for stamp in stamps),
    "images": sorted(ink(image) for image in painted),
}))
`;
async function marks(p, file, sheet) {
  const input = await download(p, p.locator("#dcFiles").getByRole("link", { name: file, exact: true }));
  return JSON.parse(
    execFileSync("python", ["-B", "-c", readMarks, String(sheet)], { input, encoding: "utf8" }),
  );
}
async function stamp(p, mode, x, text) {
  await p.click('button[data-mode="' + mode + '"]');
  await ready(p);
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.click('[data-tool="stamp"]');
  const area = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(area.x + x * area.width, area.y + 0.27 * area.height);
  await p.mouse.down();
  await p.mouse.move(area.x + (x + 0.16) * area.width, area.y + 0.35 * area.height, { steps: 4 });
  await p.mouse.up();
  await p.fill("#mText", text);
  await p.locator("#mText").blur();
  await p.click("#mDone");
  await ready(p);
}
test("Control · compare transferred field stamps on editable and flattened current and superseded sheets", async ({
  page: p,
}) => {
  await stamp(p, "original", 0.22, "VERIFY JAMB");
  await stamp(p, "incoming", 0.53, "CHECK DOOR");
  await p.click("#control");
  await issue(p, "Drawing set", "07", "Compare revision marks");
  await p.click("#dcSkip");
  await p.selectOption("#dcTransfer", "aligned");
  await p.click("#dcBuild");
  await expect(p.locator("#dcStatus")).toContainText("Align and verify");
  await p.selectOption("#dcTransfer", "paper");
  await preview(p);
  await expect(p.locator("#dcWarnings")).toContainText("Equal size does not guarantee alignment");
  await expect(index(p, 5)).toContainText("1 moved");
  await record(p);
  const current = await marks(p, "Current PDF", 5);
  const old = await marks(p, "Superseded PDF", 1);
  expect(current.labels).toEqual(["CHECK DOOR", "VERIFY JAMB"]);
  expect(old.labels).toEqual(["VERIFY JAMB"]);
  expect(current.appearances).toContain(old.appearances[0]);
  await p.click("#dcSetup");
  await issue(p, "Drawing set", "08", "Flatten checked revisions");
  await p.click("#dcSkip");
  await p.selectOption("#dcTransfer", "paper");
  await p.check("#dcFlatten");
  await preview(p);
  await record(p);
  for (const [label, sheet, editable] of [
    ["Current PDF", 5, current],
    ["Superseded PDF", 1, old],
  ]) {
    const flat = await marks(p, label, sheet);
    expect(flat.labels).toEqual([]);
    expect(flat.images).toEqual([...editable.images, ...editable.appearances].sort());
  }
  await p.click("#dcClose");
  for (const mode of ["original", "incoming"]) {
    await p.click('button[data-mode="' + mode + '"]');
    await ready(p);
    await expect(p.locator("#markup")).toContainText("(1)");
  }
});
