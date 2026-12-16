import type { PDFFont, PDFPage, RGB } from "pdf-lib";
import type { IssueRow, Report } from "./issue-types.js";
import { type Cell, csvLine, printable, sheetStart, workbook, xmlRow } from "./spreadsheet.js";

// Build from the filtered snapshot only. Never serialize the drawing, embedded
// images, private IDs or any other field on the underlying markup.
const state = (row: IssueRow) => (row.closed ? "Closed" : "Open");
const amount = (total: number) => total.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tooLarge = () => Error("Report too large. Narrow the selection and export in smaller groups.");
const preferCSV = () => Error("This report exceeds Excel XML limits. Use CSV or a smaller selection.");
const pdfLimit = () => Error("This selection is too large for a PDF. Use CSV or narrow the selection.");
async function yieldTask(signal?: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal?.throwIfAborted();
}

type Totals = { count: number; open: number; punch: number; cents: number };
function summary(report: Report) {
  const empty = (): Totals => ({ count: 0, open: 0, punch: 0, cents: 0 });
  const totals = empty(),
    groups = new Map<string, Totals>();
  const by = report.columns.find((c) => c.key === report.legend.by);
  if (!by) throw Error("Choose a valid legend field.");
  for (const row of report.rows) {
    const key = String(row.cells[by.key] ?? "");
    const group = groups.get(key) ?? empty();
    const cents = Math.round(Number(row.cells.total) * 100);
    for (const target of [totals, group]) {
      target.count++;
      if (!row.closed) target.open++;
      if (row.issue.punch) target.punch++;
      target.cents += cents;
      if (!Number.isSafeInteger(target.cents) || target.cents > 999999999999999)
        throw Error("Issue cost total too large for an exact report. Export smaller groups.");
    }
    groups.set(key, group);
  }
  return { totals, groups, by: by.label };
}

async function spreadsheet(report: Report, xml: boolean, signal?: AbortSignal) {
  const { rows, file, columns, filter } = report;
  const data: string[] = [];
  let size = 0;
  const append = (line: string) => {
    size += line.length;
    if (size > 32 * 1024 * 1024) throw tooLarge();
    data.push(line);
  };
  function check(cells: Cell[]) {
    if (cells.some((v) => typeof v === "number" && !Number.isFinite(v)))
      throw Error("Invalid numeric value in the report.");
    if (xml && cells.some((v) => typeof v === "string" && v.length > 32767)) throw preferCSV();
    return cells;
  }
  const header = check(["Document", "Filter", "State", ...columns.map((c) => c.label)]);
  const cost = columns.findIndex((c) => c.key === "total") + 3;
  if (xml) {
    const { by, totals, groups } = summary(report);
    if (rows.length > 65535 || groups.size > 65534 || header.length > 256) throw preferCSV();
    const metrics = ["Count", "Open", "Closed", "Punch", "Total cost (USD)"];
    const key = by.normalize("NFKC").trim().toLowerCase();
    const groupHeader = metrics.some((label) => label.toLowerCase() === key) ? "Group · " + by : by;
    append(sheetStart("Summary", [210, 65, 65, 65, 65, 125], [groupHeader, ...metrics]));
    function tally(label: string, t: Totals) {
      append(xmlRow(check([label, t.count, t.open, t.count - t.open, t.punch, t.cents / 100])));
    }
    for (const [label, t] of groups) tally(label, t);
    tally("All issues", totals);
    append("</Table></Worksheet>");
    append(sheetStart("Context", [105, 410], ["Field", "Value"]));
    for (const pair of [
      ["Document", file],
      ["Filter", filter],
      ["Legend", report.legend.title],
      ["Group by", by],
    ])
      append(xmlRow(check(pair), false, -1));
    append("</Table></Worksheet>");
    append(
      sheetStart(
        "Details",
        [
          180,
          165,
          68,
          ...columns.map((c) => (c.key === "comments" || c.key === "description" ? 300 : 125)),
        ],
        header.map(String),
      ),
    );
  } else append("\ufeff" + csvLine(header) + "\r\n");
  for (const [i, row] of rows.entries()) {
    if (i && i % 500 === 0) await yieldTask(signal);
    const values = check([file, filter, state(row), ...columns.map((c) => row.cells[c.key] ?? "")]);
    append(xml ? xmlRow(values, false, cost) : csvLine(values) + "\r\n");
  }
  signal?.throwIfAborted();
  return xml ? workbook(data) : new Blob(data, { type: "text/csv;charset=utf-8" });
}

