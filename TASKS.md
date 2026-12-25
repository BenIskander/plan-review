# Phase work and ownership

See [progress](PROGRESS.md) for the current checkpoint, [testing](TESTING.md) for acceptance and [bugs](BUGS.md) for individual findings. The lead integrates changes and controls publication. Every release needs independent inspection.

## Phase 1 · Drawing management

| Work | Responsible role | Dependencies | Evidence and status |
| --- | --- | --- | --- |
| Tabs, file drops, bookmarks, split panes, projects and recovery | Frontend reviewer and lead | Atomic loading, schema 1, page handles | Implemented. Conflict and delayed replacement regressions added. |
| Sheet IDs, titles, register, scan OCR, cross-document search | PDF engineer | Local resources, bounded render | Implemented. Retry and cleanup checks added. |
| Page editing and exports | PDF engineer and lead | Immutable source files, pdf-lib | Implemented. Independent page object and omission checks added. |
| Alignment and accuracy | Geometry engineer and lead | Upright crop coordinates and paired pages | Implemented. Exact-boundary and independent transform checks added. |
| Field acceptance and UX | Construction workflow reviewer | Fictional A-101 and review packet | Reviewed narrow layouts, touch coverage, alignment, packet contents and reopening. |
| Module contracts and readiness | Architect | Source and test matrix | Architecture and acceptance coverage reviewed. |
| Privacy, recovery, accuracy and regression inspection | Independent verifier | Implementers' fixes | Require passing integration suite and independent verification for every correction. |
| Final distribution | Lead | All preceding items | Published and independently downloaded. See [verified results](PROGRESS.md). |

## Phase 2 · Advanced drawing comparison

Published v0.3.0 after verification of the 17 comparison criteria and the prior 23 acceptance criteria.

| Owner | Module boundary | Prerequisite and acceptance |
| --- | --- | --- |
| Geometry specialist | src/automatic.ts | Propose three spaced point pairs from independent drawing evidence. Return no estimate for ambiguous input. Require human review in Align. |
| Image processing specialist | src/analysis.ts | Classify changed regions and render overlays with independent layer visibility, opacity, thresholds and noise rejection. Bound runtime and respect coverage. |
| Report specialist | src/reports.ts | Export tabular findings and annotated raster PDF pages with IDs, source references and alignment evidence. Handle skipped pairs. |
| Lead | Shared types, worker, pairing policy, comparison dialog, batch orchestration and integration | Reuse the existing transform and mask. Keep all suggestions reviewable. Skip unverified or ambiguous pairs in batch. |
| Independent QA, field and code reviewers | Acceptance and regression checks | Reopened reports, checked cancellation, changed settings during preview, exercised narrow screens and reopened 0.2.0 projects. |
| Landmark and report engineers | Frame rejection and eager image embedding | Addressed independent findings PR-11 and PR-13. See [defect evidence](BUGS.md). |
| Lead | Integration and release | All [17 checks](TESTING.md) and [12 release gates](RELEASE_CHECKLIST.md) passed. |

## Phase 3 · Professional markups

Published v0.4.0 after all 28 acceptance criteria and 12 release gates passed. The shared [types](src/mark-types.ts) use upright paper points and clockwise angles. Preserve previous projects with optional fields.

| Owner | Files | Deliverable |
| --- | --- | --- |
| Lead | Shared contracts, document model, persistence, integration, tool libraries, dialogs, properties, styles and release | Validate local inputs and preserve saved data. Review every integration. |
| SVG engineer | src/mark-render.ts | Shared renderer for shapes, callouts, stamps, text, clouds, dimensions, images and PDF appearances. |
| Interaction engineer | src/mark-editor.ts | Pan, zoom, page rotation, placement, selection, hit testing, drag, resize, orthogonal constraints and PDF geometry snaps. |
| PDF engineer | src/mark-pdf.ts | Editable and flattened PDF output, reimport, crop and rotation checks. |
| Independent QA and release auditor | tests and inspection | Verify complete workflows, construction usability, exported coordinates, data integrity, security and performance before release. |

### Inspection evidence

