import { field } from "./review.js";
import type { Group, Item, Measure, Row } from "./takeoff-types.js";

// Leave room for integer cents and guard the precision of exported numbers.
const limit = 1e12;
const decimal = (n: number) => Number(n.toPrecision(15));
const cents = (n: number) => Math.round(decimal(n * 100));

function amount(n: number, label: string) {
  if (!Number.isFinite(n) || n < 0 || n > limit) {
    throw new Error(label + " must be between 0 and 1 trillion.");
  }
  return n;
}

// Preserve exact decimals through the entire expression. Rounding a floating
// point difference can otherwise turn three intervals into four at ceil().
type Fraction = { n: bigint; d: bigint };
const precisionLimit = 10n ** 120n;

function fraction(n: bigint, d = 1n): Fraction {
  if (!d) throw new Error("A formula cannot divide by zero.");
  if (d < 0n) return fraction(-n, -d);
  const magnitude = n < 0n ? -n : n;
  if (magnitude > BigInt(limit) * d) {
    throw new Error("Formula value out of range. Keep each step within ±1 trillion.");
  }
  let a = magnitude;
  let b = d;
  while (b) [a, b] = [b, a % b];
  // Keep reduced operands small and the final conversion to Number finite.
  if (d / a > precisionLimit || magnitude / a > precisionLimit) {
    throw new Error("Formula precision exceeded. Simplify the expression.");
  }
  return { n: n / a, d: d / a };
}

function fromDecimal(text: string): Fraction {
  // Only canonical measurements can include a scientific exponent.
  const [mantissa, exponent = "0"] = text.split("e");
  const [whole, part = ""] = mantissa.split(".");
  const power = Number(exponent) - part.length;
  const digits = BigInt(whole + part);
  return power < 0 ? fraction(digits, 10n ** BigInt(-power)) : fraction(digits * 10n ** BigInt(power));
}

// Grammar is limited to decimal literals, measurements, arithmetic and
// ceil/floor. The source limit bounds both work and recursion depth.
function evaluate(source: string, vars: Record<string, number>) {
  if (source.length > 200) throw new Error("Use a formula of at most 200 characters.");
  const scan = /\s*(\d+(?:\.\d*)?|\.\d+|[a-zA-Z_]\w*|[()+*/-])/y;
  const invalid = () =>
    new Error(
      "Check the formula. Use numbers, measurement variables, + - * /, parentheses, ceil or floor.",
    );
  function next(): string {
    if (scan.lastIndex === source.length) return "";
    const match = scan.exec(source);
    if (!match) throw invalid();
    return match[1];
  }
  let token = next();
  function take() {
    const current = token;
    token = next();
    return current;
  }
  function atom(): Fraction {
    const t = take();
    if (t === "(" || t === "ceil" || t === "floor") {
      if (t !== "(" && take() !== "(") throw invalid();
      const value = sum();
      if (take() !== ")") throw invalid();
      if (t === "(") return value;
      const { n, d } = value;
      const remainder = n % d;
      // BigInt truncates toward zero. Adjust only in the requested direction.
      const adjust = t === "ceil" && remainder > 0n ? 1n : t === "floor" && remainder < 0n ? -1n : 0n;
      return fraction(n / d + adjust);
    }
    if (/^[.\d]/.test(t)) return fromDecimal(t);
    // Match the precision exported in the variables column.
    if (Object.hasOwn(vars, t)) {
      const value = vars[t];
      if (!Number.isFinite(value) || Math.abs(value) > limit)
        throw new Error("Measurement variable out of range.");
      return fromDecimal(value.toPrecision(15));
    }
    if (/^[a-zA-Z_]/.test(t))
      throw new Error("Unknown variable. Available here: " + Object.keys(vars).join(", ") + ".");
    throw invalid();
  }
  function factor() {
    if (token !== "-") return atom();
    take();
    const { n, d } = atom();
    return { n: -n, d };
  }
  function product() {
    let value = factor();
    while (token === "*" || token === "/") {
      const op = take();
      const b = factor();
      value =
        op === "*" ? fraction(value.n * b.n, value.d * b.d) : fraction(value.n * b.d, value.d * b.n);
    }
    return value;
  }
  function sum(): Fraction {
    let value = product();
    while (token === "+" || token === "-") {
      const op = take();
      const b = product();
      value = fraction(value.n * b.d + (op === "+" ? b.n : -b.n) * value.d, value.d * b.d);
    }
    return value;
  }
  const result = sum();
  if (token) throw invalid();
  return Number(result.n) / Number(result.d);
}

