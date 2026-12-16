import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const ready = (p, selector = "#stage") =>
  expect(p.locator(selector)).toHaveAttribute("data-ready", "true");
const button = (p, name) => p.getByRole("button", { name, exact: typeof name === "string" });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const errors = new WeakMap();
test.beforeEach(async ({ page: p, baseURL }) => {
  const events = [];
  errors.set(p, events);
  p.on("pageerror", (e) => events.push(e.name));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && (r.method() !== "GET" || !r.url().startsWith(baseURL)))
      events.push("Unexpected request");
  });
  await p.goto("./");
  await ready(p);
});
test.afterEach(async ({ page: p }) => expect(errors.get(p)).toEqual([]));

async function download(p, control) {
  const [file] = await Promise.all([p.waitForEvent("download"), control.click()]);
  return readFile(await file.path());
}

function inspect(script, input) {
  return JSON.parse(
    execFileSync("python", ["-B", "-c", "import io, json, sys\n" + script], { input, encoding: "utf8" }),
  );
}

async function csv(p, control) {
  return inspect(
    'import csv\nprint(json.dumps(list(csv.DictReader(io.TextIOWrapper(sys.stdin.buffer,encoding="utf-8-sig",newline=""),strict=True))))',
    await download(p, control),
  );
}

async function reopen(p, name) {
  await p.click("#projects");
  await p.fill("#projectName", name);
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent > div").filter({ hasText: name }).locator("button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await ready(p);
}

async function drag(p, paper, x1, y1, x2, y2) {
  const b = await p.locator(paper).boundingBox();
  const move = (x, y) => p.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 4 });
  await move(x1, y1);
  await p.mouse.down();
  await move(x2, y2);
  await p.mouse.up();
}

async function markup(p) {
  await p.click("#markup");
  await ready(p, "#markHost");
  await p.click("#mIssues");
}

async function register(p) {
  await p.selectOption("#iFormat", "csv");
  const issues = await csv(p, p.locator("#iExport"));
  await p.click("#mDone");
  await ready(p);
  return issues;
}

// This is a real transfer from a shared room to an original sheet and then a
// replacement. Only the mark, not the room discussion or personal fields,
// belongs in either PDF. Read the text and editable payload independently.
const inspectPacket = String.raw`
from pypdf import PdfReader
doc=PdfReader(io.BytesIO(sys.stdin.buffer.read()),strict=True)
marks=[]
texts=[]
for number,page in enumerate(doc.pages,1):
    texts.append(page.extract_text())
    for ref in page.get("/Annots",[]):
        annotation=ref.get_object()
        if annotation.get("/Name")=="/PlanReview":
            data=json.loads(annotation["/PRData"].get_data())
            marks.append(dict(page=number,text=annotation["/Contents"],data=data,
                rect=list(map(float,annotation["/Rect"]))))
print(json.dumps(dict(texts=texts,marks=marks)))
`;

