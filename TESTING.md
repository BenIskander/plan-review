# Testing Plan Review

Use fictional drawings only. Record the commit, OS, browser, test counts, failures and measurements with the development record. Keep screenshots and traces containing user documents out of the repository.

## Run the unit tests

With Node.js 24.15 or later, run `npm ci --ignore-scripts` followed by `npm run test:unit`. The command clears `.verify/unit/` and compiles the TypeScript source there before Jest runs the [16 unit tests](__tests__). They cover revision matching, markup movement, room permissions and takeoff arithmetic. Add cases as `__tests__/*.test.mjs`. Jest uses Node's experimental VM modules for native ES modules. The warning about this flag is expected. The Playwright suite keeps its own `npm test` command.

The [developer workflow](.github/workflows/ci-cd.yml) installs locked dependencies, audits them and runs `npm run validate:quick` on every push and pull request. Both quick and full validation run Biome, ESLint, Prettier, Jest, the Node regression suites and strict TypeScript checks. Python is needed for the Node tests that check interpreter selection. The [Pages workflow](.github/workflows/pages.yml) runs full validation before deployment.

To reproduce the dependency check, run `npm audit --include=dev --audit-level=low`. Full validation and the release helper each run a fresh audit. A reported vulnerability or a failed registry check blocks the operation. Local `validate:quick` skips the network audit.

## Repeat the checks

From a clean checkout with Node.js 24.15 or later and Python 3.13, run these commands in PowerShell. Leave port 4173 free for Playwright. Stop on the first failed command. The shared validator executes the same complete sequence in CI and before pushes.

```powershell
py -3.13 -m venv .venv
$env:PYTHON = "$PWD\.venv\Scripts\python.exe"
npm run validate -- --install-browsers
git config --local core.hooksPath .githooks
```

The full validator installs locked npm and Python dependencies, runs the Python reference and ZIP checks, lint, model-management and release-gate regressions, strict types, build, generated fixtures, both private-host scripts and the complete root/prefix browser suite. The option shown also installs Chromium and its Linux system dependencies after npm installation. Later runs can use `npm run validate` with the already installed browser. Set `PYTHON` to select another Python 3 console executable. The validator probes it before installation, prepends its resolved directory to each validation child's PATH and verifies that the independent readers' literal `python` command uses the same runtime. It leaves the calling shell unchanged. A missing or unusable interpreter fails immediately. Standard Python installations and virtual environments provide the required `python` command in that directory.

Set `NPM_CLI` to `npm-cli.js` when Node is available without npm on PATH. Set `PLAYWRIGHT_BROWSERS_PATH` when reusing a preinstalled Playwright cache that matches the lockfile. Otherwise `--install-browsers` installs the locked Chromium runtime in its default cache.

For a quick edit cycle use `npm run validate:quick`. It does not create a release receipt. The pre-push hook uses `node scripts/validate.mjs --ensure` to reuse only a successful full run covering the exact clean HEAD, source fingerprint and built assets. Commit first, then perform full validation for publication. Unset `APP_URL` for local candidate validation. Keep raw logs and receipts under ignored `.verify/`.

For a Standard ZIP, run `npm run validate -- --artifact <candidate.zip>`. It reopens the archive, verifies CRCs, rejects unexpected or stale files, compares every distributed byte with the current build and exercises the extracted application with both host scripts. A hash alone cannot establish which source produced an artifact. Windows editions keep the separate installation, native-model and upgrade checks in the release checklist. The [audit](docs/CI-CD-AUDIT.md) records the historical failure and recurrence controls.

For a complete Windows release, prepare the static build with `npm run build`, create Windows editions with `python -I windows/package.py --cache <verified-download-cache> --native-build <approved-native-build> --out <new-candidate-directory>`, then create Standard with `python -B scripts/package-standard.py --out <candidate-directory>`. Keep candidates and model/runtime caches outside tracked source. The packaging recipe checks every pinned runtime, model and notice. A mismatched local rebuild is rejected rather than substituted.

After fresh independent guest verification and a candidate commit, run full validation with three `--artifact` arguments plus `--windows-cache`, `--windows-native-build` and `--windows-evidence`. The evidence record uses the schema enforced by `scripts/windows-evidence.mjs`, including hashed local case records with actual Sandbox identity, build, network setting and times. Full validation reconstructs the tracked Windows recipe, compares every archive member and reopens all three applications. The independent record must match the exact final source commit, fingerprint, Windows ZIP hashes and package manifests. Pass the same three artifacts and `--windows-evidence` to `npm run release:check` before publication. A merge changes the commit identity, so the independent verifier must confirm source-tree and payload equivalence before rebinding its record to merged main. Published-download checks remain mandatory after creation.

The [browser suite](tests/review.spec.mjs) runs each case at the server root and at `/plan-review/`. The [fixtures](tests/fixtures.py) generate test documents locally. For a focused rerun, use `npm test -- --project=prefix --grep "Alignment"`. After deployment, repeat all cases against the public site in a clean browser context.

```powershell
$env:APP_URL = "https://beniskander.github.io/plan-review/"
try { npm test -- --reporter=list } finally { Remove-Item Env:APP_URL }
```

