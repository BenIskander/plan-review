import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const fixture = JSON.parse(await readFile("tests/fixtures/symbols.json", "utf8"));
const first = fixture.files[0].pages[0];
const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const markers = "#symCanvas [data-marker]";
const circles = "#markHost svg[data-paper] [data-id] ellipse";
const takes = "#tList button";
const tabs = "#tabList button";

async function load(p, both = false) {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  await p.setInputFiles(
    "#newFile",
    fixture.files.slice(0, both ? 2 : 1).map((f) => `tests/fixtures/${f.name}`),
  );
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
}
async function respond(p, selector, accept = true, answer) {
  let message;
  p.once("dialog", async (d) => {
    message = d.message();
    if (accept) await d.accept(answer);
    else await d.dismiss();
  });
  await p.click(selector);
  expect(message).toBeTruthy();
  return message;
}
async function search(p, kind, scope = "page", threshold = 87) {
  if (kind === "valve") {
    await p.click("#find");
    await p.click("#symbols");
  } else await p.keyboard.press("v");
  await expect(p.locator("#symCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#symSheet option:checked")).toContainText(first.sheet);
  const t = first.targets.find((r) => r.kind === kind);
  const paper = await p.locator("#symCanvas [data-paper]").boundingBox();
  const pick = (x, y) =>
    p.mouse.move(paper.x + (paper.width * x) / first.width, paper.y + (paper.height * y) / first.height);
  await pick(t.x, t.y);
  await p.mouse.down();
  await pick(t.x + t.width, t.y + t.height);
  await p.mouse.up();
  await expect(p.locator("#symThumb canvas")).toBeVisible();
  await p.selectOption("#symScope", scope);
  await p.locator("#symSimilarity").fill(String(threshold));
  await p.click("#symRun");
  await expect(p.locator("#symResults")).toBeVisible();
}
async function csv(p) {
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#symExport")]);
  const raw = await readFile(await file.path());
  const parsed = execFileSync(
    "python",
    [
      "-B",
      "-c",
      "import csv,io,sys,json; print(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8-sig'))))))",
    ],
    { input: raw, encoding: "utf8" },
  );
  return JSON.parse(parsed);
}
async function markups(p, count) {
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator(circles)).toHaveCount(count);
}
async function measure(p, count) {
  await p.click("#takeoff");
  await expect(p.locator("#takeCanvas")).toHaveAttribute("data-ready", "true");
  await expect(p.locator(takes)).toHaveCount(count);
}
async function saveReopen(p) {
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court · services");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready(p);
}

test("Visual search · review a lookalike, export decisions, undo both counts and recover without duplicates", async ({
  page: p,
}) => {
  const name = '+Valve, "isolation"';
  const correct = first.targets.filter((r) => r.kind === "valve");
  const other = first.distractors.find((r) => r.kind === "valve");
  await load(p);
  await search(p, "valve", "page", 70);
  await expect(p.locator(markers)).toHaveCount(correct.length + 1);
  await expect(p.locator("#symConvert")).toBeDisabled();
  // The fourth bay has a different isolation symbol. Reject it by location, not by score or order.
  const paper = await p.locator("#symCanvas [data-paper]").boundingBox();
  await p.mouse.click(
    paper.x + (paper.width * (other.x + other.width / 2)) / first.width,
    paper.y + (paper.height * (other.y + other.height / 2)) / first.height,
  );
  await p.click("#symNo");
  await expect(p.locator(`${markers}[data-state="rejected"]`)).toHaveCount(1);
  await p.selectOption("#symFilter", "pending");
  await expect(p.locator("#symList button")).toHaveCount(correct.length);
  for (let i = 0; i < correct.length; i++) await p.click("#symYes");
  await expect(p.locator("#symTotals")).toHaveText("3 accepted · 1 rejected · 0 counted");
  await p.fill("#symName", name);
  await p.selectOption("#symDestination", "both");
  const confirmed = "on 1 sheet. 0 same-name nearby items skipped.";
  expect(await respond(p, "#symConvert", false)).toContain(confirmed);
  await expect(p.locator("#symTotals")).toHaveText("3 accepted · 1 rejected · 0 counted");
  await respond(p, "#symConvert");
  await expect(p.locator("#symStatus")).toContainText(confirmed);
  await expect(p.locator("#symTotals")).toHaveText("0 accepted · 1 rejected · 3 counted");
  await expect(p.locator(`${markers}[data-state="counted"]`)).toHaveCount(3);
  await expect(p.locator("#symConvert")).toBeDisabled();
  await p.selectOption("#symFilter", "rejected");
  await expect(p.locator("#symList button")).toHaveCount(1);
  const report = await csv(p);
  expect(report).toHaveLength(4);
  for (const item of [...correct, other]) {
    const row = report.filter(
      (r) =>
        Math.hypot(
          Number(r.center_x_pt) - item.x - item.width / 2,
          Number(r.center_y_pt) - item.y - item.height / 2,
        ) < 2,
    );
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({
      document: "symbols-a.pdf",
      sheet_id: "MEP-301",
      page: "1",
      angle_deg: "0",
      scale: "1",
      template_page: "1",
      decision: item === other ? "rejected" : "counted",
      group: item === other ? "" : `'${name}`,
      output: item === other ? "" : "Markup + Measure",
    });
    expect(Number(row[0].score_percent)).toBeGreaterThanOrEqual(70);
  }
  await p.click("#symClose");
  await ready(p);
  await markups(p, 3);
  const centers = await p
    .locator(circles)
    .evaluateAll((els) => els.map((e) => [Number(e.getAttribute("cx")), Number(e.getAttribute("cy"))]));
  for (const t of correct)
    expect(
      centers.filter(([x, y]) => Math.hypot(x - t.x - t.width / 2, y - t.y - t.height / 2) < 2),
    ).toHaveLength(1);
  await p.click("#mUndo");
  await expect(p.locator(circles)).toHaveCount(0);
  await p.click("#mRedo");
  await expect(p.locator(circles)).toHaveCount(3);
  await p.click("#mIssues");
  await expect(p.locator("#iTable tbody tr").filter({ hasText: name })).toHaveCount(3);
  await p.click("#mIssues");
  await p.click("#mDone");
  await ready(p);
  await measure(p, 3);
  await expect(p.locator("#tGroups")).toContainText(`${name} · 3 ea`);
  await p.click("#tUndo");
  await expect(p.locator(takes)).toHaveCount(0);
  await p.click("#tRedo");
  await expect(p.locator(takes)).toHaveCount(3);
  await p.click("#tDone");
  await ready(p);
  await saveReopen(p);
  await search(p, "valve");
  await expect(p.locator(markers)).toHaveCount(3);
  await respond(p, "#symAll");
  await p.fill("#symName", name.toUpperCase());
  await p.selectOption("#symDestination", "both");
  await p.click("#symConvert");
  await expect(p.locator("#symStatus")).toContainText("6 same-name nearby");
  expect((await csv(p)).map((r) => r.output)).toEqual(Array(3).fill("Already present"));
  await p.click("#symClose");
  await ready(p);
  await markups(p, 3);
  await p.click("#mDone");
  await ready(p);
  await measure(p, 3);
  await expect(p.locator("#tGroups")).toContainText(`${name} · 3 ea`);
});

