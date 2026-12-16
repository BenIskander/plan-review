import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const ready = (p, selector = "#stage") =>
  expect(p.locator(selector)).toHaveAttribute("data-ready", "true");
const action = (p, name) => p.getByRole("button", { name, exact: true });
const inRoom = (p, name) => action(p.locator("#teamRoom"), name);
const privateMarks = (p) => p.locator("#markHost [data-paper] [data-id]");
const project = (p, name) => p.locator("#recent > div").filter({ hasText: name });

async function start(p) {
  await p.goto("./");
  await ready(p);
}

async function save(p, name) {
  await p.fill("#projectName", name);
  await p.click("#saveProject");
  await expect(project(p, name)).toBeVisible();
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
}

async function move(p, name, job) {
  await action(project(p, name), "Move").click();
  await p.fill(".moveJob input", job);
  await action(p, "Apply").click();
  await expect(p.locator(".moveJob")).toHaveCount(0);
}

async function original(p) {
  await p.click('button[data-mode="original"]');
  await ready(p);
}

async function markup(p) {
  await p.click("#markup");
  await ready(p, "#markHost");
}

async function create(p) {
  await p.click("#projects");
  await p.click("#teamOpen");
  await p.fill("#teamName", "Avery");
  await p.fill("#teamNameNew", "Alder Court bid set · field coordination");
  await inRoom(p, "Create room").click();
  await ready(p, ".teamSurface");
  await expect(p.locator(".teamPicker")).toHaveValue("5");
  await expect(p.locator(".teamPicker option:checked")).toContainText("A-101 · Rev 0");
  await expect(p.locator(".teamLabel")).toContainText("Original");
}

async function draw(p, host, left, top, right, bottom) {
  const box = await p.locator(host + " [data-paper]").boundingBox();
  const x = (t) => Math.round(box.x + t * box.width);
  const y = (t) => Math.round(box.y + t * box.height);
  await p.mouse.move(x(left), y(top));
  await p.mouse.down();
  await p.mouse.move(x(right), y(bottom), { steps: 5 });
  await p.mouse.up();
  // Compare against actual pointer pixels and the PDF paper dimensions,
  // independently of the room's normalized coordinates or stored points.
  return [
    (x(left) - box.x) / box.width,
    (y(top) - box.y) / box.height,
    (x(right) - box.x) / box.width,
    (y(bottom) - box.y) / box.height,
  ];
}

async function copy(p, text, expected) {
  await inRoom(p, "Rectangle").click();
  const box = await draw(p, ".teamSurface", 0.445, 0.23, 0.545, 0.465);
  await p.fill("#teamText", text);
  await inRoom(p, "Share markup").click();
  await expect(p.locator(".teamDetail")).toContainText(text);
  p.once("dialog", (d) => d.accept());
  await inRoom(p, "Copy to my markups").click();
  await expect(p.locator(".teamFeedback")).toContainText(expected);
  return box;
}

async function finish(p) {
  await inRoom(p, "Access").click();
  p.once("dialog", (d) => d.accept());
  await inRoom(p, "End room for everyone").click();
  await expect(p.locator("#teamRoom")).toHaveCount(0);
  await ready(p);
}

async function register(p) {
  await p.click("#mIssues");
  await p.selectOption("#iFormat", "csv");
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#iExport")]);
  const bytes = await readFile(await file.path());
  await p.click("#mDone");
  await ready(p);
  return JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        `
import csv,io,json,sys
rows=csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig")))
print(json.dumps(sorted([int(x["ID"]),x["Sheet"],x["Description"]] for x in rows)))
`,
      ],
      { input: bytes, encoding: "utf8" },
    ),
  );
}

