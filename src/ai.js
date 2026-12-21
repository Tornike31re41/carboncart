// On-device AI matcher: a multilingual sentence-embedding model (paraphrase-multilingual-MiniLM-L12-v2,
// 50+ languages including Georgian) that maps receipt item names to food categories by meaning.
// Loaded only when the keyword matcher can't place an item. ~118 MB, downloaded once and cached.
import { env, pipeline } from "@huggingface/transformers";

export const AI_MODEL = {
  id: "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
  revision: "2c4055b12046f11709e9df2c122e59ffbdc2f900",
  sizeMB: 118,
};

let extractorP;

export function configureAI({ wasmBase, host } = {}) {
  env.allowLocalModels = false;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: wasmBase + "ort-wasm-simd-threaded.asyncify.mjs",
    wasm: wasmBase + "ort-wasm-simd-threaded.asyncify.wasm",
  };
  env.backends.onnx.wasm.numThreads = 1;
  if (host) env.remoteHost = host;
}

export function createEmbedder(onProgress) {
  return async function embed(texts) {
    extractorP ??= pipeline("feature-extraction", AI_MODEL.id, {
      revision: AI_MODEL.revision,
      dtype: "q8",
      device: "wasm",
      progress_callback: (p) => {
        if (p.status === "progress" && p.total) onProgress?.({ phase: "ai-load", loaded: p.loaded, total: p.total });
      },
    });
    extractorP.catch(() => (extractorP = undefined));
    const extractor = await extractorP;
    const out = await extractor(texts, { pooling: "mean", normalize: true });
    const [n, d] = out.dims;
    return Array.from({ length: n }, (_, i) => out.data.slice(i * d, (i + 1) * d));
  };
}
