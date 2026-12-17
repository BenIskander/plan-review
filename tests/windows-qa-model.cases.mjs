import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { modelStore } from "../windows/model-manager.mjs";

function model(root, revision, version, downloads) {
  const bytes = Buffer.alloc(2048, revision);
  bytes.write("GGUF");
  bytes.writeUInt32LE(3, 4);
  bytes.writeBigUInt64LE(200n, 8);
  bytes.writeBigUInt64LE(9n, 16);
  return modelStore({
    appRoot: join(root, version),
    cache: join(root, "shared"),
    spec: {
      bytes: bytes.length,
      model: "Fixture",
      revision: String(revision),
      name: "test.gguf",
      sha: createHash("sha256").update(bytes).digest("hex"),
    },
    download: async () => {
      downloads.push(revision);
      return [bytes];
    },
    free: async () => 1e9,
  });
}

test("An explicit changed-model upgrade can be rolled back without fetching or replacing the earlier model", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "PlanReview-model-rollback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const transfers = [];
  const first = model(root, 1, "v1", transfers);
  const next = model(root, 2, "v2", transfers);
  await first.download();
  const original = await first.resolveModel();
  const originalBytes = await readFile(original);
  assert.equal((await next.status()).ready, false);
  assert.deepEqual(transfers, [1]);
  await next.download();
  assert.deepEqual(transfers, [1, 2]);
  assert.notEqual(await next.resolveModel(), original);
  assert.equal((await first.status()).ready, true);
  await next.remove();
  assert.equal(await first.resolveModel(), original);
  assert.deepEqual(await readFile(original), originalBytes);
  assert.deepEqual(transfers, [1, 2]);
});

test("Choosing a different file verifies its bytes even when an earlier model is ready", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "PlanReview-check-choice-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const transfers = [];
  const m = model(root, 7, "v1", transfers);
  await m.download();
  const known = await m.resolveModel();
  const damaged = Buffer.from(await readFile(known));
  damaged[damaged.length - 1] ^= 1;
  const file = join(root, "usb-source.gguf");
  await writeFile(file, damaged);
  await assert.rejects(m.select(file), /verification failed/);
  assert.equal(await m.resolveModel(), known);
  assert.deepEqual(await readFile(file), damaged);
  assert.deepEqual(transfers, [7]);
});

test("An interrupted process reclaims its staged bytes on explicit retry and preserves nearby files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "PlanReview-killed-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bytes = Buffer.alloc(2048, 8);
  bytes.write("GGUF");
  bytes.writeUInt32LE(3, 4);
  bytes.writeBigUInt64LE(200n, 8);
  bytes.writeBigUInt64LE(9n, 16);
  const cache = join(root, "shared");
  await mkdir(cache);
  const other = join(cache, "unrelated.part");
  await writeFile(other, "Keep");
  const moduleURL = new URL("../windows/model-manager.mjs", import.meta.url).href;
  const childSource = [
    "import {modelStore} from " + JSON.stringify(moduleURL) + ";",
    "const bytes=Buffer.from(process.argv[1],'hex');",
    "const store=modelStore({...JSON.parse(process.argv[2]),free:async()=>1e7, download:async()=>[bytes.subarray(0,1024),bytes.subarray(1024)]});",
    "await store.download({onProgress:()=>process.exit(35)});",
  ].join("\n");
  const child = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      childSource,
      bytes.toString("hex"),
      JSON.stringify({
        appRoot: join(root, "v1"),
        cache,
        spec: {
          sha: createHash("sha256").update(bytes).digest("hex"),
          bytes: bytes.length,
          name: "test.gguf",
          revision: "8",
          model: "Fixture",
        },
      }),
    ],
    { encoding: "utf8", timeout: 20000 },
  );
  assert.equal(child.status, 35, child.stderr);
  const m = model(root, 8, "v1", []);
  const partial = (await readdir(cache)).find((n) => n.endsWith(".gguf.part"));
  assert.ok(partial);
  assert.equal((await readFile(join(cache, partial))).length, 1024);
  assert.equal((await m.status()).ready, false);
  await m.download();
  assert.equal((await m.status()).ready, true);
  assert.deepEqual(await readFile(await m.resolveModel()), bytes);
  assert.ok(!(await readdir(cache)).includes(partial));
  assert.equal(await readFile(other, "utf8"), "Keep");
});
