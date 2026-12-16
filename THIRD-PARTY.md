# Credits and distribution

Original application code is available under the included MIT license.
Ben Iskander maintains Plan Review and supplied the fictional Alder Court training
drawings, register, reference checker and baseline tests. The drawing data is
included as an authorized example for this project. The code license does not
relicense the drawings. The project includes AI-generated implementation,
fixtures, tests and documentation. No commercial vendor affiliation is implied.

The build copies unmodified browser modules and resources from
[Mozilla PDF.js 6.5.438](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438),
copyright the PDF.js contributors, under Apache-2.0. Its original license is
distributed at `vendor/LICENSE`. Retain the included notices with every build.

- `vendor/standard_fonts/LICENSE_FOXIT` and `LICENSE_LIBERATION` cover the bundled fonts.
- `vendor/cmaps/LICENSE` and `vendor/iccs/LICENSE` accompany the CMaps and color profile.
- `vendor/wasm/LICENSE_*` includes notices for JBIG2, OpenJPEG, QCMS, QuickJS and PDF.js bindings.

TypeScript, Playwright, the browser used for tests and pypdf are development
or verification tools. They are installed separately and are absent from the
static release. See package-lock.json and samples/requirements.txt in the source.