test("Integration · carry a shared opening check through verified slip-sheeting and a recovered issue packet", async ({
  page: p,
}) => {
  const published = "Verify clear opening at Storage 103";
  const discussion = "Ask site team to check hinge side.";
  const privateRfi = "RFI-047";
  const review = "Review partition pricing separately.";
  const room = p.locator("#teamRoom");

  await p.click("#align");
  await expect(p.locator(".pickSurface[data-ready=true]")).toHaveCount(2);
  await p.click("#autoAlign");
  await expect(p.locator("#alignPrompt")).toContainText("Verify all three");
  await expect(p.locator("#alignError")).toHaveText("0.000 pt");
  await p.click("#alignApply");
  await ready(p);
  await p.click("#compare");
  await expect(p.locator("#compareMessage")).toContainText("Point 3 error 0.000 pt");
  await expect(p.locator("#resultsHeading")).toHaveText(/\b[1-9]\d* added \/ [1-9]\d* removed pixels/);
  await p.click("#compareClose");
  await p.click("#review");
  await p.selectOption("#action", "Reviewed");
  await p.fill("#note", review);
  await button(p, "Save review").click();
  await ready(p);

  await p.click('button[data-mode="original"]');
  await ready(p);
  await p.keyboard.press("j");
  await p.fill("#teamName", "Avery");
  await p.fill("#teamNameNew", "Alder Court openings");
  await button(room, "Create room").click();
  await ready(p, ".teamSurface");
  await expect(p.locator(".teamPicker option:checked")).toContainText("A-101 · Rev 0");
  await button(room, "Rectangle").click();
  await drag(p, ".teamSurface [data-paper]", 0.445, 0.23, 0.545, 0.465);
  await p.fill("#teamText", published);
  await button(room, "Share markup").click();
  await expect(p.locator(".teamDetail")).toContainText(published);
  await p.fill("#teamReply", discussion);
  await button(room, "Send reply").click();
  await expect(p.locator(".teamReplies")).toContainText(discussion);
  p.once("dialog", (d) => d.accept());
  await button(room, "Copy to my markups").click();
  await expect(p.locator(".teamFeedback")).toContainText("Copied #1 to page 5");
  await button(room, "Access").click();
  p.once("dialog", (d) => d.accept());
  await button(room, "End room for everyone").click();
  await expect(room).toHaveCount(0);
  await ready(p);
  await markup(p);
  await p.click("#iTable .iEdit");
  await p.fill("#issueRfi", privateRfi);
  await p.click("#issueSave");
  await p.click("#mDone");
  await ready(p);

  await p.click('button[data-mode="incoming"]');
  await ready(p);
  await p.click("#control");
  await p.selectOption("#dcKind", "Addendum");
  await p.fill("#dcNumber", "01");
  await p.fill("#dcScope", "Opening revision and lighting");
  await p.fill("#dcDate", "2026-12-16");
  await p.locator("#dcRows tr").nth(2).locator("select").selectOption("add");
  await p.click("#dcSkip");
  await p.selectOption("#dcTransfer", "aligned");
  await p.click("#dcBuild");
  await expect(p.locator("#dcIndex button").nth(4)).toContainText("1 moved");
  await expect(p.locator("#dcWarnings")).toContainText("Point 3 error 0.000 pt");
  await p.click("#dcRecord");
  const link = (area, name) => area.getByRole("link", { name, exact: true });
  const first = hash(await download(p, link(p.locator("#dcFiles"), "Current PDF")));
  await p.click("#dcClose");
  await reopen(p, "Alder Court opening review");

  const decisions = await csv(p, p.locator("#export"));
  expect(decisions[1]).toMatchObject({
    sheet_id: "A-101",
    decision: "Reviewed",
    note: review,
    alignment_original_page: "5",
    check_error_pt: "0.000000",
  });
  await p.click('button[data-mode="original"]');
  await ready(p);
  await markup(p);
  const issues = await register(p);
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    Sheet: "A-101",
    Page: "5",
    Description: published,
    RFI: privateRfi,
    Discussion: "",
  });
  await p.click("#control");
  await p.click("#dcVersions");
  const record = p.locator("#dcEntries article");
  const index = await csv(p, link(record, "Index CSV"));
  expect(index).toHaveLength(13);
  expect(index[4]).toMatchObject({
    sheet_id: "A-101",
    revision: "1",
    source_page: "2",
    action: "Replace",
    transferred: "1",
  });
  expect(index[12]).toMatchObject({
    sheet_id: "E-201",
    revision: "0",
    source_page: "3",
    action: "Add",
    transferred: "0",
  });
  const bytes = await download(p, link(record, "Current PDF"));
  expect(hash(bytes)).toBe(first);
  const current = inspect(inspectPacket, bytes);
  const prior = inspect(inspectPacket, await download(p, link(record, "Superseded PDF")));
  expect(current.texts).toHaveLength(13);
  expect(current.texts[4]).toContain("A-101");
  expect(current.texts[12]).toContain("E-201");
  expect(prior.texts).toHaveLength(1);
  expect(prior.texts[0]).toContain("A-101");
  for (const [packet, page] of [
    [current, 5],
    [prior, 1],
  ]) {
    expect(packet.marks).toHaveLength(1);
    expect(packet.marks[0]).toMatchObject({
      page,
      text: published,
      data: { mark: { text: published, kind: "rectangle" } },
    });
  }
  for (const [i, value] of current.marks[0].rect.entries())
    expect(value).toBeCloseTo(prior.marks[0].rect[i], 3);
  for (const omitted of [review, discussion, privateRfi])
    expect(JSON.stringify({ current, prior, index })).not.toContain(omitted);

  // Compare the recovered PDFs with the source files in the checkout.
  const stored = await p.evaluate(async () => {
    const { recent, recover } = await import("./session.js");
    const { source } = (await recover((await recent())[0].id)).tabs[0];
    return Promise.all(
      [source.original, source.incoming].map(async (f) =>
        Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))),
      ),
    );
  });
  for (const [i, name] of ["original.pdf", "addendum.pdf"].entries()) {
    expect(Buffer.from(stored[i]).toString("hex")).toBe(hash(await readFile("samples/" + name)));
  }
});