export function priceRow(
  document: string,
  page: number,
  sheet: string,
  item: Item,
  measure: Measure,
): Row {
  if (!item.name.trim()) throw new Error("Name this takeoff before pricing.");
  const base = amount(measure.value, "Measured value");
  const price = amount(item.price, "Unit price");
  const formula = item.formula.trim();
  const unit = formula ? item.material.trim() : measure.unit;
  if (!unit) throw new Error("Enter the formula output unit, such as bags or boxes.");
  const result = formula ? evaluate(formula, { ...measure.vars, base }) : base;
  const quantity = decimal(amount(result, "Quantity"));
  // Respect fractional unit rates. Round once per line, then total in cents.
  const cost = cents(amount(quantity * price, "Extended cost")) / 100;
  // Do not silently turn a picked 30.000003 ft into exactly 30 ft. Detect
  // estimates that would change materially when using visible precision.
  let warning: string | undefined;
  if (formula) {
    const inputs = { ...measure.vars, base };
    const displayed = Object.fromEntries(
      Object.entries(inputs).map(([k, v]) => [k, Number(v.toPrecision(6))]),
    );
    let nominal: number | undefined;
    try {
      nominal = evaluate(formula, displayed);
    } catch {
      /* The rounded divisor may be zero. */
    }
    if (
      nominal === undefined ||
      Math.abs(nominal - quantity) > Math.max(1e-5, Math.abs(quantity) * 1e-5) ||
      Math.abs(nominal - quantity) >= 0.5
    ) {
      const values = Object.entries(inputs)
        .filter(([k]) => new RegExp("\\b" + k + "\\b").test(formula))
        .map(([k, v]) => k + "=" + decimal(v))
        .join(", ");
      warning =
        "Check precision. " +
        values +
        ". Rounded inputs give " +
        (nominal === undefined ? "an invalid calculation" : decimal(nominal) + " " + unit) +
        ". Full inputs give " +
        quantity +
        " " +
        unit +
        ".";
    }
  }
  return { document, page, sheet, item, measure, quantity, unit, cost, warning };
}

export function summarize(rows: Row[]): Group[] {
  type Accumulator = Omit<Group, "cost"> & { carry: number; cents: number };
  const groups = new Map<string, Accumulator>();
  let total = 0;
  for (const row of rows) {
    const name = row.item.name.trim();
    const unit = row.unit;
    const key = JSON.stringify([name, unit]);
    const group = groups.get(key) ?? { name, unit, quantity: 0, carry: 0, cents: 0 };
    // Compensate for rounding when many small quantities share a unit.
    const addend = row.quantity - group.carry;
    const sum = amount(group.quantity + addend, "Combined quantity");
    group.carry = sum - group.quantity - addend;
    group.quantity = sum;
    const line = Math.round(row.cost * 100);
    total += line;
    amount(total / 100, "Total cost");
    group.cents += line;
    groups.set(key, group);
  }
  return Array.from(groups.values(), ({ name, unit, quantity, cents }) => ({
    name,
    unit,
    quantity: decimal(quantity),
    cost: cents / 100,
  }));
}

type Cell = string | number;
const columns = [
  "document",
  "page",
  "sheet",
  "item_id",
  "name",
  "kind",
  "scale",
  "measured",
  "measure_unit",
  "detail",
  "cutouts",
  "variables",
  "formula",
  "quantity",
  "unit",
  "unit_price",
  "extended_cost",
];

function details(row: Row): Cell[] {
  const { item, measure } = row;
  const vars = Object.entries(measure.vars)
    .map(([key, value]) => key + "=" + decimal(value))
    .join(", ");
  return [
    row.document,
    row.page,
    row.sheet,
    item.id,
    item.name.trim(),
    item.kind,
    measure.scale,
    decimal(measure.value),
    measure.unit,
    [measure.detail, row.warning].filter(Boolean).join(" · "),
    item.holes.length,
    vars,
    item.formula.trim(),
    row.quantity,
    row.unit,
    item.price,
    row.cost,
  ];
}

// Keep each value on one physical line and remove characters invalid in XML.
function printable(s: string) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: spreadsheet exports exclude control characters.
  return s.toWellFormed().replace(/[\x00-\x1f\ufffe\uffff]/g, " ");
}

export function takeoffCSV(rows: Row[]): string {
  const lines = [columns.join(",")];
  for (const row of rows) {
    const values = details(row).map((cell) => field(printable(String(cell))));
    lines.push(values.join(","));
  }
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}

function xmlText(s: string) {
  return printable(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// SpreadsheetML 2003 has typed cells. All user text, including the construction
// formula, is literal String data. No spreadsheet formula or external links.
function xmlRow(values: Cell[], header = false) {
  const cells = values.map((value, index) => {
    const numeric = typeof value === "number";
    const type = numeric ? "Number" : "String";
    const style = header
      ? ' ss:StyleID="Header"'
      : index === values.length - 1
        ? ' ss:StyleID="Cost"'
        : "";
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

function sheetStart(name: string, widths: number[], headers: string[]) {
  const sizes = widths.map((w) => '<Column ss:Width="' + w + '"/>').join("");
  return '<Worksheet ss:Name="' + name + '"><Table>' + sizes + xmlRow(headers, true);
}

export function takeoffWorkbook(rows: Row[]): Blob {
  const groups = summarize(rows);
  if (rows.length > 65535 || groups.length > 65534) {
    throw new Error("This takeoff exceeds the XML workbook row limit. Use CSV for the full list.");
  }
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    '<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#21506B" ss:Pattern="Solid"/></Style>',
    '<Style ss:ID="Cost"><NumberFormat ss:Format="#,##0.00"/></Style></Styles>',
    sheetStart("Summary", [190, 95, 125, 140], ["name", "unit", "quantity", "extended_cost"]),
  ];
  let total = 0;
  for (const group of groups) {
    total += cents(group.cost);
    xml.push(xmlRow([group.name, group.unit, group.quantity, group.cost]));
  }
  xml.push(
    xmlRow(["Total cost", "", "", total / 100]),
    "</Table></Worksheet>",
    sheetStart(
      "Details",
      [165, 50, 90, 195, 155, 80, 160, 115, 90, 220, 60, 230, 160, 115, 85, 115, 140],
      columns,
    ),
  );
  for (const row of rows) xml.push(xmlRow(details(row)));
  xml.push("</Table></Worksheet></Workbook>");
  return new Blob(xml, { type: "application/vnd.ms-excel" });
}
