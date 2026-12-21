// Reads a receipt photo with Tesseract (English + Georgian), entirely in the browser.
import { createWorker } from "tesseract.js";

let workerP;

function base() {
  return new URL("./vendor/tess/", document.baseURI).href;
}

async function getWorker(onProgress) {
  workerP ??= createWorker(["eng", "kat"], 1, {
    workerPath: base() + "worker.min.js",
    corePath: base() + "core/",
    langPath: base() + "lang",
    gzip: true,
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === "recognizing text") onProgress?.({ phase: "ocr", progress: m.progress });
      else if (m.status) onProgress?.({ phase: "ocr-load", status: m.status, progress: m.progress });
    },
  }).then(async (w) => {
    await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
    return w;
  });
  workerP.catch(() => (workerP = undefined));
  return workerP;
}

/** Scales the photo to a size OCR likes and converts it to grayscale with a little extra contrast. */
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  let s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  if (bmp.width * s < 900) s = 900 / bmp.width; // small images are upscaled
  const w = Math.round(bmp.width * s);
  const h = Math.round(bmp.height * s);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.filter = "grayscale(1) contrast(1.35)";
  ctx.drawImage(bmp, 0, 0, w, h);
  return canvas;
}

/** Share of letters that are Latin (vs Georgian etc.). */
function latinShare(text) {
  const letters = text.match(/\p{L}/gu) || [];
  return letters.length ? letters.filter((c) => /[A-Za-z]/.test(c)).length / letters.length : 1;
}

export async function readReceipt(file, onProgress) {
  const worker = await getWorker(onProgress);
  const canvas = await prepare(file);
  // First pass reads English and Georgian. A mostly-English receipt is read again in English only,
  // because the Georgian model sometimes turns short English words like "lb" into Georgian letters.
  await worker.reinitialize(["eng", "kat"]);
  let { data } = await worker.recognize(canvas);
  if (latinShare(data.text) > 0.85) {
    await worker.reinitialize("eng");
    ({ data } = await worker.recognize(canvas));
  }
  return data.text;
}
