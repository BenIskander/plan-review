# Developing Plan Review

Start with [the architecture](ARCHITECTURE.md), [test procedures](TESTING.md) and [open work](TASKS.md). The viewer processes local construction documents. Develop against the fictional PDFs in samples and the locally generated fixtures. Keep real documents, browser data, room codes, review files and personal paths out of changes, issues, logs and screenshots.

## Build a working copy

1. Install Node.js 24.15 or later. Use Python 3.13 for the independent checker and fixture generator. Follow [Repeat the checks](TESTING.md#repeat-the-checks) in a clean checkout. Use the lockfile and keep install scripts disabled.
2. Run `npm run build` and then `npm start`. Open the printed URL. The viewer should show A-101, incoming page 2 paired with original page 5. Try the [field exercise](FIELD-GUIDE.md). Close the server with Ctrl+C before running Playwright.
3. TypeScript in src compiles to native modules. Static UI files live in web. Rebuild after changes, including new vendor files or sample documents. The build replaces dist and creates the list of files the two local launchers accept. It also embeds the package version and renders the offline field guide. Never put personal files in dist.
4. For Linux and macOS use a Python virtual environment with `python3.13 -m venv .venv` and `source .venv/bin/activate`. Use the same npm commands. Run the reference checks from samples. Install browser dependencies appropriate for the test machine. Local host checks use ephemeral loopback ports.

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

## Review and handoff

Run lint, strict type checks, a clean build and relevant tests. Run the complete matrix for integration, including recovery, offline operation and both private host checks. Include focused evidence with any proposed change, plus limitations and verification by someone independent of the implementation. Identify AI-generated contributions. Update documentation and the [defect register](BUGS.md) when behavior changes. The lead verifies and publishes under the [release checklist](RELEASE_CHECKLIST.md). Preserve the MIT license and [third-party notices](THIRD-PARTY.md).
