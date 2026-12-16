// Run from the repository root after generating fixtures. Supply a local
// build directory to compare versions with the same browser and inputs.
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const folder = process.argv[2] || "dist";
const { serve } = await import(pathToFileURL(resolve(folder, "serve.mjs")));
const host = serve({ port: 0 });
await once(host, "listening");
let browser;
try {
  browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await p.goto("http://127.0.0.1:" + host.address().port + "/");
  await p.waitForSelector("#stage[data-ready=true]");
  await p.click("#open");
  await p.setInputFiles("#newFile", ["tests/fixtures/large.pdf", "tests/fixtures/incoming.pdf"]);
  await p.click("#load");
  await p.waitForSelector("#importer", { state: "hidden" });
  await p.waitForSelector("#stage[data-ready=true]");
  assert.equal(await p.textContent("#pos"), "1 / 240");
  assert.equal(await p.locator("#tabList button").count(), 2);

  const samples = [];
  // Warm up once, then repeat the identical burst. The times cover input
  // handling and synchronous layout, excluding async PDF paint and user delays.
  for (let i = 0; i < 6; i++) {
    await p.waitForFunction(() => {
      const index = document.querySelector("#sheets");
      const box = index.getBoundingClientRect();
      const visible = [...index.querySelectorAll(".thumb")].filter((slot) => {
        const rect = slot.getBoundingClientRect();
        return rect.bottom > box.top && rect.top < box.bottom;
      });
      return visible.length > 0 && visible.every((slot) => slot.querySelector("canvas"));
    });
    const result = await p.evaluate(() => {
      const index = document.querySelector("#sheets");
      const star = document.querySelector("#bookmark");
      const search = document.querySelector("#search");
      const initial = [...index.querySelectorAll("canvas")];
      const observer = new MutationObserver(() => {});
      observer.observe(index, { childList: true });
      const inserted = () => observer.takeRecords().reduce((sum, e) => sum + e.addedNodes.length, 0);
      const start = performance.now();
      for (let j = 0; j < 8; j++) {
        star.click();
        void index.scrollHeight;
      }
      const togglesMs = performance.now() - start;
      const toggleRows = inserted();
      const reused = initial.filter((c) => c.isConnected).length;
      const filterStart = performance.now();
      for (const ch of "core layout 240") {
        search.value += ch;
        search.dispatchEvent(new Event("input", { bubbles: true }));
        void index.scrollHeight;
      }
      const filterMs = performance.now() - filterStart;
      const filterRows = inserted();
      observer.disconnect();
      // Keep explicit references across removal so the metric does not depend
      // on garbage collector timing. These pixels exclude GPU and worker data.
      const retiredPixels = initial.reduce((sum, c) => sum + c.width * c.height, 0);
      return {
        togglesMs,
        toggleRows,
        initial: initial.length,
        reused,
        filterMs,
        filterRows,
        retiredPixels,
      };
    });
    assert.deepEqual(await p.locator("#sheets strong").allTextContents(), ["E-240"]);
    if (i) samples.push(result);
    await p.fill("#search", "");
    assert.equal(await p.locator("#sheets .row").count(), 240);
  }
  console.log("Chromium", browser.version(), "· 1440 × 900 · 240 + 8 sheets · five measured repetitions");
  console.table(samples);
  const median = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[2];
  console.log("Medians", Object.fromEntries(Object.keys(samples[0]).map((key) => [key, median(key)])));
} finally {
  await browser?.close();
  host.close();
}
