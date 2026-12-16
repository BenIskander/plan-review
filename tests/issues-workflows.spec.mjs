import { expect, test } from "@playwright/test";

const rows = (p) => p.locator("#iTable tbody tr[data-key]");
const row = (p, id) =>
  rows(p).filter({ has: p.locator('[data-field="number"]', { hasText: new RegExp(`^#${id}$`) }) });
const spaces = (p, id) => row(p, id).locator('[data-field="spaces"]');
const tool = (p, name) => p.locator(`[data-tool="${name}"]`).click();
const ids = (p) => rows(p).locator('[data-field="number"]');

async function sheet(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("m");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markSheet option:checked")).toContainText("A-101");
  // A-101 is a 42 × 30 inch sheet. Use a synthetic overlay in upright paper points.
  const paper = await p.locator("#markHost svg[data-paper]").boundingBox();
  return (x, y) => [paper.x + (paper.width * x) / 3024, paper.y + (paper.height * y) / 2160];
}
async function draw(p, kind, a, b) {
  await tool(p, kind);
  await p.mouse.move(...a);
  await p.mouse.down();
  await p.mouse.move(...b, { steps: 3 });
  await p.mouse.up();
}
async function save(p) {
  await p.click("#issueSave");
  await expect(p.locator("#issueDialog")).toHaveCount(0);
}
async function boundary(p, id, kind, name) {
  await row(p, id).locator(".iEdit").click();
  await p.selectOption("#issueSpace", kind);
  await p.fill("#issueSpaceName", name);
  await save(p);
}

test("Issues · assign nested spaces, retain shared-wall ambiguity, follow moved pointers and hidden layers", async ({
  page: p,
}) => {
  const point = await sheet(p);
  await draw(p, "rectangle", point(325, 300), point(2300, 1810));
  await tool(p, "polygon");
  // The southeast corner of this L-shaped work area excludes the service yard.
  for (const v of [
    [500, 450],
    [2000, 450],
    [2000, 1150],
    [1150, 1150],
    [1150, 1700],
    [500, 1700],
  ])
    await p.mouse.click(...point(...v));
  await p.click("#mFinish");
  await draw(p, "rectangle", point(700, 600), point(1200, 900));
  await draw(p, "rectangle", point(1200, 600), point(1700, 900));
  p.once("dialog", (d) => d.accept("Site walk"));
  await p.click("#mAddLayer");
  await draw(p, "ellipse", point(1550, 1350), point(1650, 1450));
  await draw(p, "arrow", point(1200, 350), point(1200, 720));
  await p.click("#mIssues");
  await expect(rows(p)).toHaveCount(6);
  await boundary(p, 1, "Building", "North wing");
  await boundary(p, 2, "Area", "Turnover A");
  await boundary(p, 3, "Room", "101");
  await boundary(p, 4, "Room", "102");
  const building = "Building · North wing";
  const area = `${building} / Area · Turnover A`;
  const west = `${area} / Room · 101`;
  const east = `${area} / Room · 102`;
  const both = `${west} / Room · 102`;
  await expect(spaces(p, 1)).toHaveText(building);
  await expect(spaces(p, 2)).toHaveText(area);
  await expect(spaces(p, 3)).toHaveText(west);
  await expect(spaces(p, 4)).toHaveText(east);
  await expect(spaces(p, 5)).toHaveText(building);
  await expect(spaces(p, 6)).toHaveText(both);
  // The arrow's tip lies on the common wall. Nudge it into Room 102, then turn
  // the arrow about its center so the tip moves above both room boundaries.
  await p.locator("#markHost").focus();
  await p.keyboard.press("Shift+ArrowRight");
  await expect(spaces(p, 6)).toHaveText(east);
  await p.click("#mRotate");
  await expect(spaces(p, 6)).toHaveText(area);
  await p.click("#mUndo");
  await expect(spaces(p, 6)).toHaveText(east);
  await p.click("#mUndo");
  await expect(spaces(p, 6)).toHaveText(both);
  await p.click("#mTurn");
  await expect(spaces(p, 6)).toHaveText(both);
  // Rotating the actual Room 102 outline about (1450,750) moves its left
  // edge to 1300. Rotating just the view above has no effect on assignment.
  await p.selectOption("#mList", { index: 4 });
  await p.click("#mRotate");
  await expect(spaces(p, 6)).toHaveText(west);
  await p.click("#mUndo");
  await p.selectOption("#mLayer", { label: "Review" });
  await p.click("#mShow");
  await expect(ids(p)).toHaveText(["#5", "#6"]);
  await expect(spaces(p, 6)).toHaveText("—");
  await p.fill("#iSearch", "North wing");
  await expect(rows(p)).toHaveCount(0);
  await expect(p.locator("#iExport")).toBeDisabled();
  await p.click("#iReset");
  await p.click("#mShow");
  await expect(spaces(p, 6)).toHaveText(both);
});

