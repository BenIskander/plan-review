import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { directoryHash, latestHostedRun, requireHostedRun, requireReceipt } from "../scripts/ci-gates.mjs";
import { execute, pythonEnvironment } from "../scripts/validate.mjs";

const state = { head: "abc", source: "source", clean: true };
const artifact = { name: "Plan-Review-Standard.zip", sha256: "zip" };
const receipt = {
  schema: 1,
  profile: "full",
  result: "passed",
  ...state,
  dist: "dist",
  artifacts: [artifact],
};

test("Only full validation of the exact clean revision and distribution can authorize release", () => {
  assert.doesNotThrow(() => requireReceipt(receipt, state, "dist", [artifact]));
  for (const change of [
    { schema: 0 }, { profile: "quick" }, { result: "failed" },
    { head: "previous" }, { source: "old" }, { clean: false },
  ]) assert.throws(() => requireReceipt({ ...receipt, ...change }, state, "dist", [artifact]));
  assert.throws(() => requireReceipt(receipt, { ...state, clean: false }, "dist", [artifact]));
  assert.throws(() => requireReceipt(receipt, state, "rebuilt", [artifact]));
  assert.throws(() => requireReceipt(receipt, state, "dist", [{ ...artifact, sha256: "changed" }]));
  assert.throws(() => requireReceipt({ ...receipt, artifacts: [] }, state, "dist", [artifact]));
});

