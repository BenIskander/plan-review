import { test, expect } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");

async function saved(p) {
  await p.goto("./");
  await ready(p);
  await p.click("#open");
  await p.setInputFiles("#newFile", "tests/fixtures/symbols-a.pdf");
  await p.click("#load");
  await expect(p.locator("#sheet")).toHaveText("MEP-301");
  await ready(p);
  await p.click("#projects");
  await p.fill("#projectName", "MEP exercise");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#recent > div")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await p.click("#example");
  await expect(p.locator("#sheet")).toHaveText("A-101");
  await ready(p);
}

// A readwrite transaction conflicts with later project reads. Keep the
// lock using count requests only. Release it specifically after Escape.
async function holdProjectReads(p) {
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("plan-review-projects");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("projects", "readwrite");
          const store = tx.objectStore("projects");
          const until = performance.now() + 10000;
          let held = true;
          window.releaseReads = () => {
            held = false;
          };
          const count = () => {
            if (held && performance.now() < until) store.count().onsuccess = count;
          };
          count();
          tx.onabort = () => reject(tx.error);
          db.close();
          resolve();
        };
      }),
  );
}

// Queue another readwrite transaction behind every outstanding read so
// assertions cannot succeed just because recovery is still waiting on I/O.
async function drainReads(p) {
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        window.releaseReads?.();
        const request = indexedDB.open("plan-review-projects");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["projects", "recent"], "readwrite");
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => resolve();
          tx.objectStore("projects").count();
          db.close();
        };
      }),
  );
}

test("Workspace · canceling delayed recovery keeps the active sheet and editor together", async ({
  page: p,
}) => {
  await saved(p);
  await p.click("#projects");
  const recent = p.locator("#recent button").first();
  await expect(recent).toContainText("MEP exercise");
  await holdProjectReads(p);
  await recent.click();
  await p.keyboard.press("Escape");
  await expect(p.locator("#projectDialog")).toBeHidden();
  await p.keyboard.press("m");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await drainReads(p);
  await expect(p.locator("main")).not.toHaveAttribute("inert", "");
  expect(await p.locator("#sheet").textContent()).toBe("A-101");
  await expect(p.locator("#wsSavedStatus")).toBeHidden();
  await expect(p.locator("#markSheet")).toHaveValue("2");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await p.click('[data-tool="rectangle"]');
  const paper = await p.locator("#markHost svg[data-paper]").boundingBox();
  await p.mouse.move(paper.x + paper.width * 0.2, paper.y + paper.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(paper.x + paper.width * 0.4, paper.y + paper.height * 0.6, { steps: 5 });
  await p.mouse.up();
  await p.click("#mDone");
  await ready(p);
  await p.click("#markup");
  await expect(p.locator("#markHost")).toHaveAttribute("data-ready", "true");
  await expect(p.locator("#markHost [data-id]")).toHaveCount(1);
  await p.click("#mDone");
  await p.click("#projects");
  const discard = p.waitForEvent("dialog").then(async (dialog) => {
    const message = dialog.message();
    await dialog.accept();
    return message;
  });
  await recent.click();
  expect(await discard).toContain("discard unsaved changes");
  await expect(p.locator("#sheet")).toHaveText("MEP-301");
  await ready(p);
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
});

test("Workspace · rapidly reopened project list only shows the newest read", async ({ page: p }) => {
  await saved(p);
  await holdProjectReads(p);
  await p.evaluate(() => {
    for (let i = 0; i < 4; i++) {
      document.getElementById("projects").click();
      if (i < 3) document.getElementById("projectDialog").close();
    }
  });
  await drainReads(p);
  await expect(p.locator("#recent button").first()).toContainText("MEP exercise");
  expect(await p.locator("#recent > div").count()).toBe(1);
});