test("Issues · sort costs, group by trade, filter from a custom legend and search hidden fields", async ({
  page: p,
}) => {
  const point = await sheet(p);
  const items = [
    ["Door clearance", "Hardware", "105", "RFI-23"],
    ["Check outlet", "Electrical", "2.10", "RFI-51"],
    ["Exit device", "Hardware", "11", "RFI-107"],
  ];
  for (const [i] of items.entries())
    await draw(p, "cloud", point(600 + i * 380, 490), point(750 + i * 380, 640));
  await p.click("#mIssues");
  await p.click("#iSettings");
  await p.fill("#issueLegend", "Coordination by trade");
  await p.selectOption("#issueLegendBy", "category");
  await save(p);
  for (const [i, [subject, trade, cost, rfi]] of items.entries()) {
    await row(p, i + 1)
      .locator(".iEdit")
      .click();
    await p.fill("#issueSubject", subject);
    await p.fill("#issueCategory", trade);
    await p.fill("#issuePrice", cost);
    await p.fill("#issueRfi", rfi);
    await save(p);
  }
  await expect(p.locator("#iLegend strong")).toHaveText("Coordination by trade");
  const hardware = p.locator('#iLegend [data-value="Hardware"]');
  await expect(hardware.locator("b")).toHaveText("2");
  await p.click('[data-sort="total"]');
  await expect(ids(p)).toHaveText(["#2", "#3", "#1"]);
  await p.click('[data-sort="total"]');
  await expect(ids(p)).toHaveText(["#1", "#3", "#2"]);
  await p.selectOption("#iGroup", "category");
  await expect(p.locator("#iTable .iGroup")).toHaveText([
    "Bid category · Electrical",
    "Bid category · Hardware",
  ]);
  await expect(ids(p)).toHaveText(["#2", "#1", "#3"]);
  await hardware.click();
  await expect(ids(p)).toHaveText(["#1", "#3"]);
  await expect(p.locator('#iTable [data-field="rfi"]')).toHaveCount(0);
  await p.fill("#iSearch", "rfi-107");
  await expect(ids(p)).toHaveText(["#3"]);
  await expect(hardware.locator("b")).toHaveText("1");
  await p.keyboard.press("Escape");
  await expect(ids(p)).toHaveText(["#1", "#3"]);
  await p.click("#iReset");
  await expect(ids(p)).toHaveText(["#1", "#2", "#3"]);
  await p.click("#iColumns");
  await p.check('#iColumnPicker input[value="rfi"]');
  await p.click("#iApplyColumns");
  await p.click('[data-sort="rfi"]');
  await expect(rows(p).locator('[data-field="rfi"]')).toHaveText(["RFI-23", "RFI-51", "RFI-107"]);
});

test("Issues · paged rows and selection follow the active markup across result pages", async ({
  page: p,
}) => {
  const point = await sheet(p);
  await draw(p, "rectangle", point(360, 310), point(440, 390));
  await p.locator("#markHost").focus();
  for (let i = 0; i < 51; i++) await p.keyboard.press("Control+d");
  await expect(p.locator("#mList option")).toHaveCount(53);
  await p.click("#mIssues");
  await p.click("#iReset");
  await expect(rows(p)).toHaveCount(50);
  await expect(p.locator("#iPrev")).toBeDisabled();
  await p.click("#iNext");
  await expect(ids(p)).toHaveText(["#51", "#52"]);
  await expect(p.locator("#iNext")).toBeDisabled();
  await p.selectOption("#mList", { index: 2 });
  await expect(row(p, 2)).toHaveClass(/iSelected/);
  await expect(rows(p)).toHaveCount(50);
  await p.selectOption("#mList", { index: 51 });
  await expect(row(p, 51)).toHaveClass(/iSelected/);
  await expect(ids(p)).toHaveText(["#51", "#52"]);
  const panel = p.locator("#issueHost");
  const toggle = p.locator("#iExpand");
  const height = (await panel.boundingBox()).height;
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect((await panel.boundingBox()).height).toBeGreaterThan(height);
  await row(p, 52).locator(".iLocate").click();
  await expect(row(p, 52)).toHaveClass(/iSelected/);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toHaveAccessibleName("Expand issue panel");
  expect((await panel.boundingBox()).height).toBeCloseTo(height, 1);
});
