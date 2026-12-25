// Exercise the packaged UI with stock Edge on a disposable Windows QA machine.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    mode: { type: "string" },
    input: { type: "string", default: "C:\\PlanReviewInput" },
    results: { type: "string", default: "C:\\PlanReviewResults" },
    edge: { type: "string" },
    port: { type: "string", default: "48737" },
  },
});
assert(
  process.platform === "win32" && ["ready", "skip"].includes(values.mode),
  "Specify --mode ready or skip on Windows.",
);
assert(/^\d+$/.test(values.port) && Number(values.port) > 0 && Number(values.port) <= 65535, "Invalid port.");
const origin = "http://127.0.0.1:" + Number(values.port);
const input = resolve(values.input),
  results = resolve(values.results);
await mkdir(results, { recursive: true });
const output = await mkdtemp(join(results, "field-"));
const proof = {
  passed: false,
  mode: values.mode,
  startedUtc: new Date().toISOString(),
  cases: [],
  externalPageRequests: 0,
  pageExceptions: 0,
};
const fixtures = ["mill-creek-original.pdf", "mill-creek-addendum.pdf"].map((name) => join(input, name));
const hashFile = async (file) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
const profile = await mkdtemp(join(await realpath(tmpdir()), "PlanReview-QA-Edge-"));
let browser, session, cdp, receive, browserClosed;

