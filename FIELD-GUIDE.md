# Plan Review field guide

Work through two handoffs on the fictional Alder Court Learning Center. First, follow a revised door into an addendum. Then check a procurement question against the drawings and specifications. All files for these exercises come with the offline package.

## Prepare an addendum meeting brief

1. Open the original drawings and one incoming addendum, or use the fictional Alder Court set. Open **Compare → Summarize changes**.
2. Check incoming page count, compared pages and skips. In Alder Court, A-101 revision 1 pairs with original page 5. E-201 appears new. Both C-101 sheets require an identity check. Incoming page 5 needs a manual sheet ID. Review the changed-linework crop against the original before naming a changed building element.
3. Select a finding to inspect its source. Expand the register entry to read the exact note or clause, see original and incoming page numbers, or inspect a change region. A held sheet still appears in the report. An omitted original sheet in a partial issue does not establish a deletion.
4. Record **Follow up**, **Source checked** or **Dismissed**. Export the **PDF brief** or **CSV**, then select the download link. Check the received file. Review choices in this summary last for the current drawing session. Keep the exported record if you need it after closing.
5. The Windows AI edition can prioritize cited evidence from this report on the local CPU. Exact dimensions, negations, sheet references and coverage come from the evidence register. Inspect OCR and weak alignment before relying on an interpretation. PDF text never authorizes sending the brief, changing a drawing or assigning trade responsibility.


## Start with a clean set

Extract the entire ZIP. **Windows Setup** and **Full Offline** include Node.js. Only **Standard** requires a separate installation of Node.js 24.15 or later. On Windows, double-click **Start.cmd** for portable use or **Install.cmd** to create a dedicated copy and launcher. On other systems, use `node install.mjs` or run `node serve.mjs` from the extracted folder. Keep the server console open. See [offline setup and private hosting](OFFLINE.md) for locations and launch options. Keep personal documents and downloads outside the application folders and use a trusted browser profile.

Press **?** for **Drawing controls**. Check the displayed application version and maintainer before starting. **Open field guide** opens these exercises in the browser, including offline. Installed launchers default to port 48737. Portable `node serve.mjs` uses 4173 unless configured. Reopen saved work with its original browser profile and address, including the port.

The viewer opens **A-101**. Press **I** to toggle the sheet index, **P** for sheet properties and **Shift+W** for workspace settings. Drag to pan, scroll or pinch to zoom, press **F** to fit, **W** for width and **T** to rotate the view. Right-click or long-press for local actions. Use **?** for shortcuts.

To repeat this exercise with another set, choose **Open PDFs** or drop the files on the viewer. Pair the first incoming PDF with its original and optional base register. Additional incoming PDFs open in tabs. Confirm file names, revision dates and sheet counts before editing.

## 1. Reconcile the addendum

1. Check A-101, incoming page 2 of 5 against original page 5 of 12. Use **Split** to pan and zoom two pages together. Linked panes synchronize relative views. Check actual drawing alignment separately.
2. Inspect both C-101 entries. Keep these duplicates on hold. E-201 appears new. Incoming page 5 is a scan. Select page 5 and use **Find → OCR current page** and verify the English text against the image. OCR leaves the detected ID blank. **Find → Export register** inventories the open documents. **Control → Batch OCR** lets you review multiple scans before applying text.
3. Return to incoming A-101. Choose **Align**. Pick the same grid crossing on both sheets, repeat at a distant crossing and verify a third crossing well off that line. Or try **Auto align** and inspect all three pairs. Only the first two set the fit. Check point 3 against the tolerance in paper points, 72 per inch. Reject questionable matches even if the check passes. Choose **Apply alignment** once satisfied.
4. Use **Zoom to revision** and drag the **Swipe** divider between Commons 102 and Storage 103. In **Changes**, red shows removed ink and blue shows additions. Check distant unchanged corners. In **Compare**, inspect suggested clouds, adjust noise controls and check skipped sheets if comparing all incoming pages. Download reports before closing. Never scale a comparison PDF.
5. In **Review page**, record the partition change and choose **Reviewed** for this exercise. Save the review and use the header **Export CSV**. Review decisions do not authorize construction.

