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
  statfs,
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
      throw Error(file ? "A packaged file is not a regular file." : "The installation path is not a folder.");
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
          !p.startsWith(".") && !p.endsWith(".") && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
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
async function checkLaunchers(root, entries) {
  for (const [name, text] of entries) {
    const path = join(root, name);
    if (await info(path)) {
      await plainPath(path, true);
      if ((await readFile(path, "utf8")) !== text)
        throw Error("An installation launcher was changed. Keep it and choose another dedicated folder.");
    }
  }
}
const windowsLauncher = [
  "@echo off",
  "setlocal DisableDelayedExpansion",
  'set "PLAN_REVIEW_INSTALL=%~dp0"',
  'set "PSModulePath=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\Modules"',
  "\"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -NoProfile -NonInteractive -Command \"$ErrorActionPreference='Stop'; $root=$env:PLAN_REVIEW_INSTALL; $state=Get-Content -Raw -LiteralPath (Join-Path $root 'plan-review-install.json') | ConvertFrom-Json; if($state.application -cne 'BenIskander/plan-review' -or $state.current -notmatch '^\\d+\\.\\d+\\.\\d+(?:-[A-Za-z0-9.-]+)?$'){throw 'Invalid installation record'}; $entry=Join-Path $root ('versions/'+$state.current+'/Start.cmd'); & $entry; exit $LASTEXITCODE\"",
  "",
].join("\r\n");
const windowsEntry = "Start-Plan-Review-Windows.cmd";
const windowsManifest = "windows-package.json";
const nativeFiles = ["runtime/node.exe", "runtime/llama/llama-completion.exe"];

