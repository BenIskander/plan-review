import test from "node:test";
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
