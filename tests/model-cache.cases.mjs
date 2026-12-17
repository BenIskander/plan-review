import test, { mock } from "node:test";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { modelStore } from "../windows/model-manager.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "Plan Review modèle "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bytes = Buffer.alloc(8000, 90);
  bytes.write("GGUF");
  bytes.writeUInt32LE(3, 4);
  bytes.writeBigUInt64LE(222n, 8);
  bytes.writeBigUInt64LE(19n, 16);
  const spec = {
    model: "Test",
    name: "reference.gguf",
    revision: "fixture",
    bytes: bytes.length,
    sha: createHash("sha256").update(bytes).digest("hex"),
  };
  let network = 0,
    space = 1e9;
  let transfer = () => [bytes];
  const cache = join(root, "managed");
  const store = (v = "v1") =>
    modelStore({
      appRoot: join(root, v),
      cache,
      spec,
      download: async (signal) => {
        network++;
        return transfer(signal);
      },
      free: async () => space,
      picker: async () => join(root, "external.gguf"),
    });
  return {
    root,
    bytes,
    cache,
    spec,
    store,
    requests: () => network,
    space: (x) => {
      space = x;
    },
    transfer: (x) => {
      transfer = x;
    },
  };
}
test("no request until chosen, exact checksum, shared install and safe removal", async (t) => {
  const f = await fixture(t),
    a = f.store(),
    b = f.store("v2");
  assert.equal((await a.status()).ready, false);
  assert.equal(f.requests(), 0);
  await a.download();
  const path = await a.resolveModel();
  assert.deepEqual(await readFile(path), f.bytes);
  await b.download();
  assert.equal(await b.resolveModel(), path);
  assert.equal(f.requests(), 1);
  await a.remove();
  assert.deepEqual(await readFile(path), f.bytes);
  assert.equal((await a.status()).ready, false);
  await b.remove();
  await assert.rejects(readFile(path), { code: "ENOENT" });
});
test("prior local file and portable bundled copy stay intact", async (t) => {
  const f = await fixture(t),
    m = f.store();
  const file = join(f.root, "external.gguf");
  await writeFile(file, f.bytes);
  await m.choose();
  await m.disable();
  assert.equal((await m.status()).ready, false);
  await m.download();
  assert.equal(f.requests(), 0);
  await m.remove();
  assert.deepEqual(await readFile(file), f.bytes);
  const folder = join(f.root, "portable", "models");
  await mkdir(folder, { recursive: true });
  const path = join(folder, f.spec.name);
  await writeFile(path, f.bytes);
  const p = f.store("portable");
  assert.equal(await p.resolveModel(), path);
  await p.remove();
  assert.deepEqual(await readFile(path), f.bytes);
  assert.equal(f.requests(), 0);
});
test("limited storage, corrupt bytes, LFS text and truncated downloads allow a clean retry", async (t) => {
  const f = await fixture(t),
    m = f.store();
  f.space(123);
  await assert.rejects(m.download(), /space/);
  assert.equal(f.requests(), 0);
  f.space(1e9);
  for (const part of [
    Buffer.from("version https://git-lfs.github.com/spec/v1"),
    f.bytes.subarray(0, 99),
    Buffer.concat([f.bytes.subarray(0, -1), Buffer.from("!")]),
  ]) {
    f.transfer(() => [part]);
    await assert.rejects(m.download());
    assert.equal((await m.status()).ready, false);
    assert.deepEqual(await readdir(f.cache), []);
  }
  f.transfer(() => [f.bytes]);
  await m.download();
  assert.equal((await m.status()).ready, true);
});
test("cancellation, transport loss and concurrent launch do not publish partial models", async (t) => {
  const f = await fixture(t),
    m = f.store();
  const ctl = new AbortController();
  f.transfer(() => [f.bytes.subarray(0, 200), f.bytes.subarray(200)]);
  await assert.rejects(m.download({ signal: ctl.signal, onProgress: () => ctl.abort() }));
  assert.deepEqual(await readdir(f.cache), []);
  let enter, release;
  const entered = new Promise((r) => {
      enter = r;
    }),
    hold = new Promise((r) => {
      release = r;
    });
  f.transfer(async function* () {
    yield f.bytes.subarray(0, 200);
    enter();
    await hold;
    throw Error("network unavailable");
  });
  const first = m.download();
  await entered;
  try {
    await assert.rejects(f.store("v2").download(), /Another Plan Review/);
  } finally {
    release();
  }
  await assert.rejects(first, /network/);
  assert.deepEqual(await readdir(f.cache), []);
});
test("a modified cache file requires explicit repair, existing source never removed", async (t) => {
  const f = await fixture(t),
    m = f.store();
  await m.download();
  const old = await m.resolveModel();
  await writeFile(old, Buffer.alloc(f.bytes.length));
  assert.equal((await f.store().status()).ready, false);
  assert.equal(f.requests(), 1);
  await assert.rejects(m.resolveModel());
  await m.download();
  assert.equal(f.requests(), 2);
  assert.notEqual(await m.resolveModel(), old);
  assert.deepEqual(await readFile(old), Buffer.alloc(f.bytes.length));
});

