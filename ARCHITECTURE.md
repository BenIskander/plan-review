# Plan Review architecture

The application runs in the browser. [The build](scripts/build.mjs) compiles strict TypeScript to ES modules and copies the web interface, fictional samples, workers, dependencies and notices into `dist/`. GitHub Pages serves the same static files as the [loopback server](serve.mjs). Resolve assets relative to the module URL so the root and project paths both work. The Python checker is a separate test reference.

## Opening and reviewing a set

1. [main.ts](src/main.ts) coordinates imports, the active tab, the sheet index and review dialogs. It prepares new tabs before replacing the existing workspace, blocks edits during loading and releases abandoned PDF tasks. A failed import keeps the previous set open.
2. [session.ts](src/session.ts) turns a `Source` into a `Tab` with one incoming file, an optional original and an optional register. Additional incoming files get separate tabs. A `Book` exposes one file and its pages to cross-document tools.
3. [pdf.ts](src/pdf.ts) shares a PDF.js worker across documents, indexes text and labeled titles, and keeps each page's crop, rotation and document handle in a `Sheet`. Indexing reads every page. An intersection observer limits thumbnail rendering to visible rows. Large and image-heavy sets still need sufficient browser memory.
4. [review.ts](src/review.ts) parses labels, validates the register, counts duplicates and computes findings. Manual decisions and registrations live in separate maps keyed by incoming page index. Indices are zero-based. PDF.js page numbers, manual page choices and CSV page numbers are one-based. Changing the selected original invalidates that pair's registration.

## Coordinate and rendering contract

[geometry.ts](src/geometry.ts) uses paper points on each displayed crop after intrinsic rotation, with origin at the top left, x right and y down. There are 72 points per paper inch. Device pixels, viewer rotation and calibrated building dimensions stay outside the fit.

- Each pair is ordered `[original, incoming]`. Two pairs determine a similarity mapping incoming coordinates `(u, v)` to original coordinates `(a*u - b*v + x, b*u + a*v + y)`. Scale is `hypot(a, b)`. The clockwise angle is `atan2(b, a)` in radians.
- `assess` checks bounds, reference spacing and the third point's distance from the baseline on each sheet. The third pair measures the residual in original paper points independently. Commit only when `valid` is true. A fit can exist even when verification fails.
- `frameFor` rotates both footprints together and translates their union into a shared frame. [viewer.ts](src/viewer.ts) calls `raster(sheet, area, signal, transform)` for the visible tile plus a pan margin. Abort obsolete renders before replacing the canvas. The main view targets four million pixels per tile.
- [alignment.ts](src/alignment.ts) converts pointer picks back to paper coordinates. [split.ts](src/split.ts) reuses the pane implementation and links relative centers and zoom. A linked split view does not establish geometric alignment.

While panning, one previously rendered full view can fill the area around the detail tile. Context changes clear that preview. Swipe clips both preview and detail rasters. Changes transfers equal-sized pixel buffers to [difference.ts](src/difference.ts), compares brightness and hatches uncovered areas after comparison. Similar-brightness colors can hide changes. A passing geometric check leaves sheet identity and approval with the reviewer.

## Storage and output boundaries

The default workspace lives in memory. Selected files are read locally. The hosted viewer fetches same-origin assets, including the English model on demand. Keep document bytes, filenames, extracted text and screenshots out of network requests, logs and published fixtures.

**Recovery.** Explicit project saving enables IndexedDB snapshots in `plan-review-projects`, schema 1. The `projects` store holds source files, page selections, decisions, landmarks, bookmarks and OCR. The `recent` store holds lightweight metadata. Restoration rebuilds the index and rechecks geometry. Temporary viewport state and page arrangements are excluded. Storage belongs to the browser profile and origin, including the port. Quota limits and browser cleanup make independent backups essential.

**Concurrency.** The active window queues saves. A single read/write transaction checks the expected revision before updating or forgetting both records. Older records use the update timestamp until their first tokenized write. A conflict stops writes to the stale project, preserving local edits for a separate copy. Reading a project leaves its revision unchanged.

