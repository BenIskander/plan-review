import { expect, test } from "@playwright/test";

const marks = (p) => p.locator("#markHost [data-paper] > g:first-child > [data-id]");
const tool = (p, name) => p.locator('#markTools [data-tool="' + name + '"]').click();
const button = (p, name) => p.locator("#m" + name);
const click = (p, name) => button(p, name).click();
const paper = async (p) => {
  const box = await p.locator("#markHost svg[data-paper]").boundingBox();
  // The original Alder Court A-101 sheet is 42 by 30 paper inches.
  return (x, y) => [box.x + (box.width * x) / 3024, box.y + (box.height * y) / 2160];
};
async function drag(p, start, end) {
  await p.mouse.move(...start);
  await p.mouse.down();
  await p.mouse.move(...end, { steps: 5 });
  await p.mouse.up();
}
async function edit(p, id, value) {
  await button(p, id).fill(value);
  await button(p, id).blur();
}
async function imageFile(p) {
  const base64 = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 32;
    const g = c.getContext("2d");
    g.fillStyle = "#009c7b";
    g.fillRect(0, 0, 64, 32);
    g.fillStyle = "white";
    g.fillRect(4, 4, 8, 24);
    return c.toDataURL().split(",")[1];
  });
  return { name: "survey-symbol.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}
const issues = new WeakMap();
test.beforeEach(async ({ page: p, baseURL }) => {
  const errors = [];
  issues.set(p, errors);
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      errors.push("unexpected request");
  });
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markSheet option:checked")).toContainText("A-101");
});
test.afterEach(async ({ page }) => {
  expect(issues.get(page)).toEqual([]);
});

test("Markup tools · place all 16 kinds on A-101 with text styling, image and paper units", async ({
  page: p,
}) => {
  const point = await paper(p);
  const cases = [
    ["text", "rect", "RFI 07"],
    ["arrow", "polygon"],
    ["line", "polyline"],
    ["rectangle", "rect"],
    ["cloud", "path"],
    ["ellipse", "ellipse"],
    ["stamp", "rect", "RFI RECEIVED"],
    ["dimension", "text"],
    ["callout", "polygon", "Confirm"],
    ["cloudCallout", "path", "Relocate"],
    ["note", "path", "Check"],
    ["image", "image"],
    ["polyline", "polyline"],
    ["polygon", "polygon"],
    ["pen", "polyline"],
    ["highlight", "polyline"],
  ];
  for (const [i, [kind, shape, text]] of cases.entries()) {
    const x = 260 + 600 * (i % 4),
      y = 300 + 405 * Math.floor(i / 4);
    await tool(p, kind);
    if (text) await edit(p, "Text", text);
    if (kind === "text") {
      await edit(p, "Color", "#135596");
      await edit(p, "Fill", "#e4f3ff");
      await edit(p, "Weight", "6");
      await edit(p, "Size", "32");
      await button(p, "Font").selectOption("monospace");
      await edit(p, "Opacity", "67");
    }
    if (kind === "image") {
      await p.mouse.click(...point(x, y));
      await expect(marks(p)).toHaveCount(i);
      await button(p, "File").setInputFiles(await imageFile(p));
      await expect(button(p, "ImgInfo")).toContainText("ready");
    }
    if (kind === "polyline" || kind === "polygon") {
      await p.mouse.click(...point(x, y));
      await p.mouse.click(...point(x + 270, y));
      if (kind === "polygon") {
        await click(p, "Finish");
        await expect(marks(p)).toHaveCount(i);
        await p.mouse.click(...point(x + 270, y + 145));
        await click(p, "Finish");
      } else await p.mouse.dblclick(...point(x + 270, y + 145));
    } else await drag(p, point(x, y), point(x + 270, y + 145));
    await expect(marks(p), kind).toHaveCount(i + 1);
    const node = marks(p).nth(i);
    await expect(node.locator(shape).first(), kind).toBeVisible();
    if (text) await expect(node.locator("text")).toHaveText(text);
    switch (kind) {
      case "text":
        await expect(node).toHaveAttribute("stroke", "#135596");
        await expect(node).toHaveAttribute("stroke-width", "6");
        await expect(node).toHaveAttribute("opacity", "0.67");
        await expect(node.locator("rect")).toHaveAttribute("fill", "#e4f3ff");
        await expect(node.locator("text")).toHaveAttribute("font-family", "monospace");
        await expect(node.locator("text")).toHaveAttribute("font-size", "32");
        break;
      case "image":
        await expect(node.locator("image")).toHaveAttribute("href", /^data:image\/png;base64,/);
        break;
      case "dimension": {
        const label = await node.locator("text").textContent();
        expect(label).toMatch(/pt \(paper\)/);
        expect(Math.abs(parseFloat(label) - Math.hypot(270, 145))).toBeLessThan(0.1);
        await edit(p, "Text", "VERIFY");
        await expect(node.locator("text")).toHaveText("VERIFY");
        break;
      }
      case "cloudCallout":
        await expect(node.locator("polygon")).toHaveCount(1);
        await expect(node.locator("path")).toHaveAttribute("fill", "none");
        break;
      case "highlight":
        expect(Number(await node.getAttribute("opacity"))).toBeLessThan(1);
        break;
    }
  }
  // Select previous marks via the canvas after the final tool is placed.
  await p.mouse.click(...point(390, 370));
  await expect(button(p, "Text")).toHaveValue("RFI 07");
  await edit(p, "Text", "RFI 08");
  await expect(marks(p).first().locator("text")).toHaveText("RFI 08");
  await click(p, "Undo");
  await expect(marks(p).first().locator("text")).toHaveText("RFI 07");
  await click(p, "Redo");
  await expect(marks(p).first().locator("text")).toHaveText("RFI 08");
});

