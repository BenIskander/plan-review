import { expect, test } from "@playwright/test";
import { references, search } from "../dist/insight-search.js";

const line = (text, doc = 0, page = 1, sheet = "", number = 1, extra = {}) =>
  Object.freeze({
    text,
    doc,
    page,
    sheet,
    line: number,
    rev: sheet ? "1" : "",
    ocr: false,
    ...extra,
  });
const drawings = [
  line("See Section 08 71 00 for automatic operator OP-4.", 0, 1, "A-301"),
  line("See Detail 3/M-601 for FAN-12.", 0, 1, "A-301", 2),
  line("See Sheet E-302 for disconnect location.", 0, 1, "A-301", 3),
  line("DETAIL 3 - FAN SUPPORTS", 0, 2, "M-601", 1, { detail: "3" }),
  line("SHEET ID M-601", 0, 2, "M-601", 2),
  line("SHEET ID E-302", 0, 3, "E-302"),
];
const door = (text, number) => line(text, 1, 2, "", number, { section: "08 71 00" });
const specification = [
  door("SECTION 08 71 00 - HARDWARE", 1),
  door("1.01 ACTION SUBMITTALS", 2),
  door("The electrical contractor shall provide power to OP-4.", 3),
  door("Operator OP-4 is owner-furnished and contractor-installed.", 4),
  door("Submit product data and shop drawings for operators.", 5),
];
const fan = [
  line("FAN-120 is available in 3 days.", 1, 3, "", 1),
  line("Follow manufacturer's instructions before installing FAN-12.", 1, 3, "", 2),
  line("FAN-12 is a long-lead item. Allow 8 weeks for delivery after approval.", 1, 3, "", 3),
  line("Delayed delivery of FAN-12 could delay the inspection.", 1, 3, "", 4),
  line("The mechanical contractor shall install FAN-12.", 1, 3, "", 5, { ocr: true }),
];
const indexed = Object.freeze([...drawings, ...specification, ...fan]);

test("Question ranking · keep exact identifiers and return the literal obligation", () => {
  const queries = [
    ["Who supplies OP-4?", specification[3]],
    ["Who installs OP-4?", specification[3]],
    ["Which trade provides power to OP-4?", specification[2]],
    ["Which submittals are required under Section 087100?", specification[4]],
    ["What is the lead time for FAN-12?", fan[2]],
    ["When will FAN-12 delivery be delayed?", fan[3]],
    ["Who installs FAN-12?", fan[4]],
    ["What does detail 3/M-601 show?", drawings[3]],
    ["Which section governs OP-4?", drawings[0]],
    ["08 71 00", specification[0]],
  ];
  for (const [query, target] of queries) {
    const [hit] = search(indexed, query, 1);
    expect(hit?.evidence[0], query).toBe(target);
    expect(hit.category).toBe("search");
  }
  expect(search(indexed, "FAN ‑ 12", 100).some((row) => row.evidence[0] === fan[0])).toBe(false);
  expect(search(indexed, "FAN - 12", 100)[0].evidence[0].text).toContain("FAN-12");
  expect(search(indexed, "Who installs FAN-12?", 1)[0].evidence[0].ocr).toBe(true);
  for (const q of [
    "",
    "the of a",
    "Who supplies raspberry carpet tiles?",
    "Who installs FAN-123?",
    "FAN-1",
    "A-301.1",
    "a".repeat(241),
  ]) {
    expect(search(indexed, q, 5), q).toEqual([]);
  }
  expect(search(indexed, "FAN-12", 0)).toEqual([]);
  expect(search(indexed, "FAN-12", 2)).toHaveLength(2);
});

test("References · resolve labelled titles and details, preserve two-sided evidence and negative clauses", () => {
  const results = references(indexed, 60);
  expect(results.map((r) => r.value)).toEqual(["Section 08 71 00", "3/M-601", "Sheet E-302"]);
  for (const [i, target] of [specification[0], drawings[3], drawings[5]].entries()) {
    expect(results[i].category).toBe("link");
    expect(results[i].evidence).toHaveLength(2);
    expect(results[i].evidence[0]).toBe(drawings[i]);
    expect(results[i].evidence[1]).toBe(target);
    expect(results[i].title).toContain("Reference");
  }
  const note = line("No shop drawings are required for stock anchors.", 3, 4);
  expect(search([note], "shop drawing", 3)[0].evidence[0]).toBe(note);
  expect(references(indexed, 2)).toHaveLength(2);
  expect(references(indexed, -1)).toEqual([]);
});

test("References · unmatched detail, absent sheet, duplicate specifications and revisions need review", () => {
  const missing = line("See detail 6/M-601 and sheet S-404. Also see section 09-51-00.", 3);
  const missingItems = references([missing, ...drawings.slice(3)], 10);
  expect(missingItems.map((r) => r.value)).toEqual(["Section 09 51 00", "6/M-601", "Sheet S-404"]);
  expect(missingItems[1].evidence[1]).toBe(drawings[4]);
  for (const hit of missingItems) {
    expect(hit.evidence[0]).toBe(missing);
    expect(hit.title).toContain("Missing");
  }
  const extra = line("SECTION 087100 - REVISED HARDWARE", 4);
  const revision = line("SHEET ID M-601", 5, 1, "M-601", 1, { rev: "2" });
  const duplicate = references([...indexed, extra, revision], 50);
  expect(duplicate[0].title).toContain("Ambiguous");
  expect(duplicate[0].evidence).toEqual([drawings[0], specification[0], extra]);
  expect(duplicate[1].title).toContain("Ambiguous");
  expect(duplicate[1].evidence).toEqual([drawings[1], drawings[4], revision]);
  expect(duplicate[2].title).toContain("Reference");
});

