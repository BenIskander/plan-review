import { test, expect } from "@playwright/test";
const drawing = async (p) => expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
const list = "#iTable tbody tr[data-key]";
const row = (p, i) =>
  p
    .locator(list)
    .filter({ has: p.locator('td[data-field="number"]', { hasText: new RegExp("^#" + i + "$") }) });
async function mark(p, tool, x, y, w, h) {
  await p.click('[data-tool="' + tool + '"]');
  const b = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(b.x + b.width * x, b.y + b.height * y);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * (x + w), b.y + b.height * (y + h), { steps: 4 });
  await p.mouse.up();
}
async function open(p) {
  await p.goto("./");
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.keyboard.press("m");
  await drawing(p);
}
async function fill(p, values) {
  for (const [key, value] of Object.entries(values)) await p.fill("#issue" + key, value);
}
async function save(p) {
  await p.click("#issueSave");
  await expect(p.locator("#issueDialog")).toHaveCount(0);
}
async function edit(p, n) {
  await row(p, n).locator(".iEdit").click();
}
async function project(p) {
  await p.click("#projects");
  await p.fill("#projectName", "Alder Court coordination");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await p.keyboard.press("Escape");
}
async function restore(p) {
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await p.reload();
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#projectDialog")).toBeHidden();
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
  await p.click("#markup");
  await drawing(p);
  await p.click("#mIssues");
}
test("Issues · assignment, replies, closed punch items, saved columns and cross-sheet navigation", async ({
  page: p,
}, info) => {
  await open(p);
  await mark(p, "rectangle", 0.105, 0.235, 0.179, 0.176);
  await mark(p, "cloud", 0.15, 0.28, 0.09, 0.05);
  await mark(p, "arrow", 0.54, 0.34, 0.13, 0.13);
  await p.click("#mIssues");
  await edit(p, 1);
  await p.selectOption("#issueSpace", "Room");
  await fill(p, { Subject: "Studio boundary", SpaceName: "Studio A", Description: "Finish limits" });
  await p.selectOption("#issueStatus", "Closed");
  await save(p);
  await p.click("#iSettings");
  await fill(p, { NewField: "Bid package", NewStatus: "Verified", Legend: "Field status" });
  await p.check("#issueClosed");
  await save(p);
  await p.click("#iSettings");
  await fill(p, { NewField: "State" });
  await p.click("#issueSave");
  await expect(p.locator(".issueError")).not.toBeEmpty();
  await p.click("#issueCancel");
  await edit(p, 2);
  await fill(p, {
    Subject: "Inspect flooring",
    Author: "Morgan",
    Responsible: "Interior finishes",
    Category: "Division 09",
    Spec: "09 65 00",
    Rfi: "RFI-032",
    Submittal: "SUB-041",
    Location: "North wall",
    Description: "Transition at casework",
    Quantity: "6",
    Price: "45.59",
    Comment: "Check the flooring edge.",
    Custom0: "Finishes",
    Due: "2027-01-18",
  });
  await p.check("#issuePunch");
  await p.selectOption("#issuePriority", "High");
  await p.selectOption("#issueStatus", "In progress");
  await save(p);
  await expect(row(p, 2)).toContainText("Room · Studio A");
  await expect(row(p, 2)).toContainText("$273.54");
  await edit(p, 2);
  await p.selectOption("#issueReply", { index: 1 });
  await fill(p, { By: "Avery", Comment: "Transition strip installed." });
  await save(p);
  await edit(p, 3);
  await fill(p, {
    Subject: "Check door clearance",
    Responsible: "Hardware",
    Due: "2027-01-19",
    Description: "Coordinate frame with wall",
  });
  await p.check("#issuePunch");
  await save(p);
  await row(p, 2).locator(".iLocate").click();
  await expect(p.locator("#mFit")).not.toHaveText("100%");
  await expect(row(p, 2)).toHaveClass(/iSelected/);
  if (process.env.CAPTURE && info.project.name === "prefix") {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: "docs/issues.png" });
  }
  await row(p, 2).locator(".iStatus").selectOption("Verified");
  await p.click("#iPunch");
  await p.selectOption("#iState", "closed");
  await expect(p.locator(list)).toHaveCount(1);
  await expect(row(p, 2)).toBeVisible();
  await p.click("#iReset");
  await p.click("#iColumns");
  await p.check('#iColumnPicker input[value="custom:Bid package"]');
  await p.click("#iApplyColumns");
  await expect(row(p, 2).locator('[data-field="custom:Bid package"]')).toHaveText("Finishes");
  await p.selectOption("#markSheet", "1");
  await drawing(p);
  await mark(p, "line", 0.35, 0.4, 0.09, 0.13);
  await expect(p.locator(list)).toHaveCount(4);
  await row(p, 2).locator(".iLocate").click();
  await drawing(p);
  await expect(p.locator("#markSheet")).toHaveValue("2");
  await expect(row(p, 2)).toHaveClass(/iSelected/);
  await p.click("#mDone");
  await project(p);
  await restore(p);
  await expect(p.locator(list)).toHaveCount(4);
  await expect(row(p, 2).locator('[data-field="custom:Bid package"]')).toHaveText("Finishes");
  await edit(p, 2);
  await expect(p.locator("#issueStatus")).toHaveValue("Verified");
  await expect(p.locator("#issueRfi")).toHaveValue("RFI-032");
  await expect(p.locator("#issueSubmittal")).toHaveValue("SUB-041");
  await expect(p.locator("#issuePunch")).toBeChecked();
  await expect(p.locator(".issueThread")).toContainText("Avery · Reply to #1");
  await expect(p.locator(".issueThread")).toContainText("Transition strip installed.");
  await p.click("#issueCancel");
  await row(p, 2).locator(".iLocate").click();
  await p.click("#mDuplicate");
  await expect(row(p, 5)).toContainText("Cloud");
  await expect(row(p, 5)).not.toContainText("Inspect flooring");
  await row(p, 2).locator(".iLocate").click();
  await p.click("#mDelete");
  await expect(row(p, 2)).toHaveCount(0);
  await p.click("#mUndo");
  await expect(row(p, 2)).toContainText("Inspect flooring");
  await p.click("#mRedo");
  await expect(row(p, 2)).toHaveCount(0);
  await p.click("#mDone");
  await restore(p);
  await expect(row(p, 2)).toHaveCount(0);
  await expect(row(p, 5)).toHaveCount(1);
  const entries = await p.evaluate(
    async () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("plan-review-projects", 1);
        open.onerror = reject;
        open.onsuccess = () => {
          const db = open.result;
          const query = db.transaction("projects").objectStore("projects").getAll();
          query.onerror = reject;
          query.onsuccess = () => {
            const data = query.result[0];
            db.close();
            resolve([
              data.version,
              ...Array.from(data.tabs[0].incomingIssues.entries.values(), (i) => i.number),
            ]);
          };
        };
      }),
  );
  expect(entries[0]).toBe(4);
  expect(entries.slice(1).sort()).toEqual([1, 3, 4, 5]);
});

