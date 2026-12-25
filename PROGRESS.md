# Development progress

Read [AGENTS.md](AGENTS.md) before beginning a cycle. The sole authority for release status is the actual Git tag, public release and verified deployment. The [roadmap](ROADMAP.md) and [tasks](TASKS.md) track scope and ownership.

## Open-source onboarding · local development

The [onboarding work](TASKS.md) adds an illustrated first run, source setup, contributor and static preview guidance, Jest coverage, ESLint, scoped Prettier checks and a read-only workflow for every push and pull request. Documentation, review and takeoff test authors worked independently. Final review identified stale compiled tests and incomplete hosted workflow checks. The unit command now clears its own output and the release helper checks both workflows for the same main commit. The MIT license and existing release downloads are unchanged.

Windows development checks passed with Node 24.24 and Python 3.13. A locked install and npm audit reported zero known vulnerabilities. The lock uses overrides for Jest's transitive glob and minimatch dependencies. Recheck those pins on Jest upgrades. Quick validation passed lint, formatting, 16 Jest cases, 22 model tests, 20 CI and evidence tests and strict TypeScript. A browser run against `npm run dev` opened A-101, exercised all four viewing modes and matched the reference CSV.

Full validation of the initial onboarding commit `910c2a8` also passed 19 Python tests, the build, both private host checks and 390 Chromium executions across the two URL paths. The follow-up compares four Bluebeam workflows, moves the same 16 Jest cases to [the Jest directory](__tests__), integrates Prettier with ESLint and requires a fresh dependency audit for CI and release verification. Quick checks passed with 22 model tests and 21 CI and evidence tests, including simulated audit failures.