test("References · keep callouts and headings distinct, reject malformed tag prefixes", () => {
  const heading = line("SECTION 3 - FAN ACCESS", 0, 2, "M-601", 3);
  const calls = [
    line("See 3/M-601 for mounting.", 2),
    line("See detail 3 on sheet M-601.", 2, 1, "", 2),
    line("See SECTION 3/M-601.", 2, 1, "", 3),
    line("See Detail 3/M-601A, E-302.1 or A-301-2.", 2, 1, "", 4),
    line("Equipment EF-321 is on the north wall.", 2, 1, "", 5),
    line("See section 08 71 00.13 for cylinders.", 2, 1, "", 6),
    line("Sheet ID E-302", 2, 1, "", 7),
    line("LOBBY / E-302 / C", 2, 1, "", 8),
  ];
  const hits = references([...calls, ...drawings.slice(3), heading, specification[0]], 20);
  expect(hits).toHaveLength(3);
  expect(hits[0].title).toContain("Ambiguous");
  expect(hits[0].evidence).toEqual([calls[0], drawings[3], heading]);
  expect(hits[1].evidence).toEqual([calls[1], drawings[3]]);
  expect(hits[2].evidence).toEqual([calls[2], heading]);
});

// A compact regression set for English retrieval over the two distributed
// example PDFs. A match must be a literal line from the corresponding sheet.
// These queries were used during development, so this is not a blind score.
test("Alder Court · 18 source lookups and two unrelated questions in the served build", async ({
  page,
}) => {
  const queries = [
    ["Who supplies DO-3?", /owner-furnished/],
    ["Who installs DO-3?", /contractor-installed/],
    ["Which trade provides power to DO-3?", /electrical contractor shall provide power/],
    ["Which section covers DO-3?", /08 71 00/],
    ["How long will it take to get EF-7?", /12 weeks/],
    ["Who installs EF-7?", /mechanical contractor shall install/],
    ["Which submittals are required under Section 08 71 00?", /Submit/],
    ["What detail is shown at 3\/M-401?", /EXHAUST FAN MOUNTING/],
    ["What is the lead time for EF-7?", /12 weeks/],
    ["What submittals are required for door hardware?", /Submit product data/],
    ["When should vibration isolators be ordered?", /after shop drawing approval/],
    ["How much allowance was set aside for power transfer?", /1,850/],
    ["What happens if EF-7 delivery is delayed?", /5 days/],
    ["How much clear space is required around EF-7?", /36 in clear access/],
    [
      "Which contractor is assigned to coordinate the exhaust fan disconnect?",
      /Coordinate EF-7 disconnect/,
    ],
    ["How wide is AP-17?", /WIDTH = (24|30)/],
    ["Where are access panels shown on A-601?", /access panels/],
    ["Who is responsible for patching?", /by others/],
    ["What does the carpet tile supplier need to provide?", null],
    ["What is the lead time for EF-71?", null],
  ];
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  const checks = await page.evaluate(
    async (questions) => {
      const { openDocument } = await import("./pdf.js");
      const { indexPages } = await import("./insight-source.js");
      const { search, references } = await import("./insight-search.js");
      const pages = [];
      for (const [doc, file] of ["coordination.pdf", "requirements.pdf"].entries()) {
        const tasks = [];
        try {
          const bytes = await (await fetch("./samples/" + file)).arrayBuffer();
          const sheets = await openDocument(bytes, tasks, () => {}, "Fixture");
          for (const { page, label, text } of sheets)
            pages.push({ doc, page, sheet: label.id, rev: label.rev, text, ocr: "" });
        } finally {
          await Promise.all(tasks.map((task) => task.destroy()));
        }
      }
      const { lines } = indexPages(pages);
      const links = references(lines, 801);
      const answers = questions.map((query) => {
        const result = search(lines, query, 20);
        return result.map(({ evidence: [l] }) => {
          if (!lines.includes(l)) throw Error("A retrieval result was missing its original line.");
          return l.text;
        });
      });
      return {
        answers,
        missing: links.filter((l) => l.title.startsWith("Missing")).map((l) => l.value),
        links: links.length,
      };
    },
    queries.map(([q]) => q),
  );
  expect(checks.links).toBe(10);
  expect(checks.missing).toEqual(["2/S-701", "5/A-601"]);
  for (const [i, [question, pattern]] of queries.entries()) {
    const excerpts = checks.answers[i];
    if (pattern) expect(excerpts[0], question).toMatch(pattern);
    else expect(excerpts, question).toEqual([]);
    if (question === "How wide is AP-17?") {
      expect(excerpts).toContain("AP-17 WIDTH = 24 in");
      expect(excerpts).toContain("AP-17 WIDTH = 30 in");
    }
  }
});
