# Testing Plan Review

Use fictional drawings only. Record the commit, OS, browser, test counts, failures and measurements with the development record. Keep screenshots and traces containing user documents out of the repository.

## Repeat the checks

From a clean checkout with Node.js 24.15 or later and Python 3.13, run these commands in PowerShell. Leave port 4173 free for Playwright. Stop on the first failed command.

```powershell
py -3.13 -m venv .venv
$env:PATH = "$PWD\.venv\Scripts;$env:PATH"
python -m pip install -r samples\requirements.txt
npm ci --ignore-scripts
npm run lint
npm run typecheck
npm run build
Push-Location samples
python -B -m unittest -v test_check_set
Pop-Location
npm run fixtures
npx playwright install chromium --only-shell
npm test -- --reporter=list
```

The [browser suite](tests/review.spec.mjs) runs each case at the server root and at `/plan-review/`. The [fixtures](tests/fixtures.py) generate test documents locally. For a focused rerun, use `npm test -- --project=prefix --grep "Alignment"`. After deployment, repeat all cases against the public site in a clean browser context.

```powershell
$env:APP_URL = "https://beniskander.github.io/plan-review/"
try { npm test -- --reporter=list } finally { Remove-Item Env:APP_URL }
```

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

## Field checks

- **Superintendent, morning addendum.** Open Alder Court A-101. Confirm incoming page 2 against original page 5. Align at grid intersections A/1 and A/5 and verify D/1. Inspect the red and blue partition and door between Commons 102 and Storage 103 with Swipe and Changes. Compare another unchanged corner. Confirm that paper-point tolerance conveys no building scale or approval.
- **Project engineer, revision packet.** In Pages select only incoming rows 2 and 3 and choose Extract selected. Open the download in another reader. Verify A-101 then E-201, correct revision blocks and full drawing borders. In print preview choose matching 42 × 30 inch paper and actual size. Hold both C-101 copies and the unidentified scan out of the packet. Check that review decisions remain separate in the CSV.
- **Estimator, handoff.** Bookmark a scan, run OCR and verify its results against the drawing. Save a fictional project, reopen in the same browser and confirm the active page, text, notes and alignment. In two tabs, update or forget the project in one and navigate in the other. A stale tab must preserve its local edits without overwriting or recreating the stored copy.
- **Field device.** Check a narrow portrait viewport, landscape and desktop. Use touch, mouse and keyboard to navigate, refine a landmark, cancel and reopen. Inspect contrast, focus, drawing space and access to Apply and Cancel. Watch for blank tiles, drifting landmarks or clipped controls during rapid zoom and pan.
