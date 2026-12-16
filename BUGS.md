# Defect register

Critical and high defects block release. A correction remains open until an independent reviewer verifies it. Use only fictional documents in reproductions. Retain regression coverage.

| ID | Severity | Reproduction and impact | Correction and verification |
| --- | --- | --- | --- |
| PR-01 | High | Extract the first page of a two-page set with a link to the other sheet. A one-page output previously retained the excluded sheet as hidden objects. | Strip navigation references on temporary copies, then check every indirect page against the output tree. Closed after independent extraction checks and a pypdf regression for page objects and omitted content. |
| PR-02 | High | Edit a saved review in one tab and navigate in a stale tab. The earlier edit could be lost. | Transactional revision checks stop stale writes. Closed after independent concurrent writer tests and browser regression. |
| PR-03 | High | Forget a saved project while another tab has it open. Navigating there could silently recreate the copy. | Reject stale updates and deletes, preserve local edits and offer a new copy. Closed after independent post-removal checks. |
| PR-04 | Medium | Switch to Example on a slow connection, then open Review before import finishes. Edits could target the outgoing sheet. | Lock the outgoing workspace until opening finishes. Closed after a delayed-response regression and review. |
| PR-05 | Low | A 3 by 4 point displacement could miss a 5 point cutoff by about 1.7e-14 pt. | A scale-aware floating-point allowance capped at 1e-8 pt preserves the raw result. Closed after independently checking exact and just-below boundaries. |
| PR-06 | Medium | When mobile instructions wrapped, a pane could redraw under the next tap. Re-editing a completed pair could jump to the next pair too early. | Reserve prompt space and keep the edited pair selected. Closed after mobile taps, correction and layout checks. |
| PR-07 | Medium | A missing English model left recognition pending. An early retry fix could leave a worker after the full request failed. | Own the worker tree, terminate on error or timeout, refresh the currently open search. Closed after independent 404, connection reset, retry and worker count checks. |
| PR-08 | Medium | Extract A-101, select another page and see the previous extraction link below its preview. | Revoke stale download links on selection change. Closed after independent checks of extraction, splitting and assembly. |
| PR-09 | Medium | Dragging a detail 432 CSS pixels exposed a 312-pixel blank strip until the next tile arrived. | Retain one bounded full-sheet preview under the active tile when available. Discard on page, mode, alignment and angle changes. Independent frame inspection verified the repair. Closed. A neutral pattern is visible when a complete preview is unavailable. |
| PR-10 | High | Correct A-101 to another ID and request issuer verification. An early batch could label the old pair with the new ID. | Preserve detected and corrected values in status. Block unverified corrections, mismatched revisions, holds and issuer queries. Closed after CSV and project migration checks. |
| PR-11 | High | Six compressed overlays retained 43,245,720 decoded RGB bytes at save. | Embed each image immediately. Yield and check cancellation. Closed after independent measurement and a permanent regression test. |
| PR-12 | Medium | Start a batch immediately after adjusting a slider. The preview could remain blank. A fully invisible layer combination could export a blank drawing. | Block output during refresh or without visible layers. Separate report status from page guidance. Closed after race, cancellation and visibility checks. |
| PR-13 | Medium | Border lines could indicate a perfect fit with the interior shifted by 65 pt. | Reject frame-only matches and require central line evidence. Closed after single, split, double, title strip and translated-model verification. Inspect proposals manually for repeated patterns. |
| PR-14 | Low | Region counts clipped at 320 px. | Wrap region details. Closed after testing widths from 320 to 1024 px. |
| PR-15 | Medium | Fractionally offset stacked panes produced an 11.192 pt residual from equal touch picks at 320 by 810. | Use whole CSS pixel offsets between panes. Assert zero residual on the same input. Closed after independent verification at ten viewport sizes. |
| PR-16 | Medium | A single comparison omitted a known base/register warning. | Put register uncertainty and holds before routine status text. Show alignment first in each PDF overlay header. Closed after independently checking incomplete, conflicting and valid registers in Chromium, CSV and both PDF pages. |

## Scope limits

Static PDF extraction can preserve shared resources. It is unsuitable for redaction. OCR findings require review and alignment cannot compensate for scan warping. See the [user guide](README.md) for limitations.