## Compatibility, repeatability and diagnostics

For independent browser engines install the Playwright builds matching the lockfile. Stop the local viewer before these checks. The engine configuration serves the build on port 4187 under the project prefix. When APP_URL is set it uses that address instead.

```powershell
npx playwright install firefox webkit
npm run test:engines -- --fully-parallel --workers=2
node scripts/measure-viewer.mjs
```

The [engine selection](playwright.engines.mjs) covers existing review, alignment, OCR, export, room, workspace and insights workflows alongside [field handoffs](tests/integration-field.spec.mjs), [accuracy](tests/integration-accuracy.spec.mjs) and [thumbnail lifetime](tests/integration-memory.spec.mjs). Check the list after renaming tests. Firefox and WebKit on Windows deliver whole pixels for simulated mouse picks. The 1440 × 884 window fits the 3024 × 2160 page into 1008 × 720 pixels. The concrete volume case uses exact integer intervals at this zoom. Keep the expected result at 144 cubic feet. In the field, turn on snap, zoom in and verify dimensions.

Run [the benchmark](scripts/measure-viewer.mjs) with the optional path to an extracted application directory, once per build. Compare the five samples after one warmup on the same machine, browser and files. The measured intervals cover event handling and synchronous layout. Keep thumbnail references to check their pixel dimensions after filtering. Do not convert these counts into browser process memory savings.

In [keyboard checks](tests/integration-access.spec.mjs), inspect both ends of each focused control. Inspect light and dark modes at narrow widths, including the result of a failed save. Audit visible controls with an accessibility scanner and inspect actual focus, names, drawing space and contrast manually. An automated scan cannot establish accessibility conformance.

## Phase 1 acceptance

Count **23 equally weighted criteria**. Award one point only when every operation in a row passes and an independent reviewer verifies the workflow. A failed or unverified row earns zero. Report the total divided by 23, separately from the [release gates](RELEASE_CHECKLIST.md). Repeating a test at another URL does not add points.

The final column identifies an automated scenario by a distinctive phrase in its name. Use the field checks below for visual judgments and print verification.

| ID | Required result | Scenario |
| --- | --- | --- |
| F01 | Open multiple PDFs together. A broken file leaves the existing set intact. | mixed title blocks and atomic failure |
| F02 | Drop two PDF files and confirm the expected tab names and order. | file drops |
| F03 | Open 240 large sheets alongside eight more pages. At maximum zoom stay below 4,010,000 tile pixels and 20 active thumbnails at the test viewport. Record elapsed import time. | 240 large sheets |
| F04 | Navigate all 12 original and five incoming pages, including the scan. | Alder Court |
| F05 | Display thumbnails, star a page, filter bookmarks and reopen that page. | file drops, 240 large sheets |
| F06 | Pan and zoom around the pointer without drift or stale tiles. Inspect motion visually. | A-101, Long pan |
| F07 | Drag a detail box on an imported sheet and verify that it enlarges. | Local imports offline |
| F08 | Fit the sheet and then fill the available width. | A-101 |
| F09 | Rotate a sheet and check its dimensions and orientation. | Narrow screens |
| F10 | Add, switch and close tabs without mixing page selections or notes. | file drops, close tab |
| F11 | Open different pages in split view and fit both. | linked split panes |
| F12 | Link wheel zoom and pan, then unlink and move one pane independently. | linked split panes |
| F13 | Read a split sheet ID and reject a detail callout as the sheet ID. | Label parsing |
| F14 | Recognize labeled titles and reject conflicting titles. | mixed title blocks |
| F15 | Export one register inventory across open documents with IDs, titles and revisions. | 240 large sheets |
| F16 | Hold both copies of C-101 and list an expected missing base sheet separately. | Alder Court, missing original register row |
| F17 | Find text from the fictional scan after OCR and retain the manual identity check. Recover after a failed model request. | scanned text, OCR failure |
| F18 | Search text across documents and jump to the correct matching page. | file drops |
| F19 | Extract, insert, replace, remove, reorder and undo. Reject invalid ranges. Check that an omitted linked sheet is absent from the output. | Page tools, Extraction privacy |
| F20 | Merge pages and split the result. Independently read both outputs and verify order, revisions, crops, rotation and unchanged input hashes. | Page tools |
| F21 | Explicitly save, resume from recent projects, recover edits and alignment, and forget the local copy. Check competing browser tabs. | recovery and removal, recover aligned pair |
| F22 | Two references recover translation, rotation and uniform scale. Verify the two wall locations on the cropped fixture and shared coverage after rotation. | Alignment math, cropped |
| F23 | A third off-axis point independently detects a 3 by 4 pt displacement as 5 pt. Accept a 5 pt tolerance, reject 4.999 pt, and block degenerate picks. | Alignment math, reject bad landmarks |

## Phase 2 acceptance

Score **17 equally weighted criteria** independently of the original 23. Award one point per row only after tests and a separate inspection pass. An unanswered check earns zero. Release gates remain separate.

