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

## Next comparison work

Reuse the shared frame, coverage mask and registration checks. The current difference worker has a single response handler. Serialize comparisons or introduce a request dispatcher with cancellation before adding concurrent batch work. Preserve raw evidence separately from display filters. Exercise known transforms, both deployment paths, recovery and independent output checks in [TESTING.md](TESTING.md).
