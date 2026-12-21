import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReceipt, parseWeight } from "../src/parse.js";
import { keywordMatch, createMatcher } from "../src/match.js";
import { summarize, itemKg } from "../src/calc.js";
import { CATEGORIES } from "../src/data.js";

test("data: every category has a factor, a typical size, keywords and examples", () => {
  assert.ok(CATEGORIES.length >= 30);
  for (const c of CATEGORIES) {
    assert.ok(c.co2 > 0 && c.typicalKg > 0, c.id);
    assert.ok(c.keywords.length && c.examples.length, c.id);
  }
});

test("weights in English and Georgian, including OCR slips", () => {
  assert.equal(parseWeight("ძროხის ხორცი 0.8 კგ 22.40"), 0.8);
  assert.equal(parseWeight("1.10 lb @ 7.72/lb"), 0.499);
  assert.equal(parseWeight("1.10 tb @ 7.72/1b"), 0.499);
  assert.equal(parseWeight("YOGURT 500g 2.99"), 0.5);
  assert.equal(parseWeight("BANANAS 1.29"), null);
});

test("receipt parsing skips totals but keeps sulguni", () => {
  const text = `MARKET\nGRND BEEF 80/20   8.49\n1.10 tb @ 7.72/1b\nსულგუნი   9.80\nCHEDDAR 200G   5.49\nSUBTOTAL 23.78\nTAX 1.12\nTOTAL 24.90\nჯამი 89.20\nVISA ****1234 24.90`;
  const items = parseReceipt(text);
  assert.deepEqual(items.map((i) => i.text), ["GRND BEEF 80/20", "სულგუნი", "CHEDDAR"]);
  assert.equal(items[0].kg, 0.499);
  assert.equal(items[2].kg, 0.2);
});

test("keyword matching handles abbreviations, Georgian and non-food", () => {
  const cases = { "GRND BEEF 80/20": "beef", "CHKN BREAST FILLET": "poultry", "WHOLE MILK 1 GAL": "milk", "სულგუნი": "cheese",
    "ქათმის ფილე": "poultry", "ღვინო საფერავი": "wine", "BROCCOLI CROWNS": "brassicas", "PEANUT BUTTER": "groundnuts", "OAT MILK": "soymilk" };
  for (const [t, id] of Object.entries(cases)) assert.equal(keywordMatch(t)?.id, id, t);
  assert.equal(keywordMatch("DISH SOAP"), null);
  assert.equal(keywordMatch("PAPER TOWELS"), null);
});

test("AI fallback is used only for unknown names, with a threshold", async () => {
  const calls = [];
  const fakeEmbed = async (texts) => {
    calls.push(texts);
    // tiny fake space: 'salmon-like' texts point to the fish examples
    return texts.map((t) => { const v = new Float32Array(2); v[0] = /fish|salmon|seabass|დორად/i.test(t) ? 1 : 0; v[1] = 1 - v[0]; return v; });
  };
  const m = createMatcher(fakeEmbed, { threshold: 0.5 });
  const r = await m.matchAll(["CHKN BREAST", "SEABASS FILLET", "DISH SOAP"]);
  assert.equal(r[0].method, "keyword");
  assert.equal(r[1].id, "fish");
  assert.equal(r[1].method, "ai");
  assert.equal(r[2].method, "nonfood");
  assert.equal(calls.at(-1).length, 1, "only the unknown food name goes to the model");
});

test("footprint, estimates and swaps", () => {
  const items = [
    { id: "beef", kg: 0.5, count: 1, kgOverride: null },
    { id: "milk", kg: null, count: 2, kgOverride: null },
    { id: null, kg: null, count: 1, kgOverride: null },
  ];
  assert.equal(itemKg(items[1]), 2);
  const s = summarize(items);
  assert.ok(Math.abs(s.total - (0.5 * 99.48 + 2 * 3.15)) < 1e-9);
  assert.equal(s.unmatched, 1);
  assert.equal(s.estimated, 1);
  assert.equal(s.swaps[0].from.id, "beef");
  assert.equal(s.swaps[0].to.id, "pulses");
  assert.ok(s.carKm > 200 && s.carKm < 230);
});

test("non-food items are never counted", async () => {
  const { isNonFood, createMatcher } = await import("../src/match.js");
  assert.ok(isNonFood("DISH SOAP"));
  assert.ok(isNonFood("PAPER TOWELS 6PK"));
  assert.ok(isNonFood("საპონი"));
  assert.ok(!isNonFood("CHEDDAR CHEESE"));
  assert.ok(!isNonFood("TORTILLA WRAPS"));
  // The AI is never asked about a known non-food line.
  let asked = [];
  const m = createMatcher(async (texts) => { asked.push(...texts); return texts.map(() => new Float32Array([1, 0])); });
  const [r] = await m.matchAll(["DISH SOAP"]);
  assert.equal(r.id, null);
  assert.equal(r.method, "nonfood");
  assert.ok(!asked.includes("dish soap"));
});
