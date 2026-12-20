# Run Plan Review offline

For Windows x64, choose **Windows Setup** for the optional one-time model download. Choose **Full Offline** when the field computer has no internet. Both Windows editions include the application and its runtimes. Choose **Standard** for the cross-platform viewer and install Node.js 24.15 or later separately. Download the ZIP and **SHA256SUMS.txt** from the same release, compare the checksum, then extract the entire ZIP into a dedicated folder.

For portable use on Windows, double-click **Start.cmd**. Keep the console open and stop the server with Ctrl+C when finished. The launcher normally uses `http://127.0.0.1:48737/`. If the browser does not open, copy the printed URL into a current Chrome or Edge window. On other systems, run `node serve.mjs` from the extracted folder. Its default port is 4173.

Press **?** in the viewer to check the application version and Ben Iskander maintainer credit in **Drawing controls**. Choose **Open field guide** to read the [practice exercises](FIELD-GUIDE.md) in the browser without a network connection.

## Windows editions with local AI

Extract the entire Windows x64 ZIP to a dedicated folder. Open **Install.cmd** inside **Plan Review**. Setup includes Node and the CPU inference runtime. The default installed launcher is **Start-Plan-Review-Windows.cmd** under `%LOCALAPPDATA%\PlanReview-Windows`. For portable use, run **Start.cmd** from the extracted folder. Both use the same local address as Standard. Keep using the same browser profile to recover projects.

| Setup choice | What happens |
| --- | --- |
| Install local AI now | Setup first checks for a verified managed copy of Qwen3-1.7B Q8_0. If none is available, Full Offline uses the included model and Windows Setup downloads it from Hugging Face. Check the displayed source and free space before choosing this option. |
| Use an existing model file | Choose the supported GGUF on your computer or a USB drive. Setup verifies its bytes before storing a managed copy. |
| Skip for now | Press Enter to disable local AI and use the standard evidence report. This keeps any managed model file for later reuse. Open **Workspace settings → Local AI** later to install or enable the model. |

Use **Local AI** to check readiness, retry setup, cancel a transfer, choose a file, disable AI or remove the managed copy. Managed models are stored under `%LOCALAPPDATA%\PlanReviewModels\models` outside the viewer. Source files stay where you selected them. The portable Full Offline edition reads its bundled GGUF directly. An installed offline copy can run after the extracted folder is moved. Keep the supplied model with a portable copy.

Windows AI editions require a 64-bit Windows system and an x64 processor with AVX2, FMA and F16C. Model verification checks the GGUF v3 header, exactly 1,834,426,016 bytes and SHA-256 `061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a`. A failed check leaves drawing review available. Retry explicitly after fixing storage or network access. A new transfer restarts from the beginning. Only installation with the online option needs access to the model host.


## Install a Standard copy

