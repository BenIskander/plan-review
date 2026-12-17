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

Page assembly uses [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib)
under MIT. The distribution includes its license and the notices for
@pdf-lib/standard-fonts, @pdf-lib/upng, pako and tslib under `vendor/notices/`.

English OCR uses [Tesseract.js 7.0.0](https://github.com/naptha/tesseract.js)
and tesseract.js-core 7.0.0 under Apache-2.0. The static build includes the
LSTM core, worker and English `4.0.0_best_int` model from
[@tesseract.js-data/eng 1.0.0](https://github.com/naptha/tessdata), packaged by
Balearica and contributors under MIT. Retain the Apache-2.0 notices for the
underlying Tesseract language data. The MIT terms are reproduced in LICENSE.
Bundled browser dependency notices accompany the worker in `vendor/ocr/`
and in `vendor/notices/`.

TypeScript, Biome, Playwright, the browser used for tests and pypdf are development
or verification tools. They are installed separately and are absent from the
static release. See package-lock.json and samples/requirements.txt in the source.

## Windows local AI editions

The Windows distributions include the unmodified OpenJS Node.js 24.24.0 x64 executable and a CPU-only build of llama.cpp b13399 compiled from the upstream source. The private Windows package manifest records each component, pinned revision and file digest. The extracted licenses folder contains Node and bundled dependency notices, the llama.cpp MIT license, and the LLVM and MinGW runtime notices. The browser distribution has its own asset manifest.

The optional Qwen3-1.7B Q8_0 GGUF is published by the Qwen team under Apache License 2.0. The Full Offline edition carries the original bytes. Windows Setup can acquire the same pinned model after the user opts in. The Windows editions include the upstream Qwen license. See the [official pinned distribution](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/tree/61cf2fab285ddd4cad3dafa9c69dfef96426ee0b), [Node release](https://nodejs.org/dist/v24.24.0/) and [llama.cpp sources](https://github.com/ggml-org/llama.cpp/tree/f25664a24c273e2a8a5f9123f92f9c664798d2e7).