async function pdfReport(report: Report, signal?: AbortSignal) {
  const { by, totals, groups } = summary(report);
  const { PDFDocument, StandardFonts, rgb }: typeof import("pdf-lib") = await import(
    new URL("./vendor/pages.js", import.meta.url).href
  );
  signal?.throwIfAborted();
  const doc = await PDFDocument.create();
  doc.setTitle("Plan Review | Issue register");
  doc.setCreator("Plan Review");
  const regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.08, 0.16, 0.25),
    ink = rgb(0.12, 0.18, 0.25),
    blue = rgb(0.06, 0.31, 0.51),
    light = rgb(0.93, 0.96, 0.98),
    rule = rgb(0.8, 0.85, 0.9),
    muted = rgb(0.3, 0.38, 0.46),
    white = rgb(1, 1, 1);
  const left = 34,
    right = 578,
    bottom = 752;
  let page: PDFPage,
    y = 0,
    pixels = 0;
  const charset = new Set(regular.getCharacterSet());
  const widths = new Map<string, number>();
  // Helvetica uses WinAnsi. Retain selectable text there. For other scripts,
  // render just the affected lines with installed browser fonts at 3x.
  const supported = (s: string) => Array.from(s).every((c) => charset.has(c.codePointAt(0)!));
  let brush: CanvasRenderingContext2D | null = null;
  function canvas() {
    if (!brush) {
      if (typeof document === "undefined")
        throw Error("This PDF needs browser fonts. Export CSV to retain Unicode.");
      brush = document.createElement("canvas").getContext("2d", { alpha: false });
      if (!brush) throw Error("Unable to render report text. Export CSV to retain Unicode.");
    }
    brush.font = "30px sans-serif";
    return brush;
  }
  function width(s: string) {
    if (!supported(s)) return canvas().measureText(s).width / 3;
    let value = 0;
    for (const c of s) {
      let w = widths.get(c);
      if (w === undefined) {
        w = regular.widthOfTextAtSize(c, 10);
        widths.set(c, w);
      }
      value += w;
    }
    return value;
  }
  function text(
    value: string,
    x: number,
    baseline: number,
    font: PDFFont = regular,
    size = 10,
    color = ink,
  ) {
    page.drawText(value, { font, x, y: 792 - baseline, size, color });
  }
  function bar(x: number, top: number, w: number, h: number, color: RGB) {
    page.drawRectangle({ x, y: 792 - top - h, width: w, height: h, color });
  }
  async function newPage() {
    signal?.throwIfAborted();
    const n = doc.getPageCount() + 1;
    if (n > 400) throw pdfLimit();
    if (n % 6 === 0) await yieldTask(signal);
    page = doc.addPage([612, 792]);
    bar(0, 0, 612, 50, navy);
    text("PLAN REVIEW", left, 31, bold, 12, white);
    text("Issue register", 145, 31, regular, 12, white);
    text("Page " + n, 525, 31, bold, 10, white);
    bar(left, 764, right - left, 0.8, rule);
    text(
      "Plan Review    /    Visible markups in this export    /    Verify against the source drawing",
      left,
      779,
      regular,
      8,
      muted,
    );
    y = 68;
  }
  // Wrap on words, then graphemes for a long token. Widths for ordinary
  // letters omit kerning because PDF drawText does not apply it.
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  function* wrap(s: string, w: number) {
    for (const line of s.split(/\r\n?|\n/)) {
      let current = "";
      for (const word of printable(line).normalize("NFC").split(/\s+/)) {
        if (!word) continue;
        const next = current ? current + " " + word : word;
        if (width(next) <= w) {
          current = next;
          continue;
        }
        if (current) yield current;
        if (width(word) <= w) {
          current = word;
          continue;
        }
        current = "";
        for (const { segment } of segmenter.segment(word)) {
          if (current && width(current + segment) > w) {
            yield current;
            current = "";
          }
          current += segment;
        }
      }
      yield current;
    }
  }
  async function line(s: string, x: number, w: number) {
    if (!s) return;
    if (supported(s)) {
      text(s, x, y + 10);
      return;
    }
    const ctx = canvas(),
      c = ctx.canvas;
    c.width = Math.ceil(w * 3);
    c.height = 45;
    pixels += c.width * c.height;
    if (pixels > 32_000_000) throw pdfLimit();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = "30px sans-serif";
    ctx.fillStyle = "#1f2e40";
    ctx.fillText(s, 0, 31, c.width);
    const image = await doc.embedPng(c.toDataURL("image/png"));
    await image.embed();
    page.drawImage(image, { x, y: 792 - y - 15, width: w, height: 15 });
  }
  async function ensure(h: number, repeat?: () => void) {
    if (y + h <= bottom) return;
    await newPage();
    repeat?.();
  }
  async function field(name: string, value: string, repeat?: () => void) {
    const names = wrap(name, 130),
      values = wrap(value, 394);
    for (;;) {
      const a = names.next(),
        b = values.next();
      if (a.done && b.done) break;
      await ensure(16, repeat);
      if (!a.done && supported(a.value)) text(a.value, left + 4, y + 10, regular, 10, muted);
      else if (!a.done) await line(a.value, left + 4, 130);
      if (!b.done) await line(b.value, left + 148, 394);
      y += 16;
    }
  }
  await newPage();
  await field("Document", report.file);
  await field("Filter", report.filter);
  await field("Legend", report.legend.title);
  await field("Grouped by", by);
  function headings() {
    bar(left, y, right - left, 20, navy);
    ["Group", "Count", "Open", "Closed", "Punch", "Total USD"].forEach((s, i) => {
      text(s, [38, 267, 316, 361, 413, 462][i], y + 14, bold, 9, white);
    });
    y += 23;
  }
  await ensure(42);
  headings();
  for (const [key, t] of [...groups, ["All issues", totals] as const]) {
    let first = true;
    for (const part of wrap(key || "(blank)", 222)) {
      await ensure(17, headings);
      if (first) {
        const nums = [t.count, t.open, t.count - t.open, t.punch];
        nums.forEach((n, i) => {
          text(String(n), [267, 316, 361, 413][i], y + 10, bold, 9, blue);
        });
        text(amount(t.cents / 100), 462, y + 10, bold, 9, blue);
        first = false;
      }
      await line(part, left + 4, 222);
      y += 16;
    }
    bar(left, y, right - left, 0.5, rule);
    y += 4;
  }
  for (const row of report.rows) {
    const tag = (continued = false) => {
      bar(left, y, right - left, 22, light);
      text(
        "Issue #" + row.cells.number + (continued ? "   (continued)" : ""),
        left + 6,
        y + 15,
        bold,
        11,
        navy,
      );
      text("Page " + row.page, 218, y + 15, bold, 10, blue);
      text(state(row) + (row.issue.punch ? "   /   Punch" : ""), 312, y + 15, bold, 10, blue);
      text(amount(Number(row.cells.total)), 462, y + 15, bold, 9, navy);
      y += 26;
    };
    y += 8;
    await ensure(74);
    tag();
    for (const { key, label } of report.columns) {
      const value = row.cells[key];
      if (key === "number" || key === "page" || key === "total" || value === undefined || value === "")
        continue;
      await field(label, String(value), () => tag(true));
    }
  }
  signal?.throwIfAborted();
  const bytes = await doc.save();
  signal?.throwIfAborted();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export async function issueReport(
  format: "pdf" | "csv" | "xml",
  report: Report,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  if (!report.rows.length) throw Error("No visible issues match this filter.");
  let units = 0;
  for (const row of report.rows) {
    for (const c of report.columns) units += String(row.cells[c.key] ?? "").length + 1;
    if (units > 16_000_000) throw tooLarge();
    if (format === "pdf" && units > 1_000_000) throw pdfLimit();
  }
  return format === "pdf" ? pdfReport(report, signal) : spreadsheet(report, format === "xml", signal);
}
