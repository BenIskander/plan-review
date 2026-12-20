# Plan Review roadmap

Ben Iskander maintains this independent, local-first construction drawing viewer. The [changelog](CHANGELOG.md) distinguishes work in progress from releases. Read [PROGRESS.md](PROGRESS.md) before resuming work.

## Release sequence

Each minor version owns the full phase in its row. Fixes and refinements follow as patch releases where needed. Finish and verify one phase before starting the next.

| Version | Scope |
| --- | --- |
| 0.1.0 | Initial PDF viewer, revision comparison, manual review and CSV export. Released. |
| 0.2.0 | PDF viewer and drawing management, including two-reference alignment and an independent third-point check. Released. |
| 0.3.0 | Advanced comparison. Automatic alignment, layer visibility, opacity, change classification, scan noise controls, revision clouds, batch comparisons, reports and PDF exports. Reuse the verified manual alignment, split view and swipe controls. Released. |
| 0.4.0 | Page-anchored markups. Shapes, text, clouds, callouts, sketching, symbols, stamps, images, styling, snaps, transforms, selection, grouping, locks, history, layers, tool libraries, persistence, editable and flattened output. Released. |
| 0.5.0 | Verified calibration, imperial and metric units, scales and viewports. Linear, angular, area, slope, volume and count takeoffs with deductions, pricing, formulas, labels, summaries and spreadsheet exports. Block unknown or conflicting scales. Released. |
| 0.6.0 | Markup table and issue management. Configurable metadata, statuses, assignments, priorities, costs, custom fields, search, grouping, replies, punch lists, RFI and submittal links, room and area association, legends and reports. Released. |
| 0.7.0 | Document control. References and links, batch labels, stamps, OCR, flattening, comparison, indexes and exports. Review revised sheets, ambiguous matches, markup transfer, superseded sheets, slip-sheeting, change directives, addenda and history before generating new output. Released. |
| 0.8.0 | Visual search across sets. Adjustable similarity, rotation and scale, reviewed results, count markups and exports. Test fixtures, receptacles, doors, equipment and valves. Released. |
| 0.9.0 | Workspace and performance. Customizable panels, properties, menus, tools, themes, controls, shortcuts, layouts, accessibility, touch, high DPI, recovery and large-set performance. Released. |
| 0.10.0 | Collaboration. Local and shared projects, self-hosting options, permissions, synchronized markups, comments, conflicts, activity and revisions. Preserve offline operation. Released. |
| 0.11.0 | Optional document intelligence. Search, specification links, coordination checks, draft RFIs, constructability, scope and schedule risks, costs, procurement, responsibilities, submittals and note extraction. Cite source locations and mark suggestions for review. Keep core work independent of paid services. Released. |
| 0.12.0 | Integration, reliability, memory, accuracy, cross-browser checks, accessibility, security review and complete user and developer guides. Released. |
| 1.0.0 | Production readiness only after every phase passes. Verify the complete workflow, public demo, installer and documentation. Released. |

## Acceptance

[Acceptance matrices](TESTING.md) define 23 Phase 1 criteria, 17 Phase 2 criteria, 28 Phase 3 criteria, 24 Phase 4 criteria, 22 Phase 5 criteria, 17 Phase 6 criteria, 11 Phase 7 criteria, 15 Phase 8 criteria, 15 Phase 9 criteria, 16 Phase 10 criteria, 12 Phase 11 criteria and eight production criteria. Each phase must pass the [release checklist](RELEASE_CHECKLIST.md) before the next one starts. See [current tasks](TASKS.md) for owners, dependencies and handoffs.

## After v1.0.0

Prioritize verified fixes from user feedback. The next proposed feature is portable workspace backup and restore, followed by immutable application asset bundles for update consistency. Assign criteria and a version before implementation. Keep each release independently tested and preserve existing projects and downloads.

## [v1.1.0](https://github.com/BenIskander/plan-review/releases/tag/v1.1.0) · Local addendum summaries · Released

Compare one original drawing set with one incoming addendum. The meeting brief and sheet register link findings to their source pages. Windows Setup offers optional local Qwen3-1.7B highlights. Full Offline carries the model for disconnected work. Standard and the public viewer provide the evidence report. See [release acceptance](TESTING.md#local-addendum-summary-release-acceptance). Keep portable backups, immutable assets, multiple ordered addenda and trade reports in the backlog.

## [v1.1.1](https://github.com/BenIskander/plan-review/releases/tag/v1.1.1) · Release validation · Released

Local and hosted checks now use the same validation sequence. The release checks tie the ZIPs to the tested source and require independent Windows installation and upgrade evidence. Project formats 1–6 and the local model are unchanged. See the [release record](PROGRESS.md#v111-release-record).
