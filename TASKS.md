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
| Final distribution | Lead | All preceding items | Follow [release gates](RELEASE_CHECKLIST.md). Record public verification before advancing. |
