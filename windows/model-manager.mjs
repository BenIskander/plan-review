import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, open, readFile, rename, statfs, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { spawn } from "node:child_process";

export const MODEL = Object.freeze({
  model: "Qwen3-1.7B · Q8_0",
  name: "Qwen3-1.7B-Q8_0.gguf",
  bytes: 1834426016,
  sha: "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a",
  revision: "61cf2fab285ddd4cad3dafa9c69dfef96426ee0b",
});
const endpoint = "https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/" + MODEL.revision + "/" + MODEL.name;
const empty = () => ({ format: "plan-review-model-cache-1", file: null, clients: {} });
const ownerName = /^[a-f0-9]{64}$/;
const fileName = /^qwen3-[a-f0-9-]{36}\.gguf$/;
async function info(p) {
  try {
    return await lstat(p);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
async function plain(p) {
  let at = parse(resolve(p)).root;
  for (const part of relative(at, resolve(p)).split(sep).filter(Boolean)) {
    at = join(at, part);
    const s = await info(at);
    if (!s) break;
    if (s.isSymbolicLink()) throw Error("Choose a folder and model without links or junctions.");
  }
}
async function free(p) {
  while (!(await info(p))) {
    const parent = dirname(p);
    if (p === parent) break;
    p = parent;
  }
  const s = await statfs(p, { bigint: true });
  return Number(s.bavail * s.bsize);
}
const signature = (s) => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join("-");
function gguf(head) {
  return (
    head.length >= 24 &&
    head.toString("ascii", 0, 4) === "GGUF" &&
    head.readUInt32LE(4) === 3 &&
    head.readBigUInt64LE(8) > 0n &&
    head.readBigUInt64LE(16) > 0n
  );
}
async function validatedStream(parts, spec, { handle, signal, onProgress } = {}) {
  let received = 0,
    header = Buffer.alloc(0);
  const hash = createHash("sha256");
  for await (const part of parts) {
    signal?.throwIfAborted();
    const chunk = Buffer.from(part);
    received += chunk.length;
    if (received > spec.bytes) throw Error("The model exceeds the pinned size.");
    if (header.length < 24) header = Buffer.concat([header, chunk.subarray(0, 24 - header.length)]);
    if (header.length >= 24 && !gguf(header)) throw Error("This file is not the supported GGUF model.");
    hash.update(chunk);
    if (handle) {
      let offset = 0;
      while (offset < chunk.length) {
        const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
        if (!bytesWritten) throw Error("Unable to store model bytes.");
        offset += bytesWritten;
      }
    }
    onProgress?.({ received, total: spec.bytes });
  }
  signal?.throwIfAborted();
  if (received !== spec.bytes || !gguf(header) || hash.digest("hex") !== spec.sha)
    throw Error("Model verification failed. Check the file and retry.");
}
function allowed(url) {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    [
      "huggingface.co",
      "cdn-lfs.huggingface.co",
      "cdn-lfs.hf.co",
      "cdn-lfs-us-1.hf.co",
      "cas-bridge.xethub.hf.co",
      "us.aws.cdn.hf.co",
      "eu.aws.cdn.hf.co",
    ].includes(url.hostname)
  );
}
async function modelDownload(signal) {
  let url = new URL(endpoint);
  for (let n = 0; n < 6; n++) {
    if (!allowed(url)) throw Error("The model host returned an unsupported redirect.");
    const res = await fetch(url, {
      redirect: "manual",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal,
      headers: { "Accept-Encoding": "identity" },
    });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.has("location")) {
      await res.body?.cancel();
      url = new URL(res.headers.get("location"), url);
      continue;
    }
    if (
      res.status !== 200 ||
      !res.body ||
      (res.headers.has("content-length") && Number(res.headers.get("content-length")) !== MODEL.bytes)
    ) {
      await res.body?.cancel();
      throw Error("The model host could not supply the complete file. Retry or choose an existing file.");
    }
    return res.body;
  }
  throw Error("Too many model host redirects.");
}
async function exclusive(dir, action) {
  const key = createHash("sha256").update(dir.toLowerCase()).digest("hex");
  const server = createServer((socket) => socket.destroy());
  await new Promise((yes, no) => {
    server.once("error", () =>
      no(Error("Another Plan Review model operation is active. Retry after it finishes.")),
    );
    server.listen(
      process.platform === "win32"
        ? "\\\\.\\pipe\\plan-review-model-" + key
        : process.platform === "linux"
          ? "\0plan-review-model-" + key
          : join("/tmp", "plan-review-model-" + key.slice(0, 24) + ".sock"),
      yes,
    );
  });
  try {
    return await action();
  } finally {
    await new Promise((done) => server.close(done));
  }
}
async function picker(signal) {
  if (process.platform !== "win32" || !isAbsolute(process.env.SystemRoot || ""))
    throw Error("Select the model on a Windows installation.");
  const exe = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const cmd =
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $d=New-Object Windows.Forms.OpenFileDialog; $d.Title='Choose the verified Qwen3-1.7B Q8_0 model'; $d.Filter='GGUF model (*.gguf)|*.gguf'; if($d.ShowDialog() -eq 'OK'){[Console]::Write($d.FileName)}";
  return new Promise((yes, no) => {
    const child = spawn(exe, ["-NoProfile", "-STA", "-Command", cmd], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      signal,
    });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (s) => {
      output += s;
      if (output.length > 32768) child.kill();
    });
    child.once("error", no);
    child.once("close", (code) =>
      code === 0 && isAbsolute(output) ? yes(output) : no(Error("File selection canceled.")),
    );
  });
}
// Test fixtures use the same checksum, size, locking and publication paths with small inputs.
// Installed and portable launchers use the pinned factory, without injecting providers.
export function createModelManager({ appRoot }) {
  if (!isAbsolute(process.env.LOCALAPPDATA || "")) throw Error("Local application storage is unavailable.");
  return modelStore({
    appRoot,
    cache: join(process.env.LOCALAPPDATA, "PlanReviewModels", "models"),
    spec: MODEL,
    download: modelDownload,
    free,
    picker,
  });
}
export function modelStore({ appRoot, cache, spec, download, free: freeBytes, picker: pick }) {
  if (!isAbsolute(appRoot) || !isAbsolute(cache)) throw Error("Expected absolute installation folders.");
  const owner = createHash("sha256").update(resolve(appRoot).toLowerCase()).digest("hex");
  if (!ownerName.test(spec.sha)) throw Error("Invalid pinned model identifier.");
  const record = join(cache, "plan-review-models-" + spec.sha + ".json");
  const bundled = join(appRoot, "models", spec.name);
  const verified = new Map();
  const checks = new Map();
  async function state() {
    await plain(record);
    if (!(await info(record))) return empty();
    const s = JSON.parse(await readFile(record, "utf8"));
    if (
      s.format !== empty().format ||
      !(s.file === null || fileName.test(s.file)) ||
      !s.clients ||
      Array.isArray(s.clients) ||
      typeof s.clients !== "object" ||
      Object.entries(s.clients).some(
        ([k, v]) => !ownerName.test(k) || !["managed", "off", "bundled"].includes(v),
      )
    )
      throw Error("The model cache record is invalid. Preserve it and repair the installation.");
    return s;
  }
  async function save(s) {
    await plain(cache);
    await mkdir(cache, { recursive: true });
    const temp = join(cache, randomUUID() + ".json.tmp");
    await writeFile(temp, JSON.stringify(s), { flag: "wx", mode: 0o600 });
    await rename(temp, record);
  }
  async function valid(path, signal) {
    await plain(path);
    const s = await info(path);
    if (!s?.isFile() || s.size !== spec.bytes) return false;
    const key = signature(s);
    if (verified.get(path) === key) return true;
    async function check() {
      try {
        await validatedStream(createReadStream(path, { signal }), spec, { signal });
        if (signature(await lstat(path)) !== key) return false;
        verified.set(path, key);
        return true;
      } catch {
        signal?.throwIfAborted();
        return false;
      }
    }
    if (signal) return check();
    const id = path + ":" + key;
    if (!checks.has(id))
      checks.set(
        id,
        check().finally(() => checks.delete(id)),
      );
    return checks.get(id);
  }
  async function candidate(s, signal) {
    if (s.clients[owner] === "off") return;
    if (await valid(bundled, signal)) return { path: bundled, source: "bundled" };
    if (s.file && (await valid(join(cache, s.file), signal)))
      return { path: join(cache, s.file), source: "managed" };
  }
  async function status() {
    const s = await state(),
      hit = await candidate({ ...s, clients: { ...s.clients, [owner]: "managed" } });
    return {
      ready: s.clients[owner] !== "off" && !!hit,
      enabled: s.clients[owner] !== "off" && !!hit,
      model: spec.model,
      revision: spec.revision,
      bytes: spec.bytes,
      requiredBytes: hit ? 0 : spec.bytes + 65536,
      availableBytes: await freeBytes(cache),
      source: hit?.source || "none",
    };
  }
  async function resolveModel() {
    return exclusive(cache, async () => {
      const s = await state(),
        hit = await candidate(s);
      if (!hit) throw Error("Install or enable the verified local model in Settings.");
      if (s.clients[owner] !== hit.source) {
        s.clients[owner] = hit.source;
        await save(s);
      }
      return hit.path;
    });
  }
  // Recover only a partial transfer journaled by this model manager. The
  // per-cache lock guarantees a second running installer cannot own it.
  const transferRecord = join(cache, "transfer-" + spec.sha + ".json");
  async function recoverTransfer() {
    await plain(transferRecord);
    if (!(await info(transferRecord))) return;
    const journal = JSON.parse(await readFile(transferRecord, "utf8"));
    if (
      journal.format !== "plan-review-transfer-1" ||
      journal.sha !== spec.sha ||
      !fileName.test(journal.name)
    )
      throw Error("The interrupted transfer record is invalid. Preserve the cache and check model storage.");
    const partial = join(cache, journal.name + ".part");
    await plain(partial);
    const prior = await info(partial);
    if (prior?.isFile()) await unlink(partial);
    await unlink(transferRecord);
  }
  async function acquire(path, { signal, onProgress } = {}) {
    await exclusive(cache, async () => {
      await recoverTransfer();
      const s = await state();
      const hit = await candidate({ ...s, clients: { ...s.clients, [owner]: "managed" } }, signal);
      if (hit) {
        if (path && !(await valid(path, signal)))
          throw Error("Model verification failed. Check the file and retry.");
        s.clients[owner] = hit.source;
        await save(s);
        return;
      }
      if ((await freeBytes(cache)) < spec.bytes + 65536)
        throw Error("Insufficient free space for the verified model and staging record.");
      if (path) {
        await plain(path);
        const stat = await info(path);
        if (!stat?.isFile() || stat.size !== spec.bytes)
          throw Error("Select the complete supported model file.");
      }
      await plain(cache);
      await mkdir(cache, { recursive: true });
      const name = "qwen3-" + randomUUID() + ".gguf",
        target = join(cache, name),
        temp = target + ".part";
      await writeFile(
        transferRecord,
        JSON.stringify({ format: "plan-review-transfer-1", sha: spec.sha, name }),
        { flag: "wx", mode: 0o600 },
      );
      try {
        const handle = await open(temp, "wx", 0o600);
        const bounded = AbortSignal.any([AbortSignal.timeout(60 * 60 * 1000), ...(signal ? [signal] : [])]);
        try {
          const stream = path ? createReadStream(path, { signal: bounded }) : await download(bounded);
          await validatedStream(stream, spec, { signal: bounded, onProgress, handle });
          await handle.sync();
        } finally {
          await handle.close();
        }
        signal?.throwIfAborted();
        await rename(temp, target);
        s.file = name;
        s.clients[owner] = "managed";
        await save(s);
        verified.set(target, signature(await lstat(target)));
      } finally {
        await recoverTransfer();
      }
    });
    return status();
  }
  async function change(remove) {
    await exclusive(cache, async () => {
      const s = await state();
      s.clients[owner] = "off";
      const shared = Object.entries(s.clients).some(([key, value]) => key !== owner && value === "managed");
      if (remove && s.file && !shared) {
        const path = join(cache, s.file);
        await plain(path);
        // Only delete an owned cache object that still matches the pinned model.
        const discard = await valid(path);
        s.file = null;
        await save(s);
        if (discard) {
          await unlink(path);
          verified.delete(path);
        }
      } else await save(s);
    });
    return status();
  }
  return {
    status,
    resolveModel,
    download: (opts) => acquire(undefined, opts),
    select: (p, opts) => acquire(p, opts),
    choose: async (opts = {}) => acquire(await pick(opts.signal), opts),
    disable: () => change(false),
    remove: () => change(true),
  };
}
