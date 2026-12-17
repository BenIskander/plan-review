import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

// Run with a private test profile and an installed or extracted Windows edition.
// The packaged processes use only their own Node runtime and the Windows system path.
const [root, profile, mode, audit] = process.argv.slice(2);
if (!root || !profile || !["ready", "skip", "settings", "remove", "download"].includes(mode) || !audit) {
  throw Error(
    "Usage: node tests/windows-qa-package.mjs <application> <private profile> <ready|skip|settings|remove|download> <audit directory>",
  );
}
const sys = process.env.SystemRoot;
const allowDownload = mode === "download";
const monitor = resolve(audit, "qa-network.mjs");
const output = resolve(audit, "requests-" + Date.now() + ".jsonl");
await writeFile(
  monitor,
  [
    'import {appendFileSync} from "node:fs";',
    "const original=globalThis.fetch;",
    "globalThis.fetch=(input,options)=>{const dest=new URL(input instanceof Request?input.url:input);",
    'appendFileSync(process.env.PLAN_REVIEW_QA_LOG,JSON.stringify({host:dest.hostname,method:options?.method||"GET"})+"\\n");',
    'if(process.env.PLAN_REVIEW_QA_DOWNLOAD!=="yes")throw Error("Offline QA");',
    "return original(input,options);};",
  ].join("\n"),
);
await writeFile(output, "");
const pkg = resolve(root);
const env = {
  SystemRoot: sys,
  WINDIR: sys,
  LOCALAPPDATA: resolve(profile),
  USERPROFILE: resolve(profile),
  TEMP: process.env.TEMP,
  TMP: process.env.TEMP,
  PATH: join(sys, "System32") + ";" + sys,
  PLAN_REVIEW_QA_LOG: output,
  PLAN_REVIEW_QA_DOWNLOAD: allowDownload ? "yes" : "no",
};
const node = join(pkg, "runtime", "node.exe");
const start =
  'const module = await import(process.argv[1]);const s=await module.serveWindows({port:0});process.stdin.resume();process.stdin.on("end",()=>s.close());';
const child = spawn(
  node,
  [
    "--import",
    pathToFileURL(monitor).href,
    "--input-type=module",
    "-e",
    start,
    pathToFileURL(join(pkg, "serve.mjs")).href,
  ],
  { cwd: resolve(audit), env, windowsHide: true },
);
const childClose = once(child, "close");
let stdout = "",
  stderr = "";
child.stderr.on("data", (s) => (stderr += s.toString()));
let browser;
try {
  const url = await new Promise((yes, no) => {
    const timeout = setTimeout(() => no(Error("Local launch timed out: " + stderr)), 20000);
    child.stdout.on("data", (s) => {
      stdout += s.toString();
      const m = /http:\/\/127\.0\.0\.1:\d+\//.exec(stdout);
      if (m) {
        clearTimeout(timeout);
        yes(m[0]);
      }
    });
    child.once("exit", () => {
      clearTimeout(timeout);
      no(Error("Launcher exited " + stderr));
    });
  });
  for (const name of [
    "runtime/node.exe",
    "runtime/llama/llama-completion.exe",
    "models/Qwen3-1.7B-Q8_0.gguf",
    "windows-package.json",
    "windows/model-manager.mjs",
  ]) {
    assert.equal((await fetch(new URL(name, url), { method: "HEAD" })).status, 404, name);
  }
  const network = [],
    errors = [];
  browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route("**/*", (route) => {
    const u = route.request().url();
    if (/^https?:/.test(u) && new URL(u).origin !== new URL(url).origin) {
      network.push(new URL(u).host);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(url);
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
  await page.keyboard.press("Shift+w");
  const local = page.getByRole("button", { name: "Local AI", exact: true });
  await local.click();
  const dlg = page.getByRole("dialog", { name: "Local AI", exact: true });
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("[data-space]")).toContainText("Available", { timeout: 30000 });
  const status = dlg.locator("[data-state]");
  if (mode === "skip" || mode === "download") await expect(status).toContainText("Standard report");
  if (mode === "ready" || mode === "settings" || mode === "remove")
    await expect(status).toContainText("Ready");
  if (mode === "settings") {
    await dlg.getByRole("button", { name: "Disable AI" }).click();
    await expect(status).toContainText("Standard report");
    await dlg.getByRole("button", { name: "Enable verified model" }).click();
    await expect(status).toContainText("Ready");
  }
  if (mode === "download") {
    await dlg.getByRole("button", { name: "Install local AI now" }).click();
    await expect(status).toContainText("Ready", { timeout: 180000 });
  }
  if (mode === "remove") {
    await dlg.getByRole("button", { name: "Remove managed model…" }).click();
    await dlg.getByRole("button", { name: "Remove model", exact: true }).click();
    await expect(status).toContainText("Standard report");
  }
  await dlg.getByRole("button", { name: "Close", exact: true }).click();
  await expect(local).toBeFocused();
  await page.keyboard.press("Escape");
  if (["ready", "settings", "download"].includes(mode)) {
    await page.click("#compare");
    await page.click("#summarizeChanges");
    await expect(page.locator("#summaryStatus")).toContainText("selected highlights", { timeout: 120000 });
    await expect(page.locator("#summaryRows article")).toHaveCount(5);
  } else if (mode === "skip") {
    await page.click("#compare");
    await page.click("#summarizeChanges");
    await expect(page.locator("#summaryStatus")).toContainText("Standard evidence report ready", {
      timeout: 60000,
    });
    await expect(page.locator("#summaryRows article")).toHaveCount(5);
  }
  const log = (await readFile(output, "utf8")).trim().split("\n").filter(Boolean).map(JSON.parse);
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  if (!allowDownload) assert.deepEqual(log, []);
  for (const item of log) {
    assert.equal(item.method, "GET");
    assert.ok(
      [
        "huggingface.co",
        "cas-bridge.xethub.hf.co",
        "us.aws.cdn.hf.co",
        "eu.aws.cdn.hf.co",
        "cdn-lfs-us-1.hf.co",
        "cdn-lfs.huggingface.co",
        "cdn-lfs.hf.co",
      ].includes(item.host),
    );
  }
  console.log(
    JSON.stringify({
      mode,
      requests: log,
      browserExternalRequests: network,
      errors,
      summary: await page.locator("#summaryStatus").textContent(),
    }),
  );
} finally {
  if (browser) await browser.close();
  child.stdin.end();
  if (child.exitCode === null) {
    const t = setTimeout(() => child.kill(), 4000);
    await childClose;
    clearTimeout(t);
  }
}