test("a malformed interrupted journal preserves unrelated files and permits the next explicit transfer", async (t) => {
  for (const [description, content, useFile] of [
    ["empty", "", false],
    ["truncated", '{"format":"plan-review-transfer-1"', true],
    ["invalid type", "null", false],
    [
      "wrong digest",
      (sha, name) => JSON.stringify({ format: "plan-review-transfer-1", sha: "0".repeat(64), name }),
      true,
    ],
    [
      "unsafe name",
      (sha, name) => JSON.stringify({ format: "plan-review-transfer-1", sha, name: "../" + name }),
      false,
    ],
  ]) {
    await t.test(description, async (subtest) => {
      const f = await fixture(subtest);
      const m = f.store();
      const name = "qwen3-129b4c84-46be-4629-a2e9-e6ca303bf293.gguf";
      const record = join(f.cache, "transfer-" + f.spec.sha + ".json");
      const broken = typeof content === "function" ? content(f.spec.sha, name) : content;
      await mkdir(f.cache);
      await writeFile(record, broken);
      const keep = [join(f.root, name + ".part"), join(f.cache, name + ".part")];
      for (const path of keep) await writeFile(path, "Unrelated work");
      await writeFile(join(f.root, "external.gguf"), f.bytes);
      assert.equal((await m.status()).ready, false);
      assert.equal(f.requests(), 0);
      if (useFile) await m.choose();
      else await m.download();
      assert.equal(f.requests(), useFile ? 0 : 1);
      assert.deepEqual(await readFile(await m.resolveModel()), f.bytes);
      for (const path of keep) assert.equal(await readFile(path, "utf8"), "Unrelated work");
      await assert.rejects(readFile(record), { code: "ENOENT" });
      const quarantined = (await readdir(f.cache)).filter((n) => n.startsWith("invalid-transfer-"));
      assert.equal(quarantined.length, 1);
      assert.equal(await readFile(join(f.cache, quarantined[0]), "utf8"), broken);
    });
  }
});

test("publishing the transfer journal is atomic and precedes model acquisition", async (t) => {
  const f = await fixture(t);
  const record = join(f.cache, "transfer-" + f.spec.sha + ".json");
  const realRename = fs.rename;
  let observed = false;
  mock.method(fs, "rename", async (from, to) => {
    if (to !== record) return realRename(from, to);
    assert.equal(JSON.parse(await readFile(from, "utf8")).sha, f.spec.sha);
    await assert.rejects(readFile(record), { code: "ENOENT" });
    assert.equal(f.requests(), 0);
    observed = true;
    throw Error("Interrupted before journal publication");
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(f.store().download(), /Interrupted before journal publication/);
    assert.ok(observed);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.deepEqual(await readdir(f.cache), []);
  await f.store().download();
  assert.equal(f.requests(), 1);
});

test("a verified payload survives catalogue-write failure and recovers with a full disk", async (t) => {
  const f = await fixture(t);
  const record = join(f.cache, "transfer-" + f.spec.sha + ".json");
  const catalogue = join(f.cache, "plan-review-models-" + f.spec.sha + ".json");
  const realRename = fs.rename;
  mock.method(fs, "rename", async (from, to) => {
    if (to === catalogue) throw Error("Interrupted before catalogue publication");
    return realRename(from, to);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(f.store().download(), /Interrupted before catalogue publication/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  const { name } = JSON.parse(await readFile(record, "utf8"));
  const saved = join(f.cache, name);
  assert.deepEqual(await readFile(saved), f.bytes);
  assert.equal((await f.store().status()).ready, false);
  f.space(0);
  const supplied = join(f.root, "external.gguf");
  await writeFile(supplied, "Incorrect file");
  await assert.rejects(f.store().select(supplied), /verification failed/);
  assert.equal(await readFile(supplied, "utf8"), "Incorrect file");
  assert.deepEqual(await readFile(saved), f.bytes);
  const retry = f.store();
  await retry.download();
  assert.equal(await retry.resolveModel(), saved);
  assert.equal(f.requests(), 1);
  assert.equal((await readdir(f.cache)).filter((n) => n.endsWith(".gguf")).length, 1);
  await assert.rejects(readFile(record), { code: "ENOENT" });
});

test("a damaged promoted file is preserved while local-file recovery validates a replacement", async (t) => {
  const f = await fixture(t);
  await mkdir(f.cache);
  const name = "qwen3-129b4c84-46be-4629-a2e9-e6ca303bf293.gguf";
  const target = join(f.cache, name);
  const damaged = Buffer.from(f.bytes);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(target, damaged);
  const record = join(f.cache, "transfer-" + f.spec.sha + ".json");
  await writeFile(record, JSON.stringify({ format: "plan-review-transfer-1", sha: f.spec.sha, name }));
  await writeFile(join(f.root, "external.gguf"), f.bytes);
  const m = f.store();
  await m.choose();
  assert.notEqual(await m.resolveModel(), target);
  assert.deepEqual(await readFile(target), damaged);
  assert.deepEqual(await readFile(await m.resolveModel()), f.bytes);
  assert.equal(f.requests(), 0);
});
