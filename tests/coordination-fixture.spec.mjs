import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const files = ["coordination.pdf", "requirements.pdf"];

// An independent reader checks the actual package payload and the locations of
// each clause. Do not generate these expectations from the review engine.
function reference() {
  return JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        `
from hashlib import sha256
from pathlib import Path
import json, sys
from pypdf import PdfReader
out = []
for filename in sys.argv[1:]:
    sample = Path("samples", filename)
    assert sample.read_bytes() == Path("tests/fixtures", filename).read_bytes()
    doc = PdfReader(sample)
    assert not doc.attachments and not doc.is_encrypted
    pages = [p.extract_text() for p in doc.pages]
    assert all("NOT FOR CONSTRUCTION" in p for p in pages)
    out.append({"digest": sha256(sample.read_bytes()).hexdigest(), "pages": pages})
print(json.dumps(out))
`,
        ...files,
      ],
      { encoding: "utf8" },
    ),
  );
}

test("Alder Court · exact drawing and specification evidence, trade scope and missing references", async ({
  page: p,
}) => {
  const expected = reference();
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  const { hashes, labels, index, findings, links, answers } = await p.evaluate(async (names) => {
    const { openDocument } = await import("./pdf.js");
    const { collect } = await import("./insight-review.js");
    const { indexPages } = await import("./insight-source.js");
    const { extract } = await import("./insight-rules.js");
    const { references, search } = await import("./insight-search.js");
    const books = [],
      hashes = [],
      tasks = [];
    try {
      for (const name of names) {
        const response = await fetch(`./samples/${name}`);
        if (!response.ok) throw Error(`Missing exercise ${name}`);
        const data = await response.arrayBuffer();
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
        hashes.push(Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join(""));
        const pages = await openDocument(data, tasks, () => {}, name);
        books.push({ name, pages });
      }
      const labels = books.map((book) =>
        book.pages.map(({ label, title }) => [label.id, label.rev, title]),
      );
      const index = indexPages(collect(books).pages);
      const questions = [
        "What is the lead time for EF-7?",
        "Who furnishes the DO-3 door operator?",
        "Which shop drawings should I submit?",
        "What is the allowance for power transfer?",
      ];
      const answers = questions.map((q) => search(index.lines, q, 1)[0]?.evidence[0]);
      return {
        hashes,
        labels,
        index,
        findings: extract(index.lines, 100),
        links: references(index.lines, 100),
        answers,
      };
    } finally {
      await Promise.allSettled(tasks.map((t) => t.destroy()));
    }
  }, files);

  expect(hashes).toEqual(expected.map((d) => d.digest));
  expect(labels).toEqual([
    [
      ["A-601", "2", "REFLECTED CEILING PLAN"],
      ["M-401", "1", "EQUIPMENT ACCESS SECTION"],
      ["E-401", "1", "POWER PLAN"],
    ],
    [
      ["", "", ""],
      ["", "", ""],
    ],
  ]);
  expect(index).toMatchObject({ skipped: 0, withoutText: 0, truncated: false });
  const key = (l) => [l.doc, l.page, l.line].join("/");
  const lookup = new Map(index.lines.map((l) => [key(l), l]));
  const exact = (at, text) => {
    const line = lookup.get(at);
    expect(line, at).toMatchObject({ text, ocr: false });
    expect(expected[line.doc].pages[line.page - 1]).toContain(text);
  };
  exact("0/1/34", "AP-17 WIDTH = 24 in");
  exact("0/2/28", "AP-17 WIDTH = 30 in");
  for (const at of ["0/1/35", "0/2/29"]) exact(at, "AP-18 WIDTH = 24 in");
  exact("0/2/21", "DETAIL 3 - EXHAUST FAN MOUNTING");
  expect(lookup.get("0/2/21")).toMatchObject({ sheet: "M-401", rev: "1", detail: "3" });
  exact("0/1/33", "NOTE 3. Patching at B-14 is by others. Installer not assigned.");
  exact("1/1/11", "A. Door operator DO-3 is owner-furnished and contractor-installed.");
  exact("1/1/14", "A. Carry an allowance of $1,850 for the revised power transfer.");
  exact("1/2/8", "A. EF-7 is a long-lead item. Allow 12 weeks for delivery after approval.");
  exact("1/2/9", "B. Order vibration isolators after shop drawing approval.");
  exact("1/2/14", "A. Late delivery of EF-7 may delay the ceiling inspection by 5 days.");
  expect(lookup.get("1/1/11").section).toBe("08 71 00");
  expect(lookup.get("1/2/8").section).toBe("23 34 23");
  expect(lookup.get("1/2/19").section).toBeUndefined();

  // Every citation must resolve to an unchanged line, including its origin.
  for (const result of [...findings, ...links]) {
    expect(result.evidence.length).toBeGreaterThan(0);
    for (const line of result.evidence) expect(line).toEqual(lookup.get(key(line)));
  }
  expect(answers.map(key)).toEqual(["1/2/8", "1/1/11", "1/1/8", "1/1/14"]);
  const linked = links.map((l) => l.evidence.map(key));
  expect(linked).toContainEqual(["0/1/36", "1/1/5"]);
  expect(linked).toContainEqual(["0/1/37", "0/2/21"]);
  expect(linked).toContainEqual(["0/1/38", "0/3/18"]);
  expect(linked).toContainEqual(["0/1/39"]);
  expect(linked).toContainEqual(["0/2/30", "1/2/5"]);
  expect(linked).toContainEqual(["0/2/31", "0/1/18"]);
  // A-601 exists but has no detail 5. Only the sheet heading can be cited.
  expect(linked).toContainEqual(["0/3/37", "0/1/18"]);
  expect(linked).toContainEqual(["0/3/38", "1/1/5"]);
  expect(linked).toContainEqual(["1/1/16", "0/3/18"]);
  expect(linked).toContainEqual(["1/2/12", "0/2/21"]);
  expect(linked).toHaveLength(10);
  expect(
    links
      .filter((l) => /missing/i.test(l.title))
      .map((l) => l.value)
      .sort(),
  ).toEqual(["2/S-701", "5/A-601"]);

  const sources = (category) =>
    findings
      .filter((f) => f.category === category)
      .map((f) => key(f.evidence[0]))
      .sort();
  expect(sources("note")).toEqual(["0/1/31", "0/1/32", "0/1/33", "0/2/27", "0/3/34", "0/3/35", "0/3/36"]);
  expect(sources("scope")).toContain("0/1/33");
  expect(sources("constructability")).toContain("0/1/32");
  expect(sources("coordination")).toEqual(["0/1/31", "0/3/34"]);
  expect(sources("responsibility")).toEqual(["1/1/11", "1/1/12", "1/2/11"]);
  expect(sources("owner")).toEqual(["1/1/11"]);
  expect(sources("procurement")).toContain("1/2/9");
  expect(sources("lead")).toEqual(["1/2/8"]);
  expect(sources("schedule")).toContain("1/2/14");
  // The manual explicitly excludes shop drawings and extra cost for stock fasteners.
  expect(sources("submittal")).toEqual(["1/1/8", "1/1/9"]);
  expect(sources("cost")).toEqual(["1/1/14"]);
});