**Search and export.** [find.ts](src/find.ts) sends a bounded bitmap of one page at a time to the [OCR worker](src/ocr.ts). It terminates the worker tree on completion, failure or timeout. Keep OCR text searchable and separate from detected identity. The register inventories open documents. The review CSV preserves original findings and adds optional evidence columns. Route user-controlled CSV values through `field`.

**Page assembly.** [organize.ts](src/organize.ts) previews ordered source references and loads pdf-lib on demand. It strips links and interactive references from temporary copies, then verifies that indirect page dictionaries match the output page tree. Static output can lose interactive features and retain shared resources. Extraction provides no redaction guarantee. Reopen the generated PDF before issue.

## Advanced comparison

[Automatic alignment](src/automatic.ts) examines long stroked segments in the pinned PDF.js operator format. It scores unique matches under candidate similarity transforms, rejects ambiguous and perimeter-only evidence, and checks ink overlap in both directions. Three observed point pairs feed the existing geometry checks. The operator encoding is version-specific. Re-run the positive and refusal cases when changing PDF.js. Apply is always explicit.

[Comparison](src/comparison.ts) resolves selected original pages through the same decision map as the viewer. Corrected labels never rewrite detected findings. Batch checks are stricter than individual inspection. The active page caches one shared raster pair. Each new preview aborts its predecessor. A pending preview blocks report generation. Each batch processes one pair at a time.

[The analysis worker](src/change-worker.ts) uses [shared types](src/comparison-types.ts) and a [pixel classifier](src/analysis.ts). Only fully covered pixels participate. Brightness and component size reject noise before nearby changes are grouped. Mixed evidence suggests modification. Layer visibility and opacity affect drawing color independently of totals. Region bounds use zero-based image pixels, distinct from paper coordinates.

[Reports](src/reports.ts) use the same settings and raster output as the preview. CSV preserves Unicode. The PDF uses standard fonts and includes a source index with skipped pages. Compress each overlay before processing the next to release the decoded RGB buffer. Limit retained PNG inputs to 96 MiB. Compressed objects and final output require additional memory. Stop is cooperative between page operations and discards cancelled results. Revoke local links on close or settings changes. No new persisted project fields are required.

## Markup editing and output

[Mark types](src/mark-types.ts) use the same upright, top-left paper coordinates as alignment. A page owns marks and layers. A tab owns named tools. Presets clone geometry into new IDs. The [model](src/mark-model.ts) checks references, finite coordinates, point counts, style ranges and embedded PNG limits. A group belongs to one layer. Selection and clipboard state, undo history and camera state are transient.

- [Editor](src/mark-editor.ts) maps pointer positions through the inverse view matrix. Fit, rotation and zoom do not rewrite model points. [Stroke extraction](src/mark-snap.ts) supplies snap targets and the earlier alignment matcher. A bounded drawing preview and detail tile sit under the vector overlay.
- [Interaction contract](src/mark-contract.ts) separates pointer previews from committed changes. [Markups](src/markups.ts) manages selection, immutable page updates, keyboard actions, history and exports. [Tools](src/mark-tools.ts) supplies original symbols and normalized local images. [Rendering](src/mark-render.ts) shares shape geometry between editor, single-sheet viewing and export. The comparison worker sees the drawing only.
- Existing IndexedDB stores continue at schema 1. The payload version advances to 2 for projects containing marks, layer edits or custom tools. Reject incompatible payloads and keep the earlier optimistic concurrency checks. Recompute PDF geometry on restore. Zoom and undo history are excluded.
- [PDF handling](src/mark-pdf.ts) creates a separate document from the original bytes, clips each appearance to its page and maps the rectangle through the PDF.js viewport including intrinsic rotation, crop offsets and user units. Each visible mark becomes a native stamp with an appearance and editable record or a permanent raster image. Fingerprints detect external changes. They do not authenticate the author. Keep unknown or changed stamps native. Follow the live trailer graph before serialization to remove unreachable objects while preserving shared resources.
- Display and static page assembly use the same cleaned drawing. This prevents a hidden or deleted editable stamp reappearing when extracting pages. Original content, attachment data and unrelated annotations can survive normal PDF export. Redaction requires a separate process.