test("Distribution fingerprint detects changed assets and added files", () => {
  const directory = mkdtempSync(join(tmpdir(), "plan-review-gate-"));
  try {
    writeFileSync(join(directory, "index.html"), "first");
    const first = directoryHash(directory);
    writeFileSync(join(directory, "index.html"), "replaced");
    assert.notEqual(directoryHash(directory), first);
    const second = directoryHash(directory);
    writeFileSync(join(directory, "unexpected.js"), "extra");
    assert.notEqual(directoryHash(directory), second);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Hosted release proof requires exact main tests and successful Pages deployment", () => {
  const run = {
    headSha: "abc", headBranch: "main", event: "push", status: "completed", conclusion: "success",
    jobs: [{ name: "check", conclusion: "success" }, { name: "publish", conclusion: "success" }],
  };
  assert.doesNotThrow(() => requireHostedRun(run, "abc"));
  for (const change of [
    { headSha: "old" }, { headBranch: "feature" }, { event: "pull_request" },
    { conclusion: "failure" }, { status: "in_progress" }, { jobs: [run.jobs[0]] },
    { jobs: [run.jobs[0], { name: "publish", conclusion: "skipped" }] },
  ]) assert.throws(() => requireHostedRun({ ...run, ...change }, "abc"));
});

test("Developer checks must succeed for the same main commit and cannot replace Pages", () => {
  const run = {
    headSha: "abc", headBranch: "main", event: "push", status: "completed", conclusion: "success",
    jobs: [{ name: "checks", conclusion: "success" }],
  };
  assert.doesNotThrow(() => requireHostedRun(run, "abc", "ci-cd.yml"));
  assert.throws(() => requireHostedRun(run, "abc", "pages.yml"));
  for (const change of [
    { headSha: "old" }, { event: "pull_request" }, { status: "in_progress" },
    { conclusion: "failure" }, { jobs: [] }, { jobs: [{ name: "checks", conclusion: "skipped" }] },
  ]) assert.throws(() => requireHostedRun({ ...run, ...change }, "abc", "ci-cd.yml"));
});

test("A newer failed, queued or running exact-revision run overrides an older success", () => {
  const older = {
    databaseId: 10, createdAt: "2026-12-18T10:00:00Z", headSha: "abc", headBranch: "main",
    event: "push", status: "completed", conclusion: "success",
    jobs: [{ name: "check", conclusion: "success" }, { name: "publish", conclusion: "success" }],
  };
  for (const change of [
    { status: "queued", conclusion: null },
    { status: "in_progress", conclusion: null },
    { status: "completed", conclusion: "failure" },
  ]) {
    const newer = { ...older, ...change, databaseId: 11, createdAt: "2026-12-18T11:00:00Z" };
    const latest = latestHostedRun([older, newer], "abc");
    assert.equal(latest.databaseId, 11);
    assert.throws(() => requireHostedRun(latest, "abc"));
  }
  const unrelated = { ...older, databaseId: 12, headSha: "another", createdAt: "2026-12-18T12:00:00Z" };
  assert.equal(latestHostedRun([unrelated, older], "abc").databaseId, 10);
  assert.throws(() => latestHostedRun([unrelated], "abc"));
});

test("A failed validation process propagates the failure", () => {
  assert.throws(() => execute(process.execPath, ["-e", "process.exit(9)"]));
});

test("Dependency checks include development tools and stop on findings or registry errors", () => {
  const directory = mkdtempSync(join(tmpdir(), "plan-review-audit-"));
  try {
    const cli = join(directory, "npm-cli.mjs");
    writeFileSync(cli, [
      'import assert from "node:assert/strict";',
      'assert.deepEqual(process.argv.slice(2), ["audit", "--include=dev", "--audit-level=low"]);',
      'process.exitCode = Number(process.env.AUDIT_RESULT);',
    ].join("\n"));
    for (const code of [0, 1, 2]) {
      const result = spawnSync(process.execPath, [
        "--input-type=module", "-e",
        'import { auditDependencies } from "./scripts/validate.mjs"; auditDependencies();',
      ], { env: { ...process.env, NPM_CLI: cli, AUDIT_RESULT: String(code) }, encoding: "utf8" });
      assert.equal(result.status, code === 0 ? 0 : 1, result.stderr);
      if (code) assert.match(result.stderr, new RegExp("failed with exit code " + code));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Remote APP_URL cannot produce a local validation receipt", () => {
  const result = spawnSync(process.execPath, ["scripts/validate.mjs", "--quick"], {
    env: { ...process.env, APP_URL: "https://example.invalid/" }, encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unset APP_URL/);
});

test("Quick profile cannot accept release artifacts", () => {
  const result = spawnSync(process.execPath, ["scripts/validate.mjs", "--quick", "--artifact", "fake.zip"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Quick checks cannot validate release artifacts/);
});

test("Actual publisher CLI parses artifact paths before checking the release version", () => {
  const result = spawnSync(process.execPath, [
    "scripts/publish-release.mjs", "--dry-run", "--tag", "v0.0.0",
    "--artifact", "fictional-standard.zip", "--notes-file", "fictional-notes.md",
  ], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /release tag must match the application version/);
});

test("Selected Python reaches real child readers despite a failing python on PATH", () => {
  const selected = pythonEnvironment();
  const directory = mkdtempSync(join(tmpdir(), "plan-review-python-"));
  try {
    if (process.platform === "win32") copyFileSync(process.execPath, join(directory, "python.exe"));
    else {
      writeFileSync(join(directory, "python"), "#!/bin/sh\nexit 77\n");
      chmodSync(join(directory, "python"), 0o755);
    }
    const poisoned = { ...process.env, PYTHON: selected.python };
    for (const key of Object.keys(poisoned))
      if (key.toUpperCase() === "PATH") delete poisoned[key];
    poisoned.PATH = directory;
    const bad = spawnSync("python", ["-c", "print('wrong interpreter')"], {
      env: poisoned, encoding: "utf8", timeout: 15000,
    });
    assert.notEqual(bad.status, 0, "Fixture must put an unusable python first on PATH");
    const child = pythonEnvironment(poisoned);
    const result = spawnSync(process.execPath, ["-e",
      "const {execFileSync}=require('node:child_process');process.stdout.write(execFileSync('python',['-c',\"import json,sys,platform;print(json.dumps({'prefix':sys.prefix,'version':platform.python_version()}))\"],{encoding:'utf8'}))",
    ], { env: child.env, encoding: "utf8", timeout: 15000 });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { prefix: selected.prefix, version: selected.version });
    assert.equal(poisoned.PATH, directory, "The caller's environment must stay unchanged");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("An unusable selected interpreter fails before dependency installation", () => {
  assert.throws(
    () => pythonEnvironment({ ...process.env, PYTHON: process.execPath }),
    /Python interpreter is unusable|did not identify itself/,
  );
});
