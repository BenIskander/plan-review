import { test, expect } from "@playwright/test";
import { compareRequirements } from "../dist/insight-compare.js";
import { train } from "../dist/insight-rank.js";
import { pin, ref, keyOf, indexPages, pageLines } from "../dist/insight-source.js";
import { serialize, restore, signature, collect } from "../dist/insight-review.js";
import { draft, summary } from "../dist/insight-output.js";
const page = (page, text, ocr = "") => ({
  page,
  text,
  doc: 0,
  sheet: "M-" + (100 + page),
  rev: "B",
  ocr,
});
const corpus = (...lines) => indexPages(lines.map((text, i) => page(i + 1, text))).lines;

test("Intelligence · compare explicit assignments across pages without inferring units or tag matches", () => {
  const rows = corpus(
    "DH-3 WIDTH = 24 in",
    "DH-3 WIDTH = 609.6 mm",
    "DH-3 HEIGHT = 30 in",
    "DH-30 WIDTH = 30 in",
    "DH-3 WIDTH = 2 ft",
    "DH-3 WIDTH = 30 in min",
    "DH-3 WIDTH = 24-36 in",
    "DH-3 WIDTH = 24 in or 36 in",
    "DH-3 WIDTH = 24",
    "DH-3 WIDTH = 12 V",
    "DH-3 WIDTH = 30 in",
    "WP-7 VOLTAGE = 120 V",
    "WP-7 VOLTAGE = 208 volts",
    "WF-2 CAPACITY = 12 kW",
    "WF-2 CAPACITY = 12000 W",
    "FS-2 RATING = 2 hr",
    "FS-2 RATING = 120 min",
  );
  const checks = compareRequirements(rows, 100);
  expect(checks.map((s) => s.value)).toEqual(["24 in vs 30 in", "120 V vs 208 volts"]);
  expect(checks[0].evidence).toEqual([rows[0], rows[10]]);
  expect(compareRequirements(rows, 1)).toHaveLength(1);
  const multiple = corpus("AP-17 WIDTH = 24 in\nAP-17 WIDTH = 30 in", "AP-17 WIDTH = 24 in");
  expect(compareRequirements(multiple, 10)[0].evidence).toEqual([multiple[1], multiple[2]]);
  expect(compareRequirements(corpus("DH-3 WIDTH = 18 in\nDH-3 WIDTH = 30 in"), 2)).toEqual([]);
});
test("Intelligence · source identities preserve blank lines, detail headings and scan boundaries", () => {
  const input = page(
    3,
    "SECTION 06 10 00 - CARPENTRY\r\n\r\n  Provide supports.  \nEND OF SECTION\nDETAIL 5 - BLOCKING\nRefer to 3/A-601",
    "Scan label\n\nOCR TEXT",
  );
  const { lines } = pageLines(input);
  expect(lines.map(ref)).toEqual([
    "0/3/0/1",
    "0/3/0/3",
    "0/3/0/4",
    "0/3/0/5",
    "0/3/0/6",
    "0/3/1/1",
    "0/3/1/3",
  ]);
  expect(lines[1].section).toBe("06 10 00");
  expect(lines[1].text).toBe("  Provide supports.  ");
  expect(lines[3].detail).toBe("5");
  expect(lines[3].section).toBeUndefined();
  expect(lines[6].ocr).toBe(true);
  expect(indexPages([page(1, "A".repeat(4097)), page(2, "")])).toMatchObject({
    skipped: 1,
    withoutText: 2,
  });
  const huge = { label: { id: "", rev: "" }, text: "x".repeat(8000001), page: 1 };
  expect(collect([{ pages: [huge] }])).toEqual({ pages: [], omitted: 1 });
});
test("Intelligence · on-device model learns reviewer examples and leaves all evidence intact", () => {
  const samples = corpus(
    "Hardware opening operator",
    "Hardware operator finish",
    "Ceiling insulation acoustic",
    "Ceiling acoustic tiles",
    "Operator hardware allowance",
    "Acoustic tile insulation",
  ).map(pin);
  const before = JSON.stringify(samples);
  const journal = new Map();
  for (const [i, s] of samples.slice(0, 4).entries())
    journal.set(keyOf(s), { status: i < 2 ? "Follow up" : "Dismissed" });
  expect(train(samples, new Map())).toBeNull();
  const ranking = train(samples, journal);
  expect(ranking.size).toBe(6);
  expect(ranking.get(keyOf(samples[4]))).toBeGreaterThan(ranking.get(keyOf(samples[5])));
  expect(JSON.stringify(samples)).toBe(before);
  for (const [i, s] of samples.slice(0, 4).entries())
    journal.set(keyOf(s), { status: i >= 2 ? "Follow up" : "Dismissed" });
  const changed = train(samples, journal);
  expect(changed.get(keyOf(samples[4]))).toBeLessThan(changed.get(keyOf(samples[5])));
});
test("Intelligence · rebuild pinned evidence from matching local files and reject unrelated decisions", async () => {
  const input = page(1, "=1+1", "OCR · Check");
  const row = pin(pageLines(input).lines[1]);
  const journal = new Map([[keyOf(row), { status: "Follow up", question: "=unsafe formula" }]]);
  const docs = [{ original: false, name: "=doc.pdf", file: new File(["test"], "private.pdf") }];
  const signal = new AbortController().signal;
  const hash = await signature(docs, [input], signal);
  const raw = await serialize(hash, [row], journal).text();
  expect(restore(raw, hash, [input], [])).toEqual({ pins: [row], journal });
  const other = await signature(docs, [{ ...input, ocr: "OCR changed" }], signal);
  expect(() => restore(raw, other, [input], [])).toThrow();
  for (const bad of [
    { pins: ["0/1/0/2"] },
    { decisions: [["invalid", { status: "Follow up" }]] },
    { decisions: [[keyOf(row), { status: "Verified" }]] },
    { decisions: [[keyOf(row), { status: "Dismissed", question: 35 }]] },
  ]) {
    expect(() => restore(JSON.stringify({ ...JSON.parse(raw), ...bad }), hash, [input], [])).toThrow();
  }
  const csv = await summary(docs, [row, pin(pageLines(input).lines[0])], journal).text();
  expect(csv).toContain("'=doc.pdf");
  expect(csv).toContain("'=unsafe formula");
  expect(csv).toContain("'=1+1");
  const text = await draft(docs, row, journal.get(keyOf(row))).text();
  expect(text).toContain("OCR line 1");
  expect(text).toContain("OCR · Check");
  expect(text).toContain("=unsafe formula");
});

