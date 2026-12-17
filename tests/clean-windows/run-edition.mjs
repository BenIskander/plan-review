// Stock Windows Sandbox. Bootstrap with the package's verified Node on the read-only input share.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import {
  access,
  appendFile,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rename,
  stat,
  statfs,
  writeFile,
} from "node:fs/promises";
import { arch, hostname, networkInterfaces, platform, userInfo } from "node:os";
import { basename, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";

const { values } = parseArgs({
  options: { mode: { type: "string" }, resume: { type: "boolean", default: false } },
});
const mode = values.mode;
assert(
  ["online", "offline", "skip", "existing"].includes(mode),
  "Specify --mode offline, online, skip or existing.",
);
assert(platform() === "win32" && arch() === "x64", "Use Windows x64.");
const stage = "C:\\PlanReviewInput",
  results = "C:\\PlanReviewResults";
const local = join(process.env.LOCALAPPDATA, "PlanReview-QA", mode);
const installed = join(process.env.LOCALAPPDATA, "PlanReview-Windows");
const managed = join(process.env.LOCALAPPDATA, "PlanReviewModels", "models");
const installedCmd = join(installed, "Start-Plan-Review-Windows.cmd");
const installedNode = join(installed, "versions", "1.1.0-windows-x64", "runtime", "node.exe");
const extracted = join(local, "Edition \u00e9"),
  app = join(extracted, "Plan Review");
const portableNode = join(app, "runtime", "node.exe");
const modelSource = join(stage, "Qwen3-1.7B-Q8_0.gguf");
const modelSHA = "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a";
const nodeSHA = "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e";
const zipName =
  mode === "offline"
    ? "Plan-Review-v1.1.0-Full-Offline-Windows-x64.zip"
    : "Plan-Review-v1.1.0-Windows-Setup-x64.zip";
const zip = join(stage, zipName),
  sys = join(process.env.SystemRoot, "System32");
const ps = join(sys, "WindowsPowerShell", "v1.0", "powershell.exe");
const run = promisify(execFile);
const utc = () => new Date().toISOString();
const eqPath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
const writeJSON = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
const readJSON = async (path) => JSON.parse(await readFile(path, "utf8"));
async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
}
async function sha(path) {
  const h = createHash("sha256");
  for await (const bytes of createReadStream(path)) h.update(bytes);
  return h.digest("hex");
}
const addressCount = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && !n.internal).length;
let attempt,
  expected,
  currentStep = "guest identity",
  observing = false,
  observation,
  observationError;

// Only fixed OS queries go through stock Windows PowerShell. Values use environment variables.
async function osQuery(command, vars = {}) {
  const prefix = "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);";
  // A no-match Get-NetTCPConnection query leaves PowerShell's last-command status false.
  // Empty results are valid. Terminating cmdlet errors still exit before the explicit success.
  const { stdout } = await run(
    ps,
    ["-NoProfile", "-NonInteractive", "-Command", prefix + command + ";exit 0"],
    {
      windowsHide: true,
      timeout: 30000,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, ...vars },
    },
  );
  return stdout.trim();
}
async function assertGuest() {
  assert.equal(userInfo().username.toLowerCase(), "wdagutilityaccount", "Run in Windows Sandbox.");
  assert.equal(basename(process.env.USERPROFILE).toLowerCase(), "wdagutilityaccount");
  const machine = JSON.parse(
    await osQuery(
      "Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer,Model | ConvertTo-Json -Compress",
    ),
  );
  assert.equal(machine.Manufacturer, "Microsoft Corporation", "Unrecognized guest manufacturer.");
  assert.equal(machine.Model, "Virtual Machine", "Unrecognized guest machine.");
}
function disconnected() {
  assert.equal(addressCount(), 0, "Guest has an active non-loopback network address.");
}
async function disconnectGuest() {
  await assertGuest();
  const adapters = await osQuery(
    "$n=@(Get-NetAdapter | Where-Object Status -eq 'Up'); ConvertTo-Json -InputObject @($n | Select-Object Name,Status,InterfaceDescription) -Compress",
  );
  await writeJSON(join(attempt, "guest-adapters-before-disconnect.json"), JSON.parse(adapters));
  await osQuery(
    "Get-NetAdapter | Where-Object Status -eq 'Up' | Disable-NetAdapter -Confirm:$false -ErrorAction Stop",
  );
  for (let n = 0; addressCount() && n < 45; n++) await delay(1000);
  disconnected();
}
function event(action, name) {
  console.log(action + " " + name);
  return appendFile(join(attempt, "events.jsonl"), JSON.stringify({ utc: utc(), action, name }) + "\n");
}
async function step(name, fn) {
  const mark = join(local, name + ".passed.json");
  if (await exists(mark)) {
    await event("previously passed in this guest", name);
    return;
  }
  currentStep = name;
  await event("begin", name);
  await fn();
  const temp = mark + "." + randomUUID() + ".tmp";
  await writeJSON(temp, { name, utc: utc(), evidence: attempt });
  await rename(temp, mark);
  await event("pass", name);
}
async function sourceHashes() {
  const names = [
    "mill-creek-original.pdf",
    "mill-creek-addendum.pdf",
    "probe.mjs",
    "field-check.mjs",
    "run-edition.mjs",
  ];
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await sha(join(stage, n))])));
}
async function modelFile(path) {
  const st = await stat(path);
  assert.equal(st.size, 1834426016, "Unexpected model size.");
  assert.equal(await sha(path), modelSHA, "Unexpected model SHA-256.");
  return { file: basename(path), bytes: st.size, sha256: modelSHA, mtime: st.mtime.toISOString() };
}
async function modelFiles() {
  if (!(await exists(managed))) return [];
  return (await readdir(managed, { withFileTypes: true }))
    .filter((f) => f.isFile() && f.name.endsWith(".gguf"))
    .map((f) => join(managed, f.name));
}
async function managedModel() {
  const files = await modelFiles();
  assert.equal(files.length, 1, "Expected a single managed GGUF.");
  return modelFile(files[0]);
}

