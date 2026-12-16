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

test("Workspace · loading recent projects cannot move Save out from under the pointer", async ({
  page: p,
}) => {
  await saved(p);
  await holdProjectReads(p);
  await p.click("#projects");
  await p.fill("#projectName", "Lighting field review");
  const save = p.locator("#saveProject");
  const { x, y, width, height } = await save.boundingBox();
  await p.mouse.move(x + width / 2, y + height - 4);
  await p.mouse.down();
  await drainReads(p);
  await expect(p.locator("#recent button").first()).toContainText("MEP exercise");
  await p.mouse.up();
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#recent > div")).toHaveCount(2);
});

test("Workspace · recover files in a browser that cannot store PDF blobs", async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
  await p.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, ...args) {
      if (this.name === "projects" && value.tabs?.[0].source.incoming instanceof File)
        throw new DOMException(
          "Error preparing Blob/File data to be stored in object store",
          "UnknownError",
        );
      return add.call(this, value, ...args);
    };
  });
  await p.click("#projects");
  await p.fill("#projectName", "Alternative storage");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Project saved");
  await expect(p.locator("#recent > div")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await p.click("#next");
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  const stored = await p.evaluate(async () => {
    const { recent, recover } = await import("./session.js");
    const entries = await recent();
    const project = await recover(entries[0].id);
    const tab = project.tabs[0],
      output = [];
    for (const file of [tab.source.incoming, tab.source.original, tab.source.csv]) {
      const hash = async (bytes) =>
        Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).join(".");
      const actual = await hash(await file.arrayBuffer());
      const reference = await hash(await (await fetch("./samples/" + file.name)).arrayBuffer());
      output.push([file.name, actual === reference]);
    }
    return { entries: entries.length, active: tab.lastIncoming, output };
  });
  expect(stored).toEqual({
    entries: 1,
    active: 2,
    output: [
      ["addendum.pdf", true],
      ["original.pdf", true],
      ["register.csv", true],
    ],
  });
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#sheet")).toHaveText("E-201");
  await ready(p);
});

test("Workspace · interrupted autosave repacks a restored file once without bypassing revision checks", async ({
  page: p,
}) => {
  await saved(p);
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#sheet")).toHaveText("MEP-301");
  await ready(p);
  await p.evaluate(() => {
    window.writeAttempts = [];
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === "projects") {
        window.writeAttempts.push(value.version);
        if (value.tabs[0].source.incoming instanceof File)
          throw new DOMException("The operation failed", "UnknownError");
      }
      return put.call(this, value, ...args);
    };
  });
  await p.click("#bookmark");
  await expect(p.locator("#wsSavedStatus")).toHaveText("Saved");
  expect(await p.evaluate(() => window.writeAttempts)).toEqual([1, 6]);
  await p.reload();
  await ready(p);
  await p.click("#projects");
  await p.locator("#recent button").first().click();
  await expect(p.locator("#sheet")).toHaveText("MEP-301");
  await ready(p);
  await expect(p.locator("#sheets .starred")).toHaveCount(1);
});

test("Workspace · failing to index a new project rolls back its documents without a page error", async ({
  page: p,
}) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  await p.goto("./");
  await ready(p);
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "recent") throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await p.click("#projects");
  await p.fill("#projectName", "Synthetic test");
  await p.click("#saveProject");
  await expect(p.locator("#storageStatus")).toContainText("Could not save");
  await expect(p.locator("#saveProject")).toBeEnabled();
  const counts = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("plan-review-projects");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(["projects", "recent"]);
          const docs = tx.objectStore("projects").count(),
            recent = tx.objectStore("recent").count();
          tx.oncomplete = () => resolve([docs.result, recent.result]);
          tx.onabort = () => reject(tx.error);
          db.close();
        };
      }),
  );
  expect(counts).toEqual([0, 0]);
  expect(errors).toEqual([]);
});