- Distinct rendering, editor and PDF specialists delivered their modules. The lead integrated model, recovery, UI, keyboard operations and export.
- Separate authors supplied [tool tests](tests/markup-tools.spec.mjs) and [PDF tests](tests/markup-pdf.spec.mjs). The lead supplied [session and integration tests](tests/markup-session.spec.mjs).
- Independent field, privacy and release reviewers checked all four sheet edges, migration, stale writers, typed edits, layer boundaries and exported files. See the [defect register](BUGS.md) and [28 acceptance rows](TESTING.md).

## Phase 4 · Advanced measurements and takeoffs

Published v0.5.0 after all 24 acceptance criteria and 12 release gates passed. The lead owns [contracts](src/takeoff-types.ts) and integration. All collaborators share one checkout with exclusive file ownership. No publication by specialists.

| Owner | Scope | Dependencies and acceptance |
| --- | --- | --- |
| Geometry engineer | src/takeoff-geometry.ts | Shared contracts. Calibration, scales, geometry, holes, quantity and boundary checks against independent measurements. |
| Estimating engineer | src/takeoff-cost.ts | Shared contracts. Bounded arithmetic, item pricing, grouped totals, safe CSV and Excel-compatible workbook. |
| Interaction engineer | src/takeoff-editor.ts | Shared contracts and existing PDF raster. Pointer, keyboard, zoom, rotation, feedback, labels and viewport rendering. |
| Lead | Shared types, validation, storage, controls, integration, end-to-end tests, guides and releases | Review each contribution. Require known scales, deliberate calibration edits and lossless reopening. |
| Independent specialists | Dedicated tests and assessments after integration | Inspect geometry, field workflows, privacy, usability, regressions, performance and exports. Require all checks before publishing. |

### Phase 4 verification

Geometry, estimating and interaction specialists delivered the modules above. Independent QA engineers supplied [math](tests/takeoff-math.spec.mjs) and [field](tests/takeoff-field.spec.mjs) checks. The lead wrote [session regressions](tests/takeoff-session.spec.mjs). Independent code, migration and performance reviewers verified fixes to counting, monetary calculations, dialog cleanup, unit review, coordinate mapping, corrected IDs and paper stability. See [evidence](PROGRESS.md).

## Phase 5 · Markup and issue management

Published v0.6.0 after all 22 criteria and 12 release gates passed. The [contracts](src/issue-types.ts) isolate private data by PDF within each tab. Earlier packages remain available. Specialists have exclusive write ownership in the same tree, with no publication permissions.

| Owner | Files | Prerequisites and acceptance |
| --- | --- | --- |
| Lead | Contracts, session upgrade, markup editor navigation, integration, item properties, discussions, settings, release | Preserve legacy data and PDFs, isolate projects, handle deleted and restored geometry, review every change. |
| Issue model specialist | src/issue-model.ts | Validate, index and derive quantities, costs, source metadata, statuses and spatial associations. |
| Panel specialist | src/issue-panel.ts and web/issues.css | Spreadsheet, filtering, grouping, sorting, columns, punch list, legends and actions. |
| Report specialist | src/issue-reports.ts, src/spreadsheet.ts and spreadsheet helpers in src/takeoff-cost.ts | Reuse protected Excel XML and CSV conventions. Produce legible PDF reports without publishing drawings. |
| Independent QA and reviewers | Dedicated automated tests and read-only inspections after integration | Check field workflows, metadata, exports, privacy, performance, navigation, legacy projects and accessibility. |

### Phase 5 verification

The issue model, spreadsheet panel and report writers delivered their modules. The lead supplied navigation, forms and [session tests](tests/issues-session.spec.mjs). Independent authors delivered [field workflows](tests/issues-workflows.spec.mjs) and [report checks](tests/issues-reports.spec.mjs). Separate code and accessibility reviewers examined recovery, issue identity, delayed reports, private fields, mobile layout, keyboard operation and performance. See [verification evidence](PROGRESS.md).

## Phase 6 · Document control

Published v0.7.0 after all 17 criteria and 12 release gates passed. One writer per file. All row and link indexes are zero-based in the [contracts](src/control-types.ts). PDF coordinates use the raw PDF page space. No specialist publishes.

