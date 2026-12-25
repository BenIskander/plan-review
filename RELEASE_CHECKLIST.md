# Release gates

Full validation and the release helper must each pass a fresh `npm audit --include=dev --audit-level=low`. Resolve any reported vulnerabilities or registry errors before proceeding. A previous validation receipt cannot substitute for the release audit.

The lead records evidence in [progress](PROGRESS.md). Count each gate once. All 12 must pass before moving to the next phase. Feature acceptance is scored separately in [testing](TESTING.md).

1. Cover every requirement in the current [phase](ROADMAP.md). Assign independent verification.
2. Test every feature individually with known inputs, negative cases and realistic construction scenarios.
3. Integrate with previous workflows. Check original file hashes, persistence and exports with an independent reader when available.
4. Run clean installation, lint, strict types, production build, Python checks and automated browser tests at both local paths. Measure accuracy and performance using the documented fixtures.
5. Inspect the rendered interface, keyboard and touch workflows, errors, responsive layouts and offline operation.
6. Complete independent functional, engineering, construction, performance and privacy reviews. Resolve critical and high defects, add regression tests and verify fixes.
7. Check backward compatibility of previous review CSV files and saved-project formats. Document limitations and any migrations.
8. Update the version, README, screenshots, developer guides, roadmap and changelog. Audit dependencies, attribution, tracked content and built assets. Prepare a private release draft outside Git.
9. Verify the authorized account, repository, base SHA and protections. Review the full diff. Test an extracted static ZIP and its launcher. Publish only a passing candidate through a normal push. Confirm CI success and tag the tested commit only after the deployed demo passes.
10. Verify Pages serves the candidate and test it signed out, including workers, drawing import, changes, alignment, project recovery and exported files.
11. Publish a distinct GitHub release with notes, downloadable package and SHA-256 checksum. Download anonymously, compare all files and rerun browser and launch checks. Never replace an earlier release.
12. Record commit, URLs, test evidence, unresolved limitations, phase status and next task. Deliver the release report and start the next phase.

Keep the last verified release available throughout. Hold publication when checks fail. Correct forward with reviewed commits. Respect branch protections, keep credentials private and avoid force pushes.

Use the executable gates in [AGENTS.md](AGENTS.md#required-ci-and-publication-validation). The full validator is shared by CI and the pre-push hook. A new Standard ZIP needs `npm run validate -- --artifact <candidate.zip>` on its committed source. For that exact main revision, verify the `checks` job in [Developer checks](.github/workflows/ci-cd.yml) and both `check` and `publish` in [Pages](.github/workflows/pages.yml). Verify the deployed demo before tagging. The release helper defaults to a dry run and requires the verified artifacts, clean source, unchanged build, current hosted main, passing hosted jobs and a matching new tag. It refuses to overwrite an existing release. Run it with `--publish` only after the remaining independent and manual gates pass. Windows installer acceptance remains additional to these Standard-package checks.
