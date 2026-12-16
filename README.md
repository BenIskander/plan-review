# Plan Review

**Compare construction drawings before distributing an addendum.** Open the original set and the incoming PDF, find a revised sheet, then follow a moved wall or door across both versions. Keep a record of every incoming page, including duplicates and scans that still need a person to identify them.

[Open the live viewer](https://beniskander.github.io/plan-review/) · [Download the offline build](https://github.com/BenIskander/plan-review/releases/tag/v0.1.0) · [Windows instructions](OFFLINE.md)

![A-101 Changes view showing the previous partition in red and the revised partition in blue between Commons 102 and Storage 103](docs/a101-comparison.png)

## Try the Alder Court example

The viewer starts on **A-101**, incoming page 2 of 5, paired with original page 5 of 12. Alder Court is a fictional learning center.

1. Choose **Zoom to revision**. Look between Commons 102 and Storage 103.
2. Switch between **Original** and **Incoming**. Select **Swipe** and drag the divider across the partition.
3. In **Changes**, red marks removed ink, blue marks added ink and gray shows shared linework. Check the issued dimensions and notes before interpreting the overlay.
4. Review both copies of C-101. They remain on hold. E-201 appears new. The last page is an image, so the detected ID stays blank even though a person can read P-101.
5. Select **Export CSV**. Without edits, the result matches the [reference review](samples/example-review.csv). Every incoming page gets a row.

## Review a drawing package

Select **Open PDFs**. Choose the incoming PDF by itself to browse a set. Add an original PDF to compare revisions. If available, supply a [base register](samples/register.csv) with unique headers and one record per original sheet.

```csv
sheet_id,title,revision
A-101,Learning wing plan,0
```

The index searches sheet numbers, titles and page numbers. The viewer checks complete labeled lines such as `SHEET ID A-101` and `REVISION 1`. A detail reference alone cannot identify a sheet. An incomplete register or an inconsistent base triggers a warning. Click the warning for details. Matches without a register rely on page labels alone.

Select **Review page** to choose an original page manually, record corrected labels or add a decision and note. Use **Zoom to area** to drag around a detail in your own set. No page is approved, replaced or deleted. **Example** returns to the fictional drawings.

The first seven CSV columns preserve the detected findings. Manual edits add separate columns for the corrected ID, revision, selected original page, decision and note. An unverified base adds a warning column. Spreadsheet-like formulas in user-entered fields receive a protective apostrophe. Export before switching projects or closing the tab.

| Control | Action |
| --- | --- |
| Drag, wheel, pinch, double-click | Pan, zoom at the pointer, pinch to zoom, enlarge or fit |
| ← / → | Previous or next visible page in the index |
| F / W / T | Fit sheet, fit width, rotate clockwise |
| R / I | Focus the example revision or select an area, toggle index |
| + / − / 0 | Zoom in, zoom out, fit sheet |

## Run offline on Windows

Install Node.js 24 LTS or newer once. Download the release ZIP named **plan-review-v0.1.0.zip**, extract the whole folder and double-click **Start.cmd**. Keep the console open. The launcher starts a loopback server on an available port and opens the viewer. Close it with Ctrl+C. The downloaded build includes the application, PDF.js worker, supporting resources, drawings and notices. No package installation or account is required for the extracted build.

## What happens to your files

The hosted demo downloads application assets and fictional examples from GitHub Pages. Selected PDFs and the register are processed in the browser. The application has no upload endpoint, analytics, external fonts or runtime CDN. It does not send or log selected file names, page content, extracted text or screenshots. Edits are held in memory for this tab. An export creates a new local CSV, which can contain sensitive project information.

For offline work, use the release package and keep drawings outside the server folder. Follow your organization’s document-handling requirements.

## How the comparison works

- TypeScript compiles to static ES modules. A local PDF.js worker extracts text and draws pages using the visible crop box and rotation. The parser combines neighboring text runs and checks the complete label.
- Matching checks original IDs and revisions against the optional register and counts every incoming ID before classifying the first copy. Duplicates remain held. Same or earlier revisions are marked stale.
- The viewer uses a common viewport for compatible pages. It renders a bounded area around the current view, cancels obsolete work and releases offscreen thumbnails. A second worker compares raster brightness at corresponding pixels. Color differences with similar brightness can be missed.
- The Python reference checker is separate. Browser comparisons and exports use the current PDF inputs. The viewer does not read a precomputed report.

## Limits

Use a current desktop Chrome or Edge browser. The first release supports one to three uppercase letters, a hyphen and three digits for IDs, with nonnegative integer revisions. Other title-block conventions, missing labels and scans need manual review. There is no OCR, password entry, automatic alignment or permanent decision storage.

Swipe and Changes require compatible page geometry. A mismatched crop box or rotation disables the overlay. Even matching page sizes can conceal a shift in the drawing origin. Printing, compression, scans and line weights may produce misleading differences. Large packages take time to index and must fit in browser memory. Confirm findings against the source documents.

## Build and verify

Use Node.js 24.15 or later and Python 3.13. In a clean checkout, run the following in PowerShell. The Python and browser installations are for verification.

```powershell
npm ci --ignore-scripts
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
npx playwright install chromium --only-shell
npm test
```

The [five reference tests](samples/test_check_set.py) cover the supplied set and validation rules. The [browser tests](tests/review.spec.mjs) run at the server root and under `/plan-review/`. They check the exported fields, visible changes, a second synthetic package, manual pairing, blocked network access, bad imports, original file hashes and narrow screens. CI deploys the tested static output from main.

## Roadmap

1. Add manual alignment with two reference points and a check against a third point.
2. Keep markups in page coordinates with revision history and RFI links.
3. Add calibrated takeoffs with a second dimension check, followed by reviewed slip-sheeting to a new output file.

## Maintainer and credits

**[Ben Iskander](https://github.com/BenIskander)** maintains Plan Review and supplied the Alder Court examples and original checker. The implementation, added tests and documentation include AI-generated contributions. Original project code is [MIT licensed](LICENSE). [Third-party notices](THIRD-PARTY.md) cover Mozilla PDF.js and its resources. This is an independent project.

Related work · [Drawing Register Check](https://github.com/BenIskander/engineering-lab/tree/main/drawing-register) compares CSV inventories when a PDF is unavailable.
