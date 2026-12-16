import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], { stdio: "inherit" });
const copy = (from, to = from) => cpSync(from, "dist/" + to, { recursive: true });
copy("web", ".");
for (const file of ["original.pdf", "addendum.pdf", "register.csv"]) copy("samples/" + file);
for (const file of ["LICENSE", "THIRD-PARTY.md", "serve.mjs", "Start.cmd", "OFFLINE.md"]) copy(file);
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
