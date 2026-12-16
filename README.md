# Plan Review

**Compare construction drawings before distributing an addendum.** Open the original set and the incoming PDF, find a revised sheet, then follow a moved wall or door across both versions. Keep a record of every incoming page, including duplicates and scans that still need a person to identify them.

[Open the live viewer](https://beniskander.github.io/plan-review/) · [Download the offline build](https://github.com/BenIskander/plan-review/releases/tag/v0.4.0) · [Windows instructions](OFFLINE.md)

![A-101 Changes view showing the previous partition in red and the revised partition in blue between Commons 102 and Storage 103](docs/a101-comparison.png)

## Try the Alder Court example

The viewer starts on **A-101**, incoming page 2 of 5, paired with original page 5 of 12. Alder Court is a fictional learning center.

1. Choose **Zoom to revision**. Look between Commons 102 and Storage 103.
2. Switch between **Original** and **Incoming**. Select **Swipe** and drag the divider across the partition.
3. In **Changes**, red marks removed ink, blue marks added ink and gray shows shared linework. Check the issued dimensions and notes before interpreting the overlay.
4. Review both copies of C-101. They remain on hold. E-201 appears new. The last page is an image, so the detected ID stays blank even though a person can read P-101.
5. Select **Export CSV**. Without edits, the result matches the [reference review](samples/example-review.csv). Every incoming page gets a row.

## Review a drawing package

Select **Open PDFs** or drop PDFs on the viewer. The first incoming PDF can be paired with an original. Other incoming files open in separate tabs. Use **+** to add documents, or **×** to close the active tab. If available, supply a [base register](samples/register.csv) with unique headers and one record per original sheet.

```csv
sheet_id,title,revision
A-101,Learning wing plan,0
```

The index searches sheet numbers, titles and page numbers. The viewer checks complete labeled lines such as `SHEET ID A-101` and `REVISION 1`. A detail reference alone cannot identify a sheet. An incomplete register or an inconsistent base triggers a warning. Click the warning for details. Matches without a register rely on page labels alone.

Select **Review page** to choose an original page manually, record corrected labels or add a decision and note. Use **Zoom to area** to drag around a detail in your own set. No page is approved, replaced or deleted. **Example** returns to the fictional drawings.

The first seven CSV columns preserve the detected findings. Manual edits add separate columns for the corrected ID, revision, selected original page, decision and note. An unverified base adds a warning column. Spreadsheet-like formulas in user-entered fields receive a protective apostrophe. Export before switching projects or closing the tab.

## Align two revisions

1. Choose **Align** on a paired incoming page. For scans, first choose its original in **Review page**.
2. In each pane, pick the same fixed corner or grid crossing. Repeat on a distant second landmark. Zoom independently to refine each pick. Press Enter to pick the center and use the arrow keys for 0.1 pt adjustments, or Shift with an arrow for 1 pt.
3. Check a third, off-axis intersection. Only the first two matches determine translation, rotation and uniform scale. Point 3 measures the remaining mismatch on the original paper. A red × marks the projected location when the mismatch is visible at the current zoom.
4. **Apply alignment** requires a passing check. The default tolerance is 2 PDF points, adjustable from 0.1 to 12. There are 72 points per paper inch. Set a tolerance appropriate to the documents. Avoid moving walls and title blocks as references.
5. Inspect **Changes** at several locations. Hatching marks areas outside common coverage. Changing the original page clears its alignment. The CSV adds the paired original, scale factor, clockwise angle, error, tolerance and all three point pairs as original x y / incoming x y, measured from each upright crop’s top left.

![Two matched grid crossings and a third check on the Alder Court plan](docs/alignment.png)

**Auto align** proposes three pairs using matching lines in vector PDFs. Inspect each point on both sheets and adjust or undo the picks before applying. The third pair measures the fit and does not determine it. Repeated grids, title blocks or moved equipment can produce a plausible but incorrect fit. Confirm against separate fixed features. Use manual picks for scans, ambiguous results and rotations of 45° or more.

## Compare and report a revision

![Comparison of Alder Court A-101 with automatic clouds around the changed partition, dimensions and title block](docs/comparison.png)

1. Open **Compare**. Select an incoming page and check the original page and alignment notice. Identical page sizes alone do not confirm alignment. For a shifted origin or different page boxes choose **Align**, check the fit, apply and reopen Compare.
2. Toggle **Original** and **Incoming** or reduce incoming opacity to isolate a change. These controls affect the preview and exported image. Counts always compare both sources. Red marks removals and blue marks additions. Clouds highlight suggested regions. **Modified** means added and removed ink occurred near each other. It cannot identify design intent.
3. Select a result for an actual-pixel view, then choose **Fit**. Increase **Contrast threshold** to reject faint differences or **Minimum change** to suppress speckles. Reset settings to check for lost details. The full-sheet image is limited to about 2.4 million pixels and 2,600 pixels along the longest edge. Inspect fine work at higher zoom in the main viewer. The largest 200 regions are listed and clouded. Pixel totals include changes beyond that limit.
4. Choose **CSV report** for settings, page summaries and top-left pixel bounds or **Comparison PDF** for an index and raster overlays. Click the download link before changing settings or closing the window. The PDF uses simplified label text and can shorten long values. Keep the CSV and source PDFs. Never scale the report.
5. **All incoming pages** compares the active tab sequentially. The index includes skipped pages. Check every skip. Holds, issuer queries, duplicate or inconsistent identities, unverified bases, stale revisions and unaligned geometry need attention. A corrected label requires a matching manual pair, a higher numeric revision and a **Reviewed** decision for batch use. One-off visual checks can still inspect a disputed pair. **Stop** cancels generation. If accumulated PNGs exceed 96 MiB, export individual pages or use CSV.

## Mark up a drawing

Press **M** or choose **Mark up** below the sheet list. The page picker stays within one source PDF. Original mode edits the original file’s review layer. Changes and Swipe start on the incoming PDF. Comparisons exclude markups, so finishing an edit from either comparison mode reveals Incoming.

![Alder Court review cloud with a wall coordination note and an arrow](docs/markups.png)

1. Choose a tool. Drag across the sheet for shapes, highlights, freehand strokes and arrows. Click vertices for a polyline or polygon and double-click or press Enter to finish. Hold Shift while drawing with **Ellipse** for a circle. **Snap** uses nearby markup geometry and visible-page coordinates of straight PDF stroke endpoints and midpoints. Check each target. **Ortho** or Shift constrains lines and movement.
2. Set properties before drawing or select a mark to restyle it. Use text, sticky notes, callouts or **Cloud + note** to explain a coordination issue. Drag a callout from the leader tip toward its label. For a custom stamp, set the stamp text, size, style and color. **Image** accepts local PNG and JPEG files up to 16 MiB. Inserted copies are re-encoded as PNG up to 1,600 pixels per side. On narrow screens close Properties to draw.
3. A **Dimension** shows the length in paper points unless you enter a custom label. A typed label is user-supplied. There is no calibrated construction scale or quantity takeoff in this version.
4. Press **V** for selection, drag a marquee or Shift-click to select multiple items. Drag a corner to resize. Use **Rotate 90°** to rotate the selection or **Rotate view** to turn the paper. Nudge with arrow keys. Shift increases the step. Press **H** to pan. Use Ctrl or Cmd with C, V, D, G, Z or Y for copy, paste, duplicate, group, undo or redo. Clipboard scope is the open editor. History retains up to 80 steps per page in memory.
5. Group items on a single layer. Choose a destination layer and **Move selection here** first when necessary. Lock individual marks or layers to prevent accidental edits. Use **Tool library** for detail references, section symbols or custom tools. **Save selection** stores a reusable copy in the current tab. **Done** returns to the workspace. Save a project under Projects to keep edits and custom tools across sessions.
6. **Export PDF** includes all pages of the selected PDF and only visible Plan Review layers. Choose **Editable stamps** to reopen marks here or **Flatten markups** to draw them permanently into a new copy. Click **Download** before closing the editor. Both outputs use transparent raster appearances up to approximately four megapixels per mark. Editable output carries the mark data, including image bytes and text. Verify the file in a separate viewer. Edited or rewritten native stamps may remain visible without Plan Review editing controls.
7. **Pages** uses the clean drawing without editable Plan Review marks. To assemble a package with markups, open your flattened output first. Other annotations and attachments can remain in exported PDFs. Never use flattening, hidden layers or extraction for redaction. Retain the original PDFs and an independent backup.

Projects with markup data use version 2. They open in this version or later compatible viewers. Version 1 projects remain readable. Older versions refuse version 2 projects to prevent loss of edits.

## Organize and find drawings

- **Find** searches open documents, including extracted text, labels, titles and review notes. Star a page in the index and use **Bookmarks** in Find to revisit it. **OCR current page** runs English recognition locally. Verify the results against the scan. Recognized text stays separate from sheet identity.
- **Export register** in Find creates an inventory of open PDFs with detected findings, bookmarks, manual labels and missing original sheets when an expected register is supplied. Resolve blanks, duplicates and revisions before using an inventory as a base register.
- **Split** opens [linked drawing panes](docs/split.png). Select any two pages. Pan and zoom together by relative page position or unlink the views. Use Align for geometric comparison.
- **Pages** opens the [page organizer](docs/organize.png). Select source pages by number or range. Append pages to merge sets, insert before a selection, replace, remove or reorder rows. Select multiple rows to extract them. Select one row after the first to split before it. Review the preview and download each generated PDF before closing. Source PDFs are preserved.
- **Projects** saves a named workspace on this device and turns on recovery for that copy. Return to the same browser profile and address to resume from the recent list. **Forget** removes the stored copy. Keep independent backups.

| Control | Action |
| --- | --- |
| Drag, wheel, pinch, double-click | Pan, zoom at the pointer, pinch to zoom, enlarge or fit |
| ← / → | Previous or next visible page in the index |
| F / W / T | Fit sheet, fit width, rotate clockwise |
| A | Align the current pair |
| R / I | Focus the example revision or select an area, toggle index |
| + / − / 0 | Zoom in, zoom out, fit sheet |

## Run offline on Windows

Install Node.js 24 LTS or newer once. Download the release ZIP named **plan-review-v0.4.0.zip**, extract the whole folder and double-click **Start.cmd**. Keep the console open. The launcher starts a loopback server on port 48737 by default and opens the viewer. Close it with Ctrl+C. The downloaded build includes the application, PDF.js worker, supporting resources, drawings and notices. No package installation or account is required for the extracted build.

## What happens to your files

The hosted demo downloads application assets and fictional examples from GitHub Pages. Selected PDFs and the register are processed in the browser. The application has no upload endpoint, analytics, external fonts or runtime CDN. It does not send or log selected file names, page content, extracted text or screenshots. By default, edits stay in the tab. Saving a project opts into IndexedDB storage of the source files, active pages, register, text recognized by OCR, bookmarks, review decisions, alignment, markups, images and custom tools. Browser storage is shared with other pages on the same origin and accessible to people using the same profile. Browser cleanup or quota limits can remove data or prevent saving. Use one editing session per project. If a second tab changes or forgets a project, a stale tab will stop saving. Save your work as a new copy or reopen the latest version. Temporary zoom, comparison filters and page arrangements are excluded from recovery. Exported files may contain sensitive project information.

For offline work, use the release package and keep drawings outside the server folder. Follow your organization’s document-handling requirements.

## How the comparison works

- TypeScript compiles to static ES modules. A local PDF.js worker extracts text and draws pages using the visible crop box and rotation. The parser combines neighboring text runs and checks the complete label.
- Matching checks original IDs and revisions against the optional register and counts every incoming ID before classifying the first copy. Duplicates remain held. Same or earlier revisions are marked stale.
- The viewer uses a common viewport for compatible pages. It renders a bounded area around the current view, cancels obsolete work and releases offscreen thumbnails. A second worker compares raster brightness at corresponding pixels. Color differences with similar brightness can be missed.
- The Python reference checker is separate. Browser comparisons and exports use the current PDF inputs. The viewer does not read a precomputed report.

## Limits

Use a current desktop Chrome or Edge browser. The parser supports one to three uppercase letters, a hyphen and three digits for IDs, with nonnegative integer revisions. Other title-block conventions, missing labels and scans need manual review. Titles require a single recognizable SHEET TITLE or DRAWING TITLE label. OCR is page-by-page and can miss small or angled text. Password-protected files need an unlocked copy. The page organizer targets static drawings. The page organizer drops link and file attachment annotations. Forms, layers, signatures and outlines may be lost. Shared resources may remain. For redaction, use a dedicated tool. Select only the rows intended for distribution and verify generated PDFs before use.

Swipe and Changes require matching page geometry or a verified manual alignment. The two references must be separated by at least 10% of each shorter paper dimension and the third point must be at least 5% off the baseline. A passing check cannot prove correct sheet identity or compensate for a stretched or warped scan. Alignment does not calibrate measurements. Even matching page sizes can conceal a shift in the drawing origin. Printing, compression, scans and line weights may produce misleading differences. Large packages take time to index and must fit in browser memory. Confirm findings against the source documents.

## Build and verify

Use Node.js 24.15 or later and Python 3.13. In a clean checkout, run the following in PowerShell. The Python and browser installations are for verification.

```powershell
npm ci --ignore-scripts
npm run lint
npm run typecheck
npm run build
npm start
```

Open the displayed local address and stop the server with Ctrl+C before starting the automated suite.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r samples\requirements.txt
Push-Location samples
..\.venv\Scripts\python.exe -B -m unittest -v test_check_set
Pop-Location
.\.venv\Scripts\python.exe -B tests\fixtures.py
$env:PATH = "$PWD\.venv\Scripts;$env:PATH"
npx playwright install chromium --only-shell
npm test
```

The [five reference tests](samples/test_check_set.py) cover the supplied set and validation rules. The [browser tests](tests/review.spec.mjs) run at the server root and under `/plan-review/`. They check the exported fields, visible changes, a second synthetic package, manual pairing, blocked network access, bad imports, original file hashes and narrow screens. They also exercise a known transform, touch input, local OCR, session recovery, linked views and a generated 240-sheet set. The suite reopens generated PDFs with pypdf and the viewer. [Markup tests](tests/markup-session.spec.mjs) check placement, project recovery and PDF round trips. The [comparison tests](tests/comparison.spec.mjs) check classification, report totals, filters, cancellation and skipped pages. Reopened PDF image pixels must match the preview. CI deploys the tested static output from main.

## Roadmap

The next phase covers calibrated measurements and construction takeoffs. See the [phase roadmap](ROADMAP.md), [changelog](CHANGELOG.md) and [development record](PROGRESS.md) for subsequent work on markups, measurements, document control and visual search.

Developers can start with the [architecture](ARCHITECTURE.md), [test guide](TESTING.md) and [release checklist](RELEASE_CHECKLIST.md).

## Maintainer and credits

**[Ben Iskander](https://github.com/BenIskander)** maintains Plan Review and supplied the Alder Court examples and original checker. The implementation, added tests and documentation include AI-generated contributions. Original project code is [MIT licensed](LICENSE). [Third-party notices](THIRD-PARTY.md) cover Mozilla PDF.js, pdf-lib, Tesseract.js and their resources. This is an independent project.

Related work · [Drawing Register Check](https://github.com/BenIskander/engineering-lab/tree/main/drawing-register) compares CSV inventories when a PDF is unavailable.
