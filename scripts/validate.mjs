// One executable sequence for CI, the pre-push hook and release preparation.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { directoryHash, fileHash, requireReceipt, sourceState } from "./ci-gates.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const receiptPath = join(root, ".verify/validation/full.json");

export function npmPath() {
  const location = dirname(process.execPath);
  const candidates = [
    process.env.NPM_CLI,
    process.env.npm_execpath,
    join(location, "node_modules/npm/bin/npm-cli.js"),
    join(location, "../lib/node_modules/npm/bin/npm-cli.js"),
    join(location, "npm-cli.js"),
  ];
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) throw Error("npm CLI was not found. Set NPM_CLI to npm-cli.js or use npm run validate");
  return found;
}

export function execute(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error("Validation command failed with exit code " + result.status);
}

export function pythonEnvironment(environment = process.env) {
  const command = environment.PYTHON || (process.platform === "win32" ? "python" : "python3");
  const probe = ["-c", "import json,sys,platform;print(json.dumps({'executable':sys.executable,'prefix':sys.prefix,'version':platform.python_version(),'major':sys.version_info.major}))"];
  const inspect = (executable, env) => {
    const result = spawnSync(executable, probe, {
      cwd: root, env, encoding: "utf8", timeout: 15000, windowsHide: true,
    });
    if (result.error || result.status !== 0)
      throw Error("Python interpreter is unusable. Set PYTHON to a working Python 3 executable");
    try {
      const value = JSON.parse(result.stdout.trim());
      if (value.major !== 3 || !isAbsolute(value.executable) || !existsSync(value.executable))
        throw Error("Invalid Python executable");
      return value;
    } catch {
      throw Error("Python interpreter did not identify itself as a working Python 3 executable");
    }
  };
  const selected = inspect(command, environment);
  const env = { ...environment };
  const pathKeys = Object.keys(env).filter((key) => key.toUpperCase() === "PATH");
  const inheritedPath = pathKeys.map((key) => env[key]).filter(Boolean).join(delimiter);
  for (const key of pathKeys) delete env[key];
  env.PATH = dirname(selected.executable) + (inheritedPath ? delimiter + inheritedPath : "");
  env.PYTHON = selected.executable;
  const reader = inspect("python", env);
  if (reader.prefix !== selected.prefix || reader.version !== selected.version)
    throw Error("The selected Python directory must provide a matching python command. Use a virtual environment");
  return { python: selected.executable, version: selected.version, prefix: selected.prefix, env };
}

async function main(args) {
  const allowed = new Set(["--quick", "--ensure", "--install-browsers", "--artifact"]);
  const artifacts = [];
  for (let i = 0; i < args.length; i++) {
    if (!allowed.has(args[i])) throw Error("Unknown validation argument " + args[i]);
    if (args[i] === "--artifact") {
      if (!args[i + 1] || args[i + 1].startsWith("--")) throw Error("Artifact path is required");
      artifacts.push(resolve(args[++i]));
    }
  }
  const quick = args.includes("--quick");
  if (quick && artifacts.length) throw Error("Quick checks cannot validate release artifacts");
  if (quick && (args.includes("--ensure") || args.includes("--install-browsers")))
    throw Error("Quick checks cannot be combined with full validation options");
  if (process.env.APP_URL) throw Error("Unset APP_URL to test the local candidate at both paths");
  const before = sourceState(root);
  if (args.includes("--ensure") && !before.clean)
    throw Error("Pre-push validation requires a clean committed source tree");
  if (args.includes("--ensure") && !quick && existsSync(receiptPath)) {
    try {
      requireReceipt(
        JSON.parse(readFileSync(receiptPath, "utf8")),
        before,
        directoryHash(join(root, "dist")),
        artifacts.map((path) => ({ name: basename(path), sha256: fileHash(path) })),
      );
      console.log("Full validation already passed for this exact clean revision and build");
      return;
    } catch {
      console.log("The previous receipt does not cover this candidate. Running full validation");
    }
  }
  if (!quick) rmSync(receiptPath, { force: true });
  const selected = quick ? undefined : pythonEnvironment();
  const run = (command, values, options = {}) =>
    execute(command, values, { env: selected?.env || process.env, ...options });
  const npm = (values) => run(process.execPath, [npmPath(), ...values]);
  const node = (values) => run(process.execPath, values);
  const python = selected?.python;
  const started = new Date().toISOString();
  const commands = [];
  const step = (name, action) => {
    console.log("\n" + name);
    action();
    commands.push(name);
  };
  if (!quick) {
    step("Clean locked dependency installation", () => npm(["ci", "--ignore-scripts"]));
    step("Python reference dependencies", () =>
      run(python, ["-m", "pip", "install", "-r", "samples/requirements.txt"]),
    );
    step("Independent Python reference calculations", () =>
      run(python, ["-B", "-m", "unittest", "-v", "test_check_set"], {
        cwd: join(root, "samples"),
      }),
    );
    step("Distribution artifact regression checks", () =>
      run(python, ["-B", "-m", "unittest", "discover", "-s", "tests", "-p", "test_ci_artifacts.py", "-v"]),
    );
  }
  for (const name of ["lint", "test:model-cache", "test:ci-gates", "typecheck"])
    step(name, () => npm(["run", name]));
  if (quick) {
    console.log("Quick checks passed. No release authorization was written");
    return;
  }
  step("build", () => npm(["run", "build"]));
  step("Fictional browser fixtures", () => run(python, ["-B", "tests/fixtures.py"]));
  if (args.includes("--install-browsers"))
    step("Install locked Chromium runtime", () =>
      node(["node_modules/@playwright/test/cli.js", "install", "--with-deps", "chromium", "--only-shell"]),
    );
  step("Private team transport", () => node(["scripts/check-team.mjs"]));
  step("Independent browser profiles", () => node(["scripts/check-review.mjs"]));
  step("Complete browser suite at root and prefix", () =>
    npm(["test", "--", "--workers=2", "--fully-parallel", "--forbid-only"]),
  );
  const verifiedArtifacts = [];
  for (const path of artifacts) {
    const extraction = join(root, ".verify/artifacts", fileHash(path));
    step("Reopen distribution ZIP and compare every file with the tested build", () =>
      run(python, ["scripts/check-artifact.py", path, join(root, "dist"), extraction]),
    );
    step("Boot extracted artifact and verify private transport", () =>
      node(["scripts/check-team.mjs", extraction]),
    );
    step("Exercise extracted artifact in independent browser profiles", () =>
      node(["scripts/check-review.mjs", extraction]),
    );
    verifiedArtifacts.push({ name: basename(path), sha256: fileHash(path) });
  }
  const after = sourceState(root);
  if (before.head !== after.head || before.source !== after.source)
    throw Error("Source changed while validation was running. Repeat validation");
  const receipt = {
    schema: 1,
    profile: "full",
    result: "passed",
    ...after,
    dist: directoryHash(join(root, "dist")),
    artifacts: verifiedArtifacts,
    started,
    finished: new Date().toISOString(),
    node: process.version,
    python: selected.version,
    commands,
  };
  mkdirSync(dirname(receiptPath), { recursive: true });
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
  console.log("Full validation passed. Receipt saved locally in .verify/validation/full.json");
  if (!after.clean) console.log("This source tree has uncommitted changes. Validate again after committing");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
