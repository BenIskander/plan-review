// Pure checks are shared by the local validator, release gate and regression tests.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, openSync, readFileSync, readSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

export const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
export function fileHash(path) {
  const digest = createHash("sha256");
  const descriptor = openSync(path, "r");
  const buffer = Buffer.allocUnsafe(8 * 1024 * 1024);
  try {
    while (true) {
      const bytes = readSync(descriptor, buffer, 0, buffer.length, null);
      if (!bytes) break;
      digest.update(buffer.subarray(0, bytes));
    }
    return digest.digest("hex");
  } finally {
    closeSync(descriptor);
  }
}

export function sourceState(root) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const paths = git("ls-files", "--cached", "--others", "--exclude-standard", "-z")
    .split("\0")
    .filter(Boolean)
    .sort();
  const fingerprint = createHash("sha256");
  for (const path of paths) {
    fingerprint.update(path + "\0");
    try {
      fingerprint.update(readFileSync(join(root, path)));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      fingerprint.update("<deleted>");
    }
    fingerprint.update("\0");
  }
  return {
    head: git("rev-parse", "HEAD"),
    source: fingerprint.digest("hex"),
    clean: git("status", "--porcelain", "--untracked-files=all") === "",
  };
}

export function directoryHash(root) {
  const fingerprint = createHash("sha256");
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) {
        fingerprint.update(relative(root, path).replaceAll("\\", "/") + "\0");
        fingerprint.update(readFileSync(path));
        fingerprint.update("\0");
      } else throw Error("Distribution contains a nonregular file");
    }
  };
  visit(root);
  return fingerprint.digest("hex");
}

export function requireReceipt(receipt, state, dist, artifacts = []) {
  if (receipt?.schema !== 1 || receipt.profile !== "full" || receipt.result !== "passed")
    throw Error("A successful full validation receipt is required");
  if (!state.clean || !receipt.clean) throw Error("Commit all relevant changes before validation");
  if (receipt.head !== state.head || receipt.source !== state.source)
    throw Error("Validation belongs to another revision or source tree");
  if (receipt.dist !== dist) throw Error("Built distribution changed after validation");
  for (const artifact of artifacts) {
    const checked = receipt.artifacts?.find((entry) => entry.name === artifact.name);
    if (!checked || checked.sha256 !== artifact.sha256)
      throw Error("Release artifact was not verified against this build");
  }
}

export function requireHostedRun(run, head, workflow = "pages.yml") {
  const jobs = workflow === "ci-cd.yml" ? ["checks"] : ["check", "publish"];
  if (
    run.headSha !== head ||
    run.headBranch !== "main" ||
    !["push", "workflow_dispatch"].includes(run.event) ||
    run.status !== "completed" ||
    run.conclusion !== "success" ||
    !jobs.every((name) =>
      run.jobs?.some((job) => job.name === name && job.conclusion === "success"),
    )
  )
    throw Error("The exact main revision must pass " + workflow + " jobs " + jobs.join(", "));
}

export function latestHostedRun(runs, head) {
  const applicable = runs.filter((run) =>
    run.headSha === head && run.headBranch === "main" && ["push", "workflow_dispatch"].includes(run.event),
  );
  applicable.sort((a, b) =>
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.databaseId - a.databaseId,
  );
  if (!applicable.length) throw Error("No applicable hosted run exists for this exact main revision");
  return applicable[0];
}