test("Markup tools · Shift selection, grouping, moving, rotating, resizing and locking", async ({
  page: p,
}) => {
  const point = await paper(p);
  await tool(p, "rectangle");
  await drag(p, point(500, 500), point(800, 700));
  await tool(p, "ellipse");
  await drag(p, point(1100, 500), point(1400, 700));
  const nodes = marks(p);
  await expect(nodes).toHaveCount(2);
  await p.keyboard.down("Shift");
  await p.mouse.click(...point(650, 600));
  await p.keyboard.up("Shift");
  await expect(button(p, "Heading")).toContainText("2 selected");
  await click(p, "Group");
  await expect(button(p, "Group")).toHaveText("Ungroup");
  await p.mouse.click(...point(200, 200));
  await expect(button(p, "Group")).toBeDisabled();
  await drag(p, point(650, 600), point(950, 800));
  await expect(button(p, "Heading")).toContainText("2 selected");
  // Test the transformed geometry, excluding the fixed-width outline of each shape.
  const boxes = () => nodes.evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().toJSON()));
  const [a, b] = await boxes();
  const center = (r) => [r.x + r.width / 2, r.y + r.height / 2];
  const checkCenter = (box, expected) =>
    center(box).forEach((v, i) => {
      expect(Math.abs(v - expected[i])).toBeLessThan(0.1);
    });
  checkCenter(a, point(950, 800));
  checkCenter(b, point(1550, 800));
  await click(p, "Rotate");
  const [c, d] = await boxes();
  checkCenter(c, point(1250, 500));
  checkCenter(d, point(1250, 1100));
  expect(c.width).toBeCloseTo(a.height, 1);
  expect(c.height).toBeCloseTo(a.width, 1);
  const handles = p.locator("#markHost [data-handle]");
  await expect(handles).toHaveCount(4);
  const corner = center(await handles.nth(2).boundingBox());
  await drag(p, corner, [corner[0] + 50, corner[1] + 95]);
  const [e, f] = await boxes();
  const ratio = e.height / c.height;
  expect(ratio).toBeGreaterThan(1.1);
  expect(e.width / c.width).toBeCloseTo(ratio, 3);
  expect(f.width / d.width).toBeCloseTo(ratio, 3);
  await click(p, "Lock");
  await expect(handles).toHaveCount(0);
  await expect(button(p, "Rotate")).toBeDisabled();
  await expect(button(p, "Delete")).toBeDisabled();
  await drag(p, center(e), point(1700, 1000));
  expect(await boxes()).toEqual([e, f]);
  await click(p, "Lock");
  await click(p, "Group");
  await p.mouse.click(...point(200, 200));
  await p.mouse.click(...center(e));
  await click(p, "Delete");
  await expect(nodes).toHaveCount(1);
  await expect(nodes.first().locator("ellipse")).toHaveCount(1);
  await click(p, "Undo");
  await expect(nodes).toHaveCount(2);
  await drag(p, point(600, 200), point(2100, 2020));
  await expect(button(p, "Heading")).toContainText("2 selected");
});

