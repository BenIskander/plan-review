import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { modelStore } from "../windows/model-manager.mjs";
import { configureAI } from "../windows/setup.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "Plan Review setup "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const previousLocalData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  t.after(() => {
    if (previousLocalData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousLocalData;
  });
  t.mock.method(globalThis, "fetch", () => {
    throw Error("Unexpected external request in installer copy test");
  });
  const app = join(root, "installed");
  const source = join(root, "extraction");
  const bytes = Buffer.alloc(1024);
  bytes.write("GGUF");
  bytes.writeUInt32LE(3, 4);
  bytes.writeBigUInt64LE(1n, 8);
  bytes.writeBigUInt64LE(1n, 16);
  const name = "Qwen3-1.7B-Q8_0.gguf";
  const spec = {
    model: "Qwen3 test fixture",
    revision: "fixture",
    name,
    bytes: bytes.length,
    sha: createHash("sha256").update(bytes).digest("hex"),
  };
  let transfers = 0;
  const manager = modelStore({
    appRoot: app,
    cache: join(root, "cache"),
    spec,
    free: async () => 1e9,
    download: async () => {
      transfers++;
      return [bytes];
    },
    picker: async () => {
      throw Error("Unexpected file picker");
    },
  });
  const seed = async (dir) => {
    await mkdir(dir, { recursive: true });
    const file = join(dir, name);
    await writeFile(file, bytes);
    return file;
  };
  const transcript = [];
  t.mock.method(console, "log", (message) => transcript.push(String(message)));
  async function setup(mode, controls = manager) {
    // Skipping must never briefly enable or acquire a model, even if a later
    // disable would leave the final status and download count unchanged.
    if (mode === "skip") {
      const unexpected = () => assert.fail("Setup touched the model before opt-in");
      controls = {
        ...controls,
        download: unexpected,
        reuse: unexpected,
        choose: unexpected,
        select: unexpected,
        resolveModel: unexpected,
      };
    }
    transcript.length = 0;
    await configureAI(app, source, { mode }, controls);
    const numbered = transcript.filter((line) => /^\s*[123]\s/.test(line));
    assert.equal(numbered.length, 3);
    assert.match(numbered[1], /existing model file/i);
    assert.match(numbered[2], /skip for now/i);
    return { first: numbered[0], text: transcript.join("\n") };
  }
  return {
    source,
    root,
    manager,
    setup,
    transfers: () => transfers,
    seed,
    bytes,
  };
}

test("recommended setup offers the optional download only when no verified model exists", async (t) => {
  const f = await fixture(t);
  const before = await f.setup("skip");
  assert.match(before.first, /download.+Qwen3.+Hugging Face.+1\.83 GB/i);
  assert.equal(f.transfers(), 0);
  assert.equal((await f.manager.status()).ready, false);
  await f.setup("download");
  assert.equal(f.transfers(), 1);
  assert.equal((await f.manager.status()).ready, true);
});

for (const state of ["enabled", "disabled"]) {
  test(`setup offers verified cache reuse when this version is ${state}`, async (t) => {
    const f = await fixture(t);
    const source = await f.seed(join(f.root, "user model"));
    await f.manager.select(source);
    const cached = await f.manager.resolveModel();
    if (state === "disabled") await f.manager.disable();
    assert.equal((await f.manager.status()).ready, state === "enabled");
    const skipped = await f.setup("skip");
    assert.match(skipped.first, /reuse.*verified.+model/i);
    assert.doesNotMatch(skipped.first, /download Qwen3|Hugging Face|1\.83 GB/i);
    assert.match(skipped.text, /Model staging needs 0 bytes/i);
    assert.equal((await f.manager.status()).ready, false);
    assert.equal(f.transfers(), 0);
    const accepted = await f.setup("download");
    assert.match(accepted.first, /(?:use|reuse|enable)|available/i);
    assert.equal(f.transfers(), 0);
    assert.equal(await f.manager.resolveModel(), cached);
    assert.deepEqual(await readFile(source), f.bytes);
  });
}

test("Full Offline setup describes and verifies the bundled file without network acquisition", async (t) => {
  const f = await fixture(t);
  const file = await f.seed(join(f.source, "models"));
  const before = await f.setup("skip");
  assert.match(before.first, /included|bundled|offline package/i);
  assert.doesNotMatch(before.first, /Hugging Face|download Qwen3/i);
  assert.equal(f.transfers(), 0);
  assert.equal((await f.manager.status()).ready, false);
  await f.setup("bundled");
  assert.equal(f.transfers(), 0);
  assert.equal((await f.manager.status()).ready, true);
  assert.deepEqual(await readFile(file), f.bytes);
});

test("a missing cached model after the choice never converts reuse into a download", async (t) => {
  const f = await fixture(t);
  const external = await f.seed(join(f.root, "local model"));
  await f.manager.select(external);
  const cached = await f.manager.resolveModel();
  let reuseCalls = 0;
  const controls = {
    ...f.manager,
    async reuse(options) {
      reuseCalls++;
      await rm(cached);
      return f.manager.reuse(options);
    },
  };
  await assert.rejects(f.setup("download", controls), /model|copy|cache|available/i);
  assert.equal(reuseCalls, 1);
  assert.equal(f.transfers(), 0);
  assert.equal((await f.manager.status()).ready, false);
  assert.deepEqual(await readFile(external), f.bytes);
});
