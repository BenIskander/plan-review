// A separately authored signoff is additional to executable asset/source checks.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileHash } from "./ci-gates.mjs";

export const windowsChecks = [
  "clean-download", "clean-existing", "clean-skip", "clean-full-offline", "offline-inference",
  "portable-and-moved", "upgrade-v1.1.0", "project-and-reports", "model-and-prior-files-preserved",
  "localhost-and-no-document-egress",
];

export function verifyWindowsEvidence(path, version, state, artifacts) {
  const record = JSON.parse(readFileSync(path, "utf8"));
  if (record.schema !== 1 || record.application !== "BenIskander/plan-review" ||
      record.version !== version || record.reviewer !== "independent-verifier" ||
      !Number.isFinite(Date.parse(record.reviewedAt)))
    throw Error("A current independent Windows review record is required");
  if (record.sourceCommit !== state.head || record.sourceFingerprint !== state.source)
    throw Error("Windows evidence belongs to another source revision");
  const root = realpathSync(dirname(resolve(path)));
  const files = new Set();
  const contents = new Map();
  if (!Array.isArray(record.files) || !record.files.length) throw Error("Windows evidence files are required");
  for (const entry of record.files) {
    if (!entry.path || isAbsolute(entry.path) || entry.path.includes("\\") ||
        entry.path.split("/").some((part) => part === ".." || part === ".") || files.has(entry.path))
      throw Error("Windows evidence paths must be unique and confined to the review folder");
    const actual = realpathSync(resolve(root, entry.path));
    const location = relative(root, actual);
    if (isAbsolute(location) || location === ".." || location.startsWith(".." + sep) ||
        !statSync(actual).isFile() || fileHash(actual) !== entry.sha256)
      throw Error("Windows evidence file changed or escaped its review folder");
    files.add(entry.path);
    contents.set(entry.path, actual);
  }
  for (const id of windowsChecks) {
    const check = record.checks?.[id];
    if (check?.status !== "passed" || !Array.isArray(check.evidence) || !check.evidence.length ||
        check.evidence.some((name) => !files.has(name)))
      throw Error("Windows review is incomplete for " + id);
    for (const name of check.evidence) {
      const raw = JSON.parse(readFileSync(contents.get(name), "utf8"));
      if (raw.schema !== 1 || raw.application !== record.application || raw.version !== version ||
          raw.result !== "passed" || raw.scenarios?.[id] !== "passed" ||
          !Array.isArray(raw.artifacts) || !raw.artifacts.length ||
          new Set(raw.artifacts.map((entry) => entry.name)).size !== raw.artifacts.length ||
          raw.artifacts.some((entry) => !artifacts.some((item) =>
            item.name === entry.name && item.sha256 === entry.sha256)))
        throw Error("Windows raw evidence contradicts the candidate or scenario " + id);
      const guest = raw.guest;
      if (!guest?.sandboxVersion || !guest.osBuild || !guest.instanceId ||
          !/^[a-f0-9]{64}$/.test(guest.configSHA256 || "") ||
          typeof guest.networkEnabledAtBoot !== "boolean" ||
          guest.networkingAtBoot !== (guest.networkEnabledAtBoot ? "Enabled" : "Disabled") ||
          !Number.isFinite(Date.parse(guest.startedAt)) || !Number.isFinite(Date.parse(guest.finishedAt)) ||
          Date.parse(guest.finishedAt) < Date.parse(guest.startedAt))
        throw Error("Fresh Windows guest provenance is missing for " + id);
      if (["clean-full-offline", "offline-inference"].includes(id) &&
          (guest.networkEnabledAtBoot || guest.networkingAtBoot !== "Disabled" ||
           !raw.artifacts.some((entry) => entry.name === "Plan-Review-v" + version + "-Full-Offline-Windows-x64.zip")))
        throw Error("Windows offline evidence must use Full Offline with networking disabled");
    }
  }
  if (!Array.isArray(record.artifacts) || record.artifacts.length !== 2 ||
      new Set(record.artifacts.map((entry) => entry.name)).size !== 2)
    throw Error("Both independently tested Windows assets are required");
  for (const suffix of ["Windows-Setup-x64", "Full-Offline-Windows-x64"]) {
    const name = "Plan-Review-v" + version + "-" + suffix + ".zip";
    const expected = artifacts.find((entry) => entry.name === name);
    const reviewed = record.artifacts.find((entry) => entry.name === name);
    if (!expected || !reviewed || expected.sha256 !== reviewed.sha256 ||
        expected.bytes !== reviewed.bytes || expected.manifestSHA256 !== reviewed.manifestSHA256)
      throw Error("Windows review does not match the exact tested artifact " + name);
  }
  return { sha256: fileHash(path), reviewer: record.reviewer, reviewedAt: record.reviewedAt };
}