Check the full validation receipt for the final commit before integration. Verify both [hosted workflows](https://github.com/BenIskander/plan-review/actions) for the exact main commit and compare the published viewer with the tested build. Onboarding does not change the download version.

## v1.1.1 release record

This patch retains the drawing toolbar's narrow-width and wider-font behavior and adds shared validation, selected-Python consistency, source-bound artifact checks and independent Windows release evidence. Project formats 1–6, application functions, the pinned Node/CPU runtimes and Qwen3 model remain unchanged. The current downloads and badge identify v1.1.1; historical release records below remain intact.

The [v1.1.1 release](https://github.com/BenIskander/plan-review/releases/tag/v1.1.1) carries the final tested commit, checksums, fresh clean-install and actual v1.1.0 upgrade results, configured model-choice and offline evidence, reports and deployed-site verification. Those results are recorded only after the checks complete. Prior production or CI passes do not certify these new release archives. Preparation preserves previous public downloads and local source/model caches.

## v1.1.0 release verification

The [v1.1.0 release](https://github.com/BenIskander/plan-review/releases/tag/v1.1.0) ships source-linked summaries of one original plan set and one incoming addendum. The recommended Windows installer offers an optional download of Qwen3-1.7B. Full Offline includes the model. The [live viewer](https://beniskander.github.io/plan-review/) and Standard package generate the evidence register locally. Ben Iskander maintains this project.

- [Release commit](https://github.com/BenIskander/plan-review/commit/73f4820cef56a8181cb4989b67cbbead3cdaf3f6) · [development CI](https://github.com/BenIskander/plan-review/actions/runs/49968650046) · [main CI and Pages deployment](https://github.com/BenIskander/plan-review/actions/runs/49970405489) · [public download checksums](https://github.com/BenIskander/plan-review/releases/download/v1.1.0/SHA256SUMS.txt).
- Five Python reference checks, 22 model-management checks, lint, strict types, the production build and both host scripts passed. Source Chromium passed 390 root/prefix executions. The packaged Standard viewer passed 195 Chrome and 195 Edge executions. Firefox and WebKit passed 84 representative executions.
- Four fresh Windows 11 x64 guests exercised the recommended download, an existing external model, Skip and Full Offline. Offline portable use, installed use and launch after moving the extracted folder passed. After the real opt-in download the guest was disconnected. Restart and reinstall preserved the pinned GGUF hash, size and modification time. A separate clean upgrade test opened the actual v1.0.0 project and preserved all 158 previous version files, the bookmark, markup and pixel-identical annotated PDF. Cross-version AI reuse used a private version-marker fixture because v1.0.0 shipped without a model.
- Independent stock Edge review accounted for every incoming page in the five-page Alder Court and six-page Mill Creek issues. Independent PDF and CSV readers verified 551 page citations across eight workflows and reopened all 16 PDFs and 16 CSVs. These are controlled fictional sets. They do not establish a population-wide accuracy rate.
- On the 32 GiB Ryzen AI MAX+ 395 host, simultaneous installer rehearsals measured 1.35–1.96 seconds for first launcher handoff and 4.31–5.94 seconds for two-item generation. An instrumented native process peaked at 2.40 GB working set. The clean guests shared the host CPU and had 8 GiB configured. The disconnected Full Offline guest measured 5.79 seconds portable, 5.09 installed and 5.63 after moving the extraction. A disconnected cross-version cache-reuse probe took 2.63 seconds.
- Deployment 8621546585 passed 195 signed-out browser scenarios. All 163 served files matched the frozen viewer, allowing for line endings in the Markdown offline guide. A separate Edge session followed A-101 to original page 5 and exported a readable PDF and CSV. Anonymous downloads matched every published SHA-256, archive CRC and extracted file. Windows Setup installed from its real download, installed and portable Full Offline ran native inference, and both Standard launchers opened the field guide and generated the five-sheet evidence register. On the publicly downloaded Windows editions, independent readers reopened another four PDFs and verified 140 citation rows.

The next proposed minor milestone is comparing multiple ordered addenda. Start with sheet identity across issue dates and a reproducible three-issue fixture that includes a duplicate, a held scan and a later written directive. Keep trade-specific reports as a separate future milestone. The historical checkpoints below describe earlier builds.

## Phase 1 · v0.2.0 published

The original release was v0.1.0. Initial candidate 42c5f25 passed [CI](https://github.com/BenIskander/plan-review/actions/runs/49735079177), 18 live browser scenarios, a comparison of all 66 deployed files and tests on the extracted ZIP. Independent inspection subsequently found defects. This first candidate is superseded. Use the corrected release only.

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

All 23 Phase 1 criteria have passing evidence. Seven specialist agents took part across successive waves, including a separate release auditor. Local lint, strict type checks, the production build, five Python tests and all 46 Chromium executions passed. Pan and zoom inspection measured a maximum 0.0181 CSS pixel anchor drift over nine wheel events. A 432 pixel drag exposed 312 pixels beyond the detailed tile in the earlier candidate. Independent frame inspection verified that a retained preview covered the entire gap in the correction. A mode switch at high zoom can show temporary hatching until a full view is available.

### Published verification

- [v0.2.0](https://github.com/BenIskander/plan-review/releases/tag/v0.2.0) points to [50ff437](https://github.com/BenIskander/plan-review/commit/50ff437158b6347d74928caf38a70f012722f715). All 23 Phase 1 criteria and 12 release gates passed. [CI and Pages](https://github.com/BenIskander/plan-review/actions/runs/49737883188) passed 46 browser runs on Linux and deployed the corrected candidate. The final local runs took 421 ms and 373 ms to first frame on the 248-page fixture. CI measured 841 ms and 845 ms.
- All 67 deployed files matched the local build after normalizing text line endings. All 23 signed-out browser cases passed at the [live site](https://beniskander.github.io/plan-review/). The extracted package also passed in Chromium, Chrome and Edge on Windows. Both Windows launch paths passed using a browser harness in place of the desktop handoff.
- Downloaded the [public ZIP](https://github.com/BenIskander/plan-review/releases/download/v0.2.0/plan-review-v0.2.0.zip) and checksum anonymously. SHA-256 `532a86266e3f2ba846a6df836e36d4d8c81c4ff7da7114de12cb0ca651d8fae8`. All 67 files matched byte for byte and 23 browser cases passed again. Physical printing and hardware tablet operation remain manual field checks.
- Refresh any old demo tab and recreate PDF extracts from pre-release builds. The corrected version omits link destinations and checks for hidden page objects. Static extraction is unsuitable for redaction.

## Phase 2 · v0.3.0 published

All [17 comparison criteria](TESTING.md) have passing evidence alongside the 23 previous criteria. See the release evidence below.

- Geometry, change analysis and PDF engineers built proposals, classification and reports. The lead connected the viewer, comparison worker, batch and controls. Independent field, QA and code reviewers challenged matching, memory, UX and persistence. Further specialist fixes are recorded in [BUGS.md](BUGS.md).
- The first complete pass had 63 successes in 66 executions. Two failures exposed the half-pixel pane offset. A newly expanded border test also caught an old build. After the corrections, a fresh install, lint, strict types, build, five Python tests and all 66 local Chromium executions passed without retries. The 248-page import took 471 and 418 ms to first frame. Independent touch checks gave 0.000 pt error at ten viewport sizes.
- The rotated fixture recovered −14.036243° and scale 1.212678. A shifted plan with a fixed border, split frame, double border or title strip no longer produced a proposal. Inspect every suggested pair. Similar layouts can still mislead a geometric match.
- Independent analysis checked 400 synthetic masks. Default A-101 produced 12 regions on the local build. The PDF reader compared all decoded image pixels against the preview. A synthetic 14-pair batch took 3.524 seconds locally to generate 16 PDF pages including the index. These measurements do not predict large-scan performance.
- Six 1834 × 1310 overlays retained 43,245,720 decoded RGB bytes with deferred embedding. Eager embedding peaked at 7,207,620 bytes and retained zero at save. This metric covers the image embedder, excluding compressed data and other browser memory.
- Two reviewers saved a project with v0.2.0, switched builds on the same origin, and reopened it. A saved hold, bookmark, manual note, alignment and tolerance were retained. One review CSV matched all 858 characters. Batch export skipped the held revision. Requests during an independent batch remained local to the serving origin.

An independent distribution audit caught a missing register warning on individual comparisons (PR-16). The extended regression failed on both Chrome and Edge against the first local ZIP. Discard that candidate for distribution. The corrected build keeps the warning in the viewer, CSV and both PDF pages, even when the sheet is held.

### Published verification

- [v0.3.0](https://github.com/BenIskander/plan-review/releases/tag/v0.3.0) points to [c148256](https://github.com/BenIskander/plan-review/commit/c14825694ff383bacaaad34671dd2d98917acb56). All 17 Phase 2 criteria and 12 release gates passed. [CI and Pages](https://github.com/BenIskander/plan-review/actions/runs/49742082589) passed. The prior tags remain intact.
- The corrected source passed five Python tests, lint, strict type checks, build and 66 Chromium executions on Windows and again on Linux. Final local import times for the 248-page synthetic fixture were 402 and 380 ms. The extracted archive passed 33 tests each in Chromium, Chrome and Edge. The register warning remained in both pages of the individual PDF and in the CSV. The Alder Court batch index and clouded drawing were visually checked.
- The [live site](https://beniskander.github.io/plan-review/) passed all 33 signed-out cases. All 74 files matched after normalizing text line endings. An anonymous [download](https://github.com/BenIskander/plan-review/releases/download/v0.3.0/plan-review-v0.3.0.zip) matched the published checksum and all 74 extracted files. SHA-256 `0f7f367602852541424f2206bd92fcfd1d7bf794c61eb8adbc3726be1755ad03`. Repeated all 33 tests on that download. Tested the Windows launchers by directing the desktop handoff URL to a clean browser.
- Check the source sheets before relying on change suggestions. See the [comparison guide](README.md) for coverage, filters, simplified PDF text and image limits. Markups, scale calibration, physical printing and hardware tablet verification remain outside these results.

## Phase 3 · v0.4.0 published

The [28 markup criteria](TESTING.md) extend the 40 previous checks. The lead integrated the page model, validation, history, tool library, properties, recovery and viewer. Separate specialists built interactive drawing, SVG rendering and PDF input/output. Independent engineers tested the tools, release package requirements, PDF results, field workflows, privacy and migration.

- The editor and main viewer were checked at four rotations and three zoom levels. Maximum rectangle position error against independent projection was 0.000052 CSS pixels in the editor and 0.00151 pixels in the viewer. A 604.8 by 216 paper-point diagonal displayed 642.21 pt. These results describe paper coordinates only.
- Sixteen tools passed appearance and round-trip checks. The PDF tests used a known color in each corner of an image. Under four rotations, two values of UserUnit and nonzero crop offsets the expected bounds at 2× were within one pixel. An independent parser examined annotations, flags and streams after edits, flattening and deletion. See the [defect register](BUGS.md) for earlier failures.
- The field reviewer exported a synthetic 240-page set with 128 marks in 2.328 s editable and 2.265 s flattened on Windows. The outputs had 128 and zero stamps respectively. A previous attempt timed out during concurrent rebuilding. These measurements are for the sample only. The first complete local suite passed 94 browser executions before adding the dedicated circle regression.
- On the same browser origin a project saved with v0.3.0 retained its bookmark, hold, note, alignment, 1.4 pt tolerance and all 847 review CSV characters. A rectangle and locked note survived the upgrade. The older viewer refused to read the version 2 project. A stale tab could not overwrite it.
- File operations and SVG rendering use local resources. External rewrites can keep stamps native without editable controls. Inspect dense labels and image quality. Never assume page extraction or flattening removes confidential information.

All 28 acceptance rows have passing evidence. A clean install, lint, strict type checking, production build and five Python tests passed. A Windows lock interrupted one rebuild. The retry succeeded. After adding separate checks for Shift-constrained circles and rotated bounds the local suite passed all 98 browser executions without retries. Independent checks verified clip prevention at all four edges on both Chromium and Edge.

### Published verification

- [v0.4.0](https://github.com/BenIskander/plan-review/releases/tag/v0.4.0) points to [c851ad4](https://github.com/BenIskander/plan-review/commit/c851ad42fb00a2ef6a3b801e386d5fa2b75615ed). All 28 Phase 3 criteria and 12 release gates passed. [Linux CI and Pages](https://github.com/BenIskander/plan-review/actions/runs/49747514189) passed. The prior releases remain available.
- The final build passed five Python tests, lint, strict type checks, build and 98 Chromium executions on Windows and separately on Linux. First frame on the synthetic 248-page fixture took 467 ms at root and 434 ms at the project path. The candidate ZIP passed all 49 tests in each of Chromium, Chrome and Edge. Both Windows launch paths passed with a clean browser substituting for desktop handoff.
- [The live viewer](https://beniskander.github.io/plan-review/) passed 49 signed-out tests. All 84 deployed files matched after text line ending normalization. The [public ZIP](https://github.com/BenIskander/plan-review/releases/download/v0.4.0/plan-review-v0.4.0.zip) and checksum were downloaded anonymously. SHA-256 `fbbeaa3b0b1d682bc61cb732365a8f76912677518c35fb0ba4ee328056b9577f`. All 84 extracted files matched and 49 tests passed again.
- The earlier project format remains readable. Save through Projects for recovery. Dimensions remain paper values or manual text, without takeoff calibration. The PDF organizer requires a reopened flattened copy to include Plan Review marks. Physical prints and hardware tablet verification remain manual field checks.

## Phase 4 · v0.5.0 published

All [24 Phase 4 acceptance checks](TESTING.md) have passing local evidence. Eight specialists worked in three concurrent slots across implementation and independent verification. The lead integrated the editor, project versioning, quantity workflows and release.

- A clean install, lint, strict TypeScript, production build, five Python tests and 122 Chromium executions on Windows passed without retries. The 248-page test reached first frame in 412 ms at root and 413 ms at the project path. An earlier full run passed 116 of 118 executions. The import test was matching hidden Cancel buttons. Scoping both clicks to the import dialog retained the failed-file and original-data assertions. Targeted tests and the subsequent full suite passed.
- A-101 calibrated at 90 ft verified an independent 30 ft dimension and 630 ft² room. With 10% waste and 24 ft² per box, 29 boxes at $68.50 yielded $1,986.50. A 6 in slab less a 4 × 3 ft opening yielded 144 ft³. With waste, six whole cubic yards at $185.255 yielded $1,111.53. Independent readers parsed the CSV and Excel XML. No desktop Excel test was performed.
- Separate math checks included 50,000 segment versus viewport classifications, 6,000 rotated footprints, 2,040 decimal spacing cases and 30,000 signed formula comparisons. Maximum volume error against the independent synthetic reference was 9.1 × 10⁻¹² ft³. The [defect register](BUGS.md) tracks rounding, duplicate counting, changed units, input privacy, recalculation and mobile layout fixes.
- Nine screen sizes, five touch workflows and 12 integrated rotation and zoom combinations passed. Maximum known 10 ft line discrepancy was 0.0000068 ft. In one E-201 sample, 500 count placements took 11.606 s. Median pointer handler time rose from 3.9 ms for the first hundred to 23.5 ms for the last hundred. Dense labels and redraws warrant future work. Hardware tablets and physical print accuracy still need field checks.
- Both earlier payloads opened and saved with takeoffs. The v0.4.0 build refused the newer format. Stale writers stopped without altering saved quantities. Four malformed records failed safely. Fresh local contexts found no unexpected transmissions or estimate content in the two exported markup PDFs. Closed controls released private form contents and references.

### Published verification

- [v0.5.0](https://github.com/BenIskander/plan-review/releases/tag/v0.5.0) points to [41cba13](https://github.com/BenIskander/plan-review/commit/41cba131219520f6624d8b770445807525a8d70e). All 24 Phase 4 checks and 12 release gates passed. [Linux CI](https://github.com/BenIskander/plan-review/actions/runs/49753122020) passed the Python reference, install, lint, types, build and 122 Chromium executions. The 248-page first frames took 1,067 and 989 ms on that runner.
- The extracted candidate passed 61 browser tests in each of Chromium, Chrome and Edge. All 92 [deployed files](https://beniskander.github.io/plan-review/) matched after normalizing text line endings. An initial signed-out test timed out waiting for the drawing at startup. Three new sessions loaded A-101 in 1,451–1,462 ms. A full two-worker rerun passed 61 of 61 without changes to the application, assertions or timeouts. The initial timeout’s cause is unconfirmed.
- Anonymous HTTPS [download](https://github.com/BenIskander/plan-review/releases/download/v0.5.0/plan-review-v0.5.0.zip) and checksum matched SHA-256 `26123a7d29c48d149f38ded9a996630119d38380b027e324431eafdc350f1fec`. All 92 extracted files matched, and all 61 browser tests passed again. Both Windows launcher paths delivered working loopback URLs via an automated browser standing in for the desktop handoff. The estimates stay separate from exported drawing PDFs. Review material quantities, field dimensions, rates and precision warnings before ordering.

## Phase 5 · v0.6.0 published

All [22 Phase 5 criteria](TESTING.md) have passing local evidence. Three implementation specialists and four independent reviewers contributed across three concurrent slots. The lead integrated project storage, issue properties, discussion, sheet navigation and release tooling.

- Windows clean install, lint, strict types, build, five Python tests and 146 browser executions across both local paths passed without retries. The 248-page fixture reached first frame in 430 ms and 425 ms respectively. Six viewport switches exercised touch interactions. Four viewport sizes passed keyboard checks. A physical tablet remains untested.
- The 500-mark sample retained all entries over eight rapid reopenings. Through layout, median and 95th percentile times were 10.8 and 23.9 ms over ten register openings, 8.2 and 10.7 ms for 90 results page changes and 8.5 and 11.9 ms for filtering. This is a local synthetic measurement.
- Independent readers verified multipage PDF continuation and typed spreadsheet reports. Two filtered punch items totaled $92.30. A 13-field edit changed the issue sheet label to A-101.B and total to $6.25 without changing the A-101 source. Layer visibility, shared boundaries and moving leaders were checked separately. Updated screenshots use fictional examples.
- A saved v0.5.0 estimate still showed 30 ft at $5 per foot after upgrade. Inspecting the register retained format 3. The first report or edit committed stable numbers to format 4. Older viewers refused the newer data, stale writes stopped and all nine damaged records failed safely. Drawing PDFs excluded issue details. The [defect register](BUGS.md) documents corrections and retests.

### Published verification

- [v0.6.0](https://github.com/BenIskander/plan-review/releases/tag/v0.6.0) points to [200ebed](https://github.com/BenIskander/plan-review/commit/200ebede23fa4362144f856d3c905a1100fe779d). All 22 Phase 5 checks and 12 release gates passed. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49759168000) passed the Python reference, install, lint, type checks, build and 146 Chromium executions. First frame measurements were 844 and 837 ms on the 248-page fixture.
- The extracted candidate passed 73 browser checks in each of Chromium, Chrome and Edge. The [live app](https://beniskander.github.io/plan-review/) matched all 101 files after normalizing text line endings and passed 73 signed-out browser tests.
- The anonymous [ZIP download](https://github.com/BenIskander/plan-review/releases/download/v0.6.0/plan-review-v0.6.0.zip) matched the published checksum `bb7d33bff4f48dee0353a611978f1d6e8c0f221b2ce74790da428e829cabeea2` and all 101 files. The downloaded build passed the same 73 tests. Both Windows launcher paths passed with a test browser receiving the generated loopback URL. Physical tablets and desktop Excel were not tested. Use CSV or XML when exact searchable non-Latin text is needed. Reports include all fields and comments of matching rows.

## Phase 6 · v0.7.0 published

This release follows v0.6.0 and implements all 17 [document control checks](TESTING.md) on the development/document-control branch. See the [defect register](BUGS.md) for corrections and [tasks](TASKS.md) for responsibilities.

### Engineering and inspection

- Nine native specialists worked in waves of up to three. Revision planning, PDF assembly and spatial references used separate modules. Independent geometry, PDF and construction engineers wrote tests. Privacy, interaction and distribution reviewers examined recovery, rendered outputs, performance, mobile controls, documentation and package readiness. The lead handled integration, interactive preview, versioning, OCR and publication.
- Matching now holds controlled labels that conflict with printed title blocks. A hidden alternate reproduced on an assembled PDF led to a safe refusal for optional-content catalogs. Delayed recognition no longer overwrites an approved result. Repeated Escape and a native close now release old tasks and handlers before a new tab can issue drawings. See PR-39 through PR-46.
- Independent geometry checks across 3,240 cases (6,480 endpoints) measured a maximum error of 1.53 × 10⁻¹² paper points. Independent PDF inspection checked reordered output, labels, exact destinations and decoded editable and flattened appearances.
- On a Windows development build in Chromium at 1440 × 900, five previews of 240 current sheets and one superseded page took a median 839.4 ms to show the first canvas. Fifteen distributed jumps took a median 27.6 ms. Eight open/close cycles left no detached preview canvases. Main-thread post-collection JavaScript heap measured 6.87 MB after the first close and 7.21 MB after the eighth. This is a local observation, excluding GPU and worker memory.
- Compatibility includes payload versions 1–5. Use a static drawing when exporting a layered CAD source. Controlled labels travel through internal versions and projects. PDF imports alone read the printed title block. Scans need manual review. Preserve independent backups.

### Candidate verification

All 17 acceptance rows passed locally. The clean Windows build passed installation with lifecycle scripts disabled, five Python reference checks, lint, strict type checks, fixture generation and 180 Chromium executions (90 scenarios at both paths). The 248-page fixture reached its first frame in 443 and 432 ms. The production dependency audit reported no known vulnerabilities. No new runtime packages were introduced. The output audit checked 119 tracked files and 110 build files including worker, license and sample hashes.

### Published verification

- [v0.7.0](https://github.com/BenIskander/plan-review/releases/tag/v0.7.0) points to [2233728](https://github.com/BenIskander/plan-review/commit/223372817acfd8666af3592201becf183eeddef2). All 17 Phase 6 acceptance criteria and 12 release gates passed. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49767983933) passed all five Python checks, install, lint, strict types, build and 180 Chromium runs. The 248-page fixture reached first frame in 848 and 853 ms.
- The extracted candidate passed 90 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8595927026 matched all 110 files after normalizing text line endings. The [live app](https://beniskander.github.io/plan-review/) passed 90 signed-out tests. A separate visual check of the hosted 13-sheet Alder Court issue followed the index link to A-101 and found 109 links with no unresolved references in that selection.
- The anonymous [public download](https://github.com/BenIskander/plan-review/releases/download/v0.7.0/plan-review-v0.7.0.zip) matched SHA-256 `6618dd332d7c2fe5076e326f046b9a552746078e4b528b169cb202c623cfd84c` and all 110 extracted files. It passed 90 Chromium scenarios. Both Windows launcher paths passed with the loopback URL handed to a test browser. Physical tablets, printing and the default desktop browser handoff remain unverified.

## Phase 7 · v0.8.0 published

This release follows v0.7.0 and implements local visual search, review decisions, filtered navigation, CSV reporting, and conversions to markup or estimate counts. It includes two fictional Alder Court exercise sets. The same project formats 1–5 remain supported. No new packages.

- The lead coordinated ten specialist assignments across matching, viewport, fixtures, recall, construction workflows, UX, engineering and privacy review, spatial indexing, release audit and issue regression testing. See [tasks](TASKS.md) and [resolved findings](BUGS.md).
- The controlled 87% quarter-turn, 75–125% size sweep found 60 of 60 expected symbols, zero other matches and none of 20 deliberate lookalikes. The maximum center error was 1.162 paper points. A 70% search admitted a different valve. Rejecting it left exactly three circles and three Measure items. Verify field quantities and scope against the source and its revision.
- In Chromium, an independent 100-page search of alternating copies of the two Set A sheets with the door sample at original size and orientation found 150 of 150 expected hits in 3.846 seconds. Eight cancellation and disposal cycles returned to two baseline PDF workers, no search canvases and 98 listeners. No external document requests were observed.
- In the three-run Chromium benchmark on a synthetic 5,000-item sheet, the median preparation and application time to both destinations fell from 1,196.7 to 34.3 ms with per-sheet spatial indexing. Repeating the batch skipped 10,000 outputs in a median 6.0 ms, previously 1,131.4 ms. All 4,850 randomized decisions agreed with a separate calculation. Results apply to the measured development build and machine. See the [benchmark protocol](TESTING.md).
- Independent inspection caught an issue numbering defect after the first 206 browser checks passed. The reproducer exported a Service door as #2 on MEP-302, then counted a Lab door on MEP-301. Previously the Lab door took #2. After correction all four issue exports agreed through recovery. An invalid register on the second revision also leaves both drawings untouched.

### Candidate verification

All 11 criteria passed locally. The clean Windows run passed installation with lifecycle scripts disabled, five Python reference cases, lint, strict types, production build, fixture generation and 210 Chromium executions (105 scenarios at two paths). First frame on the 248-page fixture took 406 and 404 ms. The production dependency audit reported no known vulnerabilities.

### Published verification

- [v0.8.0](https://github.com/BenIskander/plan-review/releases/tag/v0.8.0) points to [87ed5ca](https://github.com/BenIskander/plan-review/commit/87ed5cae37008c09dcfafa07b963e92bc81a83c4). All 11 Phase 7 acceptance criteria and 12 release gates passed. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49776273622) passed installation, five Python checks, lint, types, build and 210 Chromium executions. First frame on the 248-page fixture took 872 and 851 ms. The preflight source and distribution audit covered 138 tracked files and 122 built files.
- The extracted candidate passed 105 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8597062156 matched all 122 files after text line ending normalization. The [live app](https://beniskander.github.io/plan-review/) passed 105 signed-out scenarios. A separate visual check searched the four supplemental sheets for doors. It found 12 suggestions, recorded one acceptance and one rejection and generated no page errors or requests to other sites.
- The anonymous [public download](https://github.com/BenIskander/plan-review/releases/download/v0.8.0/plan-review-v0.8.0.zip) matched SHA-256 `0d73d09a6813795746701b1e7f82fc1a78f1f25f6d3ef7561b9505ba75f1ffa8` and all 122 extracted files. It passed 105 Chromium scenarios. Both Windows launcher checks passed with a test browser receiving the loopback URL. Physical touch devices, actual default-browser handoff and printed drawings remain unverified. Search decisions are transient. Export the CSV before closing search and save a project for converted counts.

## Phase 8 · v0.9.0 published

This release follows v0.8.0 and implements workspace customization, resizable panels, context menus, light and dark appearance, accessible shortcuts and save feedback, and bounds repeated drawing work. Eight specialists contributed in waves alongside the lead. See [tasks](TASKS.md) and [defects](BUGS.md).

- In an independent integrated Chromium comparison against v0.8.0, median page revisits fell from 16.9 to 0.4 ms and 21 alternations used two fit canvases instead of 21. Median short pans fell from 104.6 to 3.1 ms. The 248-page import median was 308.1 ms before and 313.7 ms after. Long pans were 105.5 and 104.6 ms. These results support faster repeated views and short pans only. See the [controlled protocol](TESTING.md).
- At fit the cache can retain one extra preview (1,858,176 pixels in this exercise). At high zoom both versions retained 1,858,176 preview pixels and 3,714,320 detail pixels. Post-collection main JS heap was 4,458,256 and 4,535,876 bytes, excluding workers, GPU and backing stores. After 1, 4 and 9 cycles of imports, tool changes and replacement with the example, the integrated build returned to two PDF workers, 159 listeners and no detail preview.
- No external document requests or browser storage writes before opt-in were observed across ten benchmark runs. Appearance preferences store only validated UI settings, independently of project formats 1–5. Two-window checks preserved unrelated preferences and stopped stale project edits. A delayed read reproducer initially switched the underlying drawing after cancellation. Two independent checks verified the corrected editor, persisted markup through editor reopening and a successful retry.
- Tablet and phone tests exercised touch emulation, 2× density, hidden focus targets, pinned toolbar widths and OS theme changes. The paper pixels remained unchanged across the tested themes. Physical touch devices and screen reader use remain unverified.

### Candidate verification

The corrected candidate passed all 15 criteria locally. The clean Windows run passed installation with lifecycle scripts disabled, five Python reference cases, lint, strict types, production build, fixture generation and 246 Chromium executions (123 scenarios at two paths). First frame on the 248-page fixture took 437 and 429 ms. The production dependency audit reported no known vulnerabilities.

### Header correction

The [first Linux run](https://github.com/BenIskander/plan-review/actions/runs/49783284881) passed 244 of 246 checks. The saved-project toolbar clipped Full screen at 320 px on both hosting paths. Deployment was skipped. Reproduction with wider fonts showed that the save indicator could also obscure a pinned tool without extending the page. The correction uses accessible icons, a minimum width for the pin strip, additional viewport cases and actual hit tests.

### Published verification

- [v0.9.0](https://github.com/BenIskander/plan-review/releases/tag/v0.9.0) points to [c1b6d16](https://github.com/BenIskander/plan-review/commit/c1b6d16a4b79089cc9924114d6ecc145f7c3f78a). All 15 Phase 8 criteria and 12 release gates passed. The corrected [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49788254300) passed installation, five Python checks, lint, types, build and 246 Chromium executions. First frame on the 248-page fixture took 883 and 881 ms. The release audit covered 149 tracked files and 127 built files.
- The extracted candidate passed 123 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8598664624 matched all 127 files after text line ending normalization. The [live demo](https://beniskander.github.io/plan-review/) passed 123 signed-out scenarios. Separate visual checks covered the eight-action drawing menu, compact navigation, dark mode and A-101 properties at 280% zoom. The theme and panel survived a reload. No page errors or requests to other sites occurred.
- The anonymous [public download](https://github.com/BenIskander/plan-review/releases/download/v0.9.0/plan-review-v0.9.0.zip) matched SHA-256 `19b5b312be034d1cbffa63aa34b8ac59925ff2c43a137ffc227641a774c95c3d` and all 127 extracted files. It passed 123 Chromium scenarios. Both Windows launcher checks passed with a test browser receiving the loopback URL. Actual default-browser handoff, physical touch screens and printed drawings remain unverified. Keep independent backups of all saved projects.

## Phase 9 · v0.10.0 published

This release follows v0.9.0 and implements the 15 [Phase 9 checks](TESTING.md) on development/project-collaboration. See [ownership](TASKS.md) and [defects](BUGS.md).

- Named projects support job grouping and filtering. Personal projects retain versions 1–5. Review rooms are separate, opt-in and scoped to a single SHA-256 matched PDF. Participants open their own files. The supported shared tools are revision clouds, boxes and arrows with threads, status, activity, conflict resolution and revision restoration. An explicit handoff creates a private editable copy. Rooms never automatically synchronize personal documents, private markups or issue fields.
- The static site uses only local browser storage for rooms. A separate optional loopback host supports separate profiles and trusted network deployments. Hosted rooms use RAM only. Role codes confer access, names are self-reported and no production HTTPS service was deployed. The proxy contract was tested with synthetic headers on loopback. Preserve owner codes and individual project backups.
- Independent testing reproduced two problems with the first private handoff. Undo could remove an existing shape and an earlier sheet could take an issued ID. The shared staging path passed both regressions. A 42 × 30 inch exported rectangle matched expected position and dimensions within 0.1 pt in pypdf. Case-insensitive locked layers stopped the copy. An acknowledged room closure now closes the owner's panel once. Unclaimed hosted creates expire after 60 seconds. Simulated lost responses, replay, two-window conflicts, revocation and interrupted delivery passed independent checks.

### Phase 9 observations

A fresh Chromium profile used two 1440 × 900 windows on the same loopback origin. Opening the 240-page fixture alone took 325.5 and 313.2 ms from Open set to first ready frame. Entering the room took 134.5 ms to create and 66.3 ms to join. On E-240 the observer waited 150, 300, 450, 600 and 750 ms after the preceding arrival before sending the next reply. Send to peer discussion updates took 699.3, 699.9, 540.7, 387.2 and 250.7 ms (median 540.7 ms). The 4800% view used 4,666,164 backing pixels across two canvases. Closing both panels released the canvases and produced no room database opens in the next 3.35 s. These are local samples. Network latency varies. Touch tests used emulation.

### Candidate verification

All 15 criteria passed locally. The clean Windows run passed installation with lifecycle scripts disabled, five Python reference cases, lint, strict types, production build, fixture generation, both optional host checks and 274 automated executions (137 scenarios at each of two paths). First frame on the 248-page fixture took 471 and 427 ms. The production dependency audit reported no known vulnerabilities.

### Published verification

- [v0.10.0](https://github.com/BenIskander/plan-review/releases/tag/v0.10.0) points to [a23a43d](https://github.com/BenIskander/plan-review/commit/a23a43d57fc11d28a3774ceefbbacb9f2b75f9e4). All 15 Phase 9 criteria and 12 release gates passed. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49797602400) passed five Python checks, installation, lint, types, build, room service checks, hosted UI tests and 274 automated executions. First frame on the 248-page fixture took 889 and 896 ms. The release audit covered 168 tracked files and 139 built files.
- The extracted candidate passed the two service scripts, launcher and 137 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8599976152 matched all 139 files after text line ending normalization. The [live demo](https://beniskander.github.io/plan-review/) passed 137 signed-out scenarios. Two windows reviewed a cloud on A-101 and exchanged a reply. Show located the selected opening at 352%. Closing the room disconnected the second participant. There were no POST requests, external requests or script errors.
- The anonymous [public download](https://github.com/BenIskander/plan-review/releases/download/v0.10.0/plan-review-v0.10.0.zip) matched SHA-256 `0caec77395abe13bca7c42e5634c822a5c3e046944278bac14992b06a72cb689` and all 139 extracted files. It passed 137 scenarios under Chromium, both local and hosted service scripts and two Windows launcher checks with a test browser receiving the loopback URL. Physical touch devices, actual default-browser handoff and printed drawings remain unverified. Use local rooms only on trusted devices and keep private hosted sessions behind network access controls.

## Phase 10 · v0.11.0 published

This release follows v0.10.0 and implements all 16 [Phase 10 criteria](TESTING.md) on development/document-intelligence. Read [tasks](TASKS.md) for ownership and [defects](BUGS.md) for reproductions. This is an English text review tool. A finding is a suggestion with one or more literal source lines. No external inference, paid model or document transfer is involved.

- Practice drawings and specifications generate ten reference checks, including two missing details. AP-17 has a 24 vs 30 inch discrepancy on A-601 and M-401. AP-18 agrees. The development set returned the expected top excerpt for 18 queries and no hit for two negatives. It is a regression set used during development. It cannot estimate general retrieval accuracy.
- Independent checks corrected two heading false positives and a missed procurement instruction. Filtered CSV exports retained stable IDs. Open source correctly isolated the cited revision from both comparison modes. Repeated tag checks retained a second distinct assignment. Equivalent units produced no mismatch. Live OCR from the practice scan retained its OCR label. Failed worker loads recovered after retry. Keyboard navigation retained focus.
- Separate reviewers verified blocked-download protection and reopening after a successful transfer. A review file is independent of Projects. The digest validates content and order. It cannot authenticate the person who entered a decision. Verify receipt before closing. Keep files and RFI drafts private. Physical touch screens, real project documents and engineering or contractual conclusions have not been validated.

### Phase 10 observations

A local Chromium profile opened the 240-page fixture with the five coordination exercise pages at 1440 × 900. Five N-to-preview runs took 79, 41, 54, 49 and 46 ms. Five question-to-result previews for Section 08 71 00 took 47, 31, 30, 47 and 31 ms. The medians were 49 and 31 ms. Each closing returned worker count to baseline. With two Follow up and two Dismissed examples, an independent offline ranking run retained all 36 remaining candidates and moved the related EF-7 delivery item from 31st to first. This measures behavior on the fixture alone.

### Candidate verification

The first package from 31c5985 passed 324 Windows executions but failed the Chrome and Edge keyboard preflight. It was withheld from deployment. A fast worker response sometimes arrived before the inert input lost focus. PR-70 corrects that race and adds a repeated search regression. Independent retests passed in both affected browsers.

All 16 criteria passed locally. The clean Windows run passed installation with lifecycle scripts disabled, five Python reference cases, lint, strict types, production build, fixture generation, both optional host checks and 326 automated executions (163 scenarios at each of two paths). First frame on the 248-page fixture took 385 and 442 ms. The production dependency audit reported no known vulnerabilities.

### Published verification

- [v0.11.0](https://github.com/BenIskander/plan-review/releases/tag/v0.11.0) points to [18add1a](https://github.com/BenIskander/plan-review/commit/18add1a3186d256b4ec02cfac26a6e9a707ab598). All 16 Phase 10 criteria and 12 release gates passed. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49809271496) passed five Python checks, installation, lint, strict types, production build, review host checks and 326 browser executions. First frame on the 248-page fixture took 872 and 874 ms. The release audit covered 189 tracked files and 152 built files.
- The corrected ZIP passed the launcher, both room scripts and 163 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8601524131 matched all 152 built files after normalizing text line endings. The [live application](https://beniskander.github.io/plan-review/) passed 163 signed-out scenarios. The practice exercise showed A-601 at 24 inches and M-401 at 30 inches for AP-17. Asking who installs DO-3 led to the owner supply and contractor installation clause on page 1 of Section 08 71 00. This workflow had no script errors, external requests or POST requests.
- The anonymous [public download](https://github.com/BenIskander/plan-review/releases/download/v0.11.0/plan-review-v0.11.0.zip) matched SHA-256 `1dc9eb3fdc0126fb5c0c536cc22ae6ec9c7fbc2e279cd651f7f8b95ab31fbcc3` and all 152 files. Both launcher commands passed with a test browser receiving the local URL. The two room scripts and 163 Chromium scenarios passed from the downloaded files. Physical touch and print checks, real project accuracy, and actual default browser handoff remain unverified.

## Phase 11 · v0.12.0 published

This release follows v0.11.0. The team completed [12 integration criteria](TESTING.md#phase-11-acceptance) and the [release gates](RELEASE_CHECKLIST.md). Seven specialists and the lead exercised the integrated field workflow, quantity verification, performance, usability, recovery, privacy and documentation. See [PR-71 through PR-80](BUGS.md) for failures and independent checks.

### Handoffs and accuracy

- In the [field workflows](tests/integration-field.spec.mjs), follow an opening across a review room, private RFI, verified alignment, issue record, A-101 and E-201 addendum and recovery. An independent reader checked the packet. The second exercise keeps personal notes, prices and a separate AP-17 coordination draft apart through export and reload.
- On a rotated and cropped S-205 with double user units, a 6096 mm reference gave 1:48. A cutout reduced the slab order from $950 to $760 at 90 ft³ net and four ordered cubic yards. A 1:24 detail measured 3.048 m. The CSV matched after recovery and the viewer refused a cross-boundary line. On A-101 whole-pixel mouse events in Firefox and WebKit needed a 1:3 display scale to represent the test intervals exactly. Retain the original 144 ft³ threshold. Zoom and snap before field measurements.
- The documentation specialist exercised the [offline guide](FIELD-GUIDE.md), reopened the two-page extract with pypdf at 3024 × 2160 points and recovered a shared rectangle as a personal issue. See [developer guidance](CONTRIBUTING.md) for diagnostics.

### Performance and memory

Windows Chromium 160, 1440 × 900, device scale 1. One warmup and five measurements on a 240-page fixture plus an 8-page tab, using [the benchmark](scripts/measure-viewer.mjs). Times include event handling and synchronous layout only.

| Operation | v0.11.0 median | Candidate median | Independent repeat |
| --- | ---: | ---: | ---: |
| Eight bookmark toggles | 115.6 ms | 2.7 ms | 94.5 to 2.2 ms |
| Type “core layout 240” | 178.5 ms | 5.1 ms | 138.5 to 4.6 ms |

Toggling created zero rows instead of 1,920 and retained all six visible thumbnails. Narrowing the search created zero rows instead of 2,935. Six discarded canvases held by the test retained zero addressable pixels after filtering, previously 139,320. These results do not measure total process memory, GPU use or asynchronous rendering. A 220-operation replay matched the prior behavior. Another reviewer matched all 30 thumbnail hashes across rapid navigation.

### Resilience

- The initial independent engine pass found nine failures in 36 checks. Fast project-list updates moved Save. WebKit rejected File writes. In Firefox, a successful database replacement could break a subsequent read from a restored attachment. A first revision of the byte fallback still failed one of 58 cross-engine checks. Separate the live files from the database record before replacing it. Six repeated Firefox handoffs and an independent five-cycle stress run with 270 post-write reads passed. Always wait for Saved.
- The reviewer used archived v0.2.0, v0.4.0, v0.5.0, v0.6.0 and v0.7.0 builds to save real format 1–5 projects in Firefox and Chromium. All ten reopened with their bookmark, rectangle, 1:48 measurement, issue subject or recorded Addendum. All 34 file hashes and metadata matched.
- The independent code reviewer caught a queued edit creating a project after the first write failed. Tests now keep the warning, current tab and prior project selection intact after an interruption. Revision conflicts and quota failures remained visible. Format 6 can use extra memory.
- Both launchers rejected extra synthetic personal exports across 40 requests. An independent privacy audit found no external requests or HTTP writes during private local work. The room host remains opt-in. The two metadata and document stores commit together. Production and full npm dependency audits reported no known vulnerabilities.
- An axe-core 4.14.1 check originally identified missing drawing roles and a Fit label mismatch. After corrections a Chromium scan of 13 views reported no violations under the selected WCAG A and AA rules. Independent checks included 108 keyboard focus stops and narrow screen saves. This is not a conformance certification. Physical devices, screen readers, desktop Excel, printing and real jobsite accuracy remain unverified.

### Candidate verification

The interrupted run was excluded. The fresh Windows run passed a clean installation, five Python cases, lint, strict types, build, fixture generation, both host checks, the production audit and 354 browser executions at root and prefix. First frame on the 248-page fixture took 418 and 445 ms. The Firefox and WebKit matrix passed all 66 checks. The production audit found no known vulnerabilities. Private run logs are retained outside Git.

### Published verification

- [v0.12.0](https://github.com/BenIskander/plan-review/releases/tag/v0.12.0) points to [a648ee7](https://github.com/BenIskander/plan-review/commit/a648ee77d8ec52f076b024196863b84844190f63). All 12 integration criteria and all 12 release gates passed. Eight specialists participated over multiple waves, including final release review. The [Linux workflow](https://github.com/BenIskander/plan-review/actions/runs/49934384683) passed five Python cases, installation, lint, strict types, build, fixture generation, host checks and 354 browser executions. The browser suite took 17.1 minutes. First frame on the 248-page fixture was 885 ms at both paths.
- The source audit checked 199 tracked files and 154 built assets. The extracted ZIP passed both host scripts, its Windows launcher and all 177 scenarios in each of Chromium, Chrome and Edge. The independent Firefox and WebKit matrix passed 66 checks. Pages deployment 8617320503 matched all 154 files after normalizing text line endings. The signed-out [live application](https://beniskander.github.io/plan-review/) passed 177 scenarios. The large-set exercise retained the bookmarked thumbnail, saved the last sheet and restored E-240 and the A-001 bookmark with no script errors, external requests or uploads. The first probe read the prior heading during loading. Waiting for the expected sheet and unlocked workspace corrected that probe.
- The anonymous [download](https://github.com/BenIskander/plan-review/releases/download/v0.12.0/plan-review-v0.12.0.zip) matched SHA-256 7f5bf5fe89cd31db30be467903ab6026b2054002e0121c7658dbb316c4a96298, all 154 files and the checksum file. The downloaded application passed 177 scenarios, both host checks and two launcher tests with a test browser receiving the local address. The field guide was present. Physical touch devices, screen readers, desktop Excel, hard-copy printing, actual default browser handoff and real jobsite accuracy remain unverified. Format 6 projects require v0.12.0 or later and additional memory.

## Phase 12 · v1.0.0 published

Production work on development/production-readiness started from the verified v0.12.0 record b9d55a6. The production release follows v0.12.0. [Eight production criteria](TESTING.md#phase-12-acceptance) and [all release gates](RELEASE_CHECKLIST.md) passed before declaring v1.0.0.

- The independent product reviewer checked all 200 earlier criteria and the original requirements, all 12 existing annotated tags and the ancestry and phase commit records. No missing core workflow or open critical or high defect was found in that audit.
- The installation engineer owns the optional installer, Start.cmd and isolated tests. It copies the complete manifest into a version directory, preserves earlier files and changes only its own current-version pointer. No account, security, startup or registry changes are involved. Node.js 24.15 or later is a separate prerequisite.
- The documentation engineer updated installation, upgrade, recovery, formats 1–6 and supported workflows in the four guides. Stable application rehearsals and 54 relative links passed. The new installer and rendered-guide rehearsals passed.
- The lead added a build version, maintainer and field-guide link in Drawing controls. The build renders the field and offline guides into browser-readable pages without scripts or external assets. Lint and strict types passed. The integrated product scenarios passed independent browser checks.

### Production inspections

The installation engineer implemented six targeted cases, including an actual installed viewer and a simulated version-label upgrade at the same origin. The original version files and saved project were preserved. Windows default installation under an isolated local app data folder, custom relative installation and batch launch with spaces passed. The Linux suite exercised the actual POSIX shell launcher and retained a saved project after a simulated upgrade.

The independent reviewer found a changing-manifest case that could activate an incomplete copy. Parsing and checksum now use a single read. The original mutation probe refused activation, retaining the selected version, note and ten prior asset hashes. Interrupted copying and retry, guide escaping, table semantics, links and unsupported URL handling passed. These checks used synthetic files.

The product reviewer reproduced invisible focus after a pointer-opened Help and guide popup in WebKit. Focusing the Help invoker before showModal corrected it. Pointer and keyboard regressions and the two private field workflows passed six executions across Chromium, Firefox and WebKit. The installed copy matched all 158 build files. Independent pypdf checks found the exported cloud on A-101 page 2 and no private REF-080 review note in any object or stream. Guide pages made no foreign requests.

The lead inspected the rendered Help and guides. An axe-core scan reported zero violations under the selected WCAG rules on these three views. This does not certify accessibility. Version and field-guide access appear before the shortcut list, including the dark theme. A Windows rebuild initially hit a folder lock because a QA server held dist as its working directory. Close owned test servers before rebuilding. A complete rebuild restored all output before subsequent verification.

### Candidate verification

The first candidate 0e7d5aa passed 370 clean Windows executions, 72 independent engine checks and all 185 package scenarios in each of Chromium, Chrome and Edge. It was withheld. An upgrade check using the actual v0.12.0 index against the new module failed to open ordinary notices and Help. The current Pages response advertised max-age=600.

The correction creates optional About elements without requiring the new HTML template and does not claim a version when metadata is missing. Fresh pages retain the same interface. The portable regression removes only those new elements from a fetched page and checks warnings, Help, guide links and private export. Three independently installed browser checks and the lead's historical-template check passed with no page error. A code reviewer inspected the helper and confirmed no duplicate IDs or dynamic HTML injection. See PR-83.

The corrected clean Windows build passed installation, five Python checks, lint, strict types, build, fixtures, both host scripts, the production audit and 372 automated executions at root and prefix. First frame on the 248-page fixture took 403 and 534 ms. The independent Firefox and WebKit matrix passed all 74 checks. The source and package validation used the correction commit.

### Published production verification

- [v1.0.0](https://github.com/BenIskander/plan-review/releases/tag/v1.0.0) points to [cdbd0ed](https://github.com/BenIskander/plan-review/commit/cdbd0ed6b5b2e09a2fa5c219f38a5a29a1242594). The lead verified account ID 279856405 and repository ID 1498740814 before publication. All 200 preceding criteria, eight production criteria and 12 release gates passed. Four specialists covered installation, documentation, independent product QA and code/privacy review over multiple waves.
- [Linux CI](https://github.com/BenIskander/plan-review/actions/runs/49948009963) passed installation, five Python cases, lint, strict types, build, fixtures, both host checks and 372 automated executions. Its installed viewer test invoked the actual POSIX shell launcher, saved a project and recovered it after a simulated version-label upgrade at the same origin. First frame on 248 pages took 849 and 847 ms. Windows passed 372 executions and the Firefox/WebKit matrix passed 74. The audit covered 205 tracked files and 158 build assets.
- The immutable ZIP passed the installer, both Windows launch paths, both host checks and all 186 scenarios in each of Chromium, Chrome and Edge. Pages deployment 8618834467 matched all 158 assets after normalizing text line endings. The signed-out [live application](https://beniskander.github.io/plan-review/) passed 186 scenarios. The direct exercise checked version 1.0.0, the public guide, retained thumbnails and E-240 recovery with its A-001 bookmark, no script errors and no external requests or uploads.
- The anonymous [download](https://github.com/BenIskander/plan-review/releases/download/v1.0.0/plan-review-v1.0.0.zip) matched SHA-256 dad359d1089d453584302a4239bf9a93b4df33656d603a1f244d659d97b38edb, the checksum and all 158 files. The downloaded application passed 186 scenarios. Its installer created a complete dedicated installation and the installed Windows batch opened the actual version and guide with a test browser receiving its local URL. Previous versions and source data remained intact. No account permissions, registry entries or startup tasks were changed. No new hosting services or paid APIs were used. The extracted package and the private device launcher also passed.
- A post-release review found 0 open feedback issues. Physical tablets, screen readers, desktop Excel, hard-copy printing, actual default browser handoff, macOS launch and real jobsite accuracy remain unverified. Node.js 24.15 or later is a separate prerequisite. Format 6 projects need v0.12.0 or later and additional memory. Verify issued drawings, scale, sources, output and saved state before field use. Retain backups. Plan Review does not provide redaction.

## Resume · maintenance

The core phase roadmap is released through v1.0.0. Start on development/maintenance by reading AGENTS.md and its linked records, checking Git status, the current release, issues and live version. Preserve the verified release while working.

The next highest-value improvement is a portable project backup and restore format. Browser recovery currently belongs to one profile and origin. Define a versioned archive that preserves source files, recorded issues, markups, takeoffs, comments and OCR, checks integrity and refuses unknown schemas without replacing current work. Import as a new project. Clearly distinguish included project data from separate room history and insight review files. Assign implementation and independent recovery/accuracy tests before editing. A later priority is an immutable application asset bundle for coherent upgrades. Keep the cached-template regression.

This execution leaves no autonomous development running after the final report. Future work resumes from these records. Private LinkedIn drafts remain outside Git and have not been published.

## In development · v1.1.0 local addendum summaries

Branch development/local-addendum-summaries starts from the verified v1.0.0 records at 4cf4ead. The initial release audit found a clean checkout, no open issues or pull requests, successful CI, and the live viewer displaying v1.0.0. Candidate work uses the [local summary acceptance checks](TESTING.md#local-addendum-summary-release-acceptance) and [task ownership](TASKS.md). Preserve the backup/restore research for a later release.

The first Windows opt-in download completed and matched the pinned 1,834,426,016 bytes. A separate installer rehearsal canceled a real transfer at 440,269,161 bytes and successfully retried. The reduced CPU build reproduced the same executable digest from a second compiler build. Final Windows packages use that CPU executable and the signed Node.js 24.24.0 runtime.

Independent field review retained 11 of 11 incoming rows over Alder Court and Mill Creek. Every checked literal, file, page, role and rotation matched its PDF. The model selected six of 11 eligible evidence items. The register retained all pages. Regression tests cover grouped decisions, both original and incoming citations for a held revision, separate Qwen export records and startup with v1.0.0 cached modules. See [the test procedures](TESTING.md).

The release decision still requires a clean supported Windows x64 installation, including actual disconnection for offline acceptance. Isolated application folders and blocked-request tests on the development host provide additional evidence. Verify the candidate on the fresh guest, record results, then complete remaining release gates. Until then the live deployment and latest release are v1.0.0.

### Frozen v1.1.0 application candidate

[Candidate commit 48b020c](https://github.com/BenIskander/plan-review/commit/48b020c4898891e67dc36c65e6274d7f889379f5) includes independent fixes for interrupted model installation and WebKit keyboard focus. The retry tests cover an empty transfer journal, a remaining partial file and a complete verified model stranded by a failed catalogue write. All 17 model-cache tests passed. The field reviewer reopened the cited original A-101 sheet and confirmed focus restoration in WebKit. The Firefox and WebKit matrix passed all 84 executions.

The final copyedit corrected singular page and comparison counts. A regression reopens the Mill Creek PDF with an independent parser and checks the complete count sentence. The frozen recommended ZIP contains 51,770,497 bytes and zero model files. Full Offline contains 1,886,196,667 bytes and one verified 1,834,426,016-byte model. Standard contains 12,131,865 bytes. Each Windows installation occupied 121,408,451 application bytes plus the optional model and catalogue. The signed bundled Node and reproducible CPU executable hashes matched their release pins. Both Windows archive manifests and all extracted Standard files were independently checked.

During the preceding freeze on the GMKtec EVO-X2 development PC the recommended installer downloaded and verified the model in 30.85 seconds including installation, and reinstalled in 7.54 seconds without an observed model request. Full Offline installed in 15.14 seconds and reinstalled in 12.91 seconds with zero observed Node fetches. The portable edition used its included GGUF directly. Both installed editions ran the drawing summary after the extraction directory moved. Separate process startup checks measured 4.820 seconds installed and 3.333 seconds portable for the small rehearsal. The isolated profiles had no external browser requests during the tested drawing workflows.

**Resume at clean Windows acceptance.** A Windows Sandbox installation was pending a host restart when this candidate was frozen. Use the [guest checks](tests/clean-windows/README.md) on the exact candidate. Verify the normal download with real networking, disconnected use after restart, Full Offline portable and installed modes, recovery, cited exports and both edition launchers. Inspect the results before promoting, verifying Pages and downloading all published ZIPs anonymously. The release and public About promotion remain pending.

Before the count copyedit the clean source build on the Windows development machine passed five Python tests, lint, strict type checks, production build, fixture generation, both host scripts and 390 Chromium browser executions across the root and prefixed application paths. That Standard ZIP passed 390 browser executions in Chrome and Edge. Independent stock Edge checks of both synthetic projects reopened all four exported PDFs in a separate PDF parser. These source and archive checks complement the 84 Firefox/WebKit executions.

The [final packaged application](https://github.com/BenIskander/plan-review/commit/d696a4f73ee1bbfe500f5a620d4989d22d6dd2e5) ran the recommended installer and real optional download in 29.94 seconds. A same-version reinstall took 9.63 seconds with zero observed model fetches. Full Offline installed in 16.50 seconds and reinstalled in 15.46 seconds with zero observed Node fetches. First launcher handoff took 4.828 seconds installed and 3.011 seconds portable. Generation for two short evidence items took 4.598 seconds installed and 4.130 seconds portable. These observations were collected on the development PC. In an independent boundary test, one-page PDF exports correctly reported zero or one visual comparison.

Four simultaneous stock Edge rehearsals of the frozen application passed both synthetic drawing sets, twice with local Qwen and twice with standard evidence. The clean-machine test tool had previously sampled the preceding dialog's completion status while the next document was still opening. It now verifies the active drawing and reads the complete expected sheet register and export readiness together. Only the test helper changed. The [application CI](https://github.com/BenIskander/plan-review/actions/runs/49960173731) and clean guest acceptance are tracked separately. No prepublication check on the development PC substitutes for the disconnected guest.