| ID | Required result | Evidence |
| --- | --- | --- |
| C01 | Pick two references, undo edits, cancel and save without altering inputs. | Manual alignment tests |
| C02 | A third landmark checks the fit without changing either reference. | Independent 3-4-5 test |
| C03 | Propose three real pairs for compatible vector plans. Require Apply. Refuse image-only and print-frame-only evidence. | Automatic alignment, shared print frame |
| C04 | Recover translation, rotation and scale with nonzero crop. Confirm wall displacement under rotation. | Offset fixture and four orientations |
| C05 | Show error in points, tolerance and visible failure guidance. Keep identity warnings. | Bad landmarks, comparison review |
| C06 | Color removed and added ink separately. Keep shared content gray and exclude non-overlap. | Pixel counts, crop mask |
| C07 | Change incoming opacity without changing the counts. | Comparison controls |
| C08 | Toggle each layer independently and reject fully invisible output. | Controls and race |
| C09 | Link side-by-side views, then navigate independently. | Split view |
| C10 | Drag the comparison divider and verify the clipping position. | Swipe |
| C11 | Detect change locations on known images and the addendum. | Analysis and Alder Court |
| C12 | Draw clouds, hide them, locate a selected region and fit again. | Controls and overlay inspection |
| C13 | Report added, removed and mixed regions with exact extents and pixel totals. | Synthetic mask and CSV |
| C14 | Run a batch. Explain skips including holds, duplicate IDs, corrected labels and geometry. Allow cancellation. | Batch, race and issuer queries |
| C15 | Reconcile report rows to inputs and preserve originals. | Alder Court and second set CSV |
| C16 | Reopen comparison PDFs, check page labels, settings, decoded image and bounded memory during assembly. | pypdf hash and six-overlay test |
| C17 | Filter faint or small changes, cap dense scan results and flag truncation. | Analysis and controls |

Run [comparison scenarios](tests/comparison.spec.mjs), [frame rejection](tests/landmarks.spec.mjs), [PDF memory checks](tests/report-memory.spec.mjs) and [viewer integration](tests/review.spec.mjs) together. The memory metric counts RGB arrays held by the pinned image embedder. Reassess the instrumentation after library upgrades.

## Phase 3 acceptance

Score one point for each independently verified row out of **28**. Each row needs all listed actions and its integration evidence. Keep the [release gates](RELEASE_CHECKLIST.md) and the earlier 40 criteria separate. Run [editor workflows](tests/markup-tools.spec.mjs), [session tests](tests/markup-session.spec.mjs) and [PDF verification](tests/markup-pdf.spec.mjs) alongside earlier tests.

| ID | Acceptance | Evidence |
| --- | --- | --- |
| M01 | Place and edit a text box without losing a focused edit. | All tools, reload before blur |
| M02 | Point a callout at a feature and retain its label and leader. | All tools, PDF round trip |
| M03 | Draw a revision cloud over a change. | All tools, cloud path |
| M04 | Combine cloud and callout without obscuring the change by default. | Cloud and note, A-101 |
| M05 | Place directional arrows and preserve leader endpoints. | Arrow, callout and PDF |
| M06 | Draw straight and multi-segment lines and finish a path. | All tools |
| M07 | Place rectangles, ellipses including equal axes, and closed polygons. | All tools, selection |
| M08 | Retain a multi-point freehand path. | Pen and PDF |
| M09 | Highlight and retain opacity. | Highlight and PDF |
| M10 | Place a stamp and read it back. | Editable stamp cycle |
| M11 | Save a custom stamp and reuse it. | Library |
| M12 | Insert an image and check its orientation with distinct colors. | Four rotations and two user unit values |
| M13 | Place a sticky note by touch and move it. | Narrow-screen test |
| M14 | Give a 3 by 4 paper-point diagonal a 5 pt paper label. Never infer site scale. | PDF and independent diagonal |
| M15 | Change color, font, line weight and opacity. | Styled text and PDF |
| M16 | Snap to known PDF line and markup positions. | Endpoint checks |
| M17 | Constrain drawing to an axis. | Ortho and keyboard |
| M18 | Copy, paste, duplicate, rotate, resize, group and ungroup. Guard oversized rotations. | Selection and geometry |
| M19 | Select multiple marks by marquee or Shift and move them together. | Selection |
| M20 | Lock, reject changes, unlock and retry. | Selection, locked PDF stamps |
| M21 | Undo and redo drawing and property edits. | Editor and session |
| M22 | Exercise keyboard shortcuts, movement under rotation and touch. | Session and touch |
| M23 | Save, reopen and place a custom tool on another sheet. | Project and library |
| M24 | Place a reusable construction symbol and verify components. | Detail reference |
| M25 | Create, hide, show, lock and move between layers. Preserve group integrity. | Layer tests |
| M26 | Reopen editable PDFs and revise or remove stamps. Preserve native edits, exclude hidden and deleted records. | Independent PDF parser, external edit and extraction tests |
| M27 | Flatten the active file to a new PDF and verify rendered pixels without editable copies of Plan Review marks. | PDF and image checks |
| M28 | Verify stable coordinates when zooming, rotating, resizing, exporting, saving and reopening. Protect older projects. | Session, rotated crop, four orientations and same-origin migration |

