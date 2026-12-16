import { test, expect } from "@playwright/test";
import { extract } from "../dist/insight-rules.js";

const make = (text, line, extra = {}) =>
  Object.freeze({
    doc: 0,
    page: 3,
    line,
    ocr: false,
    sheet: "P-301",
    rev: "4",
    text,
    ...extra,
  });
const rows = (...strings) => strings.map((s, i) => make(s, i + 1));
const topic = (findings, category) => findings.filter((f) => f.category === category);
const numbers = (findings, category) => topic(findings, category).map((f) => f.evidence[0].line);

test("Extraction · separate furnishing, installation and uncertain scope", () => {
  const sources = rows(
    "NOTE 8. Chiller CH-8 is owner-furnished and contractor-installed.",
    "Heat pump HP-14 is contractor-furnished and owner-installed.",
    "OFCI eyewash EW-4.",
    "Motor starter to be furnished by the owner.",
    "Coordinate the condensate route with the plumbing trade.",
    "Roof penetration sealing by others. Installer unassigned.",
    "Verify access for coil removal and 900 mm maintenance clearance.",
    "The piping subcontractor shall connect both isolation valves.",
    "Owner inspection is not an assignment.",
    "Controls will not be furnished by the owner.",
    "The revised bid does not exclude the insulation.",
    "No exclusions apply.",
    "Coordinate system is project north.",
    "Coordination review",
  );
  const findings = extract(sources, 100);
  expect(numbers(findings, "owner")).toEqual([1, 3, 4]);
  expect(numbers(findings, "responsibility")).toEqual([1, 2, 3, 4, 8]);
  expect(numbers(findings, "scope")).toEqual([6]);
  expect(numbers(findings, "coordination")).toEqual([5]);
  expect(numbers(findings, "constructability")).toEqual([7]);
  expect(topic(findings, "owner")[0].value).toContain("owner-furnished and contractor-installed");
  expect(topic(findings, "responsibility")[1].value).toContain(
    "contractor-furnished and owner-installed",
  );
  for (const f of findings) {
    expect(f.evidence).toHaveLength(1);
    expect(f.evidence[0]).toBe(sources[f.evidence[0].line - 1]);
    expect(f.title.length).toBeLessThanOrEqual(65);
    expect(f.question.length).toBeGreaterThan(25);
  }
});

test("Extraction · cost, order, timing and explicitly long-lead material remain distinct", () => {
  const findings = extract(
    rows(
      "1.02 ALLOWANCES",
      "A. Cash allowance of $12,450.75 for fire alarm programming.",
      "No additional charge or cost impact is expected.",
      "Release dampers for fabrication only after approval.",
      "B. Order acoustic panels after shop drawing approval.",
      "Emergency generator G-9 is a long‑lead item. Allow 16 weeks for delivery.",
      "Typical lead time = 8 working days.",
      "Do not order spare belts.",
      "Allow 7 days for concrete curing.",
      "Equipment schedule on sheet M-310.",
      "Delayed switchgear may delay testing by 2 weeks.",
      "No delay to testing is anticipated.",
      "This purchase is not a long-lead item.",
      "Issue a change order for the revision.",
      "The controls schedule does not change.",
    ),
    100,
  );
  expect(numbers(findings, "cost")).toEqual([2]);
  expect(topic(findings, "cost")[0].value).toContain("$12,450.75");
  expect(numbers(findings, "procurement")).toEqual([4, 5, 6, 7]);
  expect(numbers(findings, "lead")).toEqual([6]);
  expect(topic(findings, "lead")[0].value).toContain("16 weeks");
  expect(topic(findings, "procurement")[3].value).toContain("8 working days");
  expect(numbers(findings, "schedule")).toEqual([4, 5, 6, 9, 11]);
  expect(topic(findings, "schedule").at(-1).value).toContain("2 weeks");
  expect(numbers(findings, "submittal")).toEqual([]);
});

