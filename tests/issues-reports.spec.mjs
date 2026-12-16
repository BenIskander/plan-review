import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// Parse actual downloads independently of the register and its report writers.
const inspect = String.raw`
import csv,io,json,sys
from xml.etree import ElementTree as ET

source = sys.stdin.buffer.read()
format = sys.argv[1]
if format == "pdf":
    from pypdf import PdfReader
    pdf = PdfReader(io.BytesIO(source), strict=True)
    assert not pdf.attachments
    pages, images = [], 0
    for page in pdf.pages:
        assert not page.get("/Annots")
        assert (page.mediabox.width, page.mediabox.height) == (612, 792)
        pages.append(page.extract_text())
        for ref in page["/Resources"].get("/XObject", {}).values():
            x = ref.get_object()
            if x["/Subtype"] == "/Image":
                # Non-WinAnsi lines use a local glyph bitmap. Require nonblank ink.
                assert min(x.get_data()) < 180 and max(x.get_data()) > 230
                images += 1
    result = {"pages":pages, "images":images}
elif format == "csv":
    assert source.startswith(bytes.fromhex("efbbbf"))
    result = list(csv.DictReader(io.StringIO(source.decode("utf-8-sig")), strict=True))
else:
    ns = "{urn:schemas-microsoft-com:office:spreadsheet}"
    doc = ET.fromstring(source)
    assert doc.tag == ns + "Workbook"
    result = {}
    for sheet in doc.findall(ns+"Worksheet"):
        values = []
        for row in sheet.find(ns+"Table").findall(ns+"Row"):
            record = []
            for cell in row.findall(ns+"Cell"):
                assert ns+"Formula" not in cell.attrib and ns+"HRef" not in cell.attrib
                data = cell.find(ns+"Data")
                kind = data.attrib[ns+"Type"]
                assert kind in ("Number","String")
                record.append(float(data.text) if kind == "Number" else data.text or "")
            values.append(record)
        header = values.pop(0)
        assert len(header) == len(set(header))
        result[sheet.attrib[ns+"Name"]] = [dict(zip(header, row, strict=True)) for row in values]
print(json.dumps(result,allow_nan=False))
`;
async function report(p, format) {
  await p.selectOption("#iFormat", format);
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#iExport")]);
  expect(file.suggestedFilename()).toBe("plan-review-issues." + format);
  const input = await readFile(await file.path());
  return JSON.parse(
    execFileSync("python", ["-I", "-B", "-c", inspect, format], { input, encoding: "utf8" }),
  );
}
async function open(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("m");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markSheet option:checked")).toContainText("A-101");
  await p.click("#mIssues");
}
async function mark(p, x) {
  await p.click('[data-tool="cloud"]');
  const paper = await p.locator("#markHost[data-ready=true] svg[data-paper]").boundingBox();
  await p.mouse.move(paper.x + x * paper.width, paper.y + 0.3 * paper.height);
  await p.mouse.down();
  await p.mouse.move(paper.x + (x + 0.09) * paper.width, paper.y + 0.42 * paper.height, { steps: 4 });
  await p.mouse.up();
}
async function fields(p, values) {
  for (const [name, value] of Object.entries(values)) await p.fill("#issue" + name, value);
}
async function save(p) {
  await p.click("#issueSave");
  await expect(p.locator("#issueDialog")).toHaveCount(0);
}
const rows = "#iTable tbody tr[data-key]";
const edit = (p, n) => p.locator(rows).nth(n).locator(".iEdit").click();

