import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileHash } from "../scripts/ci-gates.mjs";
import { verifyWindowsEvidence, windowsChecks } from "../scripts/windows-evidence.mjs";

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "plan-review-windows-evidence-"));
  const guest = { sandboxVersion: "fictional-fixture", osBuild: "fictional", instanceId: "fixture-1",
    configSHA256: "a".repeat(64), networkEnabledAtBoot: false, networkingAtBoot: "Disabled",
    startedAt: "2026-12-20T10:00:00Z", finishedAt: "2026-12-20T10:01:00Z" };
  const state = { head: "tested-commit", source: "tested-fingerprint" };
  const artifacts = ["Windows-Setup-x64", "Full-Offline-Windows-x64"].map((edition) => ({
    name: "Plan-Review-v1.1.1-" + edition + ".zip", sha256: "b".repeat(64), bytes: 100,
    manifestSHA256: "c".repeat(64),
  }));
  const raw = { schema: 1, application: "BenIskander/plan-review", version: "1.1.1", result: "passed",
    scenarios: Object.fromEntries(windowsChecks.map((id) => [id, "passed"])),
    artifacts: artifacts.map(({ name, sha256 }) => ({ name, sha256 })), guest };
  writeFileSync(join(directory, "case.json"), JSON.stringify(raw));
  const record = { schema: 1, application: "BenIskander/plan-review", version: "1.1.1",
    reviewer: "independent-verifier", reviewedAt: "2026-12-20T10:02:00Z",
    sourceCommit: state.head, sourceFingerprint: state.source, artifacts,
    checks: Object.fromEntries(windowsChecks.map((id) => [id, { status: "passed", evidence: ["case.json"] }])),
    files: [{ path: "case.json", sha256: fileHash(join(directory, "case.json")) }] };
  const path = join(directory, "signoff.json");
  const save = () => writeFileSync(path, JSON.stringify(record));
  save();
  return { directory, state, artifacts, record, raw, path, save };
}

test("Matching independent Windows evidence requires both exact artifacts and every scenario", () => {
  const f = fixture();
  try { assert.equal(verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts).sha256, fileHash(f.path)); }
  finally { rmSync(f.directory, { recursive: true, force: true }); }
});

for (const field of ["version", "sourceCommit", "sourceFingerprint", "reviewer"]) {
  test("Windows signoff rejects stale or unauthorized " + field, () => {
    const f = fixture();
    try { f.record[field] = "stale"; f.save(); assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts)); }
    finally { rmSync(f.directory, { recursive: true, force: true }); }
  });
}

test("Missing scenarios, modified evidence and artifact or manifest changes block Windows publication", () => {
  const f = fixture();
  try {
    for (const id of windowsChecks) {
      f.record.checks[id].status = "pending"; f.save();
      assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts));
      f.record.checks[id].status = "passed";
    }
    f.save();
    for (const field of ["sha256", "bytes", "manifestSHA256"])
      assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state,
        f.artifacts.map((entry, index) => index ? entry : { ...entry, [field]: "changed" })));
    writeFileSync(join(f.directory, "case.json"), "changed");
    assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts));
  } finally { rmSync(f.directory, { recursive: true, force: true }); }
});

test("Unconfined evidence paths and missing fresh guest context are rejected", () => {
  const f = fixture();
  try {
    f.record.files[0].path = "../outside.json"; f.save();
    assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts));
    writeFileSync(join(f.directory, "case.json"), JSON.stringify({ ...f.raw, guest: {} }));
    f.record.files[0] = { path: "case.json", sha256: fileHash(join(f.directory, "case.json")) }; f.save();
    assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts), /guest provenance/);
  } finally { rmSync(f.directory, { recursive: true, force: true }); }
});

test("Streaming artifact hashes include every chunk and the final partial chunk", () => {
  const f = fixture();
  try {
    const path = join(f.directory, "large.bin");
    writeFileSync(path, Buffer.alloc(9 * 1024 * 1024 + 3, 65));
    const expected = createHash("sha256").update(readFileSync(path)).digest("hex");
    assert.equal(fileHash(path), expected);
  } finally { rmSync(f.directory, { recursive: true, force: true }); }
});

test("Contradictory raw outcomes, versions, ZIPs, scenario names and network settings cannot certify Windows", () => {
  for (const change of [
    (raw) => { raw.result = "failed"; },
    (raw) => { raw.version = "1.1.0"; },
    (raw) => { raw.artifacts[0].sha256 = "wrong-candidate"; },
    (raw) => { raw.scenarios["clean-download"] = "failed"; },
    (raw) => { raw.guest.networkEnabledAtBoot = true; raw.guest.networkingAtBoot = "Enabled"; },
    (raw) => { raw.artifacts = raw.artifacts.filter((entry) => !entry.name.includes("Full-Offline")); },
  ]) {
    const f = fixture();
    try {
      change(f.raw);
      writeFileSync(join(f.directory, "case.json"), JSON.stringify(f.raw));
      f.record.files[0].sha256 = fileHash(join(f.directory, "case.json")); f.save();
      assert.throws(() => verifyWindowsEvidence(f.path, "1.1.1", f.state, f.artifacts));
    } finally { rmSync(f.directory, { recursive: true, force: true }); }
  }
});