| Owner | Scope | Dependency and acceptance |
| --- | --- | --- |
| Lead | Contracts, controls, history, storage, OCR, comparison integration, UI, documentation and release | Preview every plan and output. Keep the source files and previous projects intact. |
| Revision planner | src/control-plan.ts | Shared contracts and existing review data. Require explicit decisions on ambiguous sheets and validate transferable markups. |
| PDF engineer | src/control-pdf.ts and PDF helpers in src/organize.ts and src/mark-pdf.ts | Output a new labeled set and stamped superseded archive. Preserve only intended sheets and visible marks. |
| Reference engineer | src/control-links.ts | Derive safe internal links for unique sheet, detail and section targets. Show unresolved references. |
| Independent QA and reviewers | Dedicated tests and separate inspection after integration | Exercise the full construction workflow, privacy, output, geometry, recovery and performance. |

### Phase 6 verification

Separate contributors delivered [planning](src/control-plan.ts), [PDF output](src/control-pdf.ts) and [reference detection](src/control-links.ts). The lead integrated the planner, OCR, session format, recorded files, comparison handoff and interactive preview. Independent testers authored the [geometry](tests/control-plan.spec.mjs), [construction](tests/control-field.spec.mjs) and [output](tests/control-pdf.spec.mjs) suites. Separate privacy and interaction reviewers verified corrections to labels, visibility, matching, canceled workers, focus, mobile navigation and lifecycle issues. The lead added [session tests](tests/control-session.spec.mjs).

## Phase 7 · Visual search

Published v0.8.0 after all 11 criteria and 12 release gates passed. Use [upright paper coordinates](src/symbol-types.ts) for navigation and takeoff. Exclusively owned files in one checkout. No publication by specialists.

| Owner | Scope | Dependencies and acceptance |
| --- | --- | --- |
| Lead | Shared types, raster and worker orchestration, result review and CSV, count conversion and undo, project recovery, UI, documentation and publication | Search across open sources. Isolate private drawings. Require human decisions, avoid duplicates, preserve existing takeoffs. |
| Performance engineer | src/symbol-counts.ts after initial integration, tests/symbol-index.spec.mjs | Keep per-sheet tolerance and atomicity while indexing duplicate lookups. Require independent timings and verification. |
| Pattern matching specialist | src/symbol-match.ts | Pure grayscale matcher. Score normalized similarity, respect rotation and scale settings, deduplicate overlaps and bound the computation. |
| Viewport specialist | src/symbol-canvas.ts and web/symbol-canvas.css | Render native PDF crops and match highlights. Support region selection, pan, zoom, keyboard and touch. |
| Construction fixture specialist | tests/symbol_drawings.py and tests/fixtures.py | Generate original controlled drawings, known centers and distractors independent of the algorithm. |
| Independent QA and reviewers | Own test files and assessments after integration | Verify recall and false positives across symbol categories, search settings, quantity accuracy, report safety, recovery, interaction, efficiency and release. |

### Phase 7 verification

The lead integrated the pattern matcher, viewport and fictional construction fixtures. Separate QA engineers own [geometry and accuracy](tests/symbol-accuracy.spec.mjs) and [field tests](tests/symbol-field.spec.mjs). Independent code, privacy and performance review measured the [indexed conversion](src/symbol-counts.ts), checked it against a brute-force reference and repeated worker startup and disposal tests. Independent UX review exercised zoom, touch, keyboard traversal, filtered pagination and identical filenames. Regression coverage includes [session and export checks](tests/symbol-session.spec.mjs) and [index equivalence](tests/symbol-index.spec.mjs).

The release reviewer identified a numbering risk when adding earlier sheets to an existing register. The lead owns atomic register updates in src/symbol-counts.ts. An independent issue QA engineer owns tests/symbol-register.spec.mjs for sequential exports and project recovery.

## Phase 8 · Workspace and performance

Published v0.9.0 after all 15 criteria and 12 release gates passed. Preserve the classic default layout, accessible tool names, prior project formats and original paper colors. Work in exclusive files in the shared checkout. The lead owns integration and publication.

