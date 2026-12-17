// Install a built copy without changing the system, browser data or prior versions.
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  writeFile,
} from "node:fs/promises";
import { constants, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const application = "BenIskander/plan-review";
const stateFile = "plan-review-install.json";
const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const windows = process.platform === "win32";
const helper = [
  "// Plan Review installation launcher, format 1.",
  'import {readFileSync} from "node:fs";',
  'const [major,minor]=process.versions.node.split(".").map(Number);',
  "try {",
  '  if(major<24 || (major===24 && minor<15))throw Error("Install Node.js 24.15 or later.");',
  '  const state=JSON.parse(readFileSync(new URL("./plan-review-install.json",import.meta.url),"utf8"));',
  '  if(state.application!=="BenIskander/plan-review" || state.schema!==1 || typeof state.current!=="string" || !/^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$/.test(state.current))throw Error("Check the complete installation.");',
  '  const app=await import(new URL("./versions/"+state.current+"/serve.mjs",import.meta.url));',
  "  app.serve({port:Number(process.env.PORT||48737),open:true});",
  "} catch {",
  '  console.error("Cannot start Plan Review. Check Node.js 24.15 or later, the complete installation and the local port.");',
  "  process.exitCode=1;",
  "}",
  "",
].join("\n");
const cmd = [
  "@echo off",
  "setlocal DisableDelayedExpansion",
  "where node.exe >nul 2>nul || (",
  "  echo Install Node.js 24.15 or later first.",
  "  pause",
  "  exit /b 1",
  ")",
  'node.exe "%~dp0start-plan-review.mjs"',
  "if errorlevel 1 pause",
  "",
].join("\r\n");
const shell = '#!/bin/sh\nexec node "$(dirname "$0")/start-plan-review.mjs" "$@"\n';
const launchers = new Map([
  ["start-plan-review.mjs", helper],
  [windows ? "Start-Plan-Review.cmd" : "start-plan-review.sh", windows ? cmd : shell],
]);

function supportedNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 15)) throw Error("Install Node.js 24.15 or later first.");
}
async function info(path) {
  try {
    return await lstat(path);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
}
async function plainPath(path, file = false) {
  const absolute = resolve(path);
  const root = parse(absolute).root;
  let at = root;
  const parts = relative(root, absolute).split(sep).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    at = join(at, parts[i]);
    const stat = await info(at);
    if (!stat) continue;
    if (stat.isSymbolicLink() || (i < parts.length - 1 && !stat.isDirectory()))
      throw Error("Use a folder without symbolic links or junctions.");
    if (i === parts.length - 1 && (file ? !stat.isFile() : !stat.isDirectory()))
      throw Error(
        file ? "A packaged file is not a regular file." : "The installation path is not a folder.",
      );
  }
  return absolute;
}
function within(parent, child) {
  const path = relative(parent, child);
  return !path || (path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path));
}
async function digest(path) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest("hex");
}
function fileName(path) {
  return (
    typeof path === "string" &&
    /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(path) &&
    path
      .split("/")
      .every(
        (p) =>
          !p.startsWith(".") &&
          !p.endsWith(".") &&
          !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
      )
  );
}
async function readState(root) {
  const path = join(root, stateFile);
  const stat = await info(path);
  if (!stat) return;
  await plainPath(path, true);
  const raw = await readFile(path, "utf8");
  let state;
  try {
    state = JSON.parse(raw);
  } catch {
    throw Error("The installation record is not recognized. Choose a new dedicated folder.");
  }
  if (
    !state ||
    Object.keys(state).sort().join("|") !== "application|current|schema" ||
    state.application !== application ||
    state.schema !== 1 ||
    !(state.current === null || (typeof state.current === "string" && semver.test(state.current)))
  ) {
    throw Error("The installation record is not recognized. Choose a new dedicated folder.");
  }
  return { state, raw };
}
async function checkLaunchers(root) {
  for (const [name, text] of launchers) {
    const path = join(root, name);
    if (await info(path)) {
      await plainPath(path, true);
      if ((await readFile(path, "utf8")) !== text)
        throw Error("An installation launcher was changed. Keep it and choose another dedicated folder.");
    }
  }
}
export function defaultDirectory() {
  if (windows) {
    if (!process.env.LOCALAPPDATA || !isAbsolute(process.env.LOCALAPPDATA))
      throw Error("Choose an installation folder with --directory.");
    return join(process.env.LOCALAPPDATA, "PlanReview");
  }
  if (process.platform === "darwin")
    return join(homedir(), "Library", "Application Support", "PlanReview");
  return join(
    process.env.XDG_DATA_HOME && isAbsolute(process.env.XDG_DATA_HOME)
      ? process.env.XDG_DATA_HOME
      : join(homedir(), ".local", "share"),
    "PlanReview",
  );
}
export async function install({
  source = fileURLToPath(new URL(".", import.meta.url)),
  directory = defaultDirectory(),
} = {}) {
  supportedNode();
  source = await plainPath(source);
  if (!(await info(source))) throw Error("Extract the complete release before installing.");
  source = await realpath(source);
  directory = await plainPath(directory);
  if (
    directory === parse(directory).root ||
    directory === resolve(homedir()) ||
    within(source, directory) ||
    within(directory, source)
  ) {
    throw Error("Choose a separate dedicated folder outside the extracted release.");
  }
  const manifestPath = join(source, "team-assets.json");
  await plainPath(manifestPath, true);
  let files;
  let manifestBytes;
  try {
    manifestBytes = await readFile(manifestPath);
    files = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw Error("Missing or invalid release manifest. Extract the whole ZIP.");
  }
  if (
    !Array.isArray(files) ||
    !files.length ||
    files.length > 10000 ||
    files.some((p) => !fileName(p) || p === "team-assets.json") ||
    new Set(files.map((p) => p.toLowerCase())).size !== files.length
  )
    throw Error("Invalid release manifest.");
  for (const name of [
    "index.html",
    "serve.mjs",
    "Start.cmd",
    "install.mjs",
    "Install.cmd",
    "LICENSE",
    "THIRD-PARTY.md",
    "OFFLINE.md",
    "FIELD-GUIDE.md",
  ]) {
    if (!files.includes(name)) throw Error("Incomplete release. Extract the whole ZIP.");
  }
  // Bind the file list to one snapshot. A later manifest read could describe
  // different files from those being copied into the selected version.
  const hashes = new Map([
    ["team-assets.json", createHash("sha256").update(manifestBytes).digest("hex")],
  ]);
  for (const name of files) {
    const path = join(source, name);
    await plainPath(path, true);
    if (!(await info(path))) throw Error("Incomplete release. Extract the whole ZIP.");
    hashes.set(name, await digest(path));
  }
  const indexBytes = await readFile(join(source, "index.html"));
  if (createHash("sha256").update(indexBytes).digest("hex") !== hashes.get("index.html"))
    throw Error("Release files changed while reading. Retry from a complete verified ZIP.");
  const html = indexBytes.toString("utf8");
  const version = html.match(
    /<meta\s+name=["']application-version["']\s+content=["']([^"']+)["']\s*\/?>/i,
  )?.[1];
  if (!version || version.length > 80 || !semver.test(version))
    throw Error("Missing application version. Use a verified release.");
  const prior = await readState(directory);
  if (!prior && (await info(directory)) && (await readdir(directory)).length)
    throw Error("This folder already contains other files. Choose a new dedicated folder.");
  await checkLaunchers(directory);
  const versions = join(directory, "versions");
  await plainPath(versions);
  const destination = join(versions, version);
  await plainPath(destination);
  const existing = await info(destination);
  if (existing) {
    for (const [name, hash] of hashes) {
      await plainPath(join(destination, name), true);
      if (!(await info(join(destination, name))) || (await digest(join(destination, name))) !== hash)
        throw Error("This version's files differ. Preserve them and choose another installation folder.");
    }
  }
  await mkdir(directory, { recursive: true });
  // A null record permits a safe retry after a failed first installation.
  if (!prior)
    await writeFile(
      join(directory, stateFile),
      JSON.stringify({ schema: 1, application, current: null }) + "\n",
      { flag: "wx" },
    );
  const initial = (await readState(directory)).raw;
  for (const [name, text] of launchers) {
    const path = join(directory, name);
    if (!(await info(path))) await writeFile(path, text, { flag: "wx", mode: 0o755 });
  }
  await mkdir(versions, { recursive: true });
  if (!existing) {
    const staging = await mkdtemp(join(versions, ".plan-review-stage-"));
    // Keep any failed partial copy for inspection. Never remove user files.
    for (const [name, hash] of hashes) {
      const path = join(staging, name);
      await mkdir(dirname(path), { recursive: true });
      await copyFile(join(source, name), path, constants.COPYFILE_EXCL);
      if ((await digest(path)) !== hash)
        throw Error("Release files changed while copying. Retry from a complete verified ZIP.");
    }
    await rename(staging, destination);
  }
  await plainPath(directory);
  await checkLaunchers(directory);
  if ((await readState(directory)).raw !== initial)
    throw Error("Another installation changed the selected version. Retry after it finishes.");
  const pending = join(directory, ".plan-review-activation-" + crypto.randomUUID() + ".json");
  await writeFile(pending, JSON.stringify({ schema: 1, application, current: version }) + "\n", {
    flag: "wx",
  });
  await rename(pending, join(directory, stateFile));
  return {
    version,
    directory,
    app: destination,
    launcher: join(directory, windows ? "Start-Plan-Review.cmd" : "start-plan-review.sh"),
    reused: !!existing,
  };
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--directory" || !args[1]))
    throw Error("Usage: node install.mjs [--directory <folder>]");
  const result = await install({ directory: args.length ? args[1] : defaultDirectory() });
  console.log(
    "Plan Review " + result.version + (result.reused ? " verified in " : " installed in ") + result.app,
  );
  console.log("Start with " + result.launcher);
  console.log(
    "Use the same browser profile at http://127.0.0.1:48737/ to recover projects. Wait for Saved before closing.",
  );
}
if (import.meta.url === pathToFileURL(resolve(process.argv[1] || "")).href) {
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Installation failed. Keep the extracted files and retry.",
    );
    process.exitCode = 1;
  }
}