test("Issues · viewing legacy marks stays read-only and Escape protects a draft reply", async ({
  page: p,
}) => {
  await open(p);
  await mark(p, "rectangle", 0.22, 0.34, 0.09, 0.11);
  await p.click("#mDone");
  await project(p);
  const version = async () =>
    p.evaluate(
      async () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("plan-review-projects", 1);
          open.onerror = reject;
          open.onsuccess = () => {
            const db = open.result;
            const query = db.transaction("projects").objectStore("projects").getAll();
            query.onerror = reject;
            query.onsuccess = () => {
              db.close();
              resolve(query.result[0].version);
            };
          };
        }),
    );
  expect(await version()).toBe(2);
  await p.click("#markup");
  await drawing(p);
  await p.click("#mIssues");
  await edit(p, 1);
  await p.fill("#issueComment", "Follow up with the finish trade.");
  await p.keyboard.press("Escape");
  await expect(p.locator("#issueComment")).toHaveValue("Follow up with the finish trade.");
  await expect(p.locator(".issueError")).toContainText("Unsaved");
  expect(
    await p.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }))),
  ).toBe(true);
  await p.click("#issueCancel");
  await expect(p.locator("#issueDialog")).toHaveCount(0);
  await p.click("#mDone");
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  expect(await version()).toBe(2);
  expect(
    await p.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true }))),
  ).toBe(true);
  await restore(p);
  await edit(p, 1);
  await expect(p.locator("#issueComment")).toHaveValue("");
  await p.fill("#issueComment", "Installed.");
  await save(p);
  await expect.poll(version).toBe(4);
});
test("Issues · changing a filter during PDF preparation cancels the previous disclosure", async ({
  page: p,
}) => {
  await open(p);
  await mark(p, "rectangle", 0.2, 0.2, 0.15, 0.2);
  await mark(p, "arrow", 0.48, 0.31, 0.11, 0.13);
  await p.click("#mIssues");
  await edit(p, 1);
  await p.fill("#issueComment", "Unissued annotation");
  await save(p);
  const downloads = [];
  p.on("download", (f) => downloads.push(f));
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await p.route("**/vendor/pages.js", async (route) => {
    await hold;
    await route.continue();
  });
  const requested = p.waitForRequest("**/vendor/pages.js", { timeout: 10000 });
  await p.selectOption("#iFormat", "pdf");
  await p.click("#iExport");
  try {
    await requested;
    await expect(p.locator("#mStopIssues")).toBeVisible();
    await p.fill("#iSearch", "Arrow");
    await expect(p.locator(list)).toHaveCount(1);
    await expect(p.locator("#mMessage")).toContainText("canceled");
  } finally {
    release();
  }
  await p.evaluate(() => import("./vendor/pages.js").then(() => true));
  await expect(p.locator("#mStopIssues")).toBeHidden();
  await Promise.all([p.waitForEvent("download"), p.click("#iExport")]);
  await expect(p.locator("#mMessage")).toContainText("Prepared 1 issue");
  expect(downloads).toHaveLength(1);
});

