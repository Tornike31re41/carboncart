// Matches a receipt line to a food category: keywords first (fast, handles receipt abbreviations),
// then an on-device multilingual AI model for names the keywords don't know.

import { CATEGORIES } from "./data.js";

const LATIN = /[a-z]/;

// Common non-food lines on grocery receipts. Matched before food keywords, so they are never counted.
const NON_FOOD_EN = ["soap", "detergent", "dish", "shampoo", "conditioner", "toothpaste", "toothbrush", "toilet", "tissue",
  "paper towel", "napkin", "bleach", "cleaner", "cleaning spray", "sponge", "foil", "cling wrap", "bag", "bags", "trash", "battery",
  "batteries", "bulb", "diaper", "diapers", "wipes", "deodorant", "lotion", "razor", "pet food", "cat food", "dog food",
  "litter", "candle", "lighter", "cigarette", "cigarettes", "magazine", "card", "laundry", "softener", "vitamin", "vitamins"];
const NON_FOOD_KA = ["საპონ", "შამპუნ", "კბილის", "ტუალეტის", "ხელსახოც", "სარეცხ", "ჭურჭლის", "პარკი", "ელემენტ", "საფენ", "სიგარეტ"];
// Short descriptions the AI compares against: if a line is closest to one of these, it is not food.
const NON_FOOD_EXAMPLES = ["dish soap", "laundry detergent", "shampoo", "toilet paper", "paper towels", "cleaning spray",
  "plastic bags", "batteries", "toothpaste", "pet food", "საპონი", "სარეცხი ფხვნილი", "ტუალეტის ქაღალდი"];

/** True if the line is a household or other non-food product. */
export function isNonFood(text) {
  const lower = " " + text.toLowerCase().normalize("NFKC") + " ";
  const toks = tokens(text);
  if (NON_FOOD_KA.some((k) => lower.includes(k))) return true;
  return NON_FOOD_EN.some((k) => (k.includes(" ") ? lower.includes(" " + k) : toks.includes(k)));
}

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
    for (const t of NON_FOOD_EXAMPLES) {
      texts.push(t);
      owners.push(null);
    }
    const vecs = await embed(texts);
    catVecs = vecs.map((v, i) => ({ id: owners[i], v }));
  }

  async function matchAll(names) {
    const out = names.map((n) => {
      if (isNonFood(n)) return { id: null, method: "nonfood", confidence: 1 };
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
        out[idx] = best.id === null && best.s >= threshold
          ? { id: null, method: "nonfood", confidence: best.s }
          : best.s >= threshold
          ? { id: best.id, method: "ai", confidence: best.s }
          : { id: null, method: "none", confidence: best.s };
      });
    }
    return out.map((m) => m ?? { id: null, method: "none", confidence: 0 });
  }

  return { matchAll, prepare };
}