## Phase 4 acceptance

These 24 checks cover the active phase. Compare computed values with independent dimensions. Test checks in the [math suite](tests/takeoff-math.spec.mjs), [estimating workflow](tests/takeoff-field.spec.mjs) and [project workflow](tests/takeoff-session.spec.mjs) are distinct from [release gates](RELEASE_CHECKLIST.md).

| ID | Acceptance condition | Evidence |
| --- | --- | --- |
| T01 | Set a known real dimension from two distinct points. Check a different dimension. | A-101 grid 90 ft and bay 30 ft |
| T02 | Use a stated architectural scale with correct paper units. | ¼″ per foot slab |
| T03 | Apply a civil engineering scale. | 1″ per 10 ft and path |
| T04 | Use imperial and metric input, result and conversion units. | Inches, feet, millimetres and metres |
| T05 | Maintain independent scales on one page using user-defined viewports. | Two details and sheet picker |
| T06 | Block unknown linear scale, invalid baselines and conflicting boundaries. | Endpoint, crossing, tangency, enclosure and no-scale cases |
| T07 | Measure a single length. | Grid spacing |
| T08 | Sum open polyline runs. | Engineering scale path |
| T09 | Calculate polygon area. | 30 × 21 ft room |
| T10 | Sum closed perimeter. | Known footprint |
| T11 | Calculate volume from depth or thickness. | Slab with 6 in thickness |
| T12 | Measure an angle at a selected vertex. | Three-point angle |
| T13 | Measure a radius and diameter. Reject clipped circles. | Full disks, edge contact and bounds |
| T14 | Count individual placements. Protect against accidental duplicates. | A-101 and E-201 |
| T15 | Subtract cutouts. Reject unsafe intersections and overlaps. | 20 × 15 slab less 4 × 3 opening |
| T16 | Calculate slope, pitch and sloped length. | 5:12 roof, 13 ft |
| T17 | Convert measurements to material quantities. | Boxes and cubic yards with waste |
| T18 | Display labels and a keyed legend. | Toggled annotations and selection |
| T19 | Evaluate user formulas. Reject invalid expressions and preserve decimal thresholds. | Spacing after deductions and invalid input |
| T20 | Compute extended cost from a unit price. | Fractional cents and line rounding |
| T21 | Summarize quantities by label and unit, per page and PDF. | Mixed units, fixture counts and 5,000 line items |
| T22 | Export safe CSV with source and pricing evidence. | Independent CSV parser |
| T23 | Export an Excel-compatible workbook with typed cells, summaries and details. | Independent XML parser |
| T24 | Preview recalculations, support undo and redo, preserve older projects and reopen estimates. | Recalibration, local recovery, cross-version check |

## Phase 5 acceptance

The following 22 checks use independent [field scenarios](tests/issues-workflows.spec.mjs), [report readers](tests/issues-reports.spec.mjs) and [project regressions](tests/issues-session.spec.mjs). Use synthetic markups only. Verify totals separately from the UI.

| ID | Acceptance condition | Evidence |
| --- | --- | --- |
| I01 | Show the markup table below the drawing and keep selection across result pages. | 52 marks, 50 per results page |
| I02 | Maintain non-reused numbers within each source PDF after export, undo and deletion. | First-export and project regressions |
| I03 | Track source sheet number, title and explicit overrides. | Source isolation, original A-101 and corrected incoming A-129 |
| I04 | Edit subject, description, author and retain creation and modification times. | Issue properties and exported details |
| I05 | Retain contractor, bid category, specification section and location. | Trade filters and assignment checks |
| I06 | Retain RFI and submittal references, priority and due date. | Reopened project, hidden field search and malformed date |
| I07 | Calculate quantity times unit rate in USD with line rounding. | Typed totals and reference pricing |
| I08 | Add custom fields, configure displayed columns and preserve the configuration. | Bid package, reset, duplicate field refusal |
| I09 | Sort numeric values and reverse. | Three independent costs |
| I10 | Filter and group rows across source pages. | Hidden layers, status, trade and page scope |
| I11 | Search fields regardless of column visibility. | Hidden RFI search |
| I12 | Add custom statuses with a color and an open or closed state. | Verified status, closed results |
| I13 | Create a punch list and track open and closed work. | Multi-sheet punch and status filter |
| I14 | Add comments and threaded replies with author and time. | Reopened discussion, Escape and unload guards |
| I15 | Navigate to the source markup, including other sheets and dense result sets. | Locate, rotation, expanded state and short screens |
| I16 | Reopen a filtered, multipage PDF issue report independently. | pypdf page, text, image and continuation checks |
| I17 | Read protected Unicode CSV including discussion and pricing. | Independent CSV parser and long discussion |
| I18 | Read typed Excel XML totals, detail and context. | XML parser, cost grouping and explicit oversize refusal |
| I19 | Configure a custom legend, filter with it and reconcile totals. | Trade legend and exported grouping |
| I20 | Define buildings, areas and rooms with markups. | Rectangles and concave polygon |
| I21 | Recompute automatic space assignments after motion, rotation and layer visibility edits. | Shared wall, notch, arrow and hidden boundary |
| I22 | Preserve earlier formats, draft text, accessibility and private issue data. | Upgrade, stale writer, canceled report, malformed records, keyboard, touch and drawing PDF checks |

