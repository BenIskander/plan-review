# Contributing to Plan Review

Bug reports, drawing examples, documentation fixes and code changes are welcome. Start with [open work](TASKS.md), [the architecture](ARCHITECTURE.md) and [test procedures](TESTING.md). Use the fictional PDFs in `samples/` or the generated fixtures. Keep real documents, browser data, room codes, review files and personal paths out of changes, issues, logs and screenshots.

## Report a problem or propose a feature

Search [GitHub Issues](https://github.com/BenIskander/plan-review/issues) first. For a bug, include the Plan Review version (press **?**), operating system, browser version, steps, expected result and actual result. For example, identify the incoming sheet, zoom level and comparison mode that show the problem. Attach a minimal fictional example if possible. For a feature, describe the review task, its current workaround and how you would tell the change worked.

## Build a working copy

Install Git and Node.js 24.15 or later. [Fork Plan Review](https://github.com/BenIskander/plan-review/fork), then replace `YOUR-USERNAME` with your GitHub handle and choose a descriptive branch name.

```sh
git clone https://github.com/YOUR-USERNAME/plan-review.git
cd plan-review
git switch -c fix/duplicate-sheet-label
npm ci --ignore-scripts
npm run dev
```

Open the printed URL. The viewer should show A-101, incoming page 2 paired with original page 5. Try the [field exercise](FIELD-GUIDE.md). Stop the server with Ctrl+C and run `npm run dev` again after edits. Leave port 4173 free for Playwright.

TypeScript in `src/` compiles to native modules. Static UI files live in `web/`. Each build replaces `dist/`, generates the launchers' asset list, embeds the package version and renders the offline field guide. Never put personal files in `dist/`.

## Code style and tests

Keep modules focused on one task. Document units, coordinate conventions and unusual assumptions close to the code that relies on them. Update the field guide for changes to the user workflow. Add a regression test that fails before a bug fix and passes afterward.

| Command | When to use it |
| --- | --- |
| `npm run lint` | Run Biome and ESLint. ESLint uses `eslint-plugin-prettier` and `eslint-config-prettier` for root `*.config.mjs` files and `__tests__/`. |
| `npm run format:check` | Check Prettier formatting in unit tests, root module configs, the package and TypeScript manifests and the developer workflow. Use `npm run format` to apply it. Keep unrelated formatting out of a patch. |
| `npm run test:unit` | Run all 16 Jest tests without a browser or Python. Add cases under `__tests__/*.test.mjs` at the repository root. |
| `npm run validate:quick` | Run lint, formatting checks, Jest, Node regression tests and strict TypeScript checks. The interpreter tests need Python. |
| `npm run validate` | Reinstall locked dependencies, rebuild, check reference data and private hosts, then run Chromium at both supported URL paths. |

Use Python 3.13 for validation. Follow [Repeat the checks](TESTING.md#repeat-the-checks) to set up a virtual environment, install Chromium and enable the pre-push hook. On Linux and macOS, run `python3.13 -m venv .venv` and `source .venv/bin/activate` before the npm validation commands. Commit the intended changes and run full validation before pushing.

For Playwright, run `npm run build`, `npm run fixtures`, then `npm test` to exercise Chromium at `/` and `/plan-review/`. To rerun one group, use `npm test -- --project=prefix --grep "Alignment"`.

## Check the release package

Use the entire built directory when exercising installation. From a terminal in it, run `node install.mjs --directory <dedicated-test-directory>`. On Windows **Install.cmd** invokes the same installer. Rehearse portable use, installation, reinstall and upgrade with fictional files. Check the printed version and application version in **Drawing controls**. Choose **Open field guide** without network access. Confirm original sources, recorded versions, markups, quantities and issue data after saving and reopening.

Keep installation and browser recovery checks separate in the test record. The installer copies known assets into a version directory and leaves earlier versions. Browser projects depend on the same profile, host and port. Check that a changed launcher or application file prevents overwrite. Verify downloaded packages against their release checksum and preserve third-party notices. Install Node.js separately for development and the Standard ZIP. Test Windows Setup and Full Offline with their bundled runtimes.

## Change one workflow

- Reproduce a problem on the last verified release. Record the browser, viewport, file identity, page, operation, expected result and actual result. Use a small synthetic case. Confirm the problem in a real browser before changing pointer, rendering, storage or export behavior.
- Keep page numbers one-based at the PDF boundary. Use upright paper coordinates for saved drawing geometry. Preserve crop, scale and rotation in tests. Do not use screen pixels as calibrated lengths. Compare measurements to independent dimensions and reopen exported PDFs.
- Keep expensive analysis off the input path. Dispose workers, cancel obsolete renders and release large canvases. Include rapid navigation, closing and reopening in the tests. Preserve visible progress and clear errors.
- Treat project formats as persistent interfaces. Keep reads compatible, validate everything before replacing active work and refuse unknown schemas. Test stale tabs and interrupted writes. A room, a saved project, an exported drawing and a document insight review have different lifetimes.
- Keep the static deployment independent of network services. The private review host is opt-in. Keep application assets and workers local. Review dependency licenses and attribution when updating the lockfile.

## Diagnose failures

| Symptom | First check |
| --- | --- |
| Blank view or worker startup failure | Serve the complete build over loopback. Rebuild and check for a missing worker, resource or manifest entry. Test both URL paths. |
| Missing or invalid sheet match | Inspect the text runs and compare with the independent register and review. Check for a scan, duplicate or a different title block. |
| Overlay or estimate drift | Verify source versions, crop, user units, intrinsic rotation and viewport transforms. Compare three alignment points separately from scale references. |
| Autosave stops | Watch the saved status and check available browser storage, origin, project version and revision conflict. Preserve the live tab and exports. Never clear data to fix a production project. |
| Slow index | Compare `node scripts/measure-viewer.mjs` on two extracted builds using the same browser, fixture and display. Record the distribution and resource counts. |
| A browser disagrees | Run `npm run test:engines` after installing Firefox and WebKit as described in [testing](TESTING.md). Check delivered pointer coordinates, available APIs and storage errors. Keep expected quantities unchanged. |

## Submit a pull request

Push your validated branch to your fork with `git push -u origin HEAD`. Open a pull request against `BenIskander/plan-review` on `main`. Explain the problem, link the issue, describe what changed and list the exact checks you ran, their results and any gaps. For visible changes, include before and after screenshots using fictional drawings. Identify AI-generated contributions. Update documentation and the [defect register](BUGS.md) when behavior changes.

Ask someone independent of the implementation to verify the result. The lead handles publication under the [release checklist](RELEASE_CHECKLIST.md). Contributions use the [MIT license](LICENSE). Preserve [third-party notices](THIRD-PARTY.md).

## Deploy and share

The [Pages workflow](.github/workflows/pages.yml) publishes the validated `dist/` directory from the upstream `main` branch. The [developer checks](.github/workflows/ci-cd.yml) run with read-only access on every push and pull request. Both CI and release verification require `npm audit --include=dev --audit-level=low` to pass.

### Deploy a static preview on Netlify, Vercel or Render

1. Connect your fork and select the preview branch. Use Node.js 24.15 or later.
2. Install with `npm ci --ignore-scripts`, build with `npm run build` and publish only the complete `dist/` directory over HTTPS.
3. Open the preview in a fresh browser profile. Confirm A-101 loads and compare the exported CSV with the [expected review](samples/example-review.csv).

Static previews support local review. Cross-device rooms require a [private review host](OFFLINE.md#private-review-host).

### Share the demo

Share the [live demo](https://beniskander.github.io/plan-review/) on social media and in open-source communities that welcome project posts. Show a short before-and-after clip using only fictional A-101 drawings, link the [release notes](https://github.com/BenIskander/plan-review/releases) and invite feedback on duplicate sheets in [GitHub Issues](https://github.com/BenIskander/plan-review/issues).