test("Issues · exported IDs survive deletion before the first properties edit", async ({ page: p }) => {
  await open(p);
  await mark(p, "rectangle", 0.2, 0.2, 0.08, 0.13);
  await mark(p, "arrow", 0.47, 0.41, 0.18, 0.11);
  await p.click("#mDone");
  await project(p);
  await restore(p);
  await p.selectOption("#iFormat", "csv");
  await Promise.all([p.waitForEvent("download"), p.click("#iExport")]);
  await expect(p.locator("#projects")).toHaveAttribute("title", /Saved on this device/);
  await row(p, 1).locator(".iLocate").click();
  await p.click("#mDelete");
  await p.click("#mDone");
  await restore(p);
  await expect(row(p, 1)).toHaveCount(0);
  await expect(row(p, 2)).toContainText("Arrow");
  await mark(p, "cloud", 0.3, 0.45, 0.13, 0.11);
  await expect(row(p, 3)).toContainText("Cloud");
});

test("Issues · locating a markup on a short screen reveals the entire drawing pane", async ({
  page: p,
}) => {
  await open(p);
  await mark(p, "cloud", 0.38, 0.38, 0.12, 0.11);
  await p.click("#mIssues");
  await p.setViewportSize({ width: 568, height: 320 });
  await p.click("#iExpand");
  await row(p, 1).locator(".iLocate").scrollIntoViewIfNeeded();
  await row(p, 1).locator(".iLocate").click();
  await expect(p.locator("#markHost")).toBeFocused();
  await expect
    .poll(async () => {
      const box = await p.locator("#markHost").boundingBox();
      return box.y >= -1 && box.y + box.height <= 321;
    })
    .toBe(true);
  await expect(p.locator("#markHost svg[data-paper] [data-id]").first()).toBeInViewport({ ratio: 0.9 });
});

test("Issues · reject invalid recovery data without overwriting the loaded set", async ({ page: p }) => {
  await open(p);
  await mark(p, "line", 0.4, 0.3, 0.17, 0.1);
  await p.click("#mIssues");
  await edit(p, 1);
  await p.fill("#issueSubject", "Alder Court check");
  await save(p);
  await p.click("#mDone");
  await project(p);
  const results = await p.evaluate(async () => {
    const { readTab, recover, recent, release } = await import("./session.js");
    const project = await recover((await recent())[0].id);
    const checks = [];
    for (const fault of ["extra", "exhausted", "duplicateStatus", "missing", "due", "reply"]) {
      const tab = structuredClone(project.tabs[0]);
      const b = tab.incomingIssues;
      const v = [...b.entries.values()][0];
      if (fault === "extra") b.entries.set("2:orphan", { ...v, number: b.next++ });
      if (fault === "exhausted") b.next = Number.MAX_SAFE_INTEGER;
      if (fault === "duplicateStatus") b.statuses.push({ ...b.statuses[0] });
      if (fault === "missing") b.entries.clear();
      if (fault === "due") v.due = "2027-02-29";
      if (fault === "reply")
        v.comments.push({
          id: "reply",
          author: "Reviewer",
          created: 1,
          message: "See drawing",
          parent: "deleted",
        });
      try {
        const t = await readTab(tab.source, () => {}, tab);
        await release(t.tasks);
        checks.push(false);
      } catch {
        checks.push(true);
      }
    }
    return checks;
  });
  expect(results).toEqual([true, true, true, true, true, true]);
  await restore(p);
  await expect(row(p, 1)).toContainText("Alder Court check");
});

test("Issues · keyboard focus follows edits, filtered rows and closing the panel", async ({
  page: p,
}) => {
  await open(p);
  await mark(p, "cloud", 0.3, 0.29, 0.2, 0.15);
  await p.click("#mIssues");
  const edit = row(p, 1).locator(".iEdit");
  await edit.focus();
  await p.keyboard.press("Space");
  await p.fill("#issueSubject", "Frame closure");
  await p.focus("#issueSave");
  await p.keyboard.press("Enter");
  await expect(edit).toBeFocused();
  await p.fill("#iSearch", "Frame closure");
  await edit.focus();
  await p.keyboard.press("Space");
  await p.fill("#issueSubject", "Closure");
  await p.focus("#issueSave");
  await p.keyboard.press("Enter");
  await expect(p.locator("#iSearch")).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(edit).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator("#mIssues")).toBeFocused();
});
