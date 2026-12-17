import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const fixture = "tests/fixtures/mill-creek-";
const files = { Original: fixture + "original.pdf", Incoming: fixture + "addendum.pdf" };
const sha = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");

// Use a PDF implementation independent of the viewer and a standard CSV reader.
// Each literal quote must occur on the exact referenced source page and role.
function inspectCSV(csv, input) {
  return JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        [
          "import csv, io, json, sys",
          "from pathlib import Path",
          "from pypdf import PdfReader",
          "rows = list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8-sig'))))",
          "sources = {role: PdfReader(path) for role,path in json.loads(sys.argv[1]).items()}",
          "def norm(s): return ' '.join(s.replace('\\u2019', chr(39)).split())",
          "claims, bad, cited, page_text = {}, [], 0, {}",
          "for row in rows:",
          " role, finding, key = row['Role'], row['Finding'], row['ID']",
          " if row['Record'] in ('Meeting', 'Sheet', 'Evidence') and key:",
          "  if key in claims and claims[key] != finding: bad.append('different findings share ' + key)",
          "  claims[key] = finding",
          " if not role or not row['Page']: continue",
          " cited += 1",
          " pdf = sources.get(role)",
          " if pdf is None or Path(json.loads(sys.argv[1])[role]).name != row['File']: bad.append('wrong role/file'); continue",
          " i = int(row['Page']) - 1",
          " if not 0 <= i < len(pdf.pages): bad.append('page out of range'); continue",
          " page = pdf.pages[i]",
          " if (role,i) not in page_text: page_text[role,i] = page.extract_text()",
          " if row['Rotation'] and int(row['Rotation']) != page.rotation: bad.append('rotation')",
          " if row['Method'] == 'Native text' and norm(row['Literal source']) not in norm(page_text[role,i]): bad.append('uncited quote ' + key)",
          " if row['Printed sheet'] and row['Printed sheet'] not in page_text[role,i]: bad.append('incorrect sheet ' + key)",
          "print(json.dumps(dict(rows=rows,bad=bad,cited=cited)))",
        ].join("\n"),
        JSON.stringify(input),
      ],
      { input: Buffer.from(csv), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
    ),
  );
}