// The private pipe belongs to this browser process. It has no TCP listener.
function connect(child) {
  let id = 0,
    buffer = "";
  const pending = new Map();
  const rejects = (error) => {
    for (const item of pending.values()) item.reject(error);
    pending.clear();
  };
  child.on("error", rejects);
  child.on("exit", () => rejects(Error("The QA browser exited.")));
  child.stdio[3].on("error", rejects);
  child.stdio[4]
    .on("error", rejects)
    .setEncoding("utf8")
    .on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\0")) {
        const end = buffer.indexOf("\0");
        const raw = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!raw) continue;
        const msg = JSON.parse(raw);
        if (msg.id) {
          const item = pending.get(msg.id);
          if (!item) continue;
          pending.delete(msg.id);
          if (msg.error) item.reject(Error(item.method + " failed (" + msg.error.code + ")."));
          else item.resolve(msg.result);
        } else if (msg.sessionId === session) receive?.(msg.method, msg.params);
      }
    });
  return (method, params = {}, sessionId) =>
    new Promise((resolveCall, rejectCall) => {
      const key = ++id;
      const timeout = setTimeout(() => {
        pending.delete(key);
        rejectCall(Error(method + " timed out."));
      }, 30000);
      pending.set(key, {
        method,
        resolve: (data) => {
          clearTimeout(timeout);
          resolveCall(data);
        },
        reject: (error) => {
          clearTimeout(timeout);
          rejectCall(error);
        },
      });
      child.stdio[3].write(JSON.stringify({ id: key, method, params, sessionId }) + "\0");
    });
}
const command = (method, params) => cdp(method, params, session);
async function evaluate(expression) {
  const answer = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (answer.exceptionDetails) throw Error("Browser workflow expression failed.");
  return answer.result.value;
}
async function waitFor(expression, label, timeout = 180000) {
  const deadline = Date.now() + timeout;
  do {
    if (await evaluate(expression)) return;
    await pause(200);
  } while (Date.now() < deadline);
  throw Error("Timed out waiting for " + label + ".");
}
async function click(selector) {
  const s = JSON.stringify(selector);
  await waitFor(
    `(() => { const e = document.querySelector(${s}); return e && !e.disabled && e.getClientRects().length; })()`,
    selector,
  );
  await evaluate(`document.querySelector(${s}).click()`);
}
async function upload(selector, file) {
  const { root } = await command("DOM.getDocument");
  const { nodeId } = await command("DOM.querySelector", { nodeId: root.nodeId, selector });
  assert(nodeId, "Missing file selector");
  await command("DOM.setFileInputFiles", { nodeId, files: [file] });
}
function parseCsv(raw) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  const text = raw.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ",") {
      row.push(cell);
      cell = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  assert(!quoted && rows.length > 1, "Malformed CSV.");
  const headings = rows.shift();
  return rows.map((cells) => {
    assert.equal(cells.length, headings.length, "CSV column count");
    return Object.fromEntries(headings.map((name, i) => [name, cells[i]]));
  });
}
let currentResponses = new Map();
function watch(method, p) {
  if (method === "Runtime.exceptionThrown") proof.pageExceptions++;
  if (method === "Network.requestWillBeSent") {
    const u = new URL(p.request.url);
    if (["http:", "https:", "ws:", "wss:"].includes(u.protocol)) {
      if (
        u.origin !== origin ||
        (p.request.method !== "GET" && !(p.request.method === "POST" && u.pathname === "/local-ai"))
      )
        proof.externalPageRequests++;
      if (u.origin === origin && u.pathname === "/local-ai" && p.request.postData) {
        try {
          if (JSON.parse(p.request.postData).action === "summarize") currentResponses.set(p.requestId, []);
        } catch {
          proof.pageExceptions++;
        }
      }
    }
  }
}
async function captureSet(name, expectedSheets) {
  currentResponses = new Map();
  await click("#compare");
  await click("#summarizeChanges");
  const ready = values.mode === "ready";
  const marker = ready ? "Qwen3 selected highlights" : "Standard evidence report";
  const deadline = Date.now() + 180000;
  let state;
  while (true) {
    // The dialog element is reused. Read the status and this set's rows in one
    // browser task so an earlier summary cannot satisfy a later register check.
    state = await evaluate(`({
      open: document.querySelector("#addendumSummary").open,
      status: document.querySelector("#summaryStatus").textContent,
      titles: Array.from(document.querySelectorAll("#summaryRows article h4"), h=>h.textContent.split(" · ")[0]),
      brief: document.querySelector("#meetingBrief").textContent,
      exportReady: !document.querySelector("#summaryCSV").disabled
    })`);
    if (
      state.open &&
      state.exportReady &&
      state.status.startsWith(expectedSheets.length + " incoming pages · ") &&
      state.status.includes(marker) &&
      state.titles.length === expectedSheets.length &&
      state.titles.every((id, i) => id === expectedSheets[i])
    )
      break;
    if (Date.now() >= deadline) {
      proof.registerMismatch = {
        name,
        expected: expectedSheets,
        actual: state.titles,
        status: state.status,
        open: state.open,
        exportReady: state.exportReady,
      };
      throw Error("The completed " + name + " register did not match the expected sheets.");
    }
    await pause(200);
  }
  assert.deepEqual(state.titles, expectedSheets, name + " sheet register");
  if (name === "alder") {
    for (const t of [
      "2 incoming copies of C-101",
      "A-101 revision 1 with original page 5",
      "E-201 appears new",
      "Incoming page 5 needs a manual sheet ID check",
    ])
      assert(state.brief.includes(t), name + " source summary");
  } else {
    assert.match(state.brief, /3[’']-4".+3[’']-8"/);
    assert(state.brief.includes("Do not relocate valve V-12."));
  }
  await click("#summaryCSV");
  await waitFor(
    'document.querySelector("#summaryDownload")?.download.endsWith(".csv") && document.querySelector("#summaryDownload").href.startsWith("blob:")',
    "CSV",
  );
  const csv = await evaluate(
    '(async()=> (await fetch(document.querySelector("#summaryDownload").href)).text())()',
  );
  const rows = parseCsv(csv);
  await writeFile(join(output, name + ".csv"), csv, { flag: "wx" });
  const sheets = rows.filter((r) => r.Record === "Sheet" && r.Role === "Incoming");
  assert.deepEqual(
    sheets.map((r) => [Number(r.Page), r["Printed sheet"]]),
    expectedSheets.map((s, i) => [i + 1, s === "Unlabeled" ? "" : s]),
  );
  const highlights = rows.filter((r) => r.Record === "Qwen highlight");
  const exported = [...new Set(highlights.map((r) => r.ID))];
  assert.equal(exported.length > 0, ready);
  if (ready) {
    const ids = [];
    for (const requestId of currentResponses.keys()) {
      const body = await command("Network.getResponseBody", { requestId });
      const result = JSON.parse(
        body.base64Encoded ? Buffer.from(body.body, "base64").toString("utf8") : body.body,
      );
      assert(Array.isArray(result.sourceIds) && result.sourceIds.length, "Missing local inference response");
      ids.push(...result.sourceIds);
    }
    assert.deepEqual(exported, ids.slice(0, 6), name + " Qwen source IDs");
    for (const h of highlights)
      assert(
        rows.some(
          (r) =>
            ["Meeting", "Sheet", "Evidence"].includes(r.Record) &&
            ["ID", "Finding", "Role", "File", "Page", "Literal source"].every((k) => r[k] === h[k]),
        ),
        "Unmatched highlight citation",
      );
  }
  if (name === "alder") {
    const pair = rows.filter((r) => r.Record === "Sheet" && r["Printed sheet"] === "A-101");
    assert.deepEqual(pair.map((r) => [r.Role, r.Page]).sort(), [
      ["Incoming", "2"],
      ["Original", "5"],
    ]);
  } else {
    const rotated = rows.filter((r) => r.Record === "Sheet" && r["Printed sheet"] === "U-201");
    assert.deepEqual(rotated.map((r) => [r.Role, r.Page, r.Rotation]).sort(), [
      ["Incoming", "2", "90"],
      ["Original", "2", "90"],
    ]);
  }
  await click("#summaryPDF");
  await waitFor(
    'document.querySelector("#summaryDownload")?.download.endsWith(".pdf") && document.querySelector("#summaryDownload").href.startsWith("blob:")',
    "PDF",
  );
  const pdf = await evaluate(
    `(async()=> { const b=new Uint8Array(await (await fetch(document.querySelector("#summaryDownload").href)).arrayBuffer()); if(b.length>8*1024*1024)throw Error(); let text=""; for(let i=0;i<b.length;i+=8192)text+=String.fromCharCode(...b.subarray(i,i+8192)); return btoa(text); })()`,
  );
  const bytes = Buffer.from(pdf, "base64");
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.match(bytes.subarray(-1024).toString("latin1"), /%%EOF/);
  await writeFile(join(output, name + ".pdf"), bytes, { flag: "wx" });
  const { data } = await command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"), { flag: "wx" });
  if (name === "alder") {
    await click('#summaryRows article[data-page="2"] summary');
    await waitFor(
      "document.querySelector('#summaryRows article[data-page=\"2\"] details[open] canvas')?.width > 0",
      "A-101 overlay",
    );
    assert(
      await evaluate(
        `(() => { const b=[...document.querySelectorAll('#summaryRows article[data-page="2"] details[open] button')].find(el=>/Original .*p\\. 5/.test(el.textContent)); if(!b)return false; b.click();return true; })()`,
      ),
      "Original source control",
    );
    await waitFor(
      '!document.querySelector("#comparison").open && document.querySelector("#sheet").textContent.includes("A-101")',
      "A-101 source navigation",
    );
  }
  proof.cases.push({
    name,
    pages: expectedSheets.length,
    modelSourceIds: exported,
    pdfBytes: bytes.length,
    status: state.status,
  });
}

try {
  const before = await Promise.all(fixtures.map(hashFile));
  const candidates = values.edge
    ? [values.edge]
    : [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA]
        .filter(Boolean)
        .map((root) => join(root, "Microsoft", "Edge", "Application", "msedge.exe"));
  let exe;
  for (const file of candidates) {
    try {
      await access(file);
      exe = file;
      break;
    } catch {
      // Edge can be installed in any of the candidate directories.
    }
  }
  assert(exe, "Stock Microsoft Edge was not found. Set --edge to its installed executable.");
  browser = spawn(
    exe,
    [
      "--headless=new",
      "--remote-debugging-pipe",
      "--user-data-dir=" + profile,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-sync",
      "--disable-component-update",
      "--disable-extensions",
      "--window-size=1440,1000",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
  );
  browserClosed = new Promise((done) => {
    browser.once("exit", done);
    browser.once("error", done);
  });
  cdp = connect(browser);
  const v = await cdp("Browser.getVersion");
  proof.browser = v.product;
  proof.userAgent = v.userAgent;
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  ({ sessionId: session } = await cdp("Target.attachToTarget", { targetId, flatten: true }));
  receive = watch;
  await command("Network.enable");
  await command("Page.enable");
  await command("Runtime.enable");
  await command("Page.navigate", { url: origin });
  await waitFor('document.querySelector("#stage")?.dataset.ready==="true"', "Alder Court drawing");
  assert.equal(
    await evaluate("document.querySelector('meta[name=\"application-version\"]')?.content"),
    "1.1.0",
  );
  assert(
    await evaluate("!!document.querySelector('meta[name=\"plan-review-local-ai\"]')"),
    "Expected packaged Windows viewer",
  );
  await captureSet("alder", ["C-101", "A-101", "E-201", "C-101", "Unlabeled"]);
  await click("#open");
  await upload("#oldFile", fixtures[0]);
  await upload("#newFile", fixtures[1]);
  await click("#load");
  await waitFor(
    `!document.querySelector("#importer").open && document.querySelector("#stage")?.dataset.ready==="true" &&
      document.querySelector('#tabList button[aria-pressed="true"]')?.title === "mill-creek-addendum.pdf" &&
      document.querySelector("#sheet")?.textContent.trim() === "M-301" &&
      document.querySelector("#pos")?.textContent.trim() === "1 / 6"`,
    "Mill Creek addendum, M-301 on page 1 of 6",
  );
  await captureSet("mill-creek", ["M-301", "U-201", "G-104", "E-330", "E-330", "Unlabeled"]);
  assert.deepEqual(await Promise.all(fixtures.map(hashFile)), before, "Original fixture changed");
  proof.fixtureSHA256 = before;
  assert.equal(proof.pageExceptions, 0, "Uncaught viewer exception");
  assert.equal(proof.externalPageRequests, 0, "Unexpected browser page request");
  proof.passed = true;
} catch (error) {
  if (error.code === "ERR_ASSERTION" && (Array.isArray(error.actual) || Array.isArray(error.expected))) {
    proof.assertionValues = { actual: error.actual, expected: error.expected };
  }
  proof.failure =
    error.code === "ERR_ASSERTION"
      ? String(error.message).split("\n")[0]
      : error.code || String(error.message).slice(0, 220);
  process.exitCode = 1;
} finally {
  if (cdp && browser?.exitCode === null && browser?.pid) {
    await cdp("Browser.close").catch(() => {});
    await Promise.race([browserClosed, pause(3000)]);
    if (browser.exitCode === null) browser.kill();
    await browserClosed;
  }
  const base = await realpath(tmpdir());
  if (dirname(profile) === base && profile.startsWith(join(base, "PlanReview-QA-Edge-"))) {
    try {
      await rm(profile, { recursive: true, maxRetries: 8, retryDelay: 200 });
    } catch {
      proof.profileCleanup = "Private QA profile remained in the guest temporary directory.";
    }
  }
  proof.finishedUtc = new Date().toISOString();
  await writeFile(join(output, "result.json"), JSON.stringify(proof, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ output, passed: proof.passed, failure: proof.failure }));
}