test("Visual search · inspect hits across PDFs, convert only accepted doors and open the matching sheet", async ({
  page: p,
}) => {
  await load(p, true);
  await search(p, "door", "all");
  const rows = p.locator("#symList button");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "MEP-301" })).toHaveCount(3);
  const second = rows.filter({ hasText: "MEP-303" });
  await second.click();
  await expect(p.locator("#symSheet option:checked")).toContainText("symbols-b.pdf");
  await expect(p.locator(markers)).toHaveCount(1);
  await p.click("#symYes");
  await expect(p.locator("#symSheet option:checked")).toContainText("MEP-301");
  await p.click("#symYes");
  await expect(p.locator("#symTotals")).toContainText("2 accepted");
  await p.fill("#symName", "Lab door");
  await p.selectOption("#symDestination", "estimate");
  await respond(p, "#symConvert");
  const report = await csv(p);
  expect(report.filter((r) => r.decision === "pending")).toHaveLength(2);
  expect(report.filter((r) => r.decision === "counted").map((r) => [r.document, r.output])).toEqual([
    ["symbols-a.pdf", "Measure"],
    ["symbols-b.pdf", "Measure"],
  ]);
  await second.click();
  await p.click("#symGo");
  await ready(p);
  await expect(p.locator(tabs).last()).toHaveAttribute("aria-pressed", "true");
  await measure(p, 1);
  await expect(p.locator("#tGroups")).toContainText("Lab door · 1 ea");
  await p.click("#tDone");
  await ready(p);
  await markups(p, 0);
  await p.click("#mDone");
  await ready(p);
  await p.locator(tabs).first().click();
  await ready(p);
  await measure(p, 1);
  await expect(p.locator("#tGroups")).toContainText("Lab door · 1 ea");
});

test("Visual search · a locked destination on a later PDF blocks the entire multi-document batch", async ({
  page: p,
}) => {
  await load(p, true);
  await p.locator(tabs).last().click();
  await ready(p);
  await markups(p, 0);
  await respond(p, "#mAddLayer", true, "Count · Lab door");
  await p.click("#mFreeze");
  await expect(p.locator("#mLayer option:checked")).toContainText("locked");
  await p.click("#mDone");
  await ready(p);
  await p.locator(tabs).first().click();
  await ready(p);
  await search(p, "door", "all");
  await expect(p.locator("#symList button")).toHaveCount(4);
  await respond(p, "#symAll");
  await p.fill("#symName", "Lab door");
  await p.selectOption("#symDestination", "both");
  await p.click("#symConvert");
  await expect(p.locator("#symStatus")).toContainText("unlock");
  await expect(p.locator("#symTotals")).toContainText("4 accepted");
  await respond(p, "#symClose");
  await ready(p);
  for (const tab of await p.locator(tabs).all()) {
    await tab.click();
    await ready(p);
    await markups(p, 0);
    await p.click("#mDone");
    await ready(p);
    await measure(p, 0);
    await p.click("#tDone");
    await ready(p);
  }
});