test("Projects · job filters, competing moves, stale removal and recovery across windows", async ({
  page: p,
  context,
}) => {
  await start(p);
  const arch = "Bid set 01",
    elec = "Lighting package",
    site = "Alder Court";
  await p.click("#projects");
  await save(p, arch);
  await save(p, elec);
  await move(p, arch, site);
  await expect(project(p, arch)).toContainText(site);
  await p.selectOption("#jobFilter", { label: site });
  await expect(project(p, elec)).toBeHidden();
  await p.fill("#jobFind", "light");
  await expect(p.locator("#recent")).toContainText("No matches");
  await p.fill("#jobFind", "ALDER");
  await expect(project(p, arch)).toBeVisible();
  await p.fill("#jobFind", "");
  await p.selectOption("#jobFilter", { label: "Unassigned" });
  await expect(project(p, elec)).toBeVisible();
  await expect(project(p, arch)).toBeHidden();
  await p.selectOption("#jobFilter", { label: "All jobs" });
  const q = await context.newPage();
  await start(q);
  await q.click("#projects");
  await expect(project(q, arch)).toContainText(site);
  await move(p, arch, "Alder Court East");
  await expect(project(p, arch)).toContainText("Court East");
  await move(q, arch, "Replaced");
  await expect(q.locator("#storageStatus")).toContainText("saved copy changed");
  await expect(project(q, arch)).toContainText("Court East");
  await move(p, arch, "West");
  await expect(project(p, arch)).toContainText("West");
  q.once("dialog", (d) => d.accept());
  await action(project(q, arch), "Forget").click();
  await expect(q.locator("#storageStatus")).toContainText("before removing it");
  await expect(project(q, arch)).toContainText("West");

  // The active session still has its pre-move project state. Autosave
  // must carry the other window's index change forward intact.
  await move(q, elec, site);
  await expect(project(q, elec)).toContainText(site);
  await p.keyboard.press("Escape");
  await p.click("#next");
  await ready(p);
  await p.click("#projects");
  await expect(project(p, elec)).toContainText(site);
  await p.selectOption("#jobFilter", { label: site });
  await project(p, elec).locator("button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready(p);
  await markup(p);
  await expect(p.locator("#markSheet")).toHaveValue("3");
  await p.click("#mDone");
  await p.click("#projects");
  await move(p, elec, "");
  await expect(project(p, elec)).toContainText("Unassigned");
  await q.close();
});

test("Review room · copied markups respect hidden and locked layers regardless of capitalization", async ({
  page: p,
}) => {
  await start(p);
  await original(p);
  await markup(p);
  p.once("dialog", (d) => d.accept("REVIEW Room"));
  await p.click("#mAddLayer");
  await p.click("#mFreeze");
  await p.click("#mDone");
  await create(p);
  await copy(p, "Check partition clearance", "Show and unlock");
  await finish(p);
  await markup(p);
  await expect(privateMarks(p)).toHaveCount(0);
  await expect(p.locator("#mLayer option")).toHaveCount(2);
  await p.selectOption("#mLayer", { label: "REVIEW Room · locked" });
  await p.click("#mFreeze");
  await p.click("#mShow");
  await p.click("#mDone");
  await create(p);
  await copy(p, "Verify framing scope", "Show and unlock");
  await finish(p);
  await markup(p);
  await expect(p.locator("#mLayer option")).toHaveCount(2);
  await p.selectOption("#mLayer", { label: "REVIEW Room · hidden" });
  await p.click("#mShow");
  await expect(privateMarks(p)).toHaveCount(0);
});

test("Review room · original handoffs preserve independent undo, issue numbers and PDF position", async ({
  page: p,
}) => {
  await start(p);
  await original(p);
  await markup(p);
  await expect(p.locator("#markSheet")).toHaveValue("5");
  await p.click('[data-tool="rectangle"]');
  await draw(p, "#markHost", 0.13, 0.2, 0.23, 0.31);
  const firstId = await privateMarks(p).getAttribute("data-id");
  const wall = "Confirm Commons 102 opening";
  const site = "Verify invert at manhole";
  const issued = [
    [1, "A-101", ""],
    [2, "A-101", wall],
    [3, "C-201", site],
  ];
  expect(await register(p)).toEqual(issued.slice(0, 1));

  await create(p);
  await expect(p.locator(".teamSurface [data-paper] [data-id]")).toHaveCount(0);
  const [left, top, right, bottom] = await copy(p, wall, "Copied #1 to page 5");
  await finish(p);
  await markup(p);
  const marks = privateMarks(p);
  await expect(marks).toHaveCount(2);
  expect(await register(p)).toEqual(issued.slice(0, 2));

  // Issue before undo or edits can trigger a register refresh. A new
  // private copy on an earlier sheet cannot take an exported number.
  await create(p);
  await p.selectOption(".teamPicker", "3");
  await ready(p, ".teamSurface");
  await copy(p, site, "Copied #1 to page 3");
  await finish(p);
  await markup(p);
  expect(await register(p)).toEqual(issued);
  await markup(p);
  await p.click("#mUndo");
  await expect(marks).toHaveCount(1);
  await expect(marks).toHaveAttribute("data-id", firstId);
  await p.click("#mRedo");
  await expect(marks).toHaveCount(2);
  await p.click("#mDone");
  const projectName = "Alder Court · original coordination";
  await p.click("#projects");
  await save(p, projectName);
  await p.keyboard.press("Escape");
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await project(p, projectName).locator("button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready(p);
  await p.click('button[data-mode="incoming"]');
  await ready(p);
  await markup(p);
  await expect(p.locator("#markSheet")).toHaveValue("2");
  await expect(marks).toHaveCount(0);
  await p.click("#mDone");
  await original(p);
  await markup(p);
  await expect(marks).toHaveCount(2);
  expect(await register(p)).toEqual(issued);
  await markup(p);
  await p.selectOption("#mFormat", "editable");
  await p.click("#mExport");
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#mLink")]);
  const rect = JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        `
import json,sys
from pypdf import PdfReader
doc=PdfReader(sys.argv[1])
assert len(doc.pages)==12
sheet=doc.pages[4]
assert float(sheet.mediabox.width)==3024 and float(sheet.mediabox.height)==2160
def stamps(page):
    return [ref.get_object() for ref in page.get("/Annots",[]) if ref.get_object().get("/Name")=="/PlanReview"]
notes=stamps(sheet)
assert len(notes)==2 and len(stamps(doc.pages[2]))==1
assert stamps(doc.pages[2])[0]["/Contents"]==sys.argv[3]
wall,=[note for note in notes if note["/Contents"]==sys.argv[2]]
assert wall["/AP"]["/N"]["/Resources"]["/XObject"]["/Ink"]["/Subtype"]=="/Image"
print(json.dumps(list(map(float,wall["/Rect"]))))
`,
        await file.path(),
        wall,
        site,
      ],
      { encoding: "utf8" },
    ),
  );
  // A-101 is 42 × 30 inches. PDF y increases from the bottom of the paper.
  const [x0, y0, x1, y1] = rect;
  expect(Math.abs((x0 + x1) / 2 - (3024 * (left + right)) / 2)).toBeLessThan(0.1);
  expect(Math.abs((y0 + y1) / 2 - 2160 * (1 - (top + bottom) / 2))).toBeLessThan(0.1);
  // For a 42-inch sheet, the shared rectangle uses a 6.048 pt stroke.
  // Its exported appearance includes an extra 1 pt on each side.
  const padding = 3024 / 500 + 2;
  expect(Math.abs(x1 - x0 - 3024 * (right - left) - padding)).toBeLessThan(0.1);
  expect(Math.abs(y1 - y0 - 2160 * (bottom - top) - padding)).toBeLessThan(0.1);
});
