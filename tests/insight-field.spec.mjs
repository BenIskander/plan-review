import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const panel = (p) => p.locator("#insightDialog");
const action = (p, name) => panel(p).getByRole("button", { name, exact: typeof name === "string" });
const category = (p, name) => panel(p).getByLabel("Finding category").selectOption(name);
const decision = (p, value) => p.selectOption("#diDecision", value);
const preview = (p) => p.locator(".diBoard canvas");
const source = (p) => p.locator(".diSources button");
const notice = (p) => p.locator(".diState [role=status]");
const selected = (p) => p.locator(".diRow[aria-pressed=true]");
const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const questionnaire =
  'Please confirm AP-17, including "clear width".\nWhich revision governs fabrication?';
const operator = "A. Door operator DO-3 is owner-furnished and contractor-installed.";
const conflict = [
  ["1", "A-601", "2", "34", "AP-17 WIDTH = 24 in"],
  ["2", "M-401", "1", "28", "AP-17 WIDTH = 30 in"],
];

async function open(p, files) {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  if (files) await p.setInputFiles("#newFile", files);
  else {
    await p.click("#practiceFiles");
    await expect(p.locator("#importMessage")).toContainText("Alder Court");
  }
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
  await expect(p.locator("#tabList button")).toHaveText(["coordination.pdf", "requirements.pdf"]);
  await p.click("#find");
  await p.click("#insights");
  await expect(preview(p)).toBeVisible();
}

async function download(p, name) {
  const [file] = await Promise.all([p.waitForEvent("download"), action(p, name).click()]);
  return readFile(await file.path());
}

async function loadReview(p, bytes) {
  const [picker] = await Promise.all([p.waitForEvent("filechooser"), action(p, "Open review").click()]);
  await picker.setFiles({ name: "review.json", mimeType: "application/json", buffer: bytes });
}

// Parse the file with an independent CSV reader. Every exported source must
// be present on that exact page of the corresponding original PDF.
async function exportRows(p) {
  const input = await download(p, "Export CSV");
  return JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        `
from pathlib import Path
import csv, io, json, sys
from pypdf import PdfReader
docs = {}
rows = list(csv.DictReader(io.TextIOWrapper(sys.stdin.buffer,encoding="utf-8-sig",newline="")))
for row in rows:
    assert row["file"] in ("coordination.pdf", "requirements.pdf")
    assert row["text_origin"]=="PDF" and int(row["line"])>0
    assert row["file"]==("coordination.pdf" if row["document_index"]=="1" else "requirements.pdf")
    if row["file"] not in docs:
        docs[row["file"]]=[p.extract_text() for p in PdfReader(Path("samples",row["file"])).pages]
    assert 0 < int(row["page"]) <= len(docs[row["file"]])
    assert row["source_text"] in docs[row["file"]][int(row["page"])-1],row
print(json.dumps(rows))
`,
      ],
      { input, encoding: "utf8" },
    ),
  );
}