| Owner | Scope | Dependencies and acceptance |
| --- | --- | --- |
| Lead | src/main.ts, src/workspace.ts, web/index.html, web/workspace.css, documentation and integration | Layout preferences, panel behavior, resizable boundaries, context properties, shortcuts, recovery, toolbar actions and discoverability. Keep settings independent of project data. |
| Performance engineer | Read-only timing baseline then src/viewer.ts and tests/viewer-cache.spec.mjs | Benchmark the 248-page set, revisit, pan, zoom and memory. Improve measured bottlenecks without stale drawings or unbounded retained surfaces. |
| Theme and accessibility specialist | web/theme.css only | Light, system and dark treatments on the shell and all tools. Apply dark mode via html[data-theme="dark"]. Preserve paper and all drawing color semantics. |
| UX and interaction specialist | src/workspace-menu.ts and web/workspace-menu.css only | Pointer, keyboard and touch context menus for stage, sheet rows and tabs using lead callbacks. Respect disabled controls, focus and viewport. |
| Independent inspectors | Separate tests and read-only inspections | Verify keyboard, desktop, tablet, high DPI, layout retention, accessibility, recovery, privacy and performance before releasing. |

### Phase 8 verification

The lead integrated the controls, preferences, save state, recovery guards and [layout checks](tests/workspace-layout.spec.mjs). The viewer engineer added [cache tests](tests/viewer-cache.spec.mjs). Separate testers supplied [construction workflows](tests/workspace-field.spec.mjs), [appearance and accessibility checks](tests/workspace-theme.spec.mjs) and [delayed recovery regressions](tests/workspace-recovery.spec.mjs). Independent engineering and privacy review remeasured the integrated application and verified delayed reads. Independent project recovery review covered multiple windows, failures, toolbar changes, layout resets and opt-in storage.

## Phase 9 · Projects and collaboration

Published v0.10.0 after all 15 criteria and 12 release gates passed. All participants open their own byte-identical PDF. Sharing begins only inside a dedicated review room. Private markups, document bytes, filenames, project names, OCR and issue logs stay local. Use a separate overlay, with explicit copies to private markups. Persist saved workspaces and their organization independently from room access. Ship a static local mode and a separate optional same-origin self-hosted mode. No changes to public hosting.

| Owner | Exclusive files | Dependencies and acceptance |
| --- | --- | --- |
| Lead | src/team-types.ts, src/team.ts, src/team-live.ts, src/team-projects.ts, shared markup handoff extracted from src/symbol-counts.ts, src/session.ts, src/main.ts, web/index.html, web/team.css, tests/team-offline.spec.mjs, scripts/check-review.mjs, build, documentation and release | Define shared requests, responses, geometry and actions before integration. Handle explicit sharing, invitations, document matching, history, conflict UI, threads, offline project organization and import to private markups. |
| Collaboration architect | src/team-model.ts, tests/team-model.spec.mjs | Use team-types. Shared deterministic role and revision checks for local and hosted rooms. Limit and validate inputs. No drawing files or private workspace objects. |
| Drawing and interaction engineer | src/team-board.ts, public navigation accessors in src/mark-editor.ts, web/team-board.css, tests/team-board.spec.mjs | Use team-types, PDF renderer and local geometry. Page-aware drawing preview, zoom, fit, selection and drawing with keyboard or pointer. |
| Transport and privacy engineer | src/team-transport.ts, team-server.mjs, serve.mjs, scripts/check-team.mjs | Use team-types and team-model. Serialize writes, isolate rooms, avoid credential logs and enforce same origin. Loopback, explicit host mode and no remote fallback. |
| Independent inspection wave | New tests and read-only inspections | Separate multi-window and self-host QA, field construction and UX review, privacy, performance and integration review. Verify fixes independently before release. |

### Phase 9 verification

The lead integrated the project index, live room workflow, shared handoff and [interrupted delivery check](scripts/check-review.mjs). The model, board and transport engineers supplied independent modules and focused checks. A separate field tester covered [personal copies and PDF geometry](tests/team-field.spec.mjs). A concurrency tester exercised [multiple participants](tests/team-session.spec.mjs). An independent privacy and code reviewer reproduced interrupted delivery and creation faults and checked both modes. A UX and performance inspector used two windows on a 240-page set, narrow touch emulation and keyboard navigation. The lead owns the [offline regression](tests/team-offline.spec.mjs), integration and all distribution checks.

## Phase 10 · Construction document intelligence