Use this procedure for the cross-platform Standard download. See [Windows editions with local AI](#windows-editions-with-local-ai) for the Windows Setup and Full Offline launchers.

On Windows, double-click **Install.cmd** in the extracted package. In a terminal on any supported system, run `node install.mjs`. For a custom dedicated directory, use `node install.mjs --directory <path>`. Quote paths containing spaces. Installation requires no administrator access and leaves browser projects in place.

| System | Default installation root | Launcher at that root |
| --- | --- | --- |
| Windows | `%LOCALAPPDATA%\PlanReview` | `Start-Plan-Review.cmd` |
| macOS | `~/Library/Application Support/PlanReview` | `start-plan-review.sh` |
| Linux | `$XDG_DATA_HOME/PlanReview`, or `~/.local/share/PlanReview` when unset or relative | `start-plan-review.sh` |

The installer prints the location. Application copies live under `versions/<version>`. Use the launcher at the installation root for the installed version. On other systems run `sh start-plan-review.sh` from that root. Installed launchers default to port 48737. Keep the server console open. Node.js 24.15 or later must remain available.

Reinstalling the same version checks that its packaged files match. An upgrade preserves earlier version directories. A changed owned launcher, altered application files, symbolic links, overlapping source and target paths, or an unrecognized nonempty installation root can stop installation. Preserve the existing files, read the error and use a new dedicated directory when needed. Installation does not change the registry, system permissions or browser data.

## Upgrade and recover

Wait for **Saved** and finish any downloads. Stop the existing server before launching another copy at the same port. Extract a new verified release into a separate folder and run its installer using the same installation root, or start the new portable copy. Keep the earlier application version and independent source and export backups until you have checked recovery in the new viewer.

Saved projects belong to the browser profile and origin, including the host and port. Reopen the same address in the same profile, choose **Projects** and select the saved copy. Refresh older tabs after the server changes. Switching between `127.0.0.1`, `localhost`, a different port or the public demo creates a different storage location. Installing into another directory alone leaves that location unchanged.

This viewer reads project formats 1–6. Working tabs opened from recorded drawing issues and browsers that reject PDF File storage use format 6, which needs v0.12.0 or later and additional memory. An older viewer can reject a newer saved project. If a save fails, keep the current tab open, export your work and check storage before trying a named copy. Browser cleanup or clearing site data can remove saved projects.

## Review a drawing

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
superseded sheets. Save the project to preserve recorded copies and reviewed labels.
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
copies include PDFs, OCR text, markups, takeoffs, issue data and recorded versions.
Wait for **Saved** before reloading or closing. Use a trusted device and retain
independent backups. Reopen at the same address and port as described under
[Upgrade and recover](OFFLINE.md#upgrade-and-recover). Use **Forget** to remove a saved copy.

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

To collaborate across separate browser profiles on a trusted machine, extract the whole release. Keep personal documents outside the application folder. Start the host from the folder containing `team-server.mjs`.

- **Windows Setup or Full Offline** — In PowerShell, run `.\runtime\node.exe .\team-server.mjs` using the bundled runtime.
- **Standard** — Run `node team-server.mjs` using your installed Node.js.

Open the displayed address in each profile, normally `http://127.0.0.1:4174/`. **Private host** should appear in Review room. The ordinary launcher and GitHub Pages stay in **This browser** mode. Open identical PDFs separately. The host receives a SHA-256 fingerprint of the PDF, page count, codes, names, room title, drawing geometry, discussion and activity. Avoid sensitive details and use a dedicated trusted origin. No drawings are uploaded. Allow up to 32 simultaneous rooms in memory. A new room needs an initial connection within 60 seconds. Shutdown or restart erases all rooms and their histories. Copy important marks into personal projects before stopping with Ctrl+C.

For a managed private network, a qualified administrator can place the same loopback process behind a trusted HTTPS reverse proxy on the same machine. Set `TEAM_ORIGIN` to the exact canonical HTTPS origin with no path or trailing slash before starting Node. Forward the original Host and Origin headers unmodified. Preserve the path at the root or under `/plan-review/`, including POST to the relative `team-room` endpoint. Disable caching and request body logging. Limit access to authorized users on a private network, including access to the application itself. This service offers no login or public registration protection. Any permitted visitor can create rooms. Requests carry role codes in their JSON bodies and omit cookies. Use separate network access controls. The application never binds a public interface. Check with fictional material first.

Anyone with a matching document and a role code can exercise that role. Names are self-reported. Keep codes private, replace exposed guest codes and end a room if the owner code is lost to someone else. Losing the only copy of an owner code can prevent further administration. Ending a room cannot recall material already copied by participants.

## Document insights

Choose **Open PDFs → Use coordination example → Open set** to load coordination.pdf and requirements.pdf. Press **N** or open **Find → Document insights**. Confirm the conflicting AP-17 widths on A-601 and M-401. Ask “Who installs DO-3?” Select each cited excerpt, check the source page and verify OCR manually. The local text tools can miss issues. They never establish scope or approve fabrication.

Filter categories, record decisions, download draft RFIs and export the current results as CSV. After two Follow up and two Dismissed examples, Learn priorities can rank similar unreviewed text on this device. No files or questions are sent. Save a separate JSON review, verify receipt and reopen it with the same PDFs in the same order, roles and OCR state. These files can contain sensitive details. A saved project by itself does not include insights decisions. Use only trusted review files.
