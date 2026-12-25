// Manual release publication has the same tests as Pages, plus immutable assets.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { directoryHash, fileHash, latestHostedRun, requireHostedRun, requireReceipt, sourceState } from "./ci-gates.mjs";
import { verifyWindowsEvidence } from "./windows-evidence.mjs";
import { auditDependencies } from "./validate.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const repository = "BenIskander/plan-review";

function main(args) {
  const artifacts = [];
  let tag;
  let notes;
  let windowsEvidence;
  let publish = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--publish") publish = true;
    else if (args[i] === "--dry-run") continue;
    else if (["--tag", "--notes-file", "--artifact", "--windows-evidence"].includes(args[i])) {
      const option = args[i];
      const value = args[++i];
      if (!value || value.startsWith("--")) throw Error("A value is required for " + option);
      if (option === "--tag") tag = value;
      if (option === "--notes-file") notes = resolve(value);
      if (option === "--artifact") artifacts.push(resolve(value));
      if (option === "--windows-evidence") windowsEvidence = resolve(value);
    } else throw Error("Unknown release argument " + args[i]);
  }
  if (!artifacts.length) throw Error("At least one verified Standard ZIP is required");
  if (new Set(artifacts.map((path) => basename(path))).size !== artifacts.length)
    throw Error("Release artifact names must be unique");
  const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  if (tag !== "v" + version) throw Error("The release tag must match the application version");
  if (!notes || !existsSync(notes)) throw Error("Supply the reviewed release notes using --notes-file");
  const state = sourceState(root);
  const receipt = JSON.parse(readFileSync(join(root, ".verify/validation/full.json"), "utf8"));
  const checked = artifacts.map((path) => ({ name: basename(path), sha256: fileHash(path) }));
  requireReceipt(receipt, state, directoryHash(join(root, "dist")), checked);
  if (artifacts.some((path) => /-Windows-Setup-x64\.zip$|-Full-Offline-Windows-x64\.zip$/.test(path))) {
    if (!windowsEvidence || receipt.windowsEvidence?.sha256 !== fileHash(windowsEvidence))
      throw Error("Matching independent Windows evidence is required for installer publication");
    verifyWindowsEvidence(windowsEvidence, version, state, checked.map((entry, index) => ({
      ...entry, bytes: statSync(artifacts[index]).size,
      manifestSHA256: receipt.artifacts.find((item) => item.name === entry.name)?.manifestSHA256,
    })));
  } else if (windowsEvidence) throw Error("Windows evidence requires the verified Windows assets");
  const git = (...values) => execFileSync("git", values, { cwd: root, encoding: "utf8" }).trim();
  if (git("branch", "--show-current") !== "main") throw Error("Publish from the tested main branch");
  if (!/github\.com[:/]BenIskander\/plan-review(?:\.git)?$/i.test(git("remote", "get-url", "origin")))
    throw Error("The origin remote must be BenIskander/plan-review");
  const gh = (...values) =>
    JSON.parse(
      execFileSync(process.env.GH || "gh", values, {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  const repo = gh("api", "repos/" + repository);
  if (repo.default_branch !== "main") throw Error("Review the gate after a default-branch change");
  const branch = gh("api", "repos/" + repository + "/branches/main");
  if (branch.commit.sha !== state.head) throw Error("Local HEAD must be the current hosted main revision");
  const verified = [];
  for (const workflow of ["ci-cd.yml", "pages.yml"]) {
    const runs = gh(
      "run", "list", "--repo", repository, "--workflow", workflow, "--branch", "main",
      "--commit", state.head, "--limit", "20", "--json", "databaseId,createdAt,event,headSha,headBranch,status,conclusion",
    );
    const latest = latestHostedRun(runs, state.head);
    const run = gh(
      "run", "view", String(latest.databaseId), "--repo", repository,
      "--json", "headSha,headBranch,event,status,conclusion,jobs,url",
    );
    requireHostedRun(run, state.head, workflow);
    verified.push(run.url);
  }
  const releases = gh("api", "repos/" + repository + "/releases?per_page=100");
  if (releases.some((release) => release.tag_name === tag))
    throw Error("This release already exists. Never replace or overwrite a published release");
  // The tag is created only after the lead verifies the tested deployed demo.
  const ref = gh("api", "repos/" + repository + "/git/ref/tags/" + encodeURIComponent(tag));
  let target = ref.object;
  if (target.type === "tag") target = gh("api", target.url).object;
  if (target.type !== "commit" || target.sha !== state.head)
    throw Error("The published tag must point to the exact tested main revision");
  auditDependencies();
  const checksums = join(root, ".verify/artifacts/SHA256SUMS.txt");
  mkdirSync(dirname(checksums), { recursive: true });
  writeFileSync(checksums, checked.map((entry) => entry.sha256 + "  " + entry.name).join("\n") + "\n");
  console.log("Release gates passed for " + tag + ". Hosted verification " + verified.join(" "));
  if (!publish) {
    console.log("Dry run complete. No release was created");
    return;
  }
  execFileSync(
    process.env.GH || "gh",
    [
      "release", "create", tag, "--repo", repository, "--verify-tag", "--title", "Plan Review " + tag,
      "--notes-file", notes, ...artifacts, checksums,
    ],
    { cwd: root, stdio: "inherit" },
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