Published v0.11.0 after all 16 criteria and 12 release gates passed. Work on copies of indexed PDF and optional OCR text only. Every finding includes one or more literal source lines using the shared Line contract. References keep a zero-based book index, one-based page and line, print or OCR origin, extracted sheet, revision, section and detail when available. Distinguish retrieved text, suggestions and human decisions. No remote inference or document transfer.

| Owner | Exclusive paths | Interface and exit conditions |
| --- | --- | --- |
| Lead | src/insight-types.ts, src/insight-worker.ts, src/insight-source.ts, src/insight-review.ts, src/insight-output.ts, src/insight-rank.ts, src/insight-compare.ts, tests/insight-core.spec.mjs, src/insights.ts, src/main.ts, web/index.html, web/insights.css, scripts/build.mjs and integration | Coordinate inputs, worker lifecycle, preview, filters, review decisions, editable RFI, handoff, local exports and verification. |
| Construction extraction engineer | src/insight-rules.ts and tests/insight-rules.spec.mjs | extract(lines:Line[], limit:number):Suggestion[]. Recognize submittals, procurement, lead times, responsibility, owner items, possible cost and schedule effects, coordination, constructability, scope and notes from actual evidence. |
| Document intelligence engineer | src/insight-search.ts and tests/insight-search.spec.mjs | search(lines:Line[], query:string, limit:number):Suggestion[] and references(lines:Line[], limit:number):Suggestion[]. Local ranked natural-language queries and drawing, detail and section links. |
| Construction fixture specialist | tests/coordination_drawings.py and tests/coordination-fixture.spec.mjs | Deterministic original Alder Court drawings and short specification PDF plus independent expected results. Coordinate example syntax with engineers. Lead handles generation and distribution. |
| Second wave | Separate review and QA tests | Independent discrepancy comparisons, verification of review-trained local prioritization, source audit and engineering workflow checks. Verify all corrections before release. |

### Phase 10 verification

The lead integrated the worker, literal references, tagged comparison, on-device learning, review decisions, exports, user interface and [core checks](tests/insight-core.spec.mjs). Different specialists implemented construction rules, document search and a separate five-page acceptance fixture. Independent inspections covered [field and export workflows](tests/insight-field.spec.mjs), [resilience and usability](tests/insight-resilience.spec.mjs), privacy, code quality, source accuracy, interrupted transfers, local ranking and latency. The lead coordinates all publication work.

## Phase 11 · Comprehensive integration testing

Published v0.12.0 after all 12 integration criteria and all 12 release gates passed. Preserve the prior matrices and use the [integration criteria](TESTING.md) to authorize a candidate.

| Owner | Exclusive paths | Work and dependencies |
| --- | --- | --- |
| Construction QA | tests/integration-field.spec.mjs | Cross-feature field handoffs, personal review, save and recovery, independent export checks against existing fixtures. Report defects to the lead. |
| Performance engineer | Sheet list and bookmark handlers in src/main.ts, scripts/measure-viewer.mjs and tests/integration-memory.spec.mjs | Reproduce large set resource costs in v0.11.0. Avoid rebuilding the sheet index for a bookmark or during incremental search. Verify thumbnail cleanup and measure the change. |
| Geometry engineer | tests/integration-accuracy.spec.mjs | Independent known dimensions and transforms, including measurement export and scale conflicts. |
| Lead | Project save queue and project dialog in src/main.ts after index handoff, playwright.engines.mjs, src/session.ts, src/session-files.ts, tests/workspace-recovery.spec.mjs, web/team.css, serve.mjs, team-server.mjs, scripts/check-team.mjs, builds, product code unless delegated, release records | Test multiple engines, handle integration fixes, verify the complete matrix and direct publication. |
| Privacy and persistence reviewer | Read only | Independently retest PR-71 and PR-73, review optional host isolation, dependency and file handling boundaries. |
| Accessibility specialist | tests/integration-access.spec.mjs | Independent visual, keyboard, touch and assistive semantics review. Recheck PR-72. |
| Independent code reviewer | tests/integration-save.spec.mjs, otherwise read only | Recheck PR-74, review tests, coordination and all integration changes. |
| Documentation specialist | FIELD-GUIDE.md | Rehearse setup, issue and recovery with the example drawings. Check statements against the actual interface. |

## Phase 12 · Production readiness

