import { type EditorState } from "./mark-contract.js";
import { type Mark, type Tool, type Preset, defaultStyle } from "./mark-types.js";
export const labels: Record<EditorState["tool"], [string, string]> = {
  select: ["Select", "M5 3L19 13L12 14L9 21Z"],
  pan: ["Pan", "M12 2V22M2 12H22M8 6L12 2L16 6M8 18L12 22L16 18M6 8L2 12L6 16M18 8L22 12L18 16"],
  text: ["Text box", "M5 8V4H19V8M12 4V20M8 20H16"],
  callout: ["Callout", "M3 4H21V15H12L5 21L6 15H3ZM7 8H17M7 11H13"],
  cloud: [
    "Cloud",
    "M5 8Q5 3 10 5Q14 1 17 6Q23 5 21 11Q25 16 19 17Q18 22 13 19Q8 23 6 18Q0 18 3 13Q0 9 5 8Z",
  ],
  cloudCallout: [
    "Cloud + note",
    "M5 7Q5 2 9 5Q13 1 16 6Q20 6 18 11Q20 16 14 15Q10 19 7 15Q1 16 3 12Q0 8 5 7ZM15 15L19 20H23",
  ],
  arrow: ["Arrow", "M4 20L20 4H10M20 4V14"],
  line: ["Line", "M4 20L20 4"],
  polyline: ["Polyline", "M3 18L7 7L15 15L21 4"],
  rectangle: ["Rectangle", "M3 5H21V19H3Z"],
  ellipse: ["Ellipse", "M3 12A9 8 0 1 0 21 12A9 8 0 1 0 3 12"],
  polygon: ["Polygon", "M4 4L19 6L21 14L11 21L3 15Z"],
  pen: ["Freehand", "M3 21Q2 15 8 16L19 4L21 6L10 18Q6 16 6 21ZM16 7L18 9"],
  highlight: ["Highlight", "M9 17L6 14L17 3L21 7L10 18ZM6 14L3 18L5 20L10 18M3 22H21"],
  note: ["Sticky note", "M4 4H20V14L14 20H4ZM14 20V14H20M8 8H16M8 11H13"],
  stamp: ["Stamp", "M4 19V15Q4 12 9 12Q12 11 9 7A3 3 0 1 1 15 7Q12 11 15 12Q20 12 20 15V19ZM6 22H18"],
  image: ["Image", "M3 4H21V20H3ZM3 17L10 10L15 15L18 12L21 15M16 8H17"],
  dimension: ["Dimension", "M3 5V19M21 5V19M3 12H21M7 8L3 12L7 16M17 8L21 12L17 16"],
};
export const defaults: Partial<Record<Tool, string>> = {
  stamp: "FOR REVIEW",
  note: "Check on site",
  text: "Text",
  callout: "Verify",
  cloudCallout: "See revision",
};
export function toolButtons(
  host: HTMLElement,
  choose: (tool: EditorState["tool"]) => void,
  signal: AbortSignal,
) {
  host.replaceChildren();
  for (const [key, [label, d]] of Object.entries(labels)) {
    const button = document.createElement("button");
    button.dataset.tool = key;
    button.title = label;
    button.setAttribute("aria-label", label);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI!, "path");
    path.setAttribute("d", d);
    svg.append(path);
    const caption = document.createElement("span");
    caption.textContent = label;
    button.append(svg, caption);
    host.append(button);
    button.addEventListener("click", () => choose(key as EditorState["tool"]), { signal });
  }
}
export function symbols(): Preset[] {
  const shape = (kind: Tool, x: number, y: number, u: number, v: number, text = ""): Mark => ({
    id: crypto.randomUUID(),
    kind,
    layer: "review",
    created: 0,
    updated: 0,
    angle: 0,
    locked: false,
    style: { ...defaultStyle(), color: "#155aa6" },
    points: [
      { x, y },
      { x: u, y: v },
    ],
    text,
  });
  const line = (x: number, y: number, u: number, v: number) => shape("line", x, y, u, v);
  const ring = () => shape("ellipse", 0, 0, 84, 84);
  return [
    { id: "target", name: "Grid target", marks: [ring(), line(-12, 42, 96, 42), line(42, -12, 42, 96)] },
    {
      id: "detail",
      name: "Detail reference",
      marks: [
        ring(),
        line(0, 42, 84, 42),
        shape("text", 25, 7, 59, 39, "1"),
        shape("text", 10, 45, 74, 74, "A-501"),
      ],
    },
    {
      id: "section",
      name: "Section cut",
      marks: [ring(), shape("arrow", 84, 42, 170, 42), shape("text", 16, 18, 68, 66, "A")],
    },
    {
      id: "valve",
      name: "Isolation valve",
      marks: [
        line(-20, 30, 0, 30),
        line(80, 30, 100, 30),
        {
          ...shape("polygon", 0, 0, 0, 60),
          points: [
            { x: 0, y: 0 },
            { x: 0, y: 60 },
            { x: 80, y: 0 },
            { x: 80, y: 60 },
          ],
        },
      ],
    },
    { id: "verify", name: "Verify in field", marks: [shape("stamp", 0, 0, 236, 64, "VERIFY IN FIELD")] },
  ];
}
export async function localImage(file: File) {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 16 * 1024 * 1024)
    throw Error("Choose a PNG or JPEG up to 16 MiB.");
  const bitmap = await createImageBitmap(file);
  try {
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.max(1, Math.round(bitmap.width * scale));
    c.height = Math.max(1, Math.round(bitmap.height * scale));
    c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}