## Phase 6 acceptance

Score each of these 17 requirements once. Apply the [project gates](RELEASE_CHECKLIST.md) separately. Run the [field](tests/control-field.spec.mjs), [revision geometry](tests/control-plan.spec.mjs), [PDF](tests/control-pdf.spec.mjs) and [session](tests/control-session.spec.mjs) suites alongside all earlier tests. Use both deployment paths.

| ID | Behavior required | Verification |
| --- | --- | --- |
| D01 | Batch link sheet references within an issued set. | Reopen PDF with pypdf. Inspect destination references and hit rectangles, jump from the G-001 index and restore the preview. |
| D02 | Resolve detail and section links. | Unique named and short references, duplicate headings, missing sheets, crop offsets, page rotations and UserUnit. |
| D03 | Slip multiple revisions into their original slots and append new sheets. | Reverse order replacements, omitted page with a source link, index order, original file hashes and exact page-object count. |
| D04 | Suggest only safe revised matches. | Stale IDs, duplicates, mismatched register, manual corrections, holds, same target twice and 240-sheet action selector. |
| D05 | Stamp only replaced originals as superseded. | Independent archive content, stream and geometry checks. |
| D06 | Transfer visible markups. | Known registration with scale, rotation, paper and layer conflicts, explicit equal-paper positions, edge rejection, editable reopening and independent appearance comparison. |
| D07 | Maintain revision history. | Number, date, scope, old and new revision, replacement position, skipped incoming and spreadsheet-safe CSV. |
| D08 | Manage separate versions. | Exact file bytes after reload, corrected-label chaining, saved project upgrades, filename collisions, close races and isolation between tabs. |
| D09 | Record addenda. | Issue an Alder Court replacement and addition. Inspect archived output and version log. |
| D10 | Record construction change directives. | Separate CCD for the same tab with scope, date, issue number and retained PDFs. |
| D11 | Apply batch PDF page labels. | Reopen PageLabels with independent parser, verify optional removal and override behavior. |
| D12 | Stamp current sheets. | Reopen selected pages with rotated crops and alternate user units. Disable stamping and repeat. |
| D13 | Batch OCR. | Cancel and retry two real example scans in different files. Apply one result. Confirm delayed and blank attempts preserve the approved result. |
| D14 | Batch export without altering sources. | Current and superseded PDFs plus indexes after preview, skipped sheets excluded, optional CAD layers blocked. |
| D15 | Batch flatten visible Plan Review markups. | Compare decoded original stamp appearances with flattened image hashes across current and archive. Recheck original drawings. |
| D16 | Compare incoming sheets in a batch. | Open Compare with all pages selected. Verify skipped duplicate entries and actual comparison output in the existing comparison suite. |
| D17 | Generate an automatic drawing index. | Check the selectable preview and CSV against actual sheet order, revisions, mark transfers and link totals. |

## Phase 7 acceptance

Count each row once. Use the original [drawing generator](tests/symbol_drawings.py), [accuracy suite](tests/symbol-accuracy.spec.mjs), [field checks](tests/symbol-field.spec.mjs), [session checks](tests/symbol-session.spec.mjs) [index checks](tests/symbol-index.spec.mjs) and [register checks](tests/symbol-register.spec.mjs). Use all four upright pages from the two exercise PDFs, including the rotated last sheet.

| ID | Workflow | Pass condition |
| --- | --- | --- |
| V01 | Sample a region | Drag or use keys, preview the sample, reject blank or malformed input and cancel cleanly. Confirm an exact hatch region. |
| V02 | Set similarity | Change threshold independently. At 70% review the similar valve. Check 100% on identical copies. |
| V03 | Rotate | Separate unchanged, quarter-turn and 45° matches. Check tile boundaries and paper edges. |
| V04 | Scale | Distinguish fixed from variable sizes, through 75–125%. Repeat with an off-center sample. |
| V05 | Choose scope | Limit to a page, PDF or all open PDFs. Identify the original and incoming when names repeat. |
| V06 | Inspect highlights | Highlight the right page and region after zoom, filtering and cross-sheet navigation. Prevent decisions on unloaded or unseen targets. |
| V07 | Count suggestions | Return 12 of each tested type at the controlled settings, with no double count across tiles or poses. |
| V08 | Convert counts | Only accepted matches produce circles, takeoff items or both. Verify lock refusal, nearby repeats, independent undo and redo, stable issued IDs after counting on earlier pages, project recovery and editable PDF appearance. |
| V09 | Reject lookalikes | Reject the wrong valve. Confirm three remain in Mark up, Issues and Measure. Check confirmation, canceled scans and worker failure. |
| V10 | Export | Verify the CSV includes all decisions, group, scope, geometry and source roles. Check spreadsheet protection. |
| V11 | Check drawing accuracy | At 87%, quarter turns and 75–125% scales, locate all 60 doors, fixtures, receptacles, valves and equipment symbols and exclude all 20 alternatives. Compare centers against known coordinates. |

