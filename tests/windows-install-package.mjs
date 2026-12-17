// Release check. Supply a freshly extracted Windows ZIP and a new scratch path.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";

const [candidate, scratch, mode = "skip"] = process.argv.slice(2);
if (
  process.platform !== "win32" ||
  !candidate ||
  !scratch ||
  !isAbsolute(candidate) ||
  !isAbsolute(scratch) ||
  !["skip", "bundled", "download"].includes(mode)
) {
  throw Error(
    "Run on Windows with an absolute extracted folder, a new scratch folder and skip, bundled or download.",
  );
}
await mkdir(scratch);
const workspace = join(scratch, "Équipe chantier");
const destination = join(workspace, "Plan Review installed");
await mkdir(workspace);
const observer = join(workspace, "observe.mjs");
// Observe the user-visible handoff to the default browser. Exercise every
// other child, including llama-completion, through its normal entry point.
await writeFile(
  observer,
  `import child from "node:child_process";
import {syncBuiltinESMExports} from "node:module";
const spawn = child.spawn;
child.spawn = function(name,args,...options) {
  if (name === "explorer.exe") {
    if (!/^http:\\/\\/127\\.0\\.0\\.1:\\d+\\/$/.test(args[0])) throw Error("Unexpected local address");
    console.log("Plan Review test handoff "+process.pid+" "+args[0]);
    return {unref() {}};
  }
  return spawn.call(this,name,args,...options);
};
syncBuiltinESMExports();`,
);
const env = {
  SystemRoot: process.env.SystemRoot,
  SystemDrive: process.env.SystemDrive,
  COMSPEC: process.env.ComSpec || join(process.env.SystemRoot, "System32", "cmd.exe"),
  TEMP: workspace,
  TMP: workspace,
  LOCALAPPDATA: join(workspace, "Local"),
  PATH: join(process.env.SystemRoot, "System32"),
  PSModulePath: workspace,
  PORT: "0",
  NODE_OPTIONS: "--import=" + pathToFileURL(observer).href,
};
function command(argumentsText) {
  const child = spawn(env.COMSPEC, ["/d", "/s", "/c", '"' + argumentsText + '"'], {
    cwd: scratch,
    env,
    windowsHide: true,
    windowsVerbatimArguments: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdin.end("\r\n");
  return child;
}
async function setup() {
  const child = command(
    '"' + join(candidate, "Install.cmd") + '" --directory "' + destination + '" --ai ' + mode,
  );
  let output = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (d) => {
      output += d.toString();
    });
  const code = await new Promise((done, fail) => {
    child.on("error", fail);
    child.once("close", done);
  });
  assert.equal(code, 0, output);
  assert.match(output, /Plan Review 1\.\d+\.\d+ (?:verified|installed) in/);
  assert.match(output, mode === "skip" ? /Standard drawing review is available/ : /Local AI is ready/);
}
async function verifyLauncher(file, ready) {
  const child = command('"' + file + '"');
  let output = "";
  let pid;
  const start = performance.now();
  try {
    const url = await new Promise((yes, no) => {
      const timeout = setTimeout(() => no(Error("Launcher timeout. " + output)), 30000);
      child.stdout.on("data", (d) => {
        output += d.toString();
        const match = output.match(/Plan Review test handoff (\d+) (http:\/\/127\.0\.0\.1:\d+\/)/);
        if (match) {
          pid = Number(match[1]);
          clearTimeout(timeout);
          yes(match[2]);
        }
      });
      child.stderr.on("data", (d) => {
        output += d.toString();
      });
      child.once("close", () => {
        clearTimeout(timeout);
        no(Error("Launcher exited. " + output));
      });
      child.once("error", (e) => {
        clearTimeout(timeout);
        no(e);
      });
    });
    const startupMs = Math.round(performance.now() - start);
    const html = await (await fetch(url)).text();
    const token = html.match(/<meta name="plan-review-local-ai" content="([a-f0-9]+)"/)?.[1];
    assert.ok(token, "Installed Local AI controls unavailable");
    const ask = async (body) => {
      const response = await fetch(new URL("local-ai", url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: new URL(url).origin,
          "X-Plan-Review-Session": token,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      });
      const result = await response.json();
      assert.equal(response.status, 200, JSON.stringify(result));
      return result;
    };
    const status = await ask({ action: "status" });
    assert.equal(status.ready, ready);
    if (ready) {
      const evidence = [
        {
          id: "S1",
          text: "Incoming A-601 note 7 changes opening width from 24 in to 30 in.",
        },
        { id: "S2", text: "Both C-101 copies require a sheet identity check." },
      ];
      const started = performance.now();
      const result = await ask({ action: "summarize", evidence });
      assert.ok(result.sourceIds.length);
      assert.equal(
        result.summary,
        result.sourceIds.map((id) => evidence.find((row) => row.id === id)?.text).join(" "),
      );
      console.log(
        JSON.stringify({
          launcher: file.split(/[\\/]/).at(-1),
          startupMs,
          summaryMs: Math.round(performance.now() - started),
          source: status.source,
          sourceIds: result.sourceIds,
        }),
      );
    } else
      console.log(
        JSON.stringify({
          launcher: file.split(/[\\/]/).at(-1),
          startupMs,
          ready: false,
        }),
      );
  } finally {
    if (pid) process.kill(pid);
    else child.kill();
  }
}
const originalPointer = await readFile(join(candidate, "windows-package.json"));
const manifest = JSON.parse(originalPointer);
const publicAssets = JSON.parse(await readFile(join(candidate, "team-assets.json")));
assert.ok(
  publicAssets.every(
    (f) => !f.match(/^(?:windows|runtime|models|licenses)\//i) && !f.match(/\.(dll|exe|gguf)$/i),
  ),
);
await setup();
await setup();
const state = JSON.parse(await readFile(join(destination, "plan-review-install.json")));
const installed = join(destination, "versions", state.current);
assert.deepEqual(await readFile(join(installed, "windows-package.json")), originalPointer);
for (const entry of manifest.files) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(join(installed, entry.path))) hash.update(chunk);
  assert.equal(hash.digest("hex"), entry.sha256, entry.path);
}
await verifyLauncher(join(destination, "Start-Plan-Review-Windows.cmd"), mode !== "skip");
if (mode === "bundled") await verifyLauncher(join(candidate, "Start.cmd"), true);
console.log(
  "Verified installed files, same-version reinstall and launch from a different working directory with system-only PATH.",
);
