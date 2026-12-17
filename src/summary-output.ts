import type { Fact, SummarySheet } from "./summary-evidence.js";
import { sourceLabel } from "./summary-evidence.js";
import { csvLine, printable } from "./spreadsheet.js";

export function summaryCSV(
  rows: SummarySheet[],
  decisions: Map<string, string>,
  headline: Fact[],
  highlights: Fact[],
) {
  const output: string[] = [
    csvLine([
      "Record",
      "ID",
      "Finding",
      "Review",
      "Role",
      "File",
      "Page",
      "Printed sheet",
      "Printed revision",
      "Line",
      "Method",
      "Literal source",
      "PDF fingerprint",
      "Crop (pt)",
      "Rotation",
      "Registration",
      "Region bounds (px, top left)",
      "Raster width",
      "Raster height",
      "Truncated",
      "Cautions",
    ]),
  ];
  const add = (type: string, f: Fact, row?: SummarySheet, region = "") => {
    for (const c of f.sources)
      output.push(
        csvLine([
          type,
          f.id,
          f.text,
          decisions.get(f.id) ?? "Unreviewed",
          c.role,
          c.file,
          c.page,
          c.sheet,
          c.rev,
          c.line?.line ?? "",
          c.line ? (c.line.ocr ? "OCR" : "Native text") : "",
          c.line?.text ?? "",
          c.fingerprint,
          c.crop.join(" "),
          c.rotation,
          row?.registration ?? "",
          region,
          row?.page.width ?? "",
          row?.page.height ?? "",
          row?.page.truncated ? "Yes" : "",
          row?.cautions.join(" ") ?? "",
        ]),
      );
  };
  for (const f of headline) add("Meeting", f);
  for (const f of highlights) add("Qwen highlight", f);
  for (const r of rows) {
    add("Sheet", r.statement, r);
    for (const f of r.details) add("Evidence", f, r);
    for (const [i, g] of r.page.regions.entries())
      add(
        "Region",
        {
          ...r.statement,
          id: r.statement.id + "-R" + (i + 1),
          text: g.kind + " linework · " + g.added + " added / " + g.removed + " removed pixels",
        },
        r,
        [g.x, g.y, g.w, g.h].join(" "),
      );
  }
  return new Blob(["\ufeff", output.join("\r\n"), "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
}

export async function summaryPDF(
  rows: SummarySheet[],
  decisions: Map<string, string>,
  headline: Fact[],
  highlights: Fact[],
  signal: AbortSignal,
) {
  const { PDFDocument, StandardFonts, rgb }: typeof import("pdf-lib") = await import(
    new URL("./vendor/pages.js", import.meta.url).href
  );
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle("Plan Review | Addendum change brief");
  doc.setCreator("Plan Review");
  const charset = new Set(font.getCharacterSet());
  let page = doc.addPage([612, 792]),
    y = 745;
  const ink = rgb(0.1, 0.18, 0.25),
    accent = rgb(0.06, 0.34, 0.55);
  function header() {
    page.drawRectangle({ x: 0, y: 761, width: 612, height: 31, color: ink });
    page.drawText("PLAN REVIEW    /    ADDENDUM CHANGE BRIEF", {
      x: 34,
      y: 772,
      font,
      size: 10,
      color: rgb(1, 1, 1),
    });
    page.drawText("Review against issued drawings     /     " + doc.getPageCount(), {
      x: 34,
      y: 24,
      font,
      size: 8,
      color: ink,
    });
  }
  header();
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d")!;
  async function write(s: string, heading = false) {
    const size = heading ? 13 : 10;
    const supported = (v: string) => Array.from(v).every((c) => charset.has(c.codePointAt(0)!));
    ctx.font = size + "px sans-serif";
    const width = (v: string) => (supported(v) ? font.widthOfTextAtSize(v, size) : ctx.measureText(v).width);
    async function line(v: string) {
      signal.throwIfAborted();
      if (y < 52) {
        page = doc.addPage([612, 792]);
        y = 741;
        header();
      }
      if (supported(v))
        page.drawText(v, {
          x: 34,
          y,
          font,
          size,
          color: heading ? accent : ink,
        });
      else {
        // Browser fonts preserve literal Unicode dimensions and project names.
        canvas.width = 1088;
        canvas.height = (size + 7) * 2;
        ctx.scale(2, 2);
        ctx.font = size + "px sans-serif";
        ctx.fillStyle = "#182d40";
        ctx.fillText(v, 0, size);
        const png = await doc.embedPng(canvas.toDataURL("image/png"));
        page.drawImage(png, { x: 34, y: y - 7, width: 544, height: size + 7 });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      y -= size + 5;
    }
    let part = "";
    for (const word of printable(s).split(/\s+/)) {
      if (part && width(part + " " + word) > 540) {
        await line(part);
        part = "";
      }
      if (width(word) > 540) {
        for (const char of word) {
          if (width(part + char) > 540) {
            await line(part);
            part = "";
          }
          part += char;
        }
      } else part += (part ? " " : "") + word;
    }
    if (part) await line(part);
  }
  async function finding(f: Fact) {
    await write(f.id + "  " + f.text + "  [" + (decisions.get(f.id) ?? "Unreviewed") + "]");
    for (const s of f.sources) {
      await write(sourceLabel(s));
      if (s.line) await write(s.line.text);
    }
  }
  await write("Meeting summary", true);
  const compared = rows.filter((r) => r.compared).length;
  const pages = rows.length === 1 ? "page" : "pages";
  const comparisons = compared === 1 ? "comparison" : "comparisons";
  await write(`${rows.length} incoming ${pages}. ${compared} visual ${comparisons}.`);
  for (const f of headline) await finding(f);
  if (highlights.length) {
    await write("Qwen3 meeting highlights", true);
    for (const f of highlights) await finding(f);
  }
  await write("Sheet register", true);
  for (const r of rows) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
    await write("Page " + r.page.incomingPage + "   /   " + r.page.id + "   /   " + r.status, true);
    await finding(r.statement);
    for (const f of r.details) await finding(f);
    if (r.cautions.length) await write(r.cautions.join(" "));
    if (r.compared)
      await write(
        r.page.alignment +
          " · " +
          r.page.regions.length +
          (r.page.truncated ? "+" : "") +
          " change regions. Region bounds and registration are in the CSV.",
      );
  }
  signal.throwIfAborted();
  return new Blob([new Uint8Array(await doc.save())], {
    type: "application/pdf",
  });
}