test("Insights · AP-17 evidence, no AP-18 conflict, editable RFI and precise drawing navigation", async ({
  page: p,
}) => {
  await open(p);
  await category(p, "discrepancy");
  await expect(p.locator(".diRow")).toHaveCount(1);
  await expect(selected(p)).toContainText("AP-17");
  await expect(panel(p)).not.toContainText("AP-18");
  await expect(p.locator(".diBadge")).toContainText("Suggestion");
  await expect(p.locator("#diDecision")).toHaveValue("Unreviewed");
  await expect(source(p)).toHaveCount(2);
  for (const [index, [page, sheet, revision, line, quote]] of conflict.entries()) {
    const citation = "p. " + page + " · " + sheet + " · Rev " + revision + " · PDF line " + line;
    await expect(source(p).nth(index)).toContainText(citation);
    await expect(source(p).nth(index).locator("span")).toHaveText(quote);
    await source(p).nth(index).click();
    await expect(preview(p)).toHaveAccessibleName(new RegExp(sheet));
    await expect(p.locator(".diCaption")).toContainText(citation);
  }
  await panel(p).getByLabel("Source zoom").selectOption("2");
  await expect(preview(p)).toHaveAccessibleName(/M-401/);
  const draft = p.locator("#diQuestion");
  await expect(draft).toHaveValue(/AP-17.*24 in.*30 in/i);
  await draft.fill("   ");
  await expect(action(p, "Download RFI draft")).toBeDisabled();
  await action(p, "Reset question").click();
  await expect(draft).toHaveValue(/AP-17/);
  await draft.fill(questionnaire);
  await download(p, /^Save review/);
  await expect(action(p, "File received")).toBeVisible();
  await decision(p, "Follow up");
  await expect(action(p, "File received")).toBeHidden();
  const text = (await download(p, "Download RFI draft")).toString("utf8").replaceAll("\r\n", "\n");
  expect(text).toContain("DRAFT FOR REVIEW");
  expect(text).toContain("Review status · Follow up");
  expect(text).toContain(questionnaire);
  for (const [page, sheet, revision, line, quote] of conflict) {
    expect(text).toContain(
      "coordination.pdf · Incoming · p. " +
        page +
        " · " +
        sheet +
        " · Rev " +
        revision +
        " · PDF line " +
        line +
        "\n> " +
        quote,
    );
  }
  expect(text).not.toContain("AP-18");
  p.once("dialog", (d) => d.dismiss());
  await action(p, "Open source").click();
  await expect(draft).toHaveValue(questionnaire);
  p.once("dialog", (d) => d.accept());
  await action(p, "Open source").click();
  await expect(panel(p)).toHaveCount(0);
  await ready(p);
  await expect(p.locator("#tabList button[aria-pressed=true]")).toHaveText("coordination.pdf");
  await expect(p.locator("#sheets .row[aria-current=true]")).toContainText("M-401");
});

test("Insights · spreadsheet register keeps both sources and isolates the requested decision and trade", async ({
  page: p,
}) => {
  await open(p);
  const all = await exportRows(p);
  const tagged = all.filter((r) => r.category === "Discrepancies");
  expect(tagged).toHaveLength(2);
  expect(tagged.map((r) => [r.page, r.sheet, r.revision, r.line, r.source_text])).toEqual(conflict);
  expect(tagged[0].review_id).toBeTruthy();
  expect(tagged[1].review_id).toEqual(tagged[0].review_id);
  expect(tagged[0].question_source).toBe("Local suggestion");
  expect(all.some((r) => r.sheet === "M-401" && r.detail === "3" && r.line === "21")).toBe(true);
  expect(all.some((r) => r.section === "23 34 23" && r.source_text.includes("12 weeks"))).toBe(true);
  // A pinned excerpt goes to the front. Existing review IDs must remain
  // usable when joining a filtered trade register to the complete export.
  await p.fill("#diQuery", "Who installs DO-3?");
  await p.press("#diQuery", "Enter");
  await action(p, "Save excerpt to queue").click();
  await expect(p.locator(".diBadge")).toHaveText("Saved excerpt");
  const pinned = await exportRows(p);
  expect(pinned.filter((r) => r.category !== "Search")).toEqual(all);
  expect(all.map((r) => r.review_id)).not.toContain(pinned[0].review_id);
  await category(p, "discrepancy");
  await decision(p, "Follow up");
  await p.fill("#diQuestion", questionnaire);
  await category(p, "");
  await panel(p).getByLabel("Review status").selectOption("Follow up");
  await expect(p.locator(".diRow")).toHaveCount(1);
  const follow = await exportRows(p);
  expect(follow.map((r) => r.source_text)).toEqual(conflict.map((r) => r[4]));
  for (const row of follow) {
    expect(row.review_id).toBe(tagged[0].review_id);
    expect(row.human_status).toBe("Follow up");
    expect(row.question_source).toBe("Reviewer draft");
    expect(row.draft_question.replaceAll("\r\n", "\n")).toBe(questionnaire);
  }
  await panel(p).getByLabel("Review status").selectOption("");
  await category(p, "submittal");
  await p.fill("#diQuestion", '=Check "hardware", do not issue');
  const hardware = await exportRows(p);
  expect(hardware.map((r) => r.review_id)).toEqual(
    all.filter((r) => r.category === "Submittals").map((r) => r.review_id),
  );
  expect(hardware.map((r) => [r.section, r.line, r.source_text])).toEqual([
    ["08 71 00", "8", "A. Submit product data and shop drawings for door hardware."],
    ["08 71 00", "9", "B. Submit finish samples for lever handles."],
  ]);
  expect(hardware[0].draft_question).toBe('\'=Check "hardware", do not issue');
  expect(hardware[1].human_status).toBe("Unreviewed");
});