For the count benchmark, use a single synthetic page with 5,000 accepted 12 × 12 point hits, centers 30 pt apart. Time preparation and application to both destinations with the name Duplex receptacle, repeat with fresh accepted inputs on the populated page and check 10,000 skips. Compare three runs on the same browser. For a longer search, alternate the two Set A pages 50 times. Use a 52 × 48 pt sample at (114, 428), 87%, as drawn, same size. Expect progress for 100 pages and 150 suggestions. Keep these measurements separate from initial rendering.

## Phase 8 acceptance

| ID | Workflow | Pass condition |
| --- | --- | --- |
| W01 | Drawing space | Collapse the sheet list and properties independently. Keep the page visible in focused and compact layouts. |
| W02 | Resize | Change both panel widths by pointer or keyboard, constrain widths and retain a zoomed detail. |
| W03 | Tool customization | Pin and reorder working commands, unpin, use the overflow on smaller screens and reset the layout. |
| W04 | Tabs | Switch between PDFs and revisions with their correct current page and commands. |
| W05 | Properties | Reflect the visible sheet and comparison context, alignment, calibration, markups and counts. Confirm the editor opens the intended source. |
| W06 | Context menus | Exercise right-click, keyboard and touch on the sheet list, paper and tabs. Confirm focus, disabled actions and dismissal. |
| W07 | Shortcuts | Check documented keys, typing, shortcut suppression, editor boundaries and user control over single-key shortcuts. |
| W08 | Themes | Check light, dark and OS changes. Inspect dialogs and verify unchanged drawing pixels and color legends. |
| W09 | Touch | Use tablet and phone layouts. Keep controls in reach and panning and pinch gestures available. Exercise 320 px, tablet and desktop breakpoints with a saved project, four pinned tools and wider fallback fonts. Hit-test each visible header command. |
| W10 | High resolution | Verify raster bounds, readable tool icons and drawing coordinates at multiple pixel densities. |
| W11 | Preferences | Persist valid appearance and layout preferences locally. Handle blocked storage and invalid settings. Never store drawings or file identifiers in settings. |
| W12 | Accessibility | Check contrast, visible focus, accessible control names, reading order, keyboard escape paths and assistive status messages. |
| W13 | Consistency | Inspect typography, labels, icons and tooltips at desktop and narrow widths. |
| W14 | Workspace recovery | Reload the layout, reopen an opted-in local project with autosaved edits and verify failure and competing edit protections. |
| W15 | Large sets | Compare a measured baseline with the same long drawing set after changes. Exercise revisits, zoom and pan, limited thumbnails, invalidation and release. |

For W15 compare the prior extracted release against the integrated build in the same Chromium at 1440 × 900 and pixel ratio 1. Alternate five fresh contexts per build. Open large.pdf and incoming.pdf. Time the Load click to first ready frame. Alternate Next and Previous 21 times with DOM clicks, count distinct fit canvases and discard two warm-up switches for timing. At 2400% zoom compare nine 24 px drags and nine drags spanning 44% of the viewport width, from end of motion to ready. Report medians, peak visible canvas pixels and post-collection main JavaScript heap separately. Heap excludes workers, GPU and canvas backing storage.

Verify [canvas identity and boundaries](tests/viewer-cache.spec.mjs), [preferences and recovery](tests/workspace-layout.spec.mjs), [field workflows](tests/workspace-field.spec.mjs) and [theme behavior](tests/workspace-theme.spec.mjs). Recheck the preexisting viewer, PDF, markup, estimate, issue, control and visual search suites.

## Phase 9 acceptance

| ID | Area | Required demonstration |
| --- | --- | --- |
| J01 | Saved projects | Save and reopen a multi-document project with existing project data intact. Load earlier formats. |
| J02 | Organization | Group saved projects by job, filter and retrieve a project, change its grouping without losing previous work. |
| J03 | Local sessions | Explicitly create a named room and rejoin with a private code in a second window at the same origin. Close the room. |
| J04 | Document identity | Match identical files irrespective of filename and reject a different PDF before showing the review. Show the right sheet and revision when starting from a paired original. |
| J05 | Live markups | Create clouds, arrows and boxes on multiple pages. Observe synchronized updates on another participant's drawing without a manual refresh. Verify geometry at zoom. |
| J06 | Permissions | Exercise owner, editor, commenter and read-only permissions including direct write rejection, expired invitations and room closure. |
| J07 | Threads | Keep separate discussions attached to the right markup. Post concurrent replies, resolve and reopen. |
| J08 | Activity | Inspect chronological changes with display name, role, time and document location. Distinguish self-reported names from authentication. |
| J09 | Revision history | Inspect previous states of a shared markup and restore one as a new revision while preserving replies and intermediate history. |
| J10 | Conflicts | Detect two edits of the same version, preserve the local draft, inspect the current revision and explicitly choose how to reconcile. Accept unrelated changes. |
| J11 | Offline and failure | Use the downloaded application without internet, including local rooms. Check interrupted connections, retry and canceled operations. Never report lost updates as saved. |
| J12 | Self-hosted option | Launch the optional private service and exercise independent browser profiles. Test same-origin restrictions, role checks and controlled shutdown. Keep static hosting operational. |
| J13 | Privacy | Verify no room traffic before opt-in. Inspect shared payload boundaries, URL and storage handling. Do not expose a user's private annotations, invitations or document. |
| J14 | Local handoff | Explicitly copy a review item to personal markups, save and reopen it and inspect exported PDF geometry. Preserve other markups and issue records. |
| J15 | Usability and scale | Verify keyboard, touch, narrow and desktop layouts, theme support, large sheets, bounded work and cleanup. Review a realistic coordination scenario. |