const sampleCommand = [
  "$roots=@(($env:QA_CASE+'\\'),($env:QA_INSTALL+'\\'))",
  "$p=@(Get-Process -Name node,llama-completion -ErrorAction SilentlyContinue | Where-Object {$f=$_.Path; $f -and ($f.StartsWith($roots[0],[StringComparison]::OrdinalIgnoreCase) -or $f.StartsWith($roots[1],[StringComparison]::OrdinalIgnoreCase))})",
  "$rows=@(if($p.Count){$c=@(Get-NetTCPConnection -OwningProcess @($p | ForEach-Object {[uint32]$_.Id}) -ErrorAction SilentlyContinue); foreach($i in $p){[PSCustomObject]@{pid=$i.Id;name=$i.Name;peers=@($c|Where-Object OwningProcess -eq $i.Id|Select-Object RemoteAddress,RemotePort,State)}}})",
  "ConvertTo-Json -InputObject $rows -Depth 4 -Compress",
].join(";");
async function observe() {
  while (observing) {
    const start = utc();
    const rows = JSON.parse(await osQuery(sampleCommand, { QA_CASE: local, QA_INSTALL: installed }));
    await appendFile(
      join(attempt, "process-network.jsonl"),
      JSON.stringify({ start, end: utc(), rows }) + "\n",
    );
    if (observing) await delay(1000);
  }
}
async function launch(cmd, args, label) {
  await access(cmd);
  const out = await open(join(attempt, label + ".stdout.txt"), "wx");
  let err;
  try {
    err = await open(join(attempt, label + ".stderr.txt"), "wx");
    for (const token of [cmd, ...args])
      assert(!/["%&|<>!^\r\n]/.test(token), "Unexpected launcher path or switch.");
    const line = '"' + [cmd, ...args].map((a) => '"' + a + '"').join(" ") + '"';
    const child = spawn(join(sys, "cmd.exe"), ["/d", "/s", "/c", line], {
      cwd: local,
      windowsHide: true,
      windowsVerbatimArguments: true,
      env: { ...process.env, PORT: "48737" },
      stdio: ["pipe", out.fd, err.fd],
    });
    const exit = once(child, "exit").then(([code, signal]) => ({ code, signal }));
    // A spawn error is also observed by once("spawn"). Never leave a pending rejection.
    exit.catch(() => {});
    await once(child, "spawn");
    child.stdin.on("error", () => {});
    child.stdin.end("\r\n");
    return { child, exit };
  } finally {
    await out.close();
    if (err) await err.close();
  }
}
async function install(choice, label) {
  const args = ["--ai", choice];
  if (choice === "file") args.push("--model-file", modelSource);
  const { child, exit } = await launch(join(app, "Install.cmd"), args, label);
  // On timeout leave the case open for inspection. Never kill an arbitrary Node process.
  const timer = setTimeout(() => child.kill(), 3900000);
  try {
    const end = await exit;
    assert.equal(end.code, 0, "Installer failed. Inspect " + label + ".stderr.txt.");
  } finally {
    clearTimeout(timer);
  }
  await access(installedCmd);
}
const ownerCommand = [
  "$e=Get-NetTCPConnection -State Listen -LocalPort 48737 -LocalAddress 127.0.0.1 -ErrorAction SilentlyContinue|Select-Object -First 1",
  "if($e){$p=Get-Process -Id $e.OwningProcess; [PSCustomObject]@{pid=$p.Id;path=$p.Path;born=$p.StartTime.ToUniversalTime().Ticks.ToString()}|ConvertTo-Json -Compress}",
].join(";");
async function owner() {
  const value = await osQuery(ownerCommand);
  return value ? JSON.parse(value) : undefined;
}
async function stopOwned(p) {
  const query =
    "$p=Get-Process -Id ([int]$env:QA_PID) -ErrorAction SilentlyContinue; if($p -and $p.Path -ieq $env:QA_NODE -and $p.StartTime.ToUniversalTime().Ticks.ToString() -eq $env:QA_BORN){$p.Kill(); [void]$p.WaitForExit(10000)}";
  await osQuery(query, { QA_PID: String(p.pid), QA_NODE: p.path, QA_BORN: p.born });
}
async function probe(node, phase, label) {
  const result = join(attempt, label + ".json");
  await run(node, [join(stage, "probe.mjs"), phase, zip, expected, result], {
    windowsHide: true,
    timeout: 420000,
  });
  assert.equal((await readJSON(result)).passed, true);
}
async function viewer(cmd, node, phase, label) {
  assert(!(await owner()), "Port 48737 is busy. Close the prior guest test viewer before resuming.");
  const { child, exit } = await launch(cmd, [], label);
  let listener;
  try {
    const deadline = Date.now() + 180000;
    do {
      assert(
        child.exitCode === null && child.signalCode === null,
        "Viewer launcher exited. Inspect " + label + ".stderr.txt.",
      );
      const current = await owner();
      if (current) {
        assert(eqPath(current.path, node), "Unexpected loopback port owner.");
        listener = current;
        break;
      }
      await delay(400);
    } while (Date.now() < deadline);
    assert(listener, "Verified viewer did not begin listening.");
    await probe(node, phase, label);
    const proof = join(attempt, label + "-field");
    await mkdir(proof);
    await run(
      node,
      [
        join(stage, "field-check.mjs"),
        "--mode",
        phase === "skip" ? "skip" : "ready",
        "--input",
        stage,
        "--results",
        proof,
      ],
      { windowsHide: true, timeout: 600000, maxBuffer: 4 * 1024 * 1024 },
    );
  } finally {
    if (listener) await stopOwned(listener);
    const timer = setTimeout(() => child.kill(), 10000);
    try {
      await exit;
    } finally {
      clearTimeout(timer);
    }
  }
}

try {
  console.log(utc() + " Starting Windows Sandbox acceptance for " + mode + ".");
  await assertGuest();
  await access(results);
  attempt = await mkdtemp(join(results, mode + "-" + utc().replace(/[:.]/g, "-") + "-"));
  currentStep = "verify input";
  assert(
    eqPath(process.execPath, join(stage, "runtime", "node.exe")),
    "Start with the staged package runtime.",
  );
  assert.equal(await sha(process.execPath), nodeSHA, "Bootstrap runtime digest mismatch.");
  const lines = (await readFile(join(stage, "SHA256SUMS.txt"), "utf8"))
    .split(/\r?\n/)
    .map((l) => l.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/))
    .filter((m) => m?.[2] === zipName);
  assert.equal(lines.length, 1, "Checksum manifest must identify exactly one candidate archive.");
  expected = lines[0][1].toLowerCase();
  assert.equal(await sha(zip), expected, "Candidate ZIP failed verification.");
  const identity = {
    mode,
    zip: zipName,
    sha256: expected,
    bootstrapSHA256: nodeSHA,
    machine: hostname(),
    stagedInputs: await sourceHashes(),
  };
  await writeJSON(join(attempt, "inputs.json"), identity);
  const caseFile = join(local, "case.json");
  if (await exists(local)) {
    assert(values.resume, "Use --resume only in this same guest, or start a clean guest.");
    assert.deepEqual(await readJSON(caseFile), identity, "Resumed case inputs changed.");
  } else {
    assert(!values.resume, "A fresh Sandbox cannot resume an earlier guest's state.");
    await mkdir(local, { recursive: true });
    await writeJSON(caseFile, identity);
  }
  const fs = await statfs(local, { bigint: true });
  await writeJSON(join(attempt, "start.json"), {
    utc: utc(),
    guestFreeBytes: String(fs.bavail * fs.bsize),
    nonLoopbackAddresses: addressCount(),
    resumed: values.resume,
  });
  if (["existing", "offline"].includes(mode)) disconnected();
  observing = true;
  observation = observe().catch((e) => {
    observationError = e;
  });
  await step("extract", async () => {
    if (!(await exists(extracted))) {
      const scratch = await mkdtemp(join(local, "extract-"));
      await run(join(sys, "tar.exe"), ["-xf", zip, "-C", scratch], { windowsHide: true, timeout: 900000 });
      await rename(scratch, extracted);
    }
    assert.equal(await sha(portableNode), nodeSHA);
  });
  await step("clean-preflight", () =>
    probe(
      portableNode,
      ["existing", "offline"].includes(mode) ? "offline-preflight" : "setup-preflight",
      "clean-preflight",
    ),
  );
  if (mode === "offline")
    await step("portable", async () => {
      await viewer(join(app, "Start.cmd"), portableNode, "offline-portable", "portable");
      assert.equal((await modelFiles()).length, 0, "Portable mode duplicated model bytes.");
    });
  await step("install", async () => {
    const choice = { offline: "bundled", online: "download", skip: "skip", existing: "file" }[mode];
    if (mode === "existing")
      await writeJSON(join(attempt, "existing-before.json"), await modelFile(modelSource));
    await install(choice, "install");
    if (mode === "skip") assert.equal((await modelFiles()).length, 0);
    else {
      const model = await managedModel();
      await writeJSON(join(attempt, "managed-model.json"), model);
      const baseline = join(local, "managed-baseline.json");
      if (await exists(baseline)) assert.deepEqual(await readJSON(baseline), model);
      else await writeJSON(baseline, model);
    }
  });
  const phase = {
    online: "online-managed",
    skip: "skip",
    offline: "offline-managed",
    existing: "offline-managed",
  }[mode];
  await step("installed", () => viewer(installedCmd, installedNode, phase, "installed"));
  if (mode === "offline") {
    await step("move-extraction", async () => {
      const moved = join(local, "Relocated Plan Review");
      if (await exists(app)) await rename(app, moved);
      await access(join(moved, "Start.cmd"));
      assert(!(await exists(app)), "Original extraction is still in place.");
    });
    await step("installed-after-move", () =>
      viewer(installedCmd, installedNode, "offline-managed", "installed-after-move"),
    );
  } else if (mode === "online") {
    await step("disconnect-guest", disconnectGuest);
    await step("disconnected-restart", async () => {
      disconnected();
      await viewer(installedCmd, installedNode, "offline-managed", "disconnected-restart");
    });
    await step("disconnected-reinstall", async () => {
      disconnected();
      await install("download", "reinstall");
      await viewer(installedCmd, installedNode, "offline-managed", "reinstalled");
      const model = await managedModel();
      await writeJSON(join(attempt, "reinstalled-model.json"), model);
      assert.deepEqual(
        model,
        await readJSON(join(local, "managed-baseline.json")),
        "Reinstall replaced the cached model.",
      );
    });
  }
  if (mode === "existing")
    await writeJSON(join(attempt, "existing-after.json"), await modelFile(modelSource));
  if (mode === "skip") assert.equal((await modelFiles()).length, 0);
  assert.deepEqual(await sourceHashes(), identity.stagedInputs);
  observing = false;
  await observation;
  if (observationError) throw observationError;
  const marks = (await readdir(local)).filter((n) => n.endsWith(".passed.json"));
  await writeJSON(join(attempt, "result.json"), {
    mode,
    automatedChecks: "passed",
    sha256: expected,
    utc: utc(),
    checkpoints: await Promise.all(marks.map((n) => readJSON(join(local, n)))),
    tcpEvidence:
      "Sampled bundled Node and llama TCP table. This can miss short-lived connections, failed attempts and UDP.",
    separateChecks: [
      "guest isolation before boot",
      "review browser and process network evidence",
      "interactive installer accessibility",
      "human drawing and exported-report inspection",
      "saved projects across upgrades from the previous Standard release",
    ],
  });
  console.log("Automated case passed. Separate checks remain. Evidence: " + attempt);
} catch (e) {
  if (attempt)
    await writeJSON(join(attempt, "failure.json"), { mode, currentStep, utc: utc(), error: e.message });
  console.error(e.message);
  process.exitCode = 1;
} finally {
  observing = false;
  await observation;
}