test("Insights · search pins, decision and RFI survive a fresh review, different PDF bytes are rejected", async ({
  page: p,
}) => {
  await open(p);
  await category(p, "discrepancy");
  await decision(p, "Follow up");
  await p.fill("#diQuestion", questionnaire);
  await p.fill("#diQuery", "Who installs DO-3?");
  await p.press("#diQuery", "Enter");
  await expect(p.locator(".diBadge")).toHaveText("Retrieved text");
  await expect(source(p).first()).toContainText("Section 08 71 00");
  await expect(source(p).first().locator("span")).toHaveText(operator);
  await action(p, "Save excerpt to queue").click();
  await expect(p.locator(".diBadge")).toHaveText("Saved excerpt");
  await decision(p, "Source checked");
  const bytes = await download(p, /^Save review/);
  // A requested download can still be canceled at the browser's Save As
  // prompt. Only an acknowledgement of this exact review can clear the guard.
  const received = action(p, "File received");
  await expect(received).toBeVisible();
  p.once("dialog", (d) => d.dismiss());
  await action(p, "Done").click();
  await expect(panel(p)).toBeVisible();
  await expect(p.locator("#diDecision")).toHaveValue("Source checked");
  await received.click();
  await action(p, "Done").click();
  await open(p);
  await loadReview(p, bytes);
  await expect(notice(p)).toContainText("Review restored");
  await category(p, "search");
  await expect(p.locator(".diRow")).toHaveCount(1);
  await expect(p.locator("#diDecision")).toHaveValue("Source checked");
  await expect(source(p).first().locator("span")).toHaveText(operator);
  await category(p, "discrepancy");
  await expect(p.locator("#diDecision")).toHaveValue("Follow up");
  await expect(p.locator("#diQuestion")).toHaveValue(questionnaire);
  await loadReview(p, Buffer.from("{"));
  await expect(notice(p)).toContainText("Cannot restore");
  await expect(p.locator("#diQuestion")).toHaveValue(questionnaire);
  await category(p, "search");
  await action(p, "Open source").click();
  await expect(panel(p)).toHaveCount(0);
  await ready(p);
  await expect(p.locator("#tabList button[aria-pressed=true]")).toHaveText("requirements.pdf");

  // New copy, identical file name and drawing text, different PDF bytes.
  const changed = Buffer.concat([
    await readFile("samples/coordination.pdf"),
    Buffer.from("\n% Reissued\n"),
  ]);
  await open(p, [
    { name: "coordination.pdf", mimeType: "application/pdf", buffer: changed },
    {
      name: "requirements.pdf",
      mimeType: "application/pdf",
      buffer: await readFile("samples/requirements.pdf"),
    },
  ]);
  await category(p, "discrepancy");
  await decision(p, "Dismissed");
  await p.fill("#diQuestion", "A different review");
  p.once("dialog", (d) => d.accept());
  await loadReview(p, bytes);
  await expect(notice(p)).toContainText("Cannot restore");
  await expect(p.locator("#diDecision")).toHaveValue("Dismissed");
  await expect(p.locator("#diQuestion")).toHaveValue("A different review");
  await category(p, "search");
  await expect(p.locator(".diRow")).toHaveCount(0);
});
