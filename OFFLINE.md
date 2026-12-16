# Run Plan Review offline

Install Node.js 24.15 or later once. For step-by-step practice and troubleshooting, open [the field guide](FIELD-GUIDE.md). Unzip the entire release into its own folder.
On Windows double-click **Start.cmd**. Keep the console open while using the viewer.
If the browser does not open, copy the displayed loopback URL into a current Chrome or Edge window.

On other systems, run `node serve.mjs` from this folder and open the displayed URL.
Use **Open PDFs** or drop PDFs onto the viewer. Additional files open as tabs.
Choose **Workspace settings** in the header (Shift+W) to select a theme or pin tools. Use I for the index and P for sheet properties. Right-click, hold on touch or use Shift+F10 over a drawing, page row or document tab. Ctrl+S opens Projects for the first save. Reopen a saved copy in the same browser profile and address for recovery. Keep backups.
Use **Align** for two references and a third independent check. **Find** includes
on-device English OCR and a register export. **Pages** creates new static PDFs.
Press **V** for Visual search. Open both samples/symbols-a.pdf and samples/symbols-b.pdf as incoming PDFs to try it.
Drag around one symbol, search all open PDFs, review and name the accepted counts. Check for duplicate revisions before adding.
Export the result CSV before leaving. Save a project for the converted circles and Measure items.
**Auto align** suggests landmarks for compatible vector sheets. Check each one.
**Compare** creates a filtered overlay, change list and downloadable CSV or PDF.
Check page identities, any skips and the fit across the sheet. Download before
closing Compare. Its filters are temporary. Never scale a comparison report.
Inspect the result before issuing it. Stop the server with Ctrl+C. No npm install,
internet connection or account is needed after setup.

Use **Control** (D) for slip sheets, addenda, construction change directives,
batch OCR and batch comparisons. Resolve every highlighted match. Preview and
check the generated drawing index, blue reference links, stamp positions and any
transferred marks. Record the version and download the current set, index and
superseded sheets. Project format 5 preserves recorded copies and reviewed labels.
Use **History → Revise this set** to build on a recorded version. Imported PDFs
read printed text again. Saving in Projects uses browser storage. Download backups.
Pages and Control require static PDFs without optional content layers. Check
alternate scopes in the originating program before making a static copy.

Use **Mark up** (M) to add comments and graphics on the current sheet.
Choose **Export PDF** for the full source PDF with visible Plan Review layers.
Choose editable stamps for further work or flatten markups for a static copy.
The Pages organizer excludes editable marks. To include them, open the
flattened PDF first. Markup exports can retain original attachments and
third-party annotations. Never rely on this workflow for redaction.
Dimensions show paper points or your own label. No drawing scale is assumed.

Use **Mark up → Issues** for assignments and punch lists. **Locate** zooms to
the selected markup. Define rooms by editing an outline. Reports include every
field and comment for all matching rows, even hidden columns. Filter carefully.
Projects with issue data need v0.6.0 or later compatible viewers. Save a project
to preserve the register and issue numbering. A drawing export omits this data.

Use **Measure** (Q) for takeoffs. Choose **Set scale** and pick a known length
or a printed full-size scale. Check another dimension. Add separate viewports
for enlarged details and split any measurement that would cross a boundary.
Check rates and units before applying Properties. Export CSV or Excel XML.
Save completed estimates through Projects. Wait for **Saved** before closing or reloading. Takeoffs stay out of PDF exports.
Older viewers refuse projects containing takeoffs to protect them from edit loss.

**Projects → Save new project** enables recovery in this browser profile. Saved
copies include PDFs, OCR text, markups and custom tools. Older viewers cannot open projects saved with version 2 markup data. Use a trusted device and retain backups.
Reopen in the same browser at the same address and port, then choose **Projects**.
The Windows launcher defaults to port 48737. Running `node serve.mjs` defaults to
4173. If the port is busy, close the previous server. Changing ports creates a
separate browser storage location. Working tabs opened from recorded issues and browsers that reject PDF File objects use project format 6. That format requires v0.12.0 or later and extra memory during saves. If saving fails, keep the tab open and export your work. Use **Forget** to remove a saved copy.

Export any reviews before replacing an unsaved workspace. Finish downloading
new PDFs before closing the organizer. Unsaved page arrangements, zoom and
temporary views are outside project recovery.

Keep the files together and leave your own documents outside this folder.
Both launchers serve only the packaged assets over loopback. Keep the release manifest (team-assets.json) beside the launcher. Opening index.html
directly cannot start the module worker in most browsers.

The included Alder Court project is fictional. Check all findings against the issued
documents. Image differences do not establish approval or design intent.

## Private review host

For an offline exercise, open two windows of the normal application at the same address in the same profile. Press **J** in each. Create a room, save the owner code securely and use the editor code in the second window. This mode uses local browser storage. It offers no isolation from other people or scripts with access to that profile and origin. The browser retains room history separately from Projects. Clear it with **Access → End room for everyone**.

To collaborate across separate browser profiles on a trusted machine, extract the whole release, open a terminal in its folder and run the separate command below. Keep the folder unmodified and store personal documents elsewhere.

```sh
node team-server.mjs
```

Open the displayed address in each profile, normally `http://127.0.0.1:4174/`. **Private host** should appear in Review room. The ordinary launcher and GitHub Pages stay in **This browser** mode. Open identical PDFs separately. The host receives a SHA-256 fingerprint of the PDF, page count, codes, names, room title, drawing geometry, discussion and activity. Avoid sensitive details and use a dedicated trusted origin. No drawings are uploaded. Allow up to 32 simultaneous rooms in memory. A new room needs an initial connection within 60 seconds. Shutdown or restart erases all rooms and their histories. Copy important marks into personal projects before stopping with Ctrl+C.

For a managed private network, a qualified administrator can place the same loopback process behind a trusted HTTPS reverse proxy on the same machine. Set `TEAM_ORIGIN` to the exact canonical HTTPS origin with no path or trailing slash before starting Node. Forward the original Host and Origin headers unmodified. Preserve the path at the root or under `/plan-review/`, including POST to the relative `team-room` endpoint. Disable caching and request body logging. Limit access to authorized users on a private network, including access to the application itself. This service offers no login or public registration protection. Any permitted visitor can create rooms. Requests carry role codes in their JSON bodies and omit cookies. Use separate network access controls. The application never binds a public interface. Check with fictional material first.

Anyone with a matching document and a role code can exercise that role. Names are self-reported. Keep codes private, replace exposed guest codes and end a room if the owner code is lost to someone else. Losing the only copy of an owner code can prevent further administration. Ending a room cannot recall material already copied by participants.

## Document insights

Choose **Open PDFs → Use coordination example → Open set** to load coordination.pdf and requirements.pdf. Press **N** or open **Find → Document insights**. Confirm the conflicting AP-17 widths on A-601 and M-401. Ask “Who installs DO-3?” Select each cited excerpt, check the source page and verify OCR manually. The local text tools can miss issues. They never establish scope or approve fabrication.

Filter categories, record decisions, download draft RFIs and export the current results as CSV. After two Follow up and two Dismissed examples, Learn priorities can rank similar unreviewed text on this device. No files or questions are sent. Save a separate JSON review, verify receipt and reopen it with the same PDFs in the same order, roles and OCR state. These files can contain sensitive details. A saved project by itself does not include insights decisions. Use only trusted review files.
