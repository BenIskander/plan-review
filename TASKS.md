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

Release target v0.3.0. Keep development off main and retain the stable tag and 23 earlier acceptance criteria. The lead coordinates shared types and review.

| Owner | Module boundary | Prerequisite and acceptance |
| --- | --- | --- |
| Geometry specialist | src/automatic.ts | Propose three spaced point pairs from independent drawing evidence. Return no estimate for ambiguous input. Require human review in Align. |
| Image processing specialist | src/analysis.ts | Classify changed regions and render overlays with independent layer visibility, opacity, thresholds and noise rejection. Bound runtime and respect coverage. |
| Report specialist | src/reports.ts | Export tabular findings and annotated raster PDF pages with IDs, source references and alignment evidence. Handle skipped pairs. |
| Lead | Shared types, worker, pairing policy, comparison dialog, batch orchestration and integration | Reuse the existing transform and mask. Keep all suggestions reviewable. Skip unverified or ambiguous pairs in batch. |
| Independent QA, field and code reviewers | Acceptance and regression checks | Reopened reports, checked cancellation, changed settings during preview, exercised narrow screens and reopened 0.2.0 projects. |
| Landmark and report engineers | Frame rejection and eager image embedding | Addressed independent findings PR-11 and PR-13. See [defect evidence](BUGS.md). |
| Lead | Integration and release | Require all [17 checks](TESTING.md) and [12 release gates](RELEASE_CHECKLIST.md). |