test("Intelligence · Open source leaves comparison modes and displays only the cited issue", async ({
  page: p,
}) => {
  await p.goto("./");
  await p.waitForSelector("#stage[data-ready=true]");
  for (const mode of ["changes", "swipe"]) {
    await p.click('button[data-mode="' + mode + '"]');
    await p.waitForSelector('#stage[data-ready=true][data-mode="' + mode + '"]');
    await p.keyboard.press("n");
    await p.fill("#diQuery", "A-101");
    await p.keyboard.press("Enter");
    await expect(p.locator(".diBadge")).toHaveText("Retrieved text");
    await p.locator(".diRow").filter({ hasText: "Incoming · p. 2" }).first().click();
    await p.getByRole("button", { name: "Open source", exact: true }).click();
    await expect(p.locator("#stage")).toHaveAttribute("data-mode", "incoming");
  }
});

test("Intelligence · immediate repeat answers keep Escape on the review dialog", async ({ page: p }) => {
  await p.goto("./");
  await p.waitForSelector("#stage[data-ready=true]");
  await p.keyboard.press("n");
  await expect(p.locator("#diQuery")).toBeFocused();
  for (let i = 0; i < 12; i++) {
    await p.fill("#diQuery", i % 2 ? "A-101" : "Commons");
    await p.keyboard.press("Enter");
    await expect(p.locator(".diRow").first()).toBeFocused();
  }
  await p.keyboard.press("Escape");
  await expect(p.locator("#insightDialog")).toHaveCount(0);
});

test("Intelligence · local reviewer examples prioritize related unreviewed work without replacing evidence", async ({
  page: p,
  context,
}) => {
  await p.goto("./");
  await p.waitForSelector("#stage[data-ready=true]");
  await p.click("#open");
  await p.click("#practiceFiles");
  await p.waitForSelector("#importMessage:not(:empty)");
  await p.click("#load");
  await p.waitForSelector("#importer", { state: "hidden" });
  await p.waitForSelector("#stage[data-ready=true]");
  await p.click("#find");
  await p.click("#insights");
  await p.waitForSelector(".diRow");
  await p.waitForSelector(".diBoard canvas");
  await context.setOffline(true);
  const model = p.getByRole("button", { name: "Learn priorities" });
  await model.click();
  await expect(p.locator(".diState")).toContainText("at least two");
  const flag = async (text, status) => {
    await p.locator(".diRow").filter({ hasText: text }).first().click();
    await p.selectOption("#diDecision", status);
  };
  await flag("Long-lead check", "Follow up");
  await flag("Procurement · Allow", "Follow up");
  await flag("Submittal · Submit", "Dismissed");
  await flag("Cost review", "Dismissed");
  const list = () => p.locator(".diRow").allTextContents();
  const expected = (await list()).filter((v) => v.includes("Unreviewed"));
  await model.click();
  const ranked = await list();
  expect(ranked[0]).toContain("12 weeks");
  expect(ranked.slice().sort()).toEqual(expected.slice().sort());
  await model.click();
  expect(await list()).toEqual(expected);
  await context.setOffline(false);
});