async function promptName(p, action, name) {
  const reply = p.waitForEvent("dialog").then(async (d) => {
    await d.accept(name);
    return d.type();
  });
  const [type] = await Promise.all([reply, click(p, action)]);
  expect(type).toBe("prompt");
}
test("Markup tools · custom stamp, library symbol, paste, duplicate and layer visibility", async ({
  page: p,
}) => {
  const point = await paper(p);
  const nodes = marks(p);
  await tool(p, "stamp");
  await edit(p, "Text", "RFI-42");
  await drag(p, point(400, 400), point(730, 516));
  await promptName(p, "Store", "Site review");
  await expect(button(p, "Library").locator("option:checked")).toHaveText("Site review");
  await click(p, "Copy");
  await click(p, "Paste");
  await click(p, "Duplicate");
  await expect(nodes).toHaveCount(3);
  const x = async () =>
    nodes.evaluateAll((ns) => ns.map((n) => Number(n.querySelector("rect").getAttribute("x"))));
  const xx = await x();
  expect(xx[1] - xx[0]).toBeGreaterThan(0);
  expect(xx[2] - xx[1]).toBeGreaterThan(0);
  await click(p, "Undo");
  await click(p, "Undo");
  await expect(nodes).toHaveCount(1);
  await promptName(p, "AddLayer", "Field review");
  await click(p, "Use");
  await p.mouse.click(...point(1150, 880));
  await expect(nodes.locator("text")).toHaveText(["RFI-42", "RFI-42"]);
  await click(p, "Show");
  await expect(nodes).toHaveCount(1);
  await expect(button(p, "Paste")).toBeDisabled();
  await click(p, "Show");
  await click(p, "Freeze");
  await expect(button(p, "Paste")).toBeDisabled();
  await p.mouse.click(...point(1150, 880));
  await expect(button(p, "Delete")).toBeDisabled();
  await expect(button(p, "Lock")).toBeDisabled();
  await click(p, "Freeze");
  await p.mouse.click(...point(1150, 880));
  await button(p, "Layer").selectOption({ label: "Review" });
  await click(p, "Move");
  await click(p, "Show");
  await expect(nodes).toHaveCount(0);
  await click(p, "Show");
  await expect(nodes).toHaveCount(2);
  await button(p, "Library").selectOption({ label: "Detail reference" });
  await click(p, "Use");
  await p.mouse.click(...point(1700, 1050));
  await expect(nodes).toHaveCount(6);
  await expect(button(p, "Group")).toHaveText("Ungroup");
  await expect(nodes.last().locator("text")).toHaveText("A-501");
  await click(p, "Delete");
  await expect(nodes).toHaveCount(2);
  await button(p, "Library").selectOption({ label: "Site review" });
  p.once("dialog", (d) => d.accept());
  await click(p, "Forget");
  await expect(button(p, "Library").locator("option", { hasText: "Site review" })).toHaveCount(0);
  await expect(nodes).toHaveCount(2);
});

test("Markup tools · snap to PDF geometry and mark endpoints with orthogonal drawing", async ({
  page: p,
}) => {
  const point = await paper(p);
  const points = async () =>
    marks(p)
      .last()
      .locator("polyline")
      .last()
      .evaluate((line) => Array.from(line.points, (p) => [p.x, p.y]));
  // On A-101 the upper-left inner print boundary is at (50,38) PDF points.
  await button(p, "Snap").check();
  await button(p, "Ortho").check();
  await tool(p, "line");
  await expect
    .poll(async () => {
      await p.mouse.move(...point(100, 100));
      await p.mouse.move(...point(57, 46));
      return p.locator("#markHost [data-snap] circle").count();
    })
    .toBe(1);
  await drag(p, point(57, 46), point(500, 90));
  const [[x0, y0], [x1, y1]] = await points();
  expect(x0).toBeCloseTo(50, 2);
  expect(y0).toBeCloseTo(38, 2);
  expect(x1).toBeCloseTo(500, 1);
  expect(y1).toBe(y0);
  await button(p, "Snap").uncheck();
  await tool(p, "line");
  await drag(p, point(1280, 1650), point(1310, 1820));
  const [[x2], [x3, y3]] = await points();
  expect(x2).toBe(x3);
  await button(p, "Ortho").uncheck();
  await button(p, "Snap").check();
  await tool(p, "arrow");
  await drag(p, point(1285, 1827), point(1650, 1640));
  const [[x4, y4], [x5, y5]] = await points();
  expect([x4, y4]).toEqual([x3, y3]);
  expect(x5).toBeGreaterThan(x4);
  expect(y5).toBeLessThan(y4);
});

test("Markup tools · keep grouped marks on one layer", async ({ page: p }) => {
  const point = await paper(p);
  await tool(p, "rectangle");
  await drag(p, point(500, 500), point(800, 700));
  await promptName(p, "AddLayer", "MEP");
  await tool(p, "ellipse");
  await drag(p, point(1100, 500), point(1400, 700));
  await click(p, "All");
  await expect(button(p, "Heading")).toContainText("2 selected");
  await expect(button(p, "Group")).toBeDisabled({ timeout: 3000 });
  await expect(button(p, "Group")).toHaveAttribute("title", /layer/i);
  await button(p, "Layer").selectOption({ label: "MEP" });
  await click(p, "Move");
  await click(p, "Group");
  await expect(button(p, "Group")).toHaveText("Ungroup");
  await click(p, "Show");
  await expect(marks(p)).toHaveCount(0);
  await click(p, "Show");
  await expect(marks(p)).toHaveCount(2);
  await drag(p, point(1250, 600), point(1250, 1200));
  const centers = await marks(p).evaluateAll((ns) =>
    ns.map((n) => {
      const r = n.getBoundingClientRect();
      return r.y + r.height / 2;
    }),
  );
  expect(centers[0]).toBeCloseTo(point(650, 1200)[1], 1);
  expect(centers[1]).toBeCloseTo(centers[0], 1);
});