test("Integration · recover MEP counts, pricing and private issues independently of the coordination draft", async ({
  page: p,
}) => {
  const sheet = JSON.parse(await readFile("tests/fixtures/symbols.json", "utf8")).files[0].pages[0];
  const sample = sheet.targets.find((t) => t.kind === "valve");
  const draft = "Confirm access panel width before releasing the ceiling package.";
  const group = "Isolation valve V-2";
  const rfi = "RFI-068";
  const tabs = p.locator("#tabList button");
  const insights = p.locator("#insightDialog");

  await p.click("#open");
  await p.setInputFiles("#newFile", [
    "samples/symbols-a.pdf",
    "samples/coordination.pdf",
    "samples/requirements.pdf",
  ]);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
  await expect(tabs).toHaveText(["symbols-a.pdf", "coordination.pdf", "requirements.pdf"]);

  // The coordination draft belongs to a separate file. The ordered input
  // identity must survive later personal changes to the fixture count.
  await p.keyboard.press("n");
  await expect(p.locator(".diBoard canvas")).toBeVisible();
  await insights.getByLabel("Finding category").selectOption("discrepancy");
  await expect(p.locator(".diSources span")).toHaveText(["AP-17 WIDTH = 24 in", "AP-17 WIDTH = 30 in"]);
  await p.selectOption("#diDecision", "Follow up");
  await p.fill("#diQuestion", draft);
  const saved = await download(p, button(insights, /^Save review/));
  expect(saved.toString()).toContain(draft);
  await button(insights, "File received").click();
  await button(insights, "Done").click();
  await expect(insights).toHaveCount(0);

  await tabs.first().click();
  await ready(p);
  await p.keyboard.press("v");
  await ready(p, "#symCanvas");
  await expect(p.locator("#symSheet option:checked")).toContainText("MEP-301");
  await drag(
    p,
    "#symCanvas [data-paper]",
    sample.x / sheet.width,
    sample.y / sheet.height,
    (sample.x + sample.width) / sheet.width,
    (sample.y + sample.height) / sheet.height,
  );
  await p.selectOption("#symScope", "page");
  await p.click("#symRun");
  await expect(p.locator("#symList button")).toHaveCount(3);
  p.once("dialog", (d) => d.accept());
  await p.click("#symAll");
  await p.fill("#symName", group);
  await p.selectOption("#symDestination", "both");
  p.once("dialog", (d) => d.accept());
  await p.click("#symConvert");
  await expect(p.locator("#symTotals")).toContainText("3 counted");
  const hits = await csv(p, p.locator("#symExport"));
  expect(hits).toHaveLength(3);
  for (const row of hits)
    expect(row).toMatchObject({
      sheet_id: "MEP-301",
      decision: "counted",
      group,
      output: "Markup + Measure",
    });
  await p.click("#symClose");
  await ready(p);

  await markup(p);
  await p.locator("#iTable .iEdit").first().click();
  await p.fill("#issueRfi", rfi);
  await p.click("#issueSave");
  const source = await register(p);
  expect(source).toHaveLength(3);
  for (const row of source) expect(row).toMatchObject({ Sheet: "MEP-301", Description: group });
  expect(source.filter((row) => row.RFI === rfi)).toHaveLength(1);
  await p.click("#takeoff");
  await ready(p, "#takeCanvas");
  const rows = p.locator("#tList button");
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    await row.click();
    await p.click("#tEdit");
    await p.fill("#cPrice", "145.25");
    await p.click("#cApply");
    await expect(p.locator("#costDialog")).toBeHidden();
  }
  await expect(p.locator("#tCost")).toHaveText("$435.75");
  await p.click("#tDone");
  await ready(p);
  await reopen(p, "MEP procurement");

  await p.click("#takeoff");
  await ready(p, "#takeCanvas");
  await expect(p.locator("#tCost")).toHaveText("$435.75");
  const takeoff = await csv(p, p.locator("#tCSV"));
  expect(takeoff).toHaveLength(3);
  expect(new Set(takeoff.map((row) => row.item_id)).size).toBe(3);
  for (const row of takeoff)
    expect(row).toMatchObject({
      sheet: "MEP-301",
      name: group,
      kind: "count",
      quantity: "1",
      extended_cost: "145.25",
    });
  expect(JSON.stringify(takeoff)).not.toContain(rfi);
  await p.click("#tDone");
  await ready(p);
  await markup(p);
  const reopened = await register(p);
  expect(reopened).toEqual(source);
  expect(JSON.stringify(reopened)).not.toContain("145.25");
  expect(JSON.stringify({ hits, takeoff, reopened })).not.toContain(draft);

  await p.keyboard.press("n");
  await expect(p.locator(".diBoard canvas")).toBeVisible();
  await insights.getByLabel("Finding category").selectOption("discrepancy");
  await expect(p.locator("#diDecision")).toHaveValue("Unreviewed");
  await expect(p.locator("#diQuestion")).not.toHaveValue(draft);
  const [picker] = await Promise.all([
    p.waitForEvent("filechooser"),
    button(insights, "Open review").click(),
  ]);
  await picker.setFiles({ name: "private-review.json", mimeType: "application/json", buffer: saved });
  await expect(p.locator(".diState [role=status]")).toContainText("Review restored");
  await insights.getByLabel("Finding category").selectOption("discrepancy");
  await expect(p.locator("#diDecision")).toHaveValue("Follow up");
  await expect(p.locator("#diQuestion")).toHaveValue(draft);
  const evidence = await csv(p, button(insights, "Export CSV"));
  expect(evidence.map((row) => [row.sheet, row.draft_question])).toEqual([
    ["A-601", draft],
    ["M-401", draft],
  ]);
  for (const omitted of [rfi, group, "145.25"]) expect(JSON.stringify(evidence)).not.toContain(omitted);
  await p.locator(".diSources button").last().click();
  await button(insights, "Open source").click();
  await ready(p);
  await expect(p.locator("#sheets .row[aria-current=true]")).toContainText("M-401");
  await p.click("#takeoff");
  await ready(p, "#takeCanvas");
  await expect(rows).toHaveCount(0);
  await expect(p.locator("#tCSV")).toBeDisabled();
});
