import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const surface = ".teamSurface";
const paper = surface + " svg[data-paper]";
const ready = (p) => expect(p.locator(surface)).toHaveAttribute("data-ready", "true");

// Exercise the same board with a rotated 720 × 480 pt sheet, a cropped
// sheet and private markups that must stay out of the room.
async function mount(p, width = 960, height = 690) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  const packet = await readFile("tests/fixtures/incoming.pdf", "base64");
  await p.evaluate(
    async ({ packet, width, height }) => {
      const { openDocument } = await import("./pdf.js");
      const { createBoard, localMark } = await import("./team-board.js");
      const { validMark } = await import("./mark-model.js");
      const tasks = [];
      const pages = await openDocument(
        Uint8Array.from(atob(packet), (c) => c.charCodeAt(0)).buffer,
        tasks,
        () => {},
        "review",
      );
      const host = document.createElement("dialog");
      Object.assign(host.style, {
        padding: "0",
        width: width + "px",
        height: height + "px",
        maxWidth: "100vw",
        maxHeight: "100dvh",
      });
      document.body.append(host);
      host.showModal();
      const item = {
        page: 2,
        tool: "rectangle",
        a: { x: 0.25, y: 0.25 },
        b: { x: 0.75, y: 0.5 },
        id: 7,
        rev: 9,
        text: "Move VAV-2 clear of grid B",
        resolved: false,
      };
      const confidential = localMark({ ...item, text: "Private note" }, pages[1]);
      pages[1].marks = {
        marks: [confidential],
        layers: [{ id: "review", name: "Review", visible: true, locked: false }],
      };
      const shapes = [],
        selected = [],
        changed = [];
      const board = createBoard(host, pages, 2, {
        select: (id) => {
          selected.push(id);
          board.update([item], id, null, null);
        },
        draw: (s) => {
          shapes.push(s);
          board.update([item], null, s.tool, s);
        },
        page: (n) => changed.push(n),
      });
      board.update([item], null, null, null);
      window.reviewQA = {
        board,
        item,
        pages,
        host,
        tasks,
        shapes,
        selected,
        changed,
        copy: (drawing) => validMark(localMark(drawing, pages[drawing.page - 1])),
      };
    },
    { packet, width, height },
  );
  await expect(p.locator(".teamSurface")).toHaveAttribute("data-ready", "true");
}
async function close(p) {
  await p.evaluate(async () => {
    const { board, host, tasks } = window.reviewQA;
    board.destroy();
    host.remove();
    await Promise.all(tasks.map((t) => t.destroy()));
    delete window.reviewQA;
  });
  await expect(p.locator(surface)).toHaveCount(0);
}
const mode = (p, t) =>
  p.evaluate((t) => {
    const { board, item } = window.reviewQA;
    board.update([item], null, t, null);
  }, t);
function at(box, x, y) {
  return [Math.round(box.x + x * box.width), Math.round(box.y + y * box.height)];
}
const shapes = (p) => p.evaluate(() => window.reviewQA.shapes);
const press = (p, key) => p.locator(surface).press(key);

test("Review room · upright paper, private handoff, stable overlays and bounded zoom", async ({
  page: p,
}) => {
  await mount(p);
  const ink = p.locator(surface + " [data-id]");
  await expect(ink).toHaveCount(1);
  await expect(ink).toHaveAttribute("data-id", "open-7");
  await expect(p.locator(".teamPicker")).toHaveValue("2");
  await expect(p.locator(".teamPicker option:checked")).toContainText("X-501");
  const copies = await p.evaluate(() => {
    const { item, copy } = window.reviewQA;
    return [copy(item), copy(item)];
  });
  expect(copies[0].id).not.toEqual(copies[1].id);
  expect(copies[0]).toMatchObject({
    kind: "rectangle",
    layer: "review",
    text: "Move VAV-2 clear of grid B",
    locked: false,
    points: [
      { x: 120, y: 180 },
      { x: 360, y: 360 },
    ],
  });
  const shape = p.locator(surface + " [data-id] rect");
  await expect(shape).toHaveAttribute("x", "120");
  await expect(shape).toHaveAttribute("y", "180");
  await expect(shape).toHaveAttribute("width", "240");
  await expect(shape).toHaveAttribute("height", "180");
  await shape.click();
  await expect(p.locator(".teamFrame")).toHaveAttribute("data-caption", "#7");
  expect(await p.evaluate(() => window.reviewQA.selected)).toEqual([7]);
  expect(
    await ink.evaluate((node) => {
      const { board, item } = window.reviewQA;
      board.update([structuredClone(item)], 7, null, null);
      return node.isConnected;
    }),
  ).toBe(true);
  await p.evaluate(() => {
    const { board, item } = window.reviewQA;
    board.update([{ ...item, rev: 11, resolved: true }], 7, null, null);
  });
  await expect(ink).toHaveAttribute("data-id", "closed-7");
  await expect(p.locator(".teamFrame")).toHaveAttribute("data-caption", "#7 ✓");
  await p.getByRole("button", { name: "Zoom review in" }).click();
  await expect(p.locator(".teamZoom")).toHaveText("125%");
  const canvases = p.locator(surface + " canvas");
  await expect(canvases).toHaveCount(2);
  const [base, tile] = await canvases.evaluateAll((list) => list.map((c) => c.width * c.height));
  expect(base).toBeLessThan(2410000);
  expect(tile).toBeLessThan(4020000);
  const before = await shape.boundingBox();
  await press(p, "ArrowDown");
  expect((await shape.boundingBox()).y).toBeCloseTo(before.y - 48, 1);
  await p.getByRole("button", { name: "Fit review page" }).click();
  await expect(canvases).toHaveCount(1);
  await p.getByRole("button", { name: "Next review page" }).click();
  await ready(p);
  await expect(ink).toHaveCount(0);
  await p.evaluate(() => {
    const { board, item } = window.reviewQA;
    board.go(0);
    board.go(7);
    board.go(5);
    board.reveal(item);
  });
  await ready(p);
  await expect(ink).toHaveCount(1);
  expect(await p.evaluate(() => window.reviewQA.changed)).toEqual([3, 7, 5, 2]);
  await expect(p.locator(".teamPicker")).toHaveValue("2");
  await expect(shape).toBeInViewport({ ratio: 0.95 });
  await close(p);
});