test("Extraction · identify submittal items, preserve exclusions and end heading context", () => {
  const sources = rows(
    "1.04 ACTION SUBMITTALS",
    "A. Product data for each valve.",
    "B. Shop drawings for equipment supports.",
    "C. Finish samples for grilles.",
    "D. Shop drawings are not required for standard anchors.",
    "E. Do not submit duplicate samples.",
    "F. Record drawings waived. Submit pressure test reports.",
    "1.05 INSTALLATION",
    "A. Shop drawings for reference only.",
    "B. Check fastener sizes against approved shop drawings.",
    "C. Submit manufacturer certificates before installation.",
    "D. Provide product data and wiring diagrams.",
    "E. Shop drawings",
    "are no longer required for stock accessories.",
  );
  sources.push(make("Shop drawings index.", 1, { page: 4 }));
  const result = extract(sources, 100);
  expect(numbers(result, "submittal")).toEqual([2, 3, 4, 7, 11, 12]);
  const request = topic(result, "submittal")[3];
  expect(request.value).toBe("Submit pressure test reports.");
  expect(request.evidence[0].text).toContain("Record drawings waived.");
  expect(extract(rows("SUBMITTALS").concat(make("Samples for display.", 1, { doc: 1 })), 100)).toEqual(
    [],
  );
});

test("Extraction · preserve cited wrapped notes, OCR and page boundaries within the result cap", () => {
  const sources = rows(
    "GENERAL NOTES",
    "1. COORDINATE CURBS AND OPENINGS WITH",
    "MECHANICAL TRADES.",
    "2. ROOF WARRANTY BY OTHERS.",
    "PLAN KEYNOTES",
    "01 ISOLATION PAD",
    "02 NEW DRAIN",
    "03 CHECK LOCATION WITH",
  );
  sources.push(make("Electrical contractor shall install switch.", 9, { page: 4 }));
  sources.push(make("NOTE 81. Verify field dimensions.", 10, { page: 4, ocr: true }));
  sources.push(make("NOTE 81. Verify field dimensions.", 11, { page: 4, ocr: true }));
  sources.push(make("NOTE 81. Verify field dimensions.", 1, { page: 5, ocr: true }));
  const result = extract(sources, 100);
  const notes = topic(result, "note");
  expect(numbers(result, "note")).toEqual([2, 4, 6, 7, 8, 10, 1]);
  expect(notes[0].evidence).toEqual([sources[1], sources[2]]);
  expect(notes[4].evidence).toEqual([sources[7]]);
  expect(notes[5].evidence[0].ocr).toBe(true);
  expect(notes[6].evidence[0].page).toBe(5);
  expect(extract(sources, 0)).toEqual([]);
  expect(extract(sources, -1)).toEqual([]);
  expect(extract([], 100)).toEqual([]);
  const many = Array.from({ length: 300 }, (_, i) => make(`NOTE ${i + 1}. Keep trench open.`, i + 1));
  many.push(make("Transformers are long-lead equipment.", 301));
  const capped = extract(many, 4);
  expect(capped).toHaveLength(4);
  expect(numbers(capped, "lead")).toEqual([301]);
  expect(extract(many, 4)).toEqual(capped);
});

test("Extraction · compact register fields and administrative duties", () => {
  const list = extract(
    rows(
      "Submittal: Factory wiring diagrams.",
      "SUBMITTALS: Product data and samples.",
      "Submittals: None.",
      "Due 2027-01-04.",
      "Delivery on March 5, 2027.",
      "Owner shall provide access to the premises.",
      "Electrical permits by electrical contractor.",
      "Costs: TBD",
      "The cost impact is nil.",
      "Schedule impact: None.",
      "Owner to provide chiller CH-9.",
    ),
    100,
  );
  expect(numbers(list, "submittal")).toEqual([1, 2]);
  expect(numbers(list, "schedule")).toEqual([4, 5]);
  expect(numbers(list, "owner")).toEqual([11]);
  expect(numbers(list, "responsibility")).toEqual([6, 7, 11]);
  expect(numbers(list, "cost")).toEqual([8]);
});