// Installation and portable launches consume the private distribution manifest.
// Only team-assets.json controls which resources can be served over HTTP.
export async function verifyWindowsPackage(root) {
  const path = join(root, windowsManifest);
  await plainPath(path, true);
  const bytes = await readFile(path);
  const record = JSON.parse(bytes.toString("utf8"));
  if (
    record.application !== application ||
    record.format !== 1 ||
    !Array.isArray(record.files) ||
    record.files.length < 3 ||
    record.files.length > 10000
  )
    throw Error("Invalid Windows package manifest.");
  const hashes = new Map([[windowsManifest, createHash("sha256").update(bytes).digest("hex")]]);
  const names = new Set([windowsManifest]);
  let footprint = bytes.length;
  for (const row of record.files) {
    if (
      !row ||
      !fileName(row.path) ||
      names.has(row.path.toLowerCase()) ||
      !Number.isSafeInteger(row.bytes) ||
      row.bytes <= 0 ||
      !/^[a-f0-9]{64}$/.test(row.sha256) ||
      /^models\//i.test(row.path) ||
      /\.gguf$/i.test(row.path)
    )
      throw Error("Invalid Windows package entry.");
    names.add(row.path.toLowerCase());
    const file = join(root, row.path);
    await plainPath(file, true);
    if ((await lstat(file)).size !== row.bytes || (await digest(file)) !== row.sha256)
      throw Error("Windows package verification failed: " + row.path);
    hashes.set(row.path, row.sha256);
    footprint += row.bytes;
  }
  for (const name of [
    ...nativeFiles,
    "team-assets.json",
    "windows/Run.cmd",
    "windows/launch.mjs",
    "windows/setup.mjs",
    "windows/model-manager.mjs",
    "windows/inference-bridge.mjs",
    "windows/inference.mjs",
  ]) {
    if (!hashes.has(name)) throw Error("Windows package is incomplete: " + name);
  }
  const assetsBytes = await readFile(join(root, "team-assets.json"));
  const publicFiles = JSON.parse(assetsBytes);
  if (
    createHash("sha256").update(assetsBytes).digest("hex") !== hashes.get("team-assets.json") ||
    !Array.isArray(publicFiles) ||
    !publicFiles.includes("index.html") ||
    publicFiles.some(
      (name) =>
        !fileName(name) ||
        !hashes.has(name) ||
        /^(?:runtime|models|windows|licenses)\//i.test(name) ||
        /\.(?:dll|exe|gguf)$/i.test(name),
    )
  )
    throw Error("Invalid public asset list in Windows package.");
  if (hashes.get(nativeFiles[0]) !== "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e")
    throw Error("Unexpected Node runtime.");
  if (hashes.get(nativeFiles[1]) !== "a85d68f6efc8355192d29f7db23a08cccdc978e223ac08f41c3aeb183845baa0")
    throw Error("Unexpected CPU runtime.");
  for (const file of await readdir(join(root, "runtime"), {
    recursive: true,
    withFileTypes: true,
  })) {
    const name = relative(root, join(file.parentPath, file.name)).split(sep).join("/");
    if (file.isSymbolicLink() || (!file.isDirectory() && !nativeFiles.includes(name)))
      throw Error("Unexpected file in the private runtime directory.");
  }
  return { hashes, footprint };
}
export function defaultDirectory() {
  if (windows) {
    if (!process.env.LOCALAPPDATA || !isAbsolute(process.env.LOCALAPPDATA))
      throw Error("Choose an installation folder with --directory.");
    return join(process.env.LOCALAPPDATA, "PlanReview");
  }
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "PlanReview");
  return join(
    process.env.XDG_DATA_HOME && isAbsolute(process.env.XDG_DATA_HOME)
      ? process.env.XDG_DATA_HOME
      : join(homedir(), ".local", "share"),
    "PlanReview",
  );
}
export async function install({ source = fileURLToPath(new URL(".", import.meta.url)), directory } = {}) {
  supportedNode();
  source = await plainPath(source);
  if (!(await info(source))) throw Error("Extract the complete release before installing.");
  source = await realpath(source);
  const privatePackage = (await info(join(source, windowsManifest)))
    ? await verifyWindowsPackage(source)
    : null;
  if (privatePackage && !windows) throw Error("Use Windows x64 for this edition.");
  const entries = privatePackage ? new Map([[windowsEntry, windowsLauncher]]) : launchers;
  directory = await plainPath(
    directory || (privatePackage ? defaultDirectory() + "-Windows" : defaultDirectory()),
  );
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
  const hashes = new Map([["team-assets.json", createHash("sha256").update(manifestBytes).digest("hex")]]);
  for (const name of files) {
    const path = join(source, name);
    await plainPath(path, true);
    if (!(await info(path))) throw Error("Incomplete release. Extract the whole ZIP.");
    hashes.set(name, await digest(path));
  }
  if (privatePackage) {
    for (const [name, hash] of hashes)
      if (privatePackage.hashes.get(name) !== hash)
        throw Error("The public release and Windows manifest differ.");
    for (const name of files)
      if (/^(?:windows|models|runtime|licenses)\//i.test(name) || /\.(?:dll|exe|gguf)$/i.test(name))
        throw Error("Private file in web manifest.");
    for (const [name, hash] of privatePackage.hashes) hashes.set(name, hash);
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
  await checkLaunchers(directory, entries);
  const versions = join(directory, "versions");
  await plainPath(versions);
  const versionKey = privatePackage ? version + "-windows-x64" : version;
  const destination = join(versions, versionKey);
  await plainPath(destination);
  const existing = await info(destination);
  if (existing) {
    for (const [name, hash] of hashes) {
      await plainPath(join(destination, name), true);
      if (!(await info(join(destination, name))) || (await digest(join(destination, name))) !== hash)
        throw Error("This version's files differ. Preserve them and choose another installation folder.");
    }
  }
  if (privatePackage) {
    let ancestor = directory;
    while (!(await info(ancestor))) ancestor = dirname(ancestor);
    const disk = await statfs(ancestor, { bigint: true });
    const needed = (existing ? 0 : privatePackage.footprint) + 65536;
    const free = disk.bavail * disk.bsize;
    console.log(
      "Application staging needs " +
        needed.toLocaleString() +
        " bytes. Available: " +
        free.toLocaleString() +
        " bytes.",
    );
    if (free < BigInt(needed)) throw Error("Insufficient space for Windows setup.");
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
  for (const [name, text] of entries) {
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
  await checkLaunchers(directory, entries);
  if (privatePackage) await verifyWindowsPackage(destination);
  if ((await readState(directory)).raw !== initial)
    throw Error("Another installation changed the selected version. Retry after it finishes.");
  const pending = join(directory, ".plan-review-activation-" + crypto.randomUUID() + ".json");
  await writeFile(pending, JSON.stringify({ schema: 1, application, current: versionKey }) + "\n", {
    flag: "wx",
  });
  await rename(pending, join(directory, stateFile));
  return {
    version,
    directory,
    app: destination,
    launcher: join(
      directory,
      privatePackage ? windowsEntry : windows ? "Start-Plan-Review.cmd" : "start-plan-review.sh",
    ),
    reused: !!existing,
    windowsEdition: !!privatePackage,
  };
}
async function main() {
  const args = process.argv.slice(2);
  const options = new Map();
  for (let i = 0; i < args.length; i += 2) {
    if (!["--directory", "--ai", "--model-file"].includes(args[i]) || !args[i + 1] || options.has(args[i]))
      throw Error(
        "Usage: install.mjs [--directory <folder>] [--ai skip|download|bundled|file] [--model-file <GGUF>]",
      );
    options.set(args[i], args[i + 1]);
  }
  const mode = options.get("--ai");
  const file = options.get("--model-file");
  if ((mode && !["skip", "download", "bundled", "file"].includes(mode)) || (mode === "file") !== !!file)
    throw Error("Choose a supported setup action. File setup requires --model-file.");
  if (mode && !(await info(fileURLToPath(new URL(windowsManifest, import.meta.url)))))
    throw Error("Select a Windows package for AI setup.");
  const result = await install({ directory: options.get("--directory") });
  console.log(
    "Plan Review " + result.version + (result.reused ? " verified in " : " installed in ") + result.app,
  );
  console.log("Start with " + result.launcher);
  if (result.windowsEdition) {
    try {
      const { configureAI } = await import(pathToFileURL(join(result.app, "windows", "setup.mjs")));
      await configureAI(result.app, fileURLToPath(new URL(".", import.meta.url)), { mode, file });
    } catch (error) {
      console.error(
        "Drawing review is installed. Local AI setup needs attention in Settings.",
        error.message,
      );
      process.exitCode = 1;
    }
  }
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
