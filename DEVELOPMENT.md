# Development record

Start here, then read [ROADMAP.md](ROADMAP.md) and [CHANGELOG.md](CHANGELOG.md). Inspect the working tree, public version, open issues and CI before editing. Keep in-progress work on the development branch until the entire current phase passes.

## Baseline

The verified v0.1.0 commit is `b049ad7d9c3cf2b588bc65f88c5a396b95bcb119`. The six baseline browser cases passed under the project prefix before development. The initial drawing-management audit found no open issues.

## Active phase · 0.2.0

The local release candidate covers the following checks.

- [x] Preserve thumbnails, multipage navigation, fit, rotation, zoom, panning, selection and synchronized comparison.
- [x] Verify manual alignment using two references and an independent check, including mismatched crop boxes.
- [x] Add multiple imports, drag and drop, tabs, bookmarks and synchronized split viewing.
- [x] Verify title and ID recognition, register generation, missing and duplicate checks, OCR and cross-document search.
- [x] Verify extraction, insertion, replacement, removal, ordering, merging and splitting with new output files.
- [x] Provide opt-in recent projects and recovery. Measure a large fictional set, inspect the UI and verify release artifacts.

### Alignment checkpoint

Five targeted Chromium cases passed under the project prefix. They covered the independent check, the moved partition under a known transform, inaccurate picks, review state, intrinsic rotation, touch and narrow screens. A changing mobile prompt height caused a redraw under the next tap. Reserving space fixed it. Editing a complete pair now keeps that pair selected. A failed sheet identity check remains visible after geometric alignment.

### Phase 1 verification

- Local clean install, five Python checks, lint, strict TypeScript and static build passed. All 18 Chromium cases passed at both the root and project prefix, 36 executions in total. No retries.
- The alignment fixture uses a nonzero crop, a known scale and rotation, and a partition moved by 120 original paper points. Tests check both wall colors and the overlap mask. The exact geometry fixture checks residuals below 1e-9 points in four orientations. A third point displaced by 3 and 4 points reports 5 points without moving either reference.
- The synthetic 240-sheet 42 × 30 inch set plus an eight-page tab took 406 ms at root and 392 ms at the project prefix from starting file selection to the first ready frame on the local Windows test machine. At maximum zoom the test saw 3,714,320 tile pixels and six active thumbnails. These observations describe simple vector sheets, without a speedup claim or a guarantee for real scans.
- Reopened extracted, merged and split output with pypdf. Checked sheet identity, order, revision, rotation and crop. Reimported the assembled output through the file picker. The test verifies unchanged input hashes.
- Inspected the drawing toolbar, alignment markers, narrow layouts, split view and organizer. Checked a rejected import, a blocked network, project reopen, automatic recovery of manual edits, OCR and a previously applied transform.
- Local projects use IndexedDB schema 1. Check saved files and recompute the fit before restoring it. A stable launcher port keeps browser storage reachable. No saved-project format existed in 0.1.0. The original sample export remains byte-equivalent after line-ending normalization.

### Resume

Verify the 0.2.0 tag, CI deployment, public demo and downloadable package against the release checklist. If all are green, record the published evidence and begin 0.3.0 with per-layer visibility and opacity on a shared verified viewport. Test the compositing against known color samples and preserve the v0.2 review data. Do not advance the minor version until the entire corresponding phase is ready.
