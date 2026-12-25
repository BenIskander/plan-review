# Plan Review

[![Version 1.1.1](docs/version.svg)](https://github.com/BenIskander/plan-review/releases/tag/v1.1.1)

Plan Review is an open-source alternative to Bluebeam Revu for reviewing construction PDFs in your browser. Compare an addendum with the issued set, mark up changes, discuss questions and measure quantities. Your drawings stay on your device.

[Try the live demo](https://beniskander.github.io/plan-review/) · [Download Windows Setup](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/Plan-Review-v1.1.1-Windows-Setup-x64.zip) · [All editions](#downloads) · [Run from source](#run-from-source) · [Field guide](FIELD-GUIDE.md)

**Coming from Revu?** [Compare markup, commenting, version control and team review](#bluebeam-workflows-in-plan-review). Try the sample set without installing anything or creating an account.

## Try the Alder Court example

[Open the live viewer](https://beniskander.github.io/plan-review/) to review the sample drawings for Alder Court, a fictional learning center. The viewer starts on **A-101**, incoming page 2 of 5, paired with original page 5 of 12.

1. Choose **Zoom to revision**. Look between Commons 102 and Storage 103.
2. Switch between **Original** and **Incoming**. Select **Swipe** and drag the divider across the partition.
3. In **Changes**, red marks removed ink, blue marks added ink and gray shows shared linework. Check the issued dimensions and notes before interpreting the overlay.
4. Review both copies of C-101. They remain on hold. E-201 appears new. The last page is an image, so the detected ID stays blank even though a person can read P-101.
5. Select **Export CSV**. Without edits, the result matches the [reference review](samples/example-review.csv). Every incoming page gets a row.

[![A-101 Changes view showing the previous partition in red and the revised partition in blue between Commons 102 and Storage 103](docs/a101-comparison.png)](https://beniskander.github.io/plan-review/)

## Bluebeam workflows in Plan Review

| Task | In Bluebeam Revu | In Plan Review |
| --- | --- | --- |
| Markup | Draw a cloud or text box and reuse it from the [Tool Chest](https://support.bluebeam.com/revu/how-to/create-and-save-custom-markups-in-tool-chest.html). | Press **M**, choose **Cloud + note** and drag around the change. [Export a copy](#mark-up-a-drawing) with editable stamps or flattened marks. |
| Commenting | Track a markup's status in the [Markups List](https://support.bluebeam.com/revu/how-to/save-and-share-custom-statuses-in-markups-list.html). | In [Mark up → Issues](#track-issues-and-punch-work), edit a row to add a comment, assign responsibility and update its status. Discussions stay out of the exported drawing PDF. |
| Version control | [Studio Projects](https://support.bluebeam.com/studio/how-to/studio-projects-guide-for-revu.html) can show or restore an earlier file revision. | After previewing a set, choose [Record version → History](#issue-revised-drawings). Open a copy or start the next revision from it. Save the project in your browser and download backups. |
| Team review | Upload a PDF to [Studio Sessions](https://support.bluebeam.com/studio/how-to/tips-and-tricks/five-things-you-may-not-know-about-sessions.html) for shared review. | Open [Projects → Review room](#organize-projects-and-coordinate-a-drawing) to share markups and replies. Across devices, use a private host, distribute identical PDFs separately and invite reviewers with role codes. |

You can also [compare revisions](#compare-and-report-a-revision), [check drawings against specifications](#check-drawings-against-specifications), [calibrate a scale for takeoffs](#measure-and-estimate) and [count repeated symbols](#find-and-count-repeated-symbols).

## Run from source

You’ll need Git and Node.js 24.15 or later. Run these commands in a terminal.

```sh
git clone https://github.com/BenIskander/plan-review.git
cd plan-review
npm ci --ignore-scripts
npm run dev
```

Open the local address printed in the terminal. `npm run dev` builds the viewer once and starts the server. There is no hot reload. After editing source files, stop the server with Ctrl+C, run `npm run dev` again and refresh the page.

[MIT license](LICENSE) · [Contribute](CONTRIBUTING.md) · [Report an issue](https://github.com/BenIskander/plan-review/issues) · [Build and verify](#build-and-verify) · [Deploy and share](CONTRIBUTING.md#deploy-and-share)

## Downloads

See the [offline instructions](OFFLINE.md) for installation and upgrades. Windows Setup reuses a verified managed model before offering a download.

| Edition | ZIP / extracted bytes | Choose it for | Setup |
| --- | ---: | --- | --- |
| [Windows Setup x64 · recommended](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/Plan-Review-v1.1.1-Windows-Setup-x64.zip) | 51,770,710 / 121,408,511 | A Windows PC with a local model or internet for the optional download | Extract the ZIP and open **Install.cmd**. Choose **Install local AI now**, **Use an existing model file** or **Skip for now**. The recommended ZIP includes Node and the CPU runtime. The optional model download is 1,834,426,016 bytes. |
| [Full Offline for Windows x64](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/Plan-Review-v1.1.1-Full-Offline-Windows-x64.zip) | 1,886,196,880 / 1,955,834,527 | A disconnected Windows field computer | The ZIP includes both runtimes and the actual verified model. Open **Start.cmd** for portable use, or **Install.cmd** to copy the application to the PC. |
| [Standard](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/plan-review-v1.1.1.zip) | 12,131,956 / 18,948,381 | Cross-platform review or browser use | Use the public viewer or download Standard with Node.js 24.15 or later. It generates the cited report locally. |

[Release notes](https://github.com/BenIskander/plan-review/releases/tag/v1.1.1) · [Download checksums](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/SHA256SUMS.txt)

The patch retains compact drawing commands at narrow widths and the wider-font regression checks. [See the working 320px toolbar](docs/narrow-toolbar.png). Existing project formats and the pinned local model remain unchanged.

## Review one addendum

Open the original set and one incoming issue, then choose **Compare → Summarize changes**. Select a finding to inspect its source, record a follow-up and export a PDF brief or a CSV. Every incoming page has a register entry. The Windows edition can use Qwen3 to select meeting highlights from the verified evidence.

![Local Qwen3 meeting highlights and the cited Alder Court sheet register](docs/addendum-summary.png)

During the previous v1.1.0 verification, the Windows installation occupied 121,409,397 bytes for the application, launcher and installation record. Enabling the managed model adds 1,834,426,016 model bytes plus a catalogue. Portable Full Offline reads its included model in place. That Windows host had a Ryzen AI MAX+ 395 CPU and 32 GiB nominal RAM. Two CPU generation runs took 3.66 and 2.75 seconds with an observed peak child working set of 2.40 GB. These historical timings use small controlled evidence batches and do not describe the v1.1.1 release rehearsal.

For example, the Alder Court report pairs A-101 revision 1 with original page 5. It flags E-201 as a possible addition, holds both C-101 copies and calls for a manual identity check on incoming page 5. Inspect the overlay before interpreting the changed linework. The model can prioritize those findings. Exact sheet numbers, dimensions and links are assembled from the evidence register.

Summaries run on the local CPU in Windows AI editions. Setup contacts Hugging Face only when you choose a download. The browser sends bounded evidence to its own loopback server during local inference. Source PDFs, evidence and results stay on the device. See the [offline guide](OFFLINE.md) for installation, storage and removal.

Use **Workspace settings → Shortcuts** or press **?** to open **Drawing controls** for the application version, maintainer and **Open field guide**. The guide works offline from the downloaded package.

![Application version and offline field guide in Drawing controls](docs/help.png)

## Check drawings against specifications

Choose **Open PDFs → Use coordination example → Open set**. This opens two original practice documents, [coordination drawings](samples/coordination.pdf) and [requirements](samples/requirements.pdf). Press **N** or choose **Find → Document insights**. The tool looks across all open PDFs, including the originals of paired files. It reads indexed text and any OCR you already ran.

![Two conflicting access panel widths with source locations and a draft question](docs/document-insights.png)

1. **Investigate AP-17.** Select the width discrepancy. The A-601 ceiling plan says 24 inches. The mechanical sheet M-401 says 30 inches. Select each excerpt to see its page. Zoom the preview or choose **Open source** to leave insights and inspect the drawing itself. AP-18 has matching values. Ask the design team which requirement applies before fabrication.
2. **Look up a responsibility.** Search for “Who installs DO-3?” The contract excerpt in Section 08 71 00 splits owner supply from contractor installation. Search for “What is the lead time for EF-7?” to locate the stated 12 weeks after approval. Search ranks literal excerpts. Select **Save excerpt to queue** to turn a result into a review item.
3. **Review the work.** **All findings** returns to the full queue. Filter by References to check resolved, missing and ambiguous drawing or specification links. Review Scope gaps, Constructability and Coordination to identify interfaces. Filter Submittals, Procurement, Long lead, Responsibilities and Owner furnished to prepare registers. Inspect Cost and Schedule for possible effects and Drawing notes for numbered or keyed text. No budget or critical path is inferred.
4. **Record a decision.** Suggestions start as **Unreviewed**. Mark **Follow up**, **Source checked** or **Dismissed**. Only you make that decision. Source checked records your inspection of the text. It confers no approval. Use **Learn priorities** after at least two Follow up and two Dismissed examples. A small on-device model sorts unreviewed items by similarity to your examples. Select it again to return to the standard order. It never decides or edits an item.
5. **Prepare an RFI.** Edit the proposed question and choose **Download RFI draft**. The text file includes the exact source locations and excerpts. Check the issue, contract language and recipients yourself. The app never sends the request.
6. **Save the review separately.** Choose **Save review**, verify the JSON download and select **File received**. Reopen the same PDFs in the same order and roles with the same OCR, then choose **Open review**. A mismatched set is rejected. Saving a project alone does not retain the insights queue. Import only trusted review files. Anyone with a file can change its decisions.
7. **Export a register.** **Export CSV** includes all results matching current filters or the current search, one row per citation. Group rows by review_id within this exact ordered set. IDs refer to category, document, page, text origin and line, with an additional qualifier for references. Documents with identical names have separate numbers. Keep all exports private. Citation lines count extracted PDF text or OCR lines, including blanks, and can differ from printed numbering.

### Interpretation and limits

- These tools run locally without a service, account, paid model or document upload. English text matching and explicit construction cues can miss paraphrases and produce false positives. A suggested issue is a question for a reviewer. There is no computer vision clash check or contractual interpretation. Check the current issued revision and verify OCR against the image. Use **Find → OCR current page** or **Control** for batch recognition, then reopen insights.
- References use common sheet identifiers such as M-401, explicit detail labels and six-digit specification sections. Missing means the target could not be located in the indexed text. Repeated labels, including two revisions, can produce ambiguous links. Printed dimensions in linework, schedules split over columns and multi-page paragraphs can be missed.
- Discrepancies compare simple tagged assignments on different pages, such as `AP-17 WIDTH = 24 in`. The checker accounts for common decimal length units, W/kW and hours/minutes. It does not resolve fractional feet and inches, tolerances, mixed airflow units or repeated tags at different locations. Confirm that both labels describe the same installation. Long-lead flags require explicit language. Ordinary order and delivery notes remain in Procurement.
- A run examines up to 5,000 pages, 8 million text characters and 80,000 nonblank lines. Lines over 4,096 characters are skipped. Caps are 400 discrepancy findings, 800 references, 1,800 other cues, 100 hits per search and 500 saved excerpts. Split large sets when the app reports limits. Review files can be up to 80 MiB. Edited questions, excerpt references and decision keys can reveal project information. No drawing bytes are included.

## Organize projects and coordinate a drawing

**Projects → Move** assigns a saved workspace to a job. Pick an existing job, enter a new one or clear the field to unassign. Use the job filter and search to find related drawing sets. This index stays in your browser. Moving a project leaves its drawing files untouched.

[![Alder Court A-101 with a shared revision cloud and a discussion about the revised door](docs/review-room.png)](https://beniskander.github.io/plan-review/)

1. Open **Incoming** or **Original**. Check the file and page. Press **J** or choose **Projects → Review room**. Changes and Swipe target the incoming PDF. A room reviews one file across all its pages. Each person must obtain an identical copy separately.
2. Enter a display name and a room title, then **Create room**. **This browser** uses the same profile and site, including offline. Try a second window with the same PDF. For separate users, run the [optional private host](OFFLINE.md#private-review-host). GitHub Pages has no shared server.
3. Save your **owner code** securely under **Access**. You need it to return or end the review. Give collaborators only the code for their role over a private channel. On the same host, the recipient opens the matching file and chooses **Join room**. A different filename works. Even a small change to the PDF bytes requires a separate room.
4. An editor can draw and revise any shared markup. A commenter can add replies. A viewer can inspect the room. Owners can also replace a role code to revoke that group's access or end the room for everyone. **Display names are self-reported.** A code confers its role on anyone holding it. The PDF fingerprint checks the drawing version and provides no proof of identity.
5. In **Markups**, select **Cloud**, **Arrow** or **Rectangle**. Drag on the sheet, describe the question and choose **Share markup**. For keyboard drawing, focus the drawing, position with arrows, press Enter at each end and use Shift to move faster. **Show** returns to an item. Use **Edit** to redraw on its original page or mark it resolved. Reply within its thread.
6. **Activity** lists changes across sheets. Expand **Revision history** on an item to review older geometry, status and text. **Restore** previews a prior version. **Save revision** appends it with the discussion intact. If someone edits the same item while you work, keep their latest version or share your draft as a separate item. Different items and replies can proceed independently.
7. **Copy to my markups** adds one editable shape and its description on a private layer. The copy is independent. It excludes replies and subsequent changes. Save the project and check the sheet and layers before exporting. **Leave** disconnects. **End room** permanently removes the shared history.

### Room limits

Only authored room content, names, the title, the page count, a SHA-256 PDF fingerprint, codes and protocol metadata participate in synchronization. Private drawing data stays outside the room. Treat the fingerprint and names as sensitive. Do not put private information in shared fields. Local rooms store history and codes in the browser's IndexedDB. Trust everyone and every script with access to that origin and browser profile. Use separate profiles and the private host for role separation across people.

Updates normally poll once per second in a visible window. **Unconfirmed** means a write may have reached the room. Use **Retry delivery** to resend the same action safely. Keep the window open until confirmed. Offline editing of your personal project works independently. Remote changes do not queue after leaving. Rooms hold at most 500 shared shapes and 2,000 actions, including replies and code changes. At the action limit the room becomes read-only. End it to revoke access. Keep separate project copies before closing a session or clearing storage.

## Arrange a review workspace

Open the sliders button in the header or press **Shift+W**. Choose light, dark or system appearance, use a compact sheet index, or assign up to four pinned tools. Selecting a pinned tool again swaps its position. Choose **None** to remove a shortcut. Quick tools stay accessible here when the header runs out of room. **Reset layout** restores defaults including appearance and shortcut settings.

- Toggle the index with **I** and sheet properties with **P**. Drag the vertical separators on desktop or focus them and use Left and Right. Shift moves farther. Home and End select the limits and double-click restores the default width. Narrow windows use temporary panels. Escape dismisses one.
- **Sheet properties** follows the displayed source. Check the document, page, revision, paper size, scale, alignment check and counts before editing. Changes and Swipe use the incoming document for edits. The review form always addresses the incoming page.
- Right-click the drawing, a sheet row or a document tab. With a keyboard use **Shift+F10** or the menu key. On touch, hold still for a moment. Use arrows and Enter to choose, or Escape to cancel. A sheet menu targets that row, even while the viewer shows a paired original.
- Use **?** or **Workspace → Shortcuts** for the drawing keys. Turn off single-key viewer commands under Workspace if they interfere with dictation or other software.
- Press **Ctrl+S** or **Cmd+S** in the main viewer. For an unsaved workspace this opens Projects. Saving a named copy on a trusted device enables autosave. A saved copy shows its browser save state in the header. **Ctrl+Shift+S** opens Projects to save another copy. To recover after closing the app, use **Projects** and select the recent entry. Changes still waiting to save can be lost if the tab crashes.

![Dark workspace with a zoomed partition detail, compact sheet list and the properties of A-101](docs/workspace.png)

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

[![Alder Court review cloud with a wall coordination note and an arrow](docs/markups.png)](https://beniskander.github.io/plan-review/)

1. Choose a tool. Drag across the sheet for shapes, highlights, freehand strokes and arrows. Click vertices for a polyline or polygon and double-click or press Enter to finish. Hold Shift while drawing with **Ellipse** for a circle. **Snap** uses nearby markup geometry and visible-page coordinates of straight PDF stroke endpoints and midpoints. Check each target. **Ortho** or Shift constrains lines and movement.
2. Set properties before drawing or select a mark to restyle it. Use text, sticky notes, callouts or **Cloud + note** to explain a coordination issue. Drag a callout from the leader tip toward its label. For a custom stamp, set the stamp text, size, style and color. **Image** accepts local PNG and JPEG files up to 16 MiB. Inserted copies are re-encoded as PNG up to 1,600 pixels per side. On narrow screens close Properties to draw.
3. A **Dimension** shows the length in paper points unless you enter a custom label. A typed label is user-supplied. Use **Measure** for calibrated construction dimensions and takeoffs.
4. Press **V** for selection, drag a marquee or Shift-click to select multiple items. Drag a corner to resize. Use **Rotate 90°** to rotate the selection or **Rotate view** to turn the paper. Nudge with arrow keys. Shift increases the step. Press **H** to pan. Use Ctrl or Cmd with C, V, D, G, Z or Y for copy, paste, duplicate, group, undo or redo. Clipboard scope is the open editor. History retains up to 80 steps per page in memory.
5. Group items on a single layer. Choose a destination layer and **Move selection here** first when necessary. Lock individual marks or layers to prevent accidental edits. Use **Tool library** for detail references, section symbols or custom tools. **Save selection** stores a reusable copy in the current tab. **Done** returns to the workspace. Save a project under Projects to keep edits and custom tools across sessions.
6. **Export PDF** includes all pages of the selected PDF and only visible Plan Review layers. Choose **Editable stamps** to reopen marks here or **Flatten markups** to draw them permanently into a new copy. Click **Download** before closing the editor. Both outputs use transparent raster appearances up to approximately four megapixels per mark. Editable output carries the mark data, including image bytes and text. Verify the file in a separate viewer. Edited or rewritten native stamps may remain visible without Plan Review editing controls.
7. **Pages** uses the clean drawing without editable Plan Review marks. To assemble a package with markups, open your flattened output first. Other annotations and attachments can remain in exported PDFs. Never use flattening, hidden layers or extraction for redaction. Retain the original PDFs and an independent backup.

This version reads project formats 1–6. Basic projects use format 1, markups and custom tools 2, takeoffs 3, issue registers 4, and recorded drawing history 5. Working tabs opened from recorded issues use format 6, as do saves when browser storage rejects native PDF files. Format 6 requires v0.12.0 or later and additional memory. Keep a compatible viewer available when upgrading. Older viewers reject formats they cannot preserve.

## Track issues and punch work

Choose **Mark up → Issues**. Each visible markup in this PDF has a row. The panel opens below the drawing. Use **Expand** for more rows. On a narrow screen, swipe the toolbar and table sideways for more controls.

![Alder Court field register linked to a flooring inspection in Studio A](docs/issues.png)

1. **Edit** a row or double-click a data cell. Enter a subject, description, author, responsible contractor, bid category, specification section, location, RFI and submittal numbers. The page and markup creation time come from the drawing. The register tracks edits and comments in UTC. A blank sheet number, title or description follows the reviewed sheet or markup text. Changing the row leaves the underlying drawing unchanged.
2. Set **Priority**, a due date and a status. Mark **Punch list** for an outstanding field task. Set quantity and unit cost to estimate its cost in USD. Each line rounds to cents. Issue quantities are entered manually and stay separate from takeoffs.
3. Add a signed comment or choose **Reply to**. Click **Save issue** to keep the changes. Comments stay local. Names are user-entered and assignments do not notify anyone. Escape warns before discarding pending edits. Drawing undo and redo affect geometry and restore an associated issue on undoing deletion. They do not undo edits to the register.
4. In **Settings**, add a status with its color and open or closed meaning. Add a text column such as Bid package. Pick a legend title and grouping field. Additions are permanent within the register. Use **Columns** to hide fields. Save a new field before selecting it for a legend.
5. Define a building, work area or room by editing a rectangle or polygon and choosing **Use outline as**. Name it. The register associates other visible markups on that page using the arrow or callout tip, the cloud center for a cloud callout, or the markup bounds center. Moving or rotating a mark recalculates its associations. Check boundary cases. Overlapping or adjacent spaces can both appear. Hidden layers contribute neither rows nor space assignments.
6. Sort by clicking a column heading. Click it again to reverse. Search across all fields, including hidden columns and discussion. Filter by page, status, open or closed state, punch membership and legend entries. Group by a field. **Locate** switches pages, selects the markup and zooms to it. **Reset** clears search, sorting and filters.
7. Choose **PDF**, **CSV** or **Excel XML** and click the register’s **Export** button. The report covers all matching visible-layer rows across every results page, including **all fields and comments**, even hidden columns. Review before sharing. Changing a filter or editing an entry cancels a pending report. The separate **Export PDF** in the drawing footer exports markup appearances without register fields or discussion.
8. Save through **Projects**. Each source PDF has its own numbering, starting at 1. Reading an older project alone preserves its format. Editing issues, saving register settings, making drawing changes after registering marks or successfully preparing a report commits IDs to the workspace. Reopening the saved project preserves them. Deleting a markup drops its issue from the next save. Duplicates get new IDs and start without the original discussion. Keep independent backups.

The grid shows up to 50 rows at a time. A register accepts 32 custom fields, 64 statuses and 500 comments per issue. Reports are bounded by size. PDF output stops at 400 pages or earlier when the content or glyph budget is exhausted. Some PDF text uses rasterized lines for non-Latin characters and depends on available fonts. Use CSV or Excel XML for searchable Unicode. Excel XML cells are limited to 32,767 characters. Use CSV for long discussions or narrow the selection.

## Measure and estimate

Press **Q** or choose **Measure**. The page picker stays within the source PDF, with separate takeoffs for original and incoming documents. On small screens **Estimate** toggles the properties panel. Swipe the dark tool strip horizontally to see every tool.

![Fictional A-101 with a 90 foot calibration, a 30 foot grid check and the Studio A floor order](docs/takeoff.png)

1. Use **Set scale**. Enter a true length in feet, inches, metres or millimetres. Pick the two far ends of that dimension. Alternatively choose the stated architectural, engineering or ratio scale on a full-size PDF. Check a second dimension before using any results. The app cannot tell if the drawing was rescaled or stretched. There is no default construction scale.
2. For an enlarged detail, choose **+ Viewport**, pick two opposite corners and set the detail scale. Choose the region in the scale list to recalibrate. Keep regions separate and leave space at the edges. Draw the entire shape inside one region. Split runs that cross a boundary. A change that affects existing quantities requires a preview and confirmation.
3. Choose the units for new measurements. Click or tap each vertex. Drag to pan. Use the wheel, pinch or zoom buttons to inspect closely. **Snap** uses nearby geometry. Hold Shift to constrain a segment. Verify every snap. Use **Back** for a bad pick, then **Finish**, Enter or a double-click for a path. Perimeters close automatically. **Cutout** subtracts a closed hole from the selected area or volume. Keep holes separate and strictly inside. The edge total includes hole edges.
4. **Volume** asks for a uniform depth or thickness. **Slope** needs the horizontal run and a positive rise. It reports sloped length, percent grade and pitch per 12. For **Angle**, the second point is the vertex. **Radius** uses the center then the rim. Pick both sides for **Diameter**. **Count** adds one item per location. Counts and angles are scale independent.
5. Click a legend row or use **Select** to choose an item. In **Properties**, enter a grouping name, measured units and USD unit price. A subsequent count can reuse the selected count’s settings. Enter an optional material formula and output unit. Check the preview when changing units. Rates and numeric constants do not convert automatically. Undo and redo apply to the current sheet. Delete and redraw to change vertices.
6. Choose **Page** or **Whole PDF** to review totals grouped by name and output unit. **Export CSV** saves one row per item. **Excel XML** saves Summary and Details worksheets in Excel 2003 XML format. Open the XML file in a compatible spreadsheet application. Review source, sheet, page, scale, deductions, units and pricing before sharing.
7. Use **Done** and **Projects** to save. Completed measurements and prices stay with the browser project. Draft points, undo history and zoom are temporary. PDF, comparison and markup exports exclude takeoffs. Keep separate backups of quantities and source files.

**Try a flooring order.** On Alder Court A-101 the upper grid dimension spans 90 ft from 1 to 5. Calibrate there, then check the 30 ft between grids 1 and 2. Trace the 30 × 21 ft bay. For a hypothetical 24 ft² box with 10% waste, use `ceil(area * 1.10 / 24)`, enter `boxes` and set a sample rate of $68.50. At exactly 630 ft² the order is 29 boxes for $1,986.50. This demonstrates the calculation. Deduct actual exclusions and verify field dimensions before ordering.

**Formula reference.** Use decimal numbers, parentheses, `+`, `-`, `*`, `/`, `ceil()` and `floor()`. Use `base` for the measured value. Properties lists the applicable variables. For example, `volume / 27` converts cubic feet to cubic yards. Area and volume expose net `area`, `gross`, `deduction` and `perimeter`. Pitch means rise per 12, slope means percent. Formulas use higher precision than the displayed labels. A tiny difference near a whole number can affect a rounded order. If a rounded label would materially change an order, Properties shows the underlying values and requests confirmation. To round a positive length explicitly to hundredths before ordering 10-foot pieces, use `ceil((floor(base * 100 + 0.5) / 100) / 10)` with the measurement in feet. Verify the exported inputs. Each extended cost rounds to cents before summation.

A page supports up to 64 separate viewports and 5,000 items. A single path supports 500 picks, with up to 512 vertices per item including cutouts. Dense labels can overlap. Zoom in or use the legend. Formulas allow 200 characters and bounded arithmetic. Large workbooks exceeding the Excel XML row limit require CSV. Validate estimated quantities independently before procurement.

## Find and count repeated symbols

Press **V** or choose **Find → Visual search**. To practice, download the fictional Alder Court [Set A](samples/symbols-a.pdf) and [Set B](samples/symbols-b.pdf) and open both as incoming files. Each has two sheets. Start on MEP-301.

1. Drag a rectangle around one door, including its swing and a small border. Avoid room text. Zoom first for small symbols. With the canvas focused, use the arrow keys, Shift for larger steps and Enter at each corner.
2. Choose **All open PDFs**, 87% similarity, **90° steps** and **75–125%**. Search drawings. A tight sample around the first door can find 12 doors in this exercise. Try the other symbols or narrow the scope to the sample PDF or page.
3. Select a result to inspect its location. In Review, arrows cycle through filtered rows. **A** accepts and **R** rejects. Use **Open sheet** to leave search and visit a result. Choose Incoming or Original to see its count circles outside comparison modes. Check the drawing role, page, legend and revision before accepting. A count across originals and revisions can include the same work twice.
4. Name the accepted group, then add circles to **Mark up**, individual counts to **Measure**, or both. Review the confirmation. Conversion includes every accepted match, even those outside the filter. When adding both, edit and undo the copies separately, per sheet. Use **Projects** to keep the converted items.
5. **Export CSV** saves all suggestions, decisions, filenames, sheet IDs, settings, group names and positions in upright paper points from the top left. Treat this file as project data. Export before leaving. The search itself and unconverted decisions live only in the dialog.

![Reviewing repeated door swings in the Alder Court exercise](docs/visual-search.png)

**Review quantities before estimating.** Scores describe resemblance. The search uses grayscale appearance, discrete 45° or 90° steps and 5% scale increments within the chosen range. Dense lines, poor scans, altered symbols or a loose sample can hide or add matches. Check for missed symbols as well as lookalikes. The 5,000-result limit and pixel and work budgets can require a larger sample or narrower scope. Near an existing same-name count on the same page the app skips that destination. Check closely spaced symbols and differently named groups yourself. Drawing scale is unnecessary for an item count.

## Issue revised drawings

![Alder Court controlled drawing set with sheet links, a coordination stamp and the revision index](docs/control.png)

1. Open an incoming PDF and an optional original. Choose **Control** (D). The slip sheet plan uses the two sources in the active tab. With a single PDF, include the pages you want to label, stamp, link or flatten. With two PDFs, a unique higher revision can suggest a replacement. Compare the drawings first. **Batch compare** opens Compare with all incoming pages selected. It uses the pairs and decisions from Review, independently of the proposed issue.
2. Check every highlighted row. Choose a specific original page, **Add to end** or **Skip**. **Skip unresolved** omits only undecided incoming sheets. A hold or issuer query requires clearance in Review. Correcting the sheet ID or revision in Control resets that decision. Corrections change the index and optional PDF page labels. They leave the printed drawing intact. Closing Control keeps the draft in this tab until a reload. Only recorded versions persist with the project.
3. Set a drawing set number, addendum or construction change directive (CCD), date and scope. The issue number must be unique within its type on this tab. Optional stamps use up to 48 printable ASCII characters. Check for overlap at the upper right. The superseded PDF carries a separate red stamp on each replaced original.
4. To carry visible original markups to replacements, select **Use verified alignment** for an exact pair. Check control points across each sheet. **Same paper positions** requires matching displayed dimensions. It can misplace marks if content shifted. Check every position. Off leaves the original marks in the archive. Visible incoming marks are included. Flattening paints visible Plan Review marks into both new files. Editable output retains mark data. Neither transfers private issue fields, takeoffs or hidden Plan Review layers.
5. **Preview set** builds copies, in original order with additions at the end. Check warnings, page labels, the index and both PDFs. Blue sheet references jump to another output page. **Return to link** restores the previous view. An embedded text callout such as **3/A-501** needs a unique matching heading such as **DETAIL 3**. **SECTION A/A-301** needs **SECTION A**. Missing or ambiguous targets stay unlinked. Check the link list and a separate viewer. Disable linking and rebuild if necessary. Existing interactive links are removed.
6. Choose **Record version** and download the current PDF, superseded sheets if any, and index CSV. **History** retains each recorded file, drawing index and a combined revision log. **Open copy in new tab** makes a working copy. **Revise this set** prompts for a new incoming PDF and uses the recorded issue as the next original. The new pair has its own history. A discrepancy between recorded labels and the printed title block requires manual verification. A PDF imported separately is read from its printed text.
7. Use **Projects** to keep version files and labels in browser storage. Save independent backups. The records are local and editable by anyone with access to this browser profile. They do not constitute a signed transmittal.

**Batch OCR** lists pages without searchable text or all pages across the selected sources. Check the list, run local English recognition and expand the results. Apply only the rows you verified. This updates Find and leaves both the original PDF and its identified sheet labels unchanged. OCR does not create reference anchor coordinates.

## Organize and find drawings

- **Find** searches open documents, including extracted text, labels, titles and review notes. Star a page in the index and use **Bookmarks** in Find to revisit it. **OCR current page** runs English recognition locally. Verify the results against the scan. Recognized text stays separate from sheet identity.
- **Export register** in Find creates an inventory of open PDFs with detected findings, bookmarks, manual labels and missing original sheets when an expected register is supplied. Resolve blanks, duplicates and revisions before using an inventory as a base register.
- **Split** opens [linked drawing panes](docs/split.png). Select any two pages. Pan and zoom together by relative page position or unlink the views. Use Align for geometric comparison.
- **Pages** opens the [page organizer](docs/organize.png). Select source pages by number or range. Append pages to merge sets, insert before a selection, replace, remove or reorder rows. Select multiple rows to extract them. Select one row after the first to split before it. Review the preview and download each generated PDF before closing. Source PDFs are preserved.
- **Projects** saves a named workspace on this device and turns on recovery for that copy. Wait for **Saved** before reloading or closing the tab. Return to the same browser profile and address to resume from the recent list. **Forget** removes the stored copy. Keep independent backups.

| Control | Action |
| --- | --- |
| Drag, wheel, pinch, double-click | Pan, zoom at the pointer, pinch to zoom, enlarge or fit |
| ← / → | Previous or next visible page in the index |
| F / W / T | Fit sheet, fit width, rotate clockwise |
| A | Align the current pair |
| R / I | Focus the example revision or select an area, toggle index |
| + / − / 0 | Zoom in, zoom out, fit sheet |

## Run Standard offline on Windows

Windows Setup and Full Offline include their runtimes. Follow the [Windows AI setup instructions](OFFLINE.md#windows-editions-with-local-ai) for those editions.

For Standard, install Node.js 24.15 or later separately. Download [Standard](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/plan-review-v1.1.1.zip) and compare its SHA-256 with [SHA256SUMS.txt](https://github.com/BenIskander/plan-review/releases/download/v1.1.1/SHA256SUMS.txt) from the same release, then extract the whole folder. Double-click **Start.cmd** for portable use. Keep the console open and stop the server with Ctrl+C. The launcher normally uses `http://127.0.0.1:48737/`.

For a dedicated installation, run **Install.cmd** from the extracted folder. The installer copies the complete application into a version directory and creates **Start-Plan-Review.cmd** at the installation root. It needs no administrator access. Node remains a separate prerequisite. See [installation and upgrades](OFFLINE.md#install-a-standard-copy) for locations, custom directories and other systems.

Wait for **Saved** before an upgrade or reload. Stop the previous server and reopen with the same browser profile and address, including the port, to recover projects. Application files and browser projects have separate storage. Keep verified drawings and exports as backups. The package includes the PDF worker, English OCR resources, fictional drawings, offline guide and license notices. Running it requires no npm install, internet connection or account.

## What happens to your files

The hosted demo downloads application assets and fictional examples from GitHub Pages. Selected PDFs and the register are processed in the browser. The public viewer has no upload endpoint, analytics, external fonts or runtime CDN. It does not send or log selected file names, page content, extracted text or screenshots. By default, edits stay in the tab. Changing workspace settings stores only validated panel, tool and appearance preferences in localStorage. Workspace reset restores defaults. This leaves saved projects intact. Saving a project opts into IndexedDB storage of the source files, active pages, register, text recognized by OCR, bookmarks, review decisions, alignment, markups, images, custom tools, calibration, takeoffs, pricing, issue fields, discussions and recorded drawing versions. Browser storage is shared with other pages on the same origin and accessible to people using the same profile. Browser cleanup or quota limits can remove data or prevent saving. Use one editing session per project. If a second tab changes or forgets a project, a stale tab will stop saving. Save your work as a new copy or reopen the latest version. Temporary zoom, comparison filters and page arrangements are excluded from recovery. Exported files may contain sensitive project information.

Recovery uses project format 6 for working tabs opened from a recorded drawing issue or when browser storage rejects PDF file objects. It stores file contents as byte arrays. This needs extra working memory and v0.12.0 or later to reopen. Existing formats 1 through 5 remain readable. The offline launchers restrict access to packaged files. Keep personal documents in a separate folder and use a trusted browser profile.

For offline work, use the release package and keep drawings outside the server folder. Follow your organization’s document-handling requirements.

## How the comparison works

- TypeScript compiles to static ES modules. A local PDF.js worker extracts text and draws pages using the visible crop box and rotation. The parser combines neighboring text runs and checks the complete label.
- Matching checks original IDs and revisions against the optional register and counts every incoming ID before classifying the first copy. Duplicates remain held. Same or earlier revisions are marked stale.
- The viewer uses a common viewport for compatible pages. It renders a bounded area around the current view, cancels obsolete work and releases offscreen thumbnails. A second worker compares raster brightness at corresponding pixels. Color differences with similar brightness can be missed.
- The Python reference checker is separate. Browser comparisons and exports use the current PDF inputs. The viewer does not read a precomputed report.

## Limits

Use a current desktop Chrome or Edge browser for the most extensively tested workflows. Selected workflows are also checked with Playwright Firefox and WebKit on Windows. These checks do not certify Safari or physical tablets. Zoom in before placing measurement points and use snapping where available. Some browsers round pointer coordinates to whole pixels. At a reduced drawing size even one pixel can change a quantity. The parser supports one to three uppercase letters, a hyphen and three digits for IDs, with nonnegative integer revisions. Other title-block conventions, missing labels and scans need manual review. Titles require a single recognizable SHEET TITLE or DRAWING TITLE label. OCR runs locally on individual pages or batches and can miss small or angled text. Password-protected files need an unlocked copy. The page organizer targets static drawings. The page organizer drops link and file attachment annotations. Pages and Control refuse optional-layer catalogs. Supply a verified static copy with the intended scope visible. Forms, signatures and outlines may be lost. Shared resources may remain. For redaction, use a dedicated tool. Select only the rows intended for distribution and verify generated PDFs before use.

Swipe and Changes require matching page geometry or a verified manual alignment. The two references must be separated by at least 10% of each shorter paper dimension and the third point must be at least 5% off the baseline. A passing check cannot prove correct sheet identity or compensate for a stretched or warped scan. Alignment does not calibrate measurements. Even matching page sizes can conceal a shift in the drawing origin. Printing, compression, scans and line weights may produce misleading differences. Large packages take time to index and must fit in browser memory. Confirm findings against the source documents.

## Build and verify

Use Node.js 24.15 or later and Python 3.13. In a clean checkout, run the following in PowerShell. The Python and browser installations are for verification.

```powershell
npm ci --ignore-scripts
npm run lint
npm run format:check
npm run test:unit
npm run typecheck
npm run build
npm start
```

Open the displayed local address and stop the server with Ctrl+C before starting the automated suite.

```powershell
py -3.13 -m venv .venv
$env:PYTHON = "$PWD\.venv\Scripts\python.exe"
npm run validate -- --install-browsers
```

The [five reference tests](samples/test_check_set.py) cover the supplied set and validation rules. The [browser tests](tests/review.spec.mjs) run at the server root and under `/plan-review/`. They check the exported fields, visible changes, a second synthetic package, manual pairing, blocked network access, bad imports, original file hashes and narrow screens. They also exercise a known transform, touch input, local OCR, session recovery, linked views and a generated 240-sheet set. The suite reopens generated PDFs with pypdf and the viewer. [Markup tests](tests/markup-session.spec.mjs) check placement, project recovery and PDF round trips. The [comparison tests](tests/comparison.spec.mjs) check classification, report totals, filters, cancellation and skipped pages. Reopened PDF image pixels must match the preview. [Takeoff tests](tests/takeoff-field.spec.mjs) verify pricing and parse the exported spreadsheet files independently. [Issue tests](tests/issues-session.spec.mjs) check project recovery, numbering, navigation and report cancellation. [Control tests](tests/control-pdf.spec.mjs) inspect reference destinations, stamps, labels, sheet isolation and revisions. [Visual search tests](tests/symbol-accuracy.spec.mjs) check known positions and lookalikes. [Workspace checks](tests/workspace-layout.spec.mjs) cover the layout, preferences and project recovery. Run `node scripts/check-team.mjs` and `node scripts/check-review.mjs` after building and installing Chromium to check local and privately hosted rooms. CI deploys the tested static output from main.

## Roadmap

Production verification covers the construction workflows, installation, recovery, offline guidance, browser checks and public downloads. See the [phase roadmap](ROADMAP.md), [changelog](CHANGELOG.md) and [development record](PROGRESS.md) for completed work, current verification and remaining limitations. Reports of reproducible problems can guide subsequent releases. Use fictional or cleared examples when sharing a report.

Developers can start with the [developer guide](CONTRIBUTING.md), [architecture](ARCHITECTURE.md), [test guide](TESTING.md) and [release checklist](RELEASE_CHECKLIST.md).

## Maintainer and credits

**[Ben Iskander](https://github.com/BenIskander)** maintains Plan Review and supplied the Alder Court examples and original checker. The supplemental symbol exercise drawings, implementation, added tests and documentation include AI-generated contributions. Original project code is [MIT licensed](LICENSE). [Third-party notices](THIRD-PARTY.md) cover Mozilla PDF.js, pdf-lib, Tesseract.js and their resources. This is an independent project.

Related work · [Drawing Register Check](https://github.com/BenIskander/engineering-lab/tree/main/drawing-register) compares CSV inventories when a PDF is unavailable.