[Reducer cases](tests/team-model.spec.mjs) exercise untrusted inputs, roles and limits. Run [geometry](tests/team-board.spec.mjs), [multi-user](tests/team-session.spec.mjs), [project and issue handoffs](tests/team-field.spec.mjs) and [offline review](tests/team-offline.spec.mjs) at both paths. Use two browser profiles with the separate Node host. Both verification scripts accept an extracted application directory as their optional first argument. Inspect room requests using fictional data. Keep role codes out of URLs, logs and screenshots.

## Phase 10 acceptance

| ID | Capability | Required demonstration |
| --- | --- | --- |
| I01 | Natural-language search | Ask English questions across drawings and specifications. Rank relevant excerpts, preserve exact identifiers and reject an unrelated query. |
| I02 | References | Link a drawing to a specification and to a sheet or detail. Show both source and target. Flag missing and ambiguous references. |
| I03 | Draft RFI | Draft a specific question from a selected finding. Include source locations in the output. Edit the question and export without sending. |
| I04 | Scope | Flag an exclusion, by-others note or unassigned interface for human review. Cite its qualifying language. |
| I05 | Constructability | Surface explicit installation, access or clearance risks with a practical check and source. Do not certify compliance. |
| I06 | Coordination | Identify a documented trade interface and direct a reviewer to the supporting sheet or clause. |
| I07 | Discrepancies | Compare the same explicitly identified item or requirement across pages. Cite conflicting values together and avoid treating identical values as a discrepancy. |
| I08 | Costs and schedule | Separate cost cues from dates, delays and sequencing. Preserve mentioned values and prompt review of possible effects without fabricating rates or deadlines. |
| I09 | Submittals | Extract product data, samples and shop drawing requirements into an exportable register. |
| I10 | Procurement | Identify procurement obligations and lead times, preserve units, distinguish explicit long-lead items from normal order notes. |
| I11 | Responsibility | Identify stated trade obligations and separate owner-furnished from owner-installed work. Preserve split responsibilities. |
| I12 | Drawing notes | Extract numbered or keyed notes with sheet references. Review a scan with earlier OCR and flag the origin. |
| I13 | Evidence | Check every result and export against the corresponding source document, page, sheet, revision and literal line. Keep section or detail references when present. Distinguish suggestions from user decisions. |
| I14 | Local intelligence | Analyze without connectivity or credentials. Verify an optional device-only relevance model with reviewer examples. Leave evidence unchanged. |
| I15 | Recovery and export | Save and restore reviews, reject mismatched input, verify safe spreadsheet export and distinguish source evidence from draft questions. |
| I16 | Resilience | Check unsupported input, no text, interrupted work, history-free close, keyboard, touch, dark mode and large documents. Measure review latency and retrieval against known answers. |

Check the [drawing and specification oracle](tests/coordination-fixture.spec.mjs), [retrieval](tests/insight-search.spec.mjs), [extraction](tests/insight-rules.spec.mjs), [comparison and prioritization](tests/insight-core.spec.mjs) and [field workflows](tests/insight-field.spec.mjs). Use the fictional 24 vs 30 inch AP-17 conflict and the agreeing AP-18 control. Confirm ten references including two missing details and separately exercise duplicate issues. The twenty retrieval cases are a development regression set. They cannot predict recall on a different project.

For latency measurements in Chromium at 1440 × 900 load large.pdf, coordination.pdf and requirements.pdf together. Measure from N to the first source canvas. Search “Which submittals are required under Section 08 71 00?” and measure through the first result preview. Repeat five times, check the returned section and report medians. Confirm the worker count returns to baseline on close.

## Field checks

- **Superintendent, morning addendum.** Open Alder Court A-101. Confirm incoming page 2 against original page 5. Align at grid intersections A/1 and A/5 and verify D/1. Inspect the red and blue partition and door between Commons 102 and Storage 103 with Swipe and Changes. Compare another unchanged corner. Confirm that paper-point tolerance conveys no building scale or approval.
- **Project engineer, revision packet.** In Pages select only incoming rows 2 and 3 and choose Extract selected. Open the download in another reader. Verify A-101 then E-201, correct revision blocks and full drawing borders. In print preview choose matching 42 × 30 inch paper and actual size. Hold both C-101 copies and the unidentified scan out of the packet. Check that review decisions remain separate in the CSV.
- **Estimator, handoff.** Bookmark a scan, run OCR and verify its results against the drawing. Save a fictional project, reopen in the same browser and confirm the active page, text, notes and alignment. In two tabs, update or forget the project in one and navigate in the other. A stale tab must preserve its local edits without overwriting or recreating the stored copy.
- **Field device.** Check a narrow portrait viewport, landscape and desktop. Use touch, mouse and keyboard to navigate, refine a landmark, cancel and reopen. Inspect contrast, focus, drawing space and access to Apply and Cancel. Watch for blank tiles, drifting landmarks or clipped controls during rapid zoom and pan.

