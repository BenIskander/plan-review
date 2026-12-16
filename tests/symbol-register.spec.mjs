import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const sample = JSON.parse(await readFile("tests/fixtures/symbols.json", "utf8")).files[0].pages[0];
const door = sample.targets.find((item) => item.kind === "door");
const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");

async function countDoor(p, sheet, index, name) {
  await p.keyboard.press("v");
  const canvas = p.locator("#symCanvas");
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#symSheet option:checked")).toContainText(sample.sheet);
  const paper = await canvas.locator("[data-paper]").boundingBox();
  const move = (x, y) =>
    p.mouse.move(
      paper.x + (paper.width * x) / sample.width,
      paper.y + (paper.height * y) / sample.height,
    );
  await move(door.x, door.y);
  await p.mouse.down();
  await move(door.x + door.width, door.y + door.height);
  await p.mouse.up();
  await p.selectOption("#symRotation", "90");
  await p.click("#symRun");
  const candidates = p.locator("#symList button").filter({ hasText: sheet });
  await expect(candidates).toHaveCount(3);
  await candidates.nth(index).click();
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await p.click("#symYes");
  await p.fill("#symName", name);
  p.once("dialog", (d) => d.accept());
  await p.click("#symConvert");
  await expect(p.locator("#symTotals")).toContainText("1 counted");
  await p.click("#symClose");
  await ready(p);
}

async function exportRegister(p) {
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.click("#mIssues");
  await p.selectOption("#iFormat", "csv");
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#iExport")]);
  const raw = await readFile(await file.path());
  await p.click("#mDone");
  await ready(p);
  const rows = JSON.parse(
    execFileSync(
      "python",
      [
        "-B",
        "-c",
        "import csv,io,sys,json; print(json.dumps(list(csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8-sig'))))))",
      ],
      { input: raw, encoding: "utf8" },
    ),
  );
  return rows.map((r) => [Number(r.ID), r.Sheet, r.Description]).sort(([a], [b]) => a - b);
}

test("Visual search · earlier-sheet counts preserve issued IDs across CSV exports and project recovery", async ({
  page: p,
}) => {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  await p.setInputFiles("#newFile", "tests/fixtures/symbols-a.pdf");
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
  const expected = [
    [1, "MEP-301", "Entry door"],
    [2, "MEP-302", "Service door"],
    [3, "MEP-301", "Lab door"],
  ];
  await countDoor(p, "MEP-301", 0, "Entry door");
  expect(await exportRegister(p)).toEqual(expected.slice(0, 1));
  await countDoor(p, "MEP-302", 0, "Service door");
  expect(await exportRegister(p)).toEqual(expected.slice(0, 2));
  // A new mark appears before the last issued ID in drawing order.
  await countDoor(p, "MEP-301", 2, "Lab door");
  expect.soft(await exportRegister(p)).toEqual(expected);
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court door coordination");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await ready(p);
  expect(await exportRegister(p)).toEqual(expected);
});
