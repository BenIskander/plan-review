# Plan Review roadmap

Ben Iskander maintains this independent, local-first construction drawing viewer. The [changelog](CHANGELOG.md) distinguishes work in progress from releases. Read [DEVELOPMENT.md](DEVELOPMENT.md) before resuming work.

## Release sequence

Each minor version owns the full phase in its row. Fixes and refinements follow as patch releases where needed. Finish and verify one phase before starting the next.

| Version | Scope |
| --- | --- |
| 0.1.0 | Initial PDF viewer, revision comparison, manual review and CSV export. Released. |
| 0.2.0 | PDF viewer and drawing management, including two-reference alignment and an independent third-point check. |
| 0.3.0 | Advanced comparison. Automatic alignment, layer visibility, opacity, change classification, scan noise controls, revision clouds, batch comparisons, reports and PDF exports. Reuse the verified manual alignment, split view and swipe controls. |
| 0.4.0 | Page-anchored markups. Shapes, text, clouds, callouts, sketching, symbols, stamps, images, styling, snaps, transforms, selection, grouping, locks, history, layers, tool libraries, persistence, editable and flattened output. |
| 0.5.0 | Verified calibration, imperial and metric units, scales and viewports. Linear, angular, area, slope, volume and count takeoffs with deductions, pricing, formulas, labels, summaries and spreadsheet exports. Block unknown or conflicting scales. |
| 0.6.0 | Markup table and issue management. Configurable metadata, statuses, assignments, priorities, costs, custom fields, search, grouping, replies, punch lists, RFI and submittal links, room and area association, legends and reports. |
| 0.7.0 | Document control. References and links, batch labels, stamps, OCR, flattening, comparison, indexes and exports. Review revised sheets, ambiguous matches, markup transfer, superseded sheets, slip-sheeting, change directives, addenda and history before generating new output. |
| 0.8.0 | Visual search across sets. Adjustable similarity, rotation and scale, reviewed results, count markups and exports. Test fixtures, receptacles, doors, equipment and valves. |
| 0.9.0 | Workspace and performance. Customizable panels, properties, menus, tools, themes, controls, shortcuts, layouts, accessibility, touch, high DPI, recovery and large-set performance. |
| 0.10.0 | Collaboration. Local and shared projects, self-hosting options, permissions, synchronized markups, comments, conflicts, activity and revisions. Preserve offline operation. |
| 0.11.0 | Optional document intelligence. Search, specification links, coordination checks, draft RFIs, constructability, scope and schedule risks, costs, procurement, responsibilities, submittals and note extraction. Cite source locations and mark suggestions for review. Keep core work independent of paid services. |
| 0.12.0 | Integration, reliability, memory, accuracy, cross-browser checks, accessibility, security review and complete user and developer guides. |
| 1.0.0 | Production readiness only after every phase passes. Verify the complete workflow, public demo, installer and documentation. |

## Gates for each phase

1. Exercise each feature and integrate it with all earlier workflows. Preserve original files, attribution, confidentiality and backward compatibility.
2. Run lint, types, build, reference and browser tests. Inspect the interface. Exercise negative paths, export and reopen outputs with an independent reader when available. Resolve critical and high-priority defects.
3. Update tests, evidence, screenshots, documentation, changelog and version. Review the complete diff, dependencies, notices and release archive. Use authorized fictional examples only.
4. Verify account ownership and the target repository. Publish the reviewed commit, verify CI and the deployed Pages demo, then tag that exact commit and publish its tested package with a checksum.
5. Download the public package, verify the digest and run it again. Record results, limitations and the next task before advancing.
