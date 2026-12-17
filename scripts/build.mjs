import { guide } from "./guide.mjs";
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative, join, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], { stdio: "inherit" });
const copy = (from, to = from) => cpSync(from, "dist/" + to, { recursive: true });
copy("web", ".");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected a release version");
const indexHTML = readFileSync("dist/index.html", "utf8");
if (!indexHTML.includes("__PLAN_REVIEW_VERSION__")) throw Error("Missing version stamp");
writeFileSync("dist/index.html", indexHTML.replaceAll("__PLAN_REVIEW_VERSION__", version));
writeFileSync("dist/guide.html", guide(readFileSync("FIELD-GUIDE.md", "utf8"), version));
writeFileSync("dist/offline.html", guide(readFileSync("OFFLINE.md", "utf8"), version));
copy("node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "vendor/pages.js");
const ocr = "node_modules/tesseract.js/dist/";
for (const file of [
  "tesseract.esm.min.js",
  "worker.min.js",
  "tesseract.min.js.LICENSE.txt",
  "worker.min.js.LICENSE.txt",
])
  copy(ocr + file, "vendor/ocr/" + file);
copy("node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "vendor/ocr/core.js");
copy(
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "vendor/ocr/eng.traineddata.gz",
);
for (const pkg of [
  "pdf-lib",
  "@pdf-lib/standard-fonts",
  "@pdf-lib/upng",
  "pako",
  "tslib",
  "tesseract.js",
  "tesseract.js-core",
  "bmp-js",
  "zlibjs",
  "is-url",
  "regenerator-runtime",
  "wasm-feature-detect",
  "idb-keyval",
]) {
  const src = "node_modules/" + pkg;
  for (const name of readdirSync(src).filter((f) => /^licen[cs]e/i.test(f)))
    copy(src + "/" + name, "vendor/notices/" + pkg.replace("/", "-").replace("@", "") + "-" + name);
}
for (const file of [
  "original.pdf",
  "addendum.pdf",
  "register.csv",
  "symbols-a.pdf",
  "symbols-b.pdf",
  "coordination.pdf",
  "requirements.pdf",
])
  copy("samples/" + file);
for (const file of [
  "LICENSE",
  "THIRD-PARTY.md",
  "serve.mjs",
  "team-server.mjs",
  "Start.cmd",
  "Install.cmd",
  "install.mjs",
  "OFFLINE.md",
  "FIELD-GUIDE.md",
])
  copy(file);
const lib = "node_modules/pdfjs-dist/";
for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copy(lib + "build/" + file, "vendor/" + file);
copy(lib + "LICENSE", "vendor/LICENSE");
copy(lib + "iccs", "vendor/iccs");
// Pack the small binary dependencies once so a PDF cannot trigger a filename-based
// network request. PDF.js requests individual resources from memory by key.
const index = {},
  pieces = [];
let offset = 0;
for (const [kind, dir] of Object.entries({
  standardFontDataUrl: "standard_fonts",
  cMapUrl: "cmaps",
  wasmUrl: "wasm",
})) {
  for (const file of readdirSync(lib + dir).sort()) {
    const path = dir + "/" + file;
    if (file.startsWith("LICENSE") || file.endsWith(".js")) {
      copy(lib + path, "vendor/" + path);
      continue;
    }
    const bytes = readFileSync(lib + path);
    index[kind + "/" + file] = [offset, offset + bytes.length];
    pieces.push(bytes);
    offset += bytes.length;
  }
}
writeFileSync("dist/vendor/resources.bin", Buffer.concat(pieces));
writeFileSync("dist/vendor/resources.json", JSON.stringify(index));

// Only distribute files known at build time through the optional private host.
writeFileSync(
  "dist/team-assets.json",
  JSON.stringify(
    readdirSync("dist", { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => relative("dist", join(e.parentPath, e.name)).split(sep).join("/"))
      .sort(),
  ),
);
