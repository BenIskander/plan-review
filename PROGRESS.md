# Development progress

Read [AGENTS.md](AGENTS.md) before beginning a cycle. The sole authority for release status is the actual Git tag, public release and verified deployment. The [roadmap](ROADMAP.md) and [tasks](TASKS.md) track scope and ownership.

## Phase 1 · v0.2.0 candidate

The original public release is v0.1.0. Initial candidate 42c5f25 passed [CI](https://github.com/BenIskander/plan-review/actions/runs/49735079177), 18 live browser scenarios, a comparison of all 66 deployed files and tests on the extracted ZIP. Independent inspection subsequently found defects. This first candidate is superseded. Use the corrected release only.

### Alignment checkpoint

Five targeted Chromium cases passed under the project prefix. They covered the independent check, the moved partition under a known transform, inaccurate picks, review state, intrinsic rotation, touch and narrow screens. A changing mobile prompt height caused a redraw under the next tap. Reserving space fixed it. Editing a complete pair now keeps that pair selected. A failed sheet identity check remains visible after geometric alignment.

### Initial benchmark and integration evidence

- Local clean install, five Python checks, lint, strict TypeScript and static build passed. All 18 Chromium cases passed at both the root and project prefix, 36 executions in total. No retries.
- The alignment fixture uses a nonzero crop, a known scale and rotation, and a partition moved by 120 original paper points. Tests check both wall colors and the overlap mask. The exact geometry fixture checks residuals below 1e-9 points in four orientations. A third point displaced by 3 and 4 points reports 5 points without moving either reference.
- The synthetic 240-sheet 42 × 30 inch set plus an eight-page tab took 406 ms at root and 392 ms at the project prefix from starting file selection to the first ready frame on the local Windows test machine. At maximum zoom the test saw 3,714,320 tile pixels and six active thumbnails. These observations describe simple vector sheets, without a speedup claim or a guarantee for real scans.
- Reopened extracted, merged and split output with pypdf. Checked sheet identity, order, revision, rotation and crop. Reimported the assembled output through the file picker. The test verifies unchanged input hashes.
- Inspected the drawing toolbar, alignment markers, narrow layouts, split view and organizer. Checked a rejected import, a blocked network, project reopen, automatic recovery of manual edits, OCR and a previously applied transform.
- Local projects use IndexedDB schema 1. Check saved files and recompute the fit before restoring it. A stable launcher port keeps browser storage reachable. No saved-project format existed in 0.1.0. The original sample export remains byte-equivalent after line-ending normalization.



### Independent review

The PDF, workspace and geometry specialists implemented fixes. The independent verifier checked three linked-document cases, 12 three-tab races, post-deletion behavior and 14 precision boundaries. The geometry reviewer exercised 2,160 mappings and 8,640 viewing orientations with a maximum point error of 1.82e-11 pt. The field reviewer checked seven viewport widths, the A-101 alignment and a packet limited to A-101 and E-201. The architect checked module boundaries and test coverage. See the [defect register](BUGS.md) and [23 acceptance criteria](TESTING.md).

### Corrected candidate

All 23 Phase 1 criteria have passing evidence. Six specialist agents took part across successive waves. Local lint, strict type checks, the production build, five Python tests and all 46 Chromium executions passed. Pan and zoom inspection measured a maximum 0.0181 CSS pixel anchor drift over nine wheel events. A 432 pixel drag exposed 312 pixels beyond the detailed tile in the earlier candidate. Independent frame inspection verified that a retained preview covered the entire gap in the correction. A mode switch at high zoom can show temporary hatching until a full view is available.

### Resume

Verify the corrected commit against [all release gates](RELEASE_CHECKLIST.md), including CI, Pages, tag, independent download and Windows startup. Until those checks pass, remain in Phase 1. When complete, update this record and begin the next phase on a separate development branch.
