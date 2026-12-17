// Run with the verified Windows package's bundled Node, outside its extraction.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, open, stat } from "node:fs/promises";
import { networkInterfaces, cpus, totalmem, version, release } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const [phase, archive, checksum, result, portText = "48737"] = process.argv.slice(2);
const phases = [
  "setup-preflight",
  "offline-preflight",
  "skip",
  "online-managed",
  "offline-managed",
  "offline-portable",
  "host-rehearsal",
];
if (
  !phases.includes(phase) ||
  !archive ||
  !result ||
  !/^[0-9a-f]{64}$/i.test(checksum) ||
  !/^\d+$/.test(portText) ||
  Number(portText) < 1 ||
  Number(portText) > 65535
)
  throw Error("Usage: probe.mjs <phase> <candidate.zip> <expected SHA-256> <new result.json> [port]");
if (process.platform !== "win32" || process.arch !== "x64") throw Error("Use a Windows x64 guest.");

const proof = {
  phase,
  passed: false,
  startedUtc: new Date().toISOString(),
  os: version(),
  build: release(),
  cpu: cpus()[0]?.model,
  logicalProcessors: cpus().length,
  memoryBytes: totalmem(),
};
const out = await open(result, "wx");
const offline = phase.startsWith("offline-");
const countNetworkAddresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((row) => row && !row.internal).length;
const origin = "http://127.0.0.1:" + Number(portText);

async function preflight() {
  const tools = [];
  for (const name of ["node.exe", "npm.cmd", "ollama.exe", "git.exe", "python.exe", "cl.exe"]) {
    const check = spawnSync(join(process.env.SystemRoot, "System32", "where.exe"), [name], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (check.error || (check.status !== 0 && check.status !== 1))
      throw Error("Could not inspect the guest tool path.");
    const paths = check.stdout.trim().split(/\r?\n/).filter(Boolean);
    if (
      paths.some(
        (p) =>
          resolve(p).toLowerCase() !== process.execPath.toLowerCase() &&
          !(name === "python.exe" && /\\Microsoft\\WindowsApps\\python\.exe$/i.test(p)),
      )
    )
      tools.push(name);
  }
  const previous = [];
  for (const name of ["PlanReviewModels", "PlanReview-Windows", "PlanReview"]) {
    try {
      await access(join(process.env.LOCALAPPDATA, name));
      previous.push(name);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }
  Object.assign(proof, { toolsOnPath: tools, previousInstallationFolders: previous });
  if (tools.length || previous.length) throw Error("Start with a fresh guest snapshot.");
}
async function runSummary() {
  const response = await fetch(origin, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error("Open the candidate's Windows launcher and use its port.");
  const html = await response.text();
  const token = html.match(/<meta name="plan-review-local-ai" content="([0-9a-f]{64})"/)?.[1];
  proof.version = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
  if (!token || proof.version !== "1.1.0") throw Error("Unexpected application edition or version.");
  async function ask(body) {
    const res = await fetch(origin + "/local-ai", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: { Origin: origin, "X-Plan-Review-Session": token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180000),
    });
    if (!res.ok) throw Error("Local model check returned HTTP " + res.status);
    return res.json();
  }
  const state = await ask({ action: "status" });
  Object.assign(proof, { modelSource: state.source, ready: state.ready });
  if (phase === "skip") {
    if (state.ready || state.enabled) throw Error("Skip left local inference enabled.");
    return;
  }
  if (!state.ready || !state.enabled) throw Error("Model unavailable.");
  if (
    (["offline-managed", "online-managed"].includes(phase) && state.source !== "managed") ||
    (phase === "offline-portable" && state.source !== "bundled")
  )
    throw Error("Unexpected model location.");
  const evidence = [
    { id: "width", text: "M-301 Note 12 changes clear width from 40 in to 44 in." },
    { id: "valve", text: "G-104 Directive 4 says do not relocate valve V-12." },
  ];
  const started = performance.now();
  const output = await ask({ action: "summarize", evidence });
  proof.summaryMs = Math.round(performance.now() - started);
  const ids = output.sourceIds;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > evidence.length ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => evidence.some((row) => row.id === id)) ||
    output.summary !== ids.map((id) => evidence.find((row) => row.id === id).text).join(" ")
  )
    throw Error("Unknown citation or unsupported sentence.");
  proof.selectedSyntheticIds = ids;
}
try {
  proof.nonLoopbackAddressesBefore = countNetworkAddresses();
  if (offline && proof.nonLoopbackAddressesBefore)
    throw Error("Disconnect the guest network adapter before this phase.");
  proof.zipBytes = (await stat(archive)).size;
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(archive)) hash.update(bytes);
  proof.zipSHA256 = hash.digest("hex");
  if (proof.zipSHA256 !== checksum.toLowerCase()) throw Error("Unexpected archive SHA-256.");
  if (phase.endsWith("preflight")) await preflight();
  else await runSummary();
  proof.nonLoopbackAddressesAfter = countNetworkAddresses();
  if (offline && proof.nonLoopbackAddressesAfter)
    throw Error("Guest acquired a non-loopback network address.");
  proof.passed = true;
} finally {
  proof.finishedUtc = new Date().toISOString();
  try {
    await out.writeFile(JSON.stringify(proof, null, 2) + "\n", "utf8");
  } finally {
    await out.close();
  }
  console.log(phase + " passed: " + proof.passed);
}