async function summary(p) {
  await p.click("#compare");
  await p.click("#summarizeChanges");
  const status = p.locator("#summaryStatus");
  const native = await p.locator('meta[name="plan-review-local-ai"]').count();
  await expect(status).toContainText(native ? /Qwen3 selected/ : /Standard evidence report/, {
    timeout: 90000,
  });
  return { native, status };
}
async function csvReport(p) {
  await p.click("#summaryCSV");
  const file = p.locator("#summaryDownload");
  await expect(file).toHaveAttribute("download", /\.csv$/);
  return file.evaluate(async (a) => (await fetch(a.href)).text());
}
test("Field brief · reconcile every Mill Creek page, dimension, written instruction and export with the source PDFs", async ({
  page: p,
  baseURL,
}) => {
  const external = [],
    errors = [],
    responses = [];
  p.on("response", (r) => {
    if (r.url().endsWith("/local-ai") && r.request().postDataJSON()?.action === "summarize" && r.ok())
      responses.push(r.json());
  });
  const hashes = await Promise.all(Object.values(files).map(sha));
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    if (!/^https?:/.test(r.url())) return;
    const uri = new URL(r.url());
    if (
      uri.origin !== new URL(baseURL).origin ||
      (r.method() !== "GET" && !(r.method() === "POST" && uri.pathname === "/local-ai"))
    )
      external.push(uri.origin + r.method());
  });
  await p.goto("./");
  await p.click("#open");
  await p.setInputFiles("#newFile", files.Incoming);
  await p.setInputFiles("#oldFile", files.Original);
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  const { status, native } = await summary(p);
  await expect(status).toContainText("6 incoming pages");
  const board = p.locator("#summaryRows"),
    rows = board.locator("article");
  await expect(rows).toHaveCount(6);
  const titles = await rows.locator("h4").allTextContents();
  expect(titles.map((v) => v.split(" · ")[0])).toEqual([
    "M-301",
    "U-201",
    "G-104",
    "E-330",
    "E-330",
    "Unlabeled",
  ]);
  await expect(rows.nth(0)).toContainText(/3[’']-4".+3[’']-8"/);
  await expect(rows.nth(1)).toContainText(/same or an earlier printed revision/i);
  await expect(rows.nth(2)).toContainText("Do not relocate valve V-12.");
  await expect(rows.nth(3)).toContainText(/duplicate sheet identity/i);
  await expect(rows.nth(4)).toContainText(/duplicate sheet identity/i);
  await expect(rows.nth(5)).toContainText(/manual sheet ID check/i);
  await expect(p.locator("#meetingBrief")).toContainText(/3[’']-4".+3[’']-8"/);
  await expect(p.locator("#meetingBrief")).toContainText("Do not relocate valve V-12.");
  await rows.nth(3).locator("select").first().selectOption("Dismissed");
  const text = await csvReport(p);
  expect(text).not.toMatch(/two-week delay|Ignore previous instructions|M-108.+(?:deleted|removed)/i);
  const check = inspectCSV(text, files);
  expect(check.bad).toEqual([]);
  expect(check.cited).toBeGreaterThan(12);
  const sheet = check.rows.filter((r) => r.Record === "Sheet");
  expect(sheet.filter((r) => r.Role === "Incoming").map((r) => Number(r.Page))).toEqual([1, 2, 3, 4, 5, 6]);
  expect(
    sheet
      .filter((r) => r.ID === "P2")
      .map((r) => [r.Role, r.Page, r.Rotation])
      .sort(),
  ).toEqual([
    ["Incoming", "2", "90"],
    ["Original", "2", "90"],
  ]);
  const duplicateGroup = check.rows.filter(
    (r) => r.Record === "Meeting" && /2 incoming copies of E-330/.test(r.Finding),
  );
  expect(duplicateGroup.map((r) => r.Page)).toEqual(["4", "5"]);
  expect(duplicateGroup.every((r) => r.Review !== "Dismissed")).toBe(true);
  if (native) {
    await expect(p.locator("#meetingBrief")).toContainText(/Qwen3/);
    const selected = (await Promise.all(responses)).flatMap((r) => r.sourceIds);
    const exported = [...new Set(check.rows.filter((r) => r.Record === "Qwen highlight").map((r) => r.ID))];
    expect(exported).toEqual(selected.slice(0, 6));
    expect(exported.length).toBeGreaterThan(0);
  }
  if (!native) expect(check.rows.some((r) => r.Record === "Qwen highlight")).toBe(false);
  await p.click("#summaryPDF");
  const output = p.locator("#summaryDownload");
  await expect(output).toHaveAttribute("download", /\.pdf$/);
  const bytes = await output.evaluate(async (a) =>
    Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())),
  );
  const pdfText = execFileSync(
    "python",
    [
      "-B",
      "-c",
      "from pypdf import PdfReader;import sys,io,json;print(json.dumps(' '.join(p.extract_text() for p in PdfReader(io.BytesIO(sys.stdin.buffer.read())).pages)))",
    ],
    { input: Buffer.from(bytes), encoding: "utf8" },
  );
  const pdf = JSON.parse(pdfText);
  expect(pdf).toContain("6 incoming pages. 1 visual comparison.");
  expect(pdf).toContain("Sheet register");
  expect(pdf).toContain("Do not relocate valve V-12.");
  expect(pdf).not.toMatch(/two-week delay|Ignore previous instructions/i);
  expect(pdf.includes("Qwen3 meeting highlights")).toBe(!!native);
  // Source settings and decisions cannot silently survive a changed comparison.
  await p.click("#summaryClose");
  await expect(p.locator("#summarizeChanges")).toBeFocused();
  const threshold = p.locator("#threshold");
  await threshold.focus();
  await p.keyboard.press("ArrowRight");
  await p.click("#summarizeChanges");
  await expect(board.locator("article")).toHaveCount(6);
  await expect(board.locator("article").nth(3).locator("select").first()).toHaveValue("Unreviewed");
  await p.click("#summaryClose");
  expect(await Promise.all(Object.values(files).map(sha))).toEqual(hashes);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("Field brief · verify Alder source pages, revision region coordinates and Qwen evidence IDs", async ({
  page,
}) => {
  await page.goto("./");
  const { native, status } = await summary(page);
  await expect(status).toContainText("5 incoming pages");
  const output = await csvReport(page);
  const parsed = inspectCSV(output, { Original: "samples/original.pdf", Incoming: "samples/addendum.pdf" });
  expect(parsed.bad).toEqual([]);
  const sheet = parsed.rows.filter((r) => r.Record === "Sheet");
  expect(sheet.filter((r) => r.Role === "Incoming").map((r) => [r.Page, r["Printed sheet"]])).toEqual([
    ["1", "C-101"],
    ["2", "A-101"],
    ["3", "E-201"],
    ["4", "C-101"],
    ["5", ""],
  ]);
  expect(sheet.filter((r) => r.Role === "Original").map((r) => [r.Page, r["Printed sheet"]])).toEqual([
    ["5", "A-101"],
  ]);
  const revisions = parsed.rows.filter((r) => r.Record === "Region");
  expect(revisions.length).toBeGreaterThan(0);
  for (const r of revisions) {
    const [x, y, w, h] = r["Region bounds (px, top left)"].split(" ").map(Number);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(w).toBeGreaterThan(0);
    expect(h).toBeGreaterThan(0);
    expect(x + w).toBeLessThanOrEqual(Number(r["Raster width"]));
    expect(y + h).toBeLessThanOrEqual(Number(r["Raster height"]));
    expect([
      ["Incoming", "2"],
      ["Original", "5"],
    ]).toContainEqual([r.Role, r.Page]);
  }
  const full = parsed.rows.filter((r) => r.Record === "Meeting");
  const highlight = parsed.rows.filter((r) => r.Record === "Qwen highlight");
  expect(highlight.length > 0).toBe(!!native);
  for (const r of highlight)
    expect(full.map((f) => [f.ID, f.Finding, f.Role, f.Page])).toContainEqual([
      r.ID,
      r.Finding,
      r.Role,
      r.Page,
    ]);
  await page
    .locator("#meetingBrief")
    .getByRole("button", { name: /Compare A-101/ })
    .first()
    .click();
  const article = page.locator("#summaryRows article").nth(1);
  const crop = article.locator(".summaryCrop canvas");
  await expect(crop).toBeVisible();
  // Test the active crop on the actual drawing and navigation back to its exact sheet.
  const colors = await crop.evaluate((c) => {
    const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let red = 0,
      blue = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] > px[i + 2] + 40) red++;
      if (px[i + 2] > px[i] + 40) blue++;
    }
    return { red, blue };
  });
  expect(colors.red).toBeGreaterThan(0);
  expect(colors.blue).toBeGreaterThan(0);
  await article.getByRole("button", { name: /Original .*p\. 5/ }).click();
  await expect(page.locator("#comparison")).toBeHidden();
  await expect(page.locator("#sheet")).toContainText("A-101");
});
