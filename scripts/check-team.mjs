// Run with a built or extracted distribution: node scripts/check-team.mjs [folder]
import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { request } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const folder = process.argv[2] || "dist";
const { serve } = await import(pathToFileURL(resolve(folder, "serve.mjs")));
const { startTeam } = await import(pathToFileURL(resolve(folder, "team-server.mjs")));
const hash = "a".repeat(64);
const create = { kind: "create", name: "Project engineer", title: "Alder Court", pages: 3 };
const drawing = {
  page: 2,
  tool: "cloud",
  a: { x: 0.3, y: 0.4 },
  b: { x: 0.6, y: 0.8 },
  text: "Door clearance",
  resolved: false,
};
const post = (code, change) => ({
  kind: "post",
  code,
  action: { name: "Inspector", nonce: crypto.randomUUID(), change },
});

async function checkServer(start, check) {
  const server = start({ port: 0 });
  await once(server, "listening");
  try {
    assert.equal(server.address().address, "127.0.0.1");
    await check("http://127.0.0.1:" + server.address().port);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

async function checkTransport(browser, base, hosted) {
  const owner = await browser.newContext(),
    guest = await browser.newContext();
  try {
    const calls = [];
    async function open(context, path) {
      await context.addCookies([{ name: "private", value: "local", url: base }]);
      const page = await context.newPage();
      page.on("request", (req) => {
        if (req.method() === "POST") calls.push(req);
      });
      await page.goto(base + path);
      assert.equal(
        await page.evaluate(async () => {
          const api = await import("./team-transport.js");
          globalThis.send = api.requestRoom;
          return api.hosted;
        }),
        hosted,
      );
      return (op, digest = hash) => page.evaluate((data) => globalThis.send(data), { hash: digest, op });
    }
    const a = await open(owner, "/");
    const b = await open(hosted ? guest : owner, "/plan-review/");
    assert.equal(calls.length, 0);
    if (!hosted) await owner.setOffline(true);

    const { ownerCode, view } = await a(create);
    const { viewer, editor, commenter } = view.invites;
    const read = { kind: "read", code: viewer };
    if (hosted) {
      assert.equal(calls.length, 1);
      assert.equal((await calls[0].allHeaders()).cookie, undefined);
      assert.deepEqual(calls[0].postDataJSON(), { hash, op: create });
      await guest.setOffline(true);
      await assert.rejects(b(read));
      await guest.setOffline(false);
      assert.equal(
        await guest
          .pages()[0]
          .evaluate(async () =>
            (await indexedDB.databases()).some((db) => db.name === "plan-review-rooms"),
          ),
        false,
      );
    } else {
      const otherProfile = await open(guest, "/");
      assert.equal((await otherProfile(read)).kind, "error");
    }

    assert.equal((await b(read, "b".repeat(64))).kind, "error");
    const response = await b(read);
    assert.equal(response.view.role, "viewer");
    assert(!response.view.invites && !response.ownerCode);
    assert.equal((await b(post(viewer, { kind: "add", drawing }))).kind, "error");
    const add = post(editor, { kind: "add", drawing });
    assert.equal((await b(add)).view.items.length, 1);
    assert.equal((await b(add)).view.items.length, 1);
    const edit = (code, text) =>
      post(code, {
        kind: "edit",
        id: 1,
        base: 1,
        drawing: { ...drawing, text },
      });
    const edits = await Promise.all([a(edit(ownerCode, "East")), b(edit(editor, "West"))]);
    assert.equal(edits.filter((e) => e.conflict).length, 1);
    await Promise.all([
      a(post(ownerCode, { kind: "reply", id: 1, text: "Check return." })),
      b(post(commenter, { kind: "reply", id: 1, text: "Noted." })),
    ]);
    assert.equal((await b(read)).view.entries.length, 4);
    assert.equal((await b({ ...read, since: 4 })).kind, "unchanged");
    await a(post(ownerCode, { kind: "rotate", role: "viewer" }));
    assert.equal((await b(read)).kind, "error");
    assert.equal((await b({ kind: "end", code: editor })).kind, "error");
    assert.equal((await a({ kind: "end", code: ownerCode })).kind, "ended");
    assert.equal((await b({ kind: "read", code: editor })).kind, "error");
    if (hosted) {
      assert(
        calls.every((r) => [base + "/team-room", base + "/plan-review/team-room"].includes(r.url())),
      );
    } else assert.equal(calls.length, 0);
  } finally {
    await owner.close();
    await guest.close();
  }
}

// Exercise the real HTTP boundary with synthetic content, only over loopback.
function send(base, headers = {}, body = JSON.stringify({ hash, op: create })) {
  return new Promise((done, reject) => {
    const req = request(
      base + "/team-room",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: base, ...headers },
      },
      (res) => {
        const parts = [];
        res.on("data", (part) => parts.push(part));
        res.on("end", () =>
          done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

// A reviewer might save a downloaded report in the installation folder.
// Use a disposable synthetic distribution, never a real user's exported file.
const fixture = await mkdtemp(resolve(tmpdir(), "plan-review-static-"));
try {
  const path = (name) => resolve(fixture, name);
  await copyFile(resolve(folder, "serve.mjs"), path("serve.mjs"));
  await writeFile(path("index.html"), "Viewer");
  await writeFile(path("team-assets.json"), JSON.stringify(["index.html"]));
  await writeFile(path("personal.csv"), "Example only");
  const local = await import(pathToFileURL(path("serve.mjs")));
  await checkServer(local.serve, async (base) => {
    for (const prefix of ["/", "/plan-review/"]) {
      const response = await fetch(base + prefix);
      assert.equal(await response.text(), "Viewer");
      for (const method of ["GET", "HEAD"]) {
        assert.equal(
          (await fetch(base + prefix + "personal.csv", { method })).status,
          404,
          "Only built assets may be served",
        );
      }
      assert.equal(response.headers.get("content-security-policy"), "frame-ancestors 'none'");
    }
    assert.equal((await send(base, { host: "plans.invalid" })).status, 403);
  });
  console.log("Static release folder privacy checks passed.");
} finally {
  await rm(fixture, { recursive: true, force: true });
}

const proxy = "https://plans.invalid";
assert.throws(() => startTeam({ port: 0, origin: "http://plans.invalid" }));
assert.throws(() => startTeam({ port: 0, origin: proxy + "/other" }));
await checkServer(
  (options) => startTeam({ ...options, origin: proxy }),
  async (base) => {
    assert.equal((await send(base)).status, 403);
    const headers = { host: "plans.invalid", origin: proxy };
    assert.equal((await send(base, { ...headers, origin: base })).status, 403);
    assert.equal((await send(base, headers)).status, 200);
  },
);
const browser = await chromium.launch();
try {
  await checkServer(serve, async (base) => {
    assert.equal((await send(base)).status, 404);
    assert.equal((await fetch(base + "/team-assets.json")).status, 200);
    await checkTransport(browser, base, false);
    console.log("Offline room checks passed.");
  });
  await checkServer(startTeam, async (base) => {
    // The manifest itself is on disk but absent from its list of served files.
    assert.equal((await fetch(base + "/team-assets.json")).status, 404);
    assert.equal((await fetch(base + "/plan-review/team-assets.json")).status, 404);
    assert.equal((await fetch(base + "/plan-review/samples/original.pdf")).status, 200);
    await checkTransport(browser, base, true);
    assert.equal((await send(base, { host: "plans.invalid" })).status, 403);
    assert.equal((await send(base, { origin: proxy })).status, 403);
    assert.equal((await send(base, { "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await send(base, { "content-type": "text/plain" })).status, 415);
    assert.equal((await send(base, {}, "{")).status, 400);
    assert.equal((await send(base, {}, " ".repeat(16385))).status, 413);
    console.log("Hosted room and origin checks passed.");
  });
} finally {
  await browser.close();
}

// Dropped create responses strand the owner's invitation. Recover those slots
// without timing out rooms whose participants have already checked in.
let elapsed = 0;
await checkServer(
  (options) => startTeam({ ...options, now: () => elapsed }),
  async (base) => {
    async function call(op, digest = hash) {
      const response = await send(base, {}, JSON.stringify({ hash: digest, op }));
      assert.equal(response.status, 200);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.equal(response.headers["access-control-allow-origin"], undefined);
      return JSON.parse(response.body);
    }
    const rooms = [];
    for (let i = 0; i < 32; i++) {
      const result = await call(create);
      assert.equal(result.kind, "view");
      rooms.push(result);
    }
    const [owner, read, edited, abandoned] = rooms;
    elapsed = 59_999;
    assert.equal((await call(create)).kind, "error");
    assert.equal((await call({ kind: "read", code: owner.ownerCode, since: 0 })).kind, "unchanged");
    assert.equal((await call({ kind: "read", code: read.view.invites.viewer })).kind, "view");
    const add = { kind: "add", drawing };
    assert.equal((await call(post(edited.view.invites.editor, add))).kind, "view");
    const late = { kind: "read", code: abandoned.ownerCode };
    assert.equal((await call(late, "b".repeat(64))).kind, "error");
    assert.equal((await call(post(abandoned.view.invites.viewer, add))).kind, "error");
    elapsed = 60_000;
    assert.equal((await call(late)).kind, "error");
    for (let i = 0; i < 29; i++) assert.equal((await call(create)).kind, "view");
    assert.equal((await call(create)).kind, "error");
    elapsed = 3_600_000;
    for (const { ownerCode } of [owner, read, edited])
      assert.equal((await call({ kind: "read", code: ownerCode })).kind, "view");
    console.log("Abandoned room expiry and active room retention passed.");
  },
);
