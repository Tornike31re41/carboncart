// Matches a receipt line to a food category: keywords first (fast, handles receipt abbreviations),
// then an on-device multilingual AI model for names the keywords don't know.

import { CATEGORIES } from "./data.js";

const LATIN = /[a-z]/;

function tokens(text) {
  return text.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Keyword match: returns { id, score } or null. Longer, more specific keywords win. */
export function keywordMatch(text) {
  const lower = " " + text.toLowerCase().normalize("NFKC") + " ";
  const toks = tokens(text);
  let best = null;
  for (const c of CATEGORIES) {
    for (const raw of c.keywords) {
      const kw = raw.trim();
      let hit = false;
      if (kw.includes(" ")) hit = lower.includes(" " + kw + " ") || lower.includes(" " + kw);
      else if (!LATIN.test(kw)) hit = lower.includes(kw); // Georgian stems: substring
      else if (kw.length <= 3 || raw.endsWith(" ")) hit = toks.includes(kw); // short abbreviations: whole token only
      else hit = toks.some((t) => t.startsWith(kw));
      if (hit && (!best || kw.length > best.score)) best = { id: c.id, score: kw.length };
    }
  }
  return best;
}

function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors are normalized
}

/**
 * embed(texts) -> Promise<Float32Array[]> (normalized). Pass null to use keywords only.
 * threshold: minimum similarity for an AI match.
 */
export function createMatcher(embed, { threshold = 0.42 } = {}) {
  let catVecs = null;

  async function prepare() {
    if (!embed || catVecs) return;
    const texts = [];
    const owners = [];
    for (const c of CATEGORIES) {
      for (const t of [c.name, ...c.examples]) {
        texts.push(t);
        owners.push(c.id);
      }
    }
    const vecs = await embed(texts);
    catVecs = vecs.map((v, i) => ({ id: owners[i], v }));
  }

  async function matchAll(names) {
    const out = names.map((n) => {
      const k = keywordMatch(n);
      return k ? { id: k.id, method: "keyword", confidence: 1 } : null;
    });
    const missing = out.map((m, i) => (m ? -1 : i)).filter((i) => i >= 0);
    if (embed && missing.length) {
      await prepare();
      const vecs = await embed(missing.map((i) => names[i].toLowerCase()));
      missing.forEach((idx, j) => {
        let best = { id: null, s: -1 };
        for (const cv of catVecs) {
          const s = cosine(vecs[j], cv.v);
          if (s > best.s) best = { id: cv.id, s };
        }
        out[idx] = best.s >= threshold
          ? { id: best.id, method: "ai", confidence: best.s }
          : { id: null, method: "none", confidence: best.s };
      });
    }
    return out.map((m) => m ?? { id: null, method: "none", confidence: 0 });
  }

  return { matchAll, prepare };
}
