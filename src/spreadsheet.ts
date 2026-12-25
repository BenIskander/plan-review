import { field } from "./review.js";

export type Cell = string | number;

// Keep each value on one physical line and remove characters invalid in XML.
export function printable(s: string) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: spreadsheet exports exclude control characters.
  return s.toWellFormed().replace(/[\x00-\x1f\ufffe\uffff]/g, " "); // eslint-disable-line no-control-regex -- Strip XML control bytes.
}

export function csvLine(cells: Cell[]) {
  return cells.map((cell) => field(printable(String(cell)))).join(",");
}

function xmlText(s: string) {
  return printable(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// SpreadsheetML 2003 has typed cells. All user text, including the construction
// formula, is literal String data. No spreadsheet formula or external links.
export function xmlRow(values: Cell[], header = false, costIndex = values.length - 1) {
  const cells = values.map((value, index) => {
    const numeric = typeof value === "number";
    const type = numeric ? "Number" : "String";
    const style = header ? ' ss:StyleID="Header"' : index === costIndex ? ' ss:StyleID="Cost"' : "";
    return (
      "<Cell" +
      style +
      '><Data ss:Type="' +
      type +
      '">' +
      (numeric ? String(value) : xmlText(value)) +
      "</Data></Cell>"
    );
  });
  return "<Row>" + cells.join("") + "</Row>";
}

export function sheetStart(name: string, widths: number[], headers: string[]) {
  const sizes = widths.map((w) => '<Column ss:Width="' + w + '"/>').join("");
  return '<Worksheet ss:Name="' + name + '"><Table>' + sizes + xmlRow(headers, true);
}

export function workbook(xml: string[]) {
  return new Blob(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?mso-application progid="Excel.Sheet"?>',
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
      '<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#21506B" ss:Pattern="Solid"/></Style>',
      '<Style ss:ID="Cost"><NumberFormat ss:Format="#,##0.00"/></Style></Styles>',
      ...xml,
      "</Table></Worksheet></Workbook>",
    ],
    { type: "application/vnd.ms-excel" },
  );
}