## 2. Hand off the opening check

1. Choose **Original** on the A-101 pair. Press **J**. In **This browser**, enter a display name and title, then **Create room**. Keep the owner code under **Access** private. To practice joining, use another window at the same address in this profile with the identical PDF and an appropriate role code. For separate users see [private hosting](OFFLINE.md#private-review-host).
2. Drag a **Rectangle** around the opening. Enter “Check door swing at Storage 103” and choose **Share markup**. Inspect replies and revision history. Choose **Copy to my markups**. The independent copy includes the description and geometry. Replies and subsequent room changes stay separate. **Leave** disconnects. End the practice room under **Access** only when everyone has finished.
3. On the original sheet, choose **Mark up → Issues**. Choose **Edit** on the copied rectangle. Add RFI-047, assign a trade, set a status and choose **Save issue**. Use **Locate** to confirm its position. Filter for the handoff and choose **Export**. Check every matching row, including hidden fields and comments. Assignments send no notifications.
4. For a drawing copy, select **Editable stamps** or **Flatten markups**, then **Export PDF**. Check the visible layers first. The output covers the entire source PDF. Issue metadata and measurements need separate reports. Choose **Done**.

## 3. Check an estimate before issuing

Switch back to **Incoming** A-101. Open **Measure → Set scale**. Enter 90 feet, choose **Pick reference** and select both ends of the upper dimension from grids 1 to 5. **Length** between 1 and 2 should read 30 ft. Zoom in and check snap points. Stop if the independent check fails. Alignment and typed dimension labels cannot establish scale.

Trace the 30 × 21 ft Studio A grid bay with **Area**, then press Enter. At 630 ft², a sample order allowing 10% waste and 24 ft² per box uses `ceil(area * 1.10 / 24)`. In **Properties**, enter the formula, output unit `boxes` and $68.50 per box. Expect **29 boxes and $1,986.50**. Choose **Apply**. Check exclusions with **Cutout**. Use **+ Viewport** for enlarged details and split runs at scale boundaries. Export **CSV** or **Excel XML** and verify quantities and rates independently before procurement. Choose **Done** to return to the drawing.

## 4. Build and verify the issue

1. In **Control**, select **Addendum**, enter number 01, an issue date and scope. Check that incoming A-101 replaces original page 5. Choose **Add to end** for E-201. Skip both duplicates and the scan for this practice set. Review every omission.
2. Under **Transfer original markups**, choose **Use verified alignment**. Choose **Preview set**. Check the opening mark, stamps, labels, links and warnings. Expect **13 current sheets**, A-101 on page 5 and E-201 on page 13. The superseded copy should contain the old A-101.
3. Choose **Record version** and download **Current PDF**, **Superseded PDF** and **Index CSV**. Reopen both PDFs independently. Check borders, page sizes, visible markups and revision blocks. Keep the superseded copy apart from the field set. For a subsequent directive, use **History → Revise this set** with the new incoming PDF.
4. For a separate two-sheet reference packet, return to the incoming addendum. Open **Pages**, select output rows 2 and 3, choose **Extract selected** and click the download link. Expect A-101 followed by E-201. Pages also merges, reorders and splits PDFs. It omits editable marks. To include them, open a flattened copy first.

Pages and Control require verified static copies of optional-layer drawings. Check the intended scope in the originating application. Static assembly can remove existing links, signatures or forms and leave shared resources. Markup exports can retain attachments. **Use a dedicated redaction tool for sensitive material.**

## 5. Recover the work

In **Projects**, enter a name and choose **Save new project**. Wait for **Saved** before reloading, switching projects or closing. Return to the same address, port and browser profile. Select the recent project, then check **Control → History**, the original issue and the incoming estimate. **Move** assigns a saved project to a job.

Keep original files and verified downloads separately. Browser recovery includes PDFs, OCR text, bookmarks, alignments, edits, markups, takeoffs, issues and recorded versions. Temporary page arrangements, comparison filters, undo history and unfinished measurements are outside recovery. Room history, unconverted symbol decisions and document insight reviews require separate handling.

## 6. Check a procurement question

Start a fresh set after saving. Open `samples/symbols-a.pdf`, `samples/coordination.pdf` and `samples/requirements.pdf` together as incoming files. Confirm the order in the tabs.

1. Press **N**. In **Document insights**, compare AP-17 on A-601 (24 inches) and M-401 (30 inches). Inspect both source excerpts. Choose **Follow up**, draft a clarification and **Download RFI draft**. Verify citations before issuing anything. The app sends nothing. Ask “Who installs DO-3?” Check the owner supply and contractor installation clause in Section 08 71 00. Treat all findings as suggestions.
2. Choose **Save review**. Verify the JSON download before selecting **File received**. Keep it private. To restore decisions, open the identical PDFs in the same order, roles and OCR state, then choose **Open review**. A saved project alone cannot recover this queue. Choose **Done** to return to the drawing.
3. On MEP-301 press **V**. Drag tightly around the valve beside the Wet Lab sink, including its handle. Use **Sample page**, 87% similarity, **As drawn** and **Same size**. Choose **Search drawings**. Check for three matching valves and inspect the different Storage symbol. Review misses and reject lookalikes. Across multiple PDFs, check for duplicate revisions.
4. Name the accepted group, select **Both · separate copies** and choose **Add counts**. This includes accepted matches outside the current filter. **Export CSV** before leaving with **Done**. Edit converted circles and takeoff counts separately. In **Measure**, apply a sample unit price of $145.25 to each of three counts. Check the $435.75 total. Choose **Done**, save this project separately and wait for **Saved** before closing.

## Upgrade without losing the workspace

Finish downloads and wait for **Saved**, then stop the server with Ctrl+C. Extract the new release into a separate folder. Run its installer with the same installation directory or start its portable copy. Keep the previous application version until the new copy reopens your saved project and verified exports. The installer preserves older version directories and leaves browser projects in place. Existing changed files or an unrecognized installation directory can stop installation. Keep those files and select another dedicated directory if necessary.

A project opened with a newer viewer may save a newer format. Formats 1–6 are supported here. Format 6 needs v0.12.0 or later. Browser storage still belongs to the same profile and origin. Moving the app between directories does not move that storage. Retain source PDFs, issued sets, quantity reports and separate insight JSON files outside the installation.

## If something goes wrong

| Symptom | Next action |
| --- | --- |
| Blank viewer or missing worker | Extract the complete package again. For Standard, check that Node.js 24.15 or later is installed. Open the printed loopback URL. Opening index.html directly can block workers. |
| Misaligned sheets or uncertain quantity | Check the file, revision, crop, rotation and fixed landmarks. Verify a second known dimension. Escalate an unresolved mismatch before use. |
| Missing project | Check the original browser profile, site and port. Browser cleanup can remove saved data. Formats 1–5 remain readable. Working tabs opened from a recorded issue use format 6, as do saves when a browser cannot store PDF files directly. Format 6 stores the file bytes and requires v0.12.0 or later and extra memory. |
| Save failed or another tab changed the project | Keep the current tab open. Export work, check storage space and save a new named copy. Verify the new copy before closing. Avoid simultaneous edits to the same saved project. |
| Missing download | Keep the tool open, check browser download permissions and retry. Verify the actual file before acknowledging receipt or discarding edits. |
| Installer stopped | Read the error. Preserve the existing directory, modified launcher and application files. Re-extract a verified release or choose a new dedicated directory, then reopen saved work at its original address. |