test("Review room · draw at zoom, cancel a gesture and recover a failed page", async ({ page: p }) => {
  await mount(p);
  await p.selectOption(".teamPicker", "7");
  await ready(p);
  await mode(p, "cloud");
  await press(p, "+");
  const sheet = await p.locator(paper).boundingBox();
  const [x, y] = at(sheet, 0.36, 0.44),
    [u, v] = at(sheet, 0.65, 0.61);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(u, v, { steps: 4 });
  await p.mouse.up();
  const [s] = await shapes(p);
  expect(Object.keys(s).sort()).toEqual(["a", "b", "page", "tool"]);
  expect(s).toMatchObject({ page: 7, tool: "cloud" });
  expect(Math.abs(s.a.x - 0.36) * sheet.width).toBeLessThan(1);
  expect(Math.abs(s.a.y - 0.44) * sheet.height).toBeLessThan(1);
  expect(Math.abs(s.b.x - 0.65) * sheet.width).toBeLessThan(1);
  expect(Math.abs(s.b.y - 0.61) * sheet.height).toBeLessThan(1);
  await expect(p.locator(surface + ' [data-id="draft"] path')).toHaveCount(1);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(u, v);
  await p.evaluate(() => window.reviewQA.board.go(6));
  await p.mouse.up();
  await ready(p);
  expect(await shapes(p)).toEqual([s]);
  await expect(p.locator(surface + ' [data-id="draft"]')).toHaveCount(0);
  await p.evaluate(() => {
    const { board, pages } = window.reviewQA;
    const source = pages[3].doc;
    let failed = false;
    pages[3] = {
      ...pages[3],
      doc: {
        getPage: async (n) => {
          if (failed) return source.getPage(n);
          failed = true;
          throw Error("Missing sheet");
        },
      },
    };
    board.go(4);
  });
  await expect(p.locator(surface)).toHaveAttribute("data-ready", "failed");
  await expect(p.locator(".teamHint")).toContainText("Unable");
  await press(p, "Enter");
  expect(await shapes(p)).toEqual([s]);
  await p.getByRole("button", { name: "Fit review page" }).click();
  await ready(p);
  await expect(p.locator(".teamPicker")).toHaveValue("4");
  await expect(p.locator(".teamHint")).not.toContainText("Unable");
  await p.evaluate(() => window.reviewQA.board.go(7));
  await ready(p);
  await expect(p.locator(surface + ' [data-id="draft"] path')).toHaveCount(1);
  await close(p);
});

test.describe("Review room · small screen", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, viewport: { width: 320, height: 568 } });
  test("Tap to select, draw from the keyboard and reject a zero-area box", async ({ page: p }) => {
    await mount(p, 285, 246);
    const toolbar = p.locator(".teamBoardBar");
    expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await p.touchscreen.tap(...at(await p.locator(paper).boundingBox(), 0.5, 0.4));
    expect(await p.evaluate(() => window.reviewQA.selected)).toEqual([7]);
    await mode(p, "rectangle");
    await press(p, "Enter");
    await press(p, "Shift+ArrowRight");
    await press(p, "Enter");
    await expect(p.locator(".teamHint")).toContainText("opposite corners");
    expect(await shapes(p)).toEqual([]);
    await press(p, "Escape");
    await expect(p.locator(".teamCursor")).toBeHidden();
    await expect(p.locator(surface)).toBeVisible();
    await mode(p, "arrow");
    await press(p, "Enter");
    await press(p, "Shift+ArrowRight");
    await press(p, "Enter");
    const [s] = await shapes(p);
    expect(s).toMatchObject({ page: 2, tool: "arrow" });
    expect(s.b.y).toEqual(s.a.y);
    expect(s.b.x).toBeGreaterThan(s.a.x);
    await expect(p.locator(surface + ' [data-id="draft"] polygon')).toHaveCount(1);
    await close(p);
  });
});
