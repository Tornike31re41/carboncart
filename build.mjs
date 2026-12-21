// Builds the static site into dist/.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/vendor/tess/core", { recursive: true });
mkdirSync("dist/vendor/tess/lang", { recursive: true });
mkdirSync("dist/vendor/ort", { recursive: true });
cpSync("static", "dist", { recursive: true });
cpSync("LICENSE", "dist/LICENSE");

// Tesseract OCR: worker, WebAssembly cores (LSTM builds) and English + Georgian language data.
cpSync("node_modules/tesseract.js/dist/worker.min.js", "dist/vendor/tess/worker.min.js");
for (const f of ["tesseract-core-lstm", "tesseract-core-simd-lstm", "tesseract-core-relaxedsimd-lstm"]) {
  cpSync(`node_modules/tesseract.js-core/${f}.wasm.js`, `dist/vendor/tess/core/${f}.wasm.js`);
}
cpSync("node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "dist/vendor/tess/lang/eng.traineddata.gz");
cpSync("node_modules/@tesseract.js-data/kat/4.0.0_best_int/kat.traineddata.gz", "dist/vendor/tess/lang/kat.traineddata.gz");

// ONNX Runtime files for the AI matcher (the version Transformers.js ships with).
const ort = "node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist";
const ortAlt = "node_modules/onnxruntime-web/dist";
for (const f of ["ort-wasm-simd-threaded.asyncify.wasm", "ort-wasm-simd-threaded.asyncify.mjs"]) {
  try { cpSync(`${ort}/${f}`, `dist/vendor/ort/${f}`); } catch { cpSync(`${ortAlt}/${f}`, `dist/vendor/ort/${f}`); }
}

await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "esm",
  splitting: true,
  target: "es2022",
  minify: true,
  outdir: "dist",
  chunkNames: "chunks/[name]-[hash]",
  logLevel: "info",
});

// Cache-busting: tag app.js and style.css with a hash of their contents, so browsers
// always pick up a new version right after a deploy (lazy chunks are already hashed).
const { createHash } = await import("node:crypto");
const { readFileSync, writeFileSync } = await import("node:fs");
const tag = (f) => createHash("sha256").update(readFileSync(`dist/${f}`)).digest("hex").slice(0, 10);
let html = readFileSync("dist/index.html", "utf8");
html = html.replace('src="app.js"', `src="app.js?v=${tag("app.js")}"`).replace('href="style.css"', `href="style.css?v=${tag("style.css")}"`);
writeFileSync("dist/index.html", html);
