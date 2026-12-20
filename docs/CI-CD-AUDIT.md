# CI and publication audit

This audit covers [Test and publish Plan Review #17](https://github.com/BenIskander/plan-review/actions/runs/49783284881), the existing correction, current regression checks and future publication controls. It uses fictional drawings. Raw runner logs and local receipts are retained under ignored `.verify/` and are excluded from public Git history.

## Historical failure and correction

The complete log for run 49783284881 has SHA-256 `5c55b30be45dbe35d91e6cae494aadf9ea389b67c28b055a419482fd9443899b`. Its failed revision is `b0f9c92ccba4470cac6b8df467eb95ff4b73dc3d`. All setup, dependency, Python, lint, type, build and fixture steps passed. The browser suite passed 244 cases and failed two copies of the narrow-workspace test, one at root and one at `/plan-review/`.

At 320px the test recorded `page overflow` and `full`. The header's command widths did not accommodate font metrics after restoring a saved project. The Full screen command extended beyond the viewport. Pages publication was correctly skipped because it depended on the failed check job. This was a responsive-layout defect rather than a package-installation or publishing-service failure.

The existing [correction c1b6d16](https://github.com/BenIskander/plan-review/commit/c1b6d16a4b79089cc9924114d6ecc145f7c3f78a) already reserves compact command widths, hides lower-priority labels at narrow breakpoints and preserves accessible button names. Its regression tests exercise 14 widths through 320px and inject wider Verdana text at five widths. Its [follow-up run #18 passed](https://github.com/BenIskander/plan-review/actions/runs/49788254300). That fix remains intact in this audit.

An independent Windows reproduction passed the original historical test with local default fonts at both paths. Injecting the same wider-font stress used by the current regression test caused both historical cases to fail at 981px. The complete Ubuntu log independently records the original 320px failure. Local font differences explain why a plain Windows rerun alone cannot reproduce the precise hosted breakpoint.

## Recurrence controls

- `scripts/validate.mjs` is the single full sequence for CI and pre-push checks. It propagates failures and rejects inherited `APP_URL` so public-site tests cannot be mistaken for validation of local source. It runs a clean locked install and retains every existing browser test at both paths. `--forbid-only` prevents a focused test from silently replacing the complete matrix.
- The full receipt records HEAD, source and built-distribution fingerprints. Dirty revisions, changed sources, stale builds, quick checks and changed artifacts cannot authorize publication. Receipts are local evidence and are not project files or public release assets.
- `scripts/check-artifact.py` independently reopens a Standard ZIP, verifies archive integrity and compares every distributed file with the newly built candidate. It rejects old files even when the version label is unchanged, unexpected files, duplicate members, unsafe raw file or directory paths and misleading manifest prefixes. The validator then boots the extracted package and runs both private-host checks.
- `.githooks/pre-push` requires a clean tree and a full matching receipt or runs full validation. Enable it with `git config --local core.hooksPath .githooks`. Hooks are a local safeguard. Hosted checks remain required evidence.
- `scripts/publish-release.mjs` defaults to a dry run. It requires a verified artifact, unchanged clean source/build, current main, the latest applicable exact-revision hosted run with successful check and Pages jobs, and a matching new tag. A newer failed, queued or running run blocks publication despite an earlier green run. It never replaces a published release. Standard checks do not replace Windows clean-guest, native-model, upgrade, offline and launcher acceptance.

No application logic, project format, model behavior or release version is changed. Existing downloads remain available. The [testing guide](../TESTING.md), [agent requirements](../AGENTS.md) and [release checklist](../RELEASE_CHECKLIST.md) define the commands and remaining manual gates.

## Local and independent verification

The development candidate passed the complete shared validator on Windows with Node.js 24.24.0 and Python 3.12.16. Hosted CI remains configured for Node.js 24 and Python 3.13. Clean npm installation reported zero audit vulnerabilities. Five Python reference cases, 22 model-management cases, lint, strict types, the production build, generated fixtures and both private-host scripts passed. All 390 Chromium executions passed at root and `/plan-review/`, with no retries, in 9.9 minutes.

After the final gate hardening, eight Node gate cases and eight Python artifact cases passed. Both narrow-toolbar browser cases passed again with `--forbid-only`. The new tests cover stale and quick receipts, source or artifact changes, skipped deployment, a newer failed or pending hosted run, exact Standard ZIP contents, unsafe raw directory names and misleading manifest prefixes. Independent review identified and verified fixes for CLI artifact parsing, dirty pre-push source and Windows ZIP separator normalization.

A fresh Standard audit ZIP reopened with every distributed file matching the current build, then passed both extracted private-host scripts, including browser profiles, offline recovery and room closure. Its SHA-256 is `c14c8e0211a027fc99412c281b57cc5f5a933175660f31c1145b4bd800deef71`. The candidate is retained locally under ignored `.verify/`, outside the published release folders.

An independent verifier downloaded the existing public [v1.1.0 Standard release](https://github.com/BenIskander/plan-review/releases/tag/v1.1.0), verified its published checksum, installed it in an isolated directory and passed 12 root/prefix checks with outbound browser HTTP blocked. It attempted no external HTTP requests. Narrow layouts, wider fonts, source citations and crops, evidence and recheck behavior passed. Independent readers reopened the exported PDF and CSV.

No open pull requests or issues were present at the initial audit check. The accompanying pull request and completion report record the new commit and actual hosted check and Pages results. The development run used uncommitted source and does not authorize publication. The lead validates the final committed candidate again before pushing, and waits for the new hosted workflows. A queued run or historical green run does not establish success for the audit revision.

This CI-only audit does not issue or replace an application release. Windows clean-guest rehearsals, physical printing and other manual release gates remain applicable when producing a new application release. Existing application and installer assets are unchanged.