test("Issue reports · filtered punch list, hidden layers, replies, cost summary and typed downloads", async ({
  page: p,
  baseURL,
}) => {
  const requests = [];
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      requests.push("unexpected request");
  });
  await open(p);
  await expect(p.locator("#iExport")).toBeDisabled();
  await p.click("#iSettings");
  await fields(p, { NewStatus: "Accepted", NewField: "Order ref", Legend: "Trade check" });
  await p.check("#issueClosed");
  await p.selectOption("#issueLegendBy", "responsible");
  await save(p);
  const external = '=SUM(1,2) & <test> "é" · Δ';
  await mark(p, 0.15);
  await edit(p, 0);
  await fields(p, {
    Subject: "Seal transition",
    Author: "Blake",
    Responsible: "Flooring",
    Spec: "09 65 00",
    Rfi: "RFI-018",
    Submittal: "SUB-002",
    Category: "Finishes",
    Location: "Studio A",
    Quantity: "2.5",
    Price: "22.50",
    Due: "2027-01-04",
    Comment: "Check doorway.",
    By: "Morgan",
    Custom0: external,
  });
  await p.check("#issuePunch");
  await save(p);
  await edit(p, 0);
  await p.selectOption("#issueReply", { index: 1 });
  await fields(p, { Comment: "Use detail 5.", By: "Sam" });
  await save(p);

  // This issue remains visible but drops out under the punch filter.
  await mark(p, 0.32);
  await edit(p, 1);
  await fields(p, { Subject: "NONPUNCH-CONTROL", Price: "909" });
  await save(p);
  const prompt = p.waitForEvent("dialog").then((d) => d.accept("Working notes"));
  await Promise.all([prompt, p.click("#mAddLayer")]);
  await mark(p, 0.55);
  await edit(p, 2);
  await fields(p, { Subject: "HIDDEN-CONTROL", Price: "888" });
  await p.check("#issuePunch");
  await save(p);
  await p.click("#mShow");
  await expect(p.locator(rows)).toHaveCount(2);
  await p.selectOption("#markSheet", { index: 2 });
  await expect(p.locator("#markSheet option:checked")).toContainText("E-201");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await mark(p, 0.41);
  await edit(p, 2);
  await fields(p, {
    Subject: "Tag fixture",
    Responsible: "Lighting",
    Quantity: "3",
    Price: "12.015",
    Comment: "Checked in field.",
  });
  await p.selectOption("#issueStatus", "Accepted");
  await p.check("#issuePunch");
  await save(p);
  await p.click("#iPunch");
  await expect(p.locator(rows)).toHaveCount(2);

  const csv = await report(p, "csv"),
    xml = await report(p, "xml"),
    pdf = await report(p, "pdf");
  for (const parsed of [csv, xml, pdf])
    expect(JSON.stringify(parsed)).not.toMatch(/NONPUNCH-CONTROL|HIDDEN-CONTROL/);
  expect(csv).toHaveLength(2);
  expect(csv[0]).toMatchObject({
    Document: "addendum.pdf",
    Sheet: "A-101",
    Page: "2",
    ID: "1",
    State: "Open",
    Subject: "Seal transition",
    Quantity: "2.5",
    "Unit cost (USD)": "22.5",
    "Total cost (USD)": "56.25",
    RFI: "RFI-018",
    Submittal: "SUB-002",
    "Order ref": "'" + external,
  });
  expect(csv[0].Filter).toContain("Punch list");
  expect(csv[0].Discussion).toMatch(/Morgan.*Check doorway.*reply to #1.*Sam.*Use detail 5/);
  expect(csv[1]).toMatchObject({
    ID: "4",
    Page: "3",
    Sheet: "E-201",
    Status: "Accepted",
    State: "Closed",
    "Total cost (USD)": "36.05",
  });
  expect(xml.Details).toHaveLength(2);
  expect(xml.Details[0]).toMatchObject({
    Document: "addendum.pdf",
    ID: 1,
    Page: 2,
    Sheet: "A-101",
    "Due date": "2027-01-04",
    "Punch list": "Yes",
    "Order ref": external,
    Quantity: 2.5,
    "Unit cost (USD)": 22.5,
    "Total cost (USD)": 56.25,
    Discussion: csv[0].Discussion,
  });
  expect(xml.Details[1]).toMatchObject({
    ID: 4,
    State: "Closed",
    Quantity: 3,
    "Total cost (USD)": 36.05,
  });
  expect(xml.Context).toContainEqual({ Field: "Legend", Value: "Trade check" });
  expect(xml.Summary).toEqual([
    {
      "Responsible contractor": "Flooring",
      Count: 1,
      Open: 1,
      Closed: 0,
      Punch: 1,
      "Total cost (USD)": 56.25,
    },
    {
      "Responsible contractor": "Lighting",
      Count: 1,
      Open: 0,
      Closed: 1,
      Punch: 1,
      "Total cost (USD)": 36.05,
    },
    {
      "Responsible contractor": "All issues",
      Count: 2,
      Open: 1,
      Closed: 1,
      Punch: 2,
      "Total cost (USD)": 92.3,
    },
  ]);
  expect(pdf.images).toBeGreaterThan(0);
  expect(pdf.pages.length).toBeGreaterThan(1);
  const text = pdf.pages.join(" ").replace(/\s+/g, " ");
  for (const word of [
    "Issue register",
    "addendum.pdf",
    "Trade check",
    "Punch list",
    "Issue #1",
    "Issue #4",
    "A-101",
    "E-201",
    "RFI-018",
    "Accepted",
    "$56.25",
    "$36.05",
    "$92.30",
    "Check doorway.",
    "reply to #1",
    "Use detail 5.",
  ])
    expect(text).toContain(word);
  expect(text).not.toMatch(/Issue #[23]\b/);
  await p.fill("#iSearch", "NONPUNCH-CONTROL");
  await expect(p.locator("#iExport")).toBeDisabled();
  expect(requests).toEqual([]);
});

test("Issue reports · grouping by cost, continuation pages and a discussion too long for Excel", async ({
  page: p,
}) => {
  await open(p);
  await mark(p, 0.2);
  await p.click("#iSettings");
  await p.selectOption("#issueLegendBy", "total");
  await save(p);
  await edit(p, 0);
  await fields(p, {
    Subject: "Test joint",
    Quantity: "1",
    Price: "4.25",
    Comment: "Start notes. " + "Install at edge. ".repeat(200) + "End notes.",
  });
  await save(p);
  const pdf = await report(p, "pdf");
  expect(pdf.pages.length).toBeGreaterThan(1);
  expect(pdf.pages[0]).toContain("Start notes.");
  expect(pdf.pages.at(-1)).toContain("End notes.");
  expect(pdf.pages.slice(1).every((s) => s.includes("(continued)"))).toBe(true);
  // Choosing Total as legend must not produce two identically named cost columns.
  const { Summary, Context } = await report(p, "xml");
  expect(Context).toContainEqual({ Field: "Group by", Value: "Total cost (USD)" });
  expect(Summary).toHaveLength(2);
  expect(Summary[0]["Total cost (USD)"]).toBe(4.25);
  expect(Object.values(Summary[0])).toContain("4.25");
  expect(Summary[1]["Total cost (USD)"]).toBe(4.25);
  for (let i = 0; i < 6; i++) {
    await edit(p, 0);
    await fields(p, { Comment: "x".repeat(4960) + " update " + i });
    await save(p);
  }
  // Fail explicitly when the cell is too long. Keep a complete CSV alternative.
  await p.selectOption("#iFormat", "xml");
  await p.click("#iExport");
  await expect(p.locator("#mMessage")).toContainText(/Excel XML limits/);
  const [record] = await report(p, "csv");
  expect(record.Discussion.length).toBeGreaterThan(32767);
  expect(record.Discussion).toContain("Start notes.");
  expect(record.Discussion).toContain("update 5");
});