## Calibration, measurement and estimating

A [takeoff page](src/takeoff-types.ts) belongs to the same upright crop as its markups. The [editor](src/takeoff-editor.ts) translates pointer positions through an inverse view matrix. Labels stay upright. Camera and draft points are transient. A clickable legend connects each row to the corresponding shape. The [controller](src/takeoff.ts) commits a new immutable page only after checking the proposed state. On close it removes dynamic form handlers and private labels.

- [Geometry](src/takeoff-geometry.ts) converts a picked paper baseline to a dimensionless real-to-paper ratio. One actual metre is 1,000 mm. One foot is 0.3048 m. One paper point is 0.0254 / 72 metres. Use one isotropic scale per region. Disjoint rectangular viewports override the sheet scale. Check every edge, circle extent and enclosing polygon. Reject crossing or touching geometry even when its endpoints are on the same side. Counts bypass scale checks and angles use three points.
- [Validation](src/takeoff-model.ts) checks coordinates, units, limits, IDs, counts, calibration references, prices and quantities before save and on restore. Recompute the results from geometry on opening a project. A project with takeoffs uses payload version 3 in the existing IndexedDB stores. A new payload version does not change the database schema. Editing a scale runs all calculations again. Affected rows require explicit confirmation.
- [Properties](src/takeoff-forms.ts) previews quantities and warns if changing units changes the meaning of a rate or formula. The [pricing module](src/takeoff-cost.ts) accepts only decimal numbers, recognized variables, basic arithmetic, ceil and floor. It uses bounded reduced fractions over 15-significant-digit inputs. User expressions never run as code. Display rounds to six significant digits. When the displayed inputs materially change a formula result, show a warning with the inputs and require confirmation when editing properties.
- Extended USD prices round once per item. Group by name and unit. Add rounded line costs in cents and use compensated summation for quantities. Generate CSV with protected text fields and typed Excel XML without executable spreadsheet formulas. Incoming sheet names honor review corrections. Reports contain sensitive data. No takeoff data enters markup PDF generation, organizer output or the comparison worker.

## Issue register

[Issue types](src/issue-types.ts) and the [issue model](src/issue-model.ts) separate editable PDF marks from assignments, comments and statuses. Each original and incoming source has its own optional register. The internal key is one-based page number plus mark ID. Display numbers increase monotonically per source. Blank sheet fields resolve against the current reviewed label and title. Blank descriptions follow the mark text.

- [Integration](src/issues.ts) previews assigned numbers until an explicit edit or export. Merely inspecting an old project keeps its format. Changes are immutable. The transient register may carry detached entries for undo. Snapshot only attached records, preserve the next counter and require matching entries when reading format 4. Keep version 1–3 input compatibility. Hidden marks may persist but stay out of reports, search and spatial matching.
- [Panel](src/issue-panel.ts) renders 50 results at a time. The same filtered snapshot covers every results page for reports. Column visibility changes display only. [Forms](src/issue-forms.ts) validate changes before applying them and guard unsaved drafts. Issue edits have explicit Save and Discard actions. Markup undo tracks the drawing only.
- Space boundaries use the nonzero fill rule for polygons. Transform the test point into the local boundary frame, including rotated outlines. Building, Area and Room are ordered levels. A space includes itself and any containing higher levels. Other marks test all levels, including shared boundaries. A space name is a suggestion for human review when the anchor only partly represents a large markup.
- [Report generation](src/issue-reports.ts) serializes report cells without the drawing or embedded images. Cancel on relevant edits, filter changes or closure. PDF text outside the standard font uses bounded raster lines. [Spreadsheet helpers](src/spreadsheet.ts) serve takeoffs and issues. Protect CSV text fields and use literal typed Excel XML cells. No attachment, external conversion or synchronization service is required.