Published v1.0.0 after all [eight production criteria](TESTING.md#phase-12-acceptance) and all 12 release gates passed.

| Owner | Exclusive files | Acceptance and dependencies | Status |
| --- | --- | --- | --- |
| Installation engineer | install.mjs, Install.cmd, Start.cmd, tests/install.spec.mjs | Install the complete static package into a dedicated directory, preserve existing versions and projects and verify that the installed viewer launches. No administrator access or registry changes. Coordinate build manifest additions with the lead. | Implemented, six targeted checks and independent manifest-change review passed. Distribution checks passed. |
| Documentation engineer | README.md, OFFLINE.md, FIELD-GUIDE.md, CONTRIBUTING.md | Document actual install, upgrade, recovery, supported browser and measurement workflows and retained limits. Rehearse against the product. | Guides updated, 54 links and installed-copy rehearsal passed. |
| Independent product QA | tests/production.spec.mjs, otherwise read only | Check the previous phase evidence and user requirements. Verify version, offline guide and installed field workflows independently. Report missing functionality and defects. | Earlier 200 criteria audited. Six focused checks passed across three engines. |
| Lead | src/main.ts, web/index.html, web/workspace.css, scripts/build.mjs, scripts/guide.mjs and release records | Integrate visible version and offline field guide, audit prior phase requirements, run validation, direct independent review and publish. | Implemented. Full verification and publication passed. |
| Independent production reviewer | Read only | Review installation, guide rendering, build and Help for correctness and preservation of private files. | PR-82 independently corrected and rechecked. No further blocker found. |

## Local addendum summaries · v1.1.0 released

| Owner | Files and responsibilities |
| --- | --- |
| Distribution engineer | Windows setup, version and edition launchers, CPU runtime build, private manifest, reproducible Windows packages and dependency notices. |
| Inference engineer | Optional loopback bridge, managed CPU process, schema-constrained evidence selection, timing and memory measurement. |
| Comparison engineer | Comparison eligibility, cited evidence, meeting brief, finding review, navigation and report exports. |
| Lead | Verified model manager, Settings, fictional Mill Creek fixture, integration and release decision. |
| Independent reviewers | Rehearse installer and field acceptance, inspect privacy and sources, verify public deliverables before release closure. |

All release assignments are complete. Independent reviewers verified transfer recovery, keyboard interaction, source citations, four clean Windows installation paths, preservation of a v1.0.0 project and cross-version model reuse. The lead verified the deployment, public packages and launchers. See the [release record](PROGRESS.md#v110-release-verification).

## Release validation · v1.1.1 released

The shared validator checks the selected Python environment, both viewer paths and the release artifacts. Independent Windows verification covers fresh installs, offline use and upgrades from v1.1.0. See the [release record](PROGRESS.md#v111-release-record) and [validation requirements](AGENTS.md#required-ci-and-publication-validation).

## Open-source onboarding and unit checks · development

| Owner | Scope | Prerequisites and acceptance |
| --- | --- | --- |
| Lead | Tooling, dependency lock, workflows and integration | Preserve MIT, the existing release gates and browser matrix. Verify a clean installation, lint, formatting and focused tests. |
| Documentation reviewer | README first run and comparison | Match the live viewer and supported local workflows. Preserve release downloads and reference sections. |
| PDF test engineer | Jest tests for drawing review and markup rules | Use synthetic inputs and check both successful and rejected operations. |
| Takeoff test engineer | Jest tests for estimate calculations | Check independent expected quantities and invalid inputs without browser state. |
| Independent reviewer | Read-only review of CI and developer instructions | Identify integration risks before handoff. |

### Onboarding follow-up

| Owner | Scope | Acceptance |
| --- | --- | --- |
| Lead | README comparison, Jest layout, formatting, dependency checks and integration | Keep the existing 16 Jest cases and full browser suite. Verify the demo, MIT license and cumulative patch. |
| Contributor guide editor | CONTRIBUTING.md | Explain the new test location, formatting, dependency checks and static deployment with practical promotion guidance. |
| Workflow reviewer | Read-only audit review | Check that dependency findings and audit failures prevent publication. |
| QA reviewer | Read-only test and configuration review | Confirm Jest isolation, Prettier coverage and preservation of existing checks. |
| Documentation reviewer | Read-only feature review | Verify drawing, markup, comment and version workflows against the app. |