## Phase 11 acceptance

Each row is required once. Exercise the original feature suites with the integration checks. Record measurements and browser coverage in [progress](PROGRESS.md).

| ID | Coverage | Acceptance |
| --- | --- | --- |
| T01 | Regression | Run the original Phase 1 through 10 suites at root and prefix, Python reference and host checks from a clean install. |
| T02 | Construction handoff | Carry a synthetic multi-discipline revision through comparison, review and handoff. Verify inputs, stored work and exported results. |
| T03 | Integrated tools | Check symbol, markup, takeoff, issue, document control, shared review, project and insight boundaries. Confirm separate exports and private data remain separate. |
| T04 | Faults | Exercise invalid data and interrupted work. Track new defects and independently retest fixes. No unresolved critical or high defects. |
| T05 | Performance | Compare the same repeatable large-set workflow before and after an optimization. Report sample count and scope. |
| T06 | Memory | Measure retained drawing resources through repeated use and cleanup. Enforce a regression bound independent of wall time. |
| T07 | Accuracy | Check known dimensions, calibration, transforms, units, mismatched scales and reported values with independent expected results. |
| T08 | Browsers | Run full scenarios in Chromium, Chrome and Edge. Test independent browser engines on representative workflows, record limits and resolve compatibility defects. |
| T09 | Accessibility | Inspect keyboard order, control names, focus recovery, zoom, narrow layout, touch and contrast. Check rendered pages and dialogs. |
| T10 | Privacy and security | Review local storage, network boundaries, document handling, dependency audit, malformed inputs, exported data and optional host authorization. |
| T11 | User guide | Rehearse setup, review, recovery, handoffs and troubleshooting with a fictional set. Include offline access to guidance. |
| T12 | Developer guide | Verify build, test and diagnostics instructions and describe architecture, compatibility and contribution procedures. |

## Phase 12 acceptance

Count eight criteria. The prior 200 criteria remain required and their release evidence stays in [progress](PROGRESS.md). Production acceptance and the 12 release gates are separate.

| ID | Coverage | Acceptance |
| --- | --- | --- |
| P01 | Phase audit | Independently review every previous phase, evidence and limitations. Resolve any missing core workflow or open critical or high defect before v1.0.0. |
| P02 | Installation and upgrade | Install into a dedicated directory without system permission changes. Reinstall safely, preserve earlier versions and arbitrary existing files, launch the result and retain browser projects at the same address. |
| P03 | Offline guidance | Confirm the version and maintainer in the viewer, open an accessible offline field guide and follow its workflow without network access. |
| P04 | Field acceptance | Run the original construction handoffs from the installed package. Confirm originals, measurements, revision copies, reports and saved work. Keep private decisions separate. |
| P05 | Reliability | Repeat full tests at both paths, clean builds, Python, type checks, lint, browser compatibility and host checks. Independently review production changes. |
| P06 | Documentation | Verify installation, recovery, upgrade, troubleshooting, developer guidance, attribution, license and documented product limits. Include user documentation in the package. |
| P07 | Publication | Verify the release, deployment, current version, installer download, checksums and anonymous installation. Keep earlier downloads available. |
| P08 | Continuity | Record evidence, limits, versions and the next priority. Prepare a private release recap. Check user feedback after publication and resolve new defects in subsequent releases. |

## Local addendum summary release acceptance

1. Account for every Alder Court incoming page and check each source, crop, action and exported citation.
2. Compare the fictional Mill Creek sets using the original PDF text and page order as the reference. Verify clear width, directive and negation, unchanged rotated sheet, duplicate labels, scan and partial coverage. Count omissions, false claims and invalid citations in Standard and Qwen output.
3. Exercise invalid inference output, cancellation, source changes, model absence and busy status. Standard evidence remains available.
4. Check the installer on clean Windows x64 without development tools. Test opt-in, Skip, local file, Settings, interruptions, space, reinstall, downgrade, rollback and shared model removal.
5. Verify all binaries, model, licenses and manifests. Test CPU inference from the recommended installation with networking blocked and from both offline modes on a clean disconnected Windows machine. Measure package bytes, installed storage, cold start, timing and memory.
6. Apply all existing release gates to the actual candidate. Verify public downloads anonymously before changing the repository description or topics.

For v1.1.1, verify both Windows ZIPs on fresh connected and disconnected guests, including an upgrade from v1.1.0. Follow the [Windows validation requirements](AGENTS.md#required-ci-and-publication-validation) and [evidence checks](scripts/windows-evidence.mjs). The [older Sandbox driver and probe](tests/clean-windows/README.md) target v1.1.0. Keep private screenshots, logs and downloaded assets outside version control.
