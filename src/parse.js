// Turns OCR text from a receipt into item lines: { text, price, kg }.

const SKIP_EN = /\b(sub\s*total|total|tax|vat|cash|card|visa|mastercard|change|balance|amount|discount|savings|coupon|tender|payment|paid|receipt|thank|store|tel|phone|www|date|time|cashier|items?\s*sold|loyalty|points|refund)\b/i;
// Georgian: whole words only (სულ = total, but სულგუნი is a cheese)
const SKIP_KA = /(?:^|[^\p{L}])(დღგ|სულ|ჯამი?|ხურდა|ბარათი?|ნაღდი?|ფასდაკლება|გადახდა|მადლობა|ქვითარი|სალარო|თანხა)(?=[^\p{L}]|$)/u;
const SKIP = { test: (l) => SKIP_EN.test(l) || SKIP_KA.test(l) };
const PRICE_END = /(-?\d{1,4}[.,]\d{2})\s*[A-Z*]{0,2}\s*$/;
const WEIGHT = /(\d+(?:[.,]\d+)?)\s*(kg|кг|კგ|gr|g|გრ|lbs|lb|1b|ib|tb|oz|gal|ltr|l|ლ|ml)(?![\p{L}])/iu;

// "1b", "ib" and "tb" are common OCR misreadings of "lb". Liquids are counted as ~1 kg per litre.
const TO_KG = { kg: 1, "кг": 1, "კგ": 1, g: 0.001, gr: 0.001, "გრ": 0.001, lb: 0.4536, lbs: 0.4536, "1b": 0.4536, ib: 0.4536, tb: 0.4536, oz: 0.02835, gal: 3.785, l: 1, ltr: 1, "ლ": 1, ml: 0.001 };

export function parseWeight(text) {
  const m = text.match(WEIGHT);
  if (!m) return null;
  const v = parseFloat(m[1].replace(",", "."));
  const unit = m[2].toLowerCase();
  const kg = v * (TO_KG[unit] ?? TO_KG[m[2]] ?? 0);
  return kg > 0 && kg < 50 ? Math.round(kg * 1000) / 1000 : null;
}

/** Counts like "2 x", "x2", "3 @" or a leading "2 " before the item name. */
export function parseCount(text) {
  const m = text.match(/(?:^|\s)(\d{1,2})\s*(?:x|×|@)\s/i) || text.match(/\bx\s*(\d{1,2})\b/i);
  const n = m ? parseInt(m[1], 10) : 1;
  return n >= 1 && n <= 24 ? n : 1;
}

export function cleanName(text) {
  return text
    .replace(PRICE_END, "")
    .replace(new RegExp(WEIGHT.source, "giu"), " ")
    .replace(/(?:^|\s)\d{1,2}\s*(?:x|×|@)\s/gi, " ")
    .replace(/@\s*\d+[.,]\d{2}(\s*\/\s*\w+)?/g, " ")
    .replace(/\b\d{5,}\b/g, " ") // barcodes / product codes
    .replace(/[|_*#=~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseReceipt(ocrText) {
  const lines = ocrText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  let pendingWeight = null; // a weight printed on its own line belongs to the item line next to it
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SKIP.test(line)) continue;
    const priceMatch = line.match(PRICE_END);
    const name = cleanName(line);
    const letters = (name.match(/\p{L}/gu) || []).length;
    if (!priceMatch) {
      // "1.250 kg @ 3.99/kg" style detail lines
      const w = parseWeight(line);
      if (w && items.length && letters < 6) items[items.length - 1].kg ??= w;
      else if (w && letters < 6) pendingWeight = w;
      continue;
    }
    if (letters < 2) {
      const w = parseWeight(line);
      if (w && items.length) items[items.length - 1].kg ??= w;
      continue;
    }
    const price = parseFloat(priceMatch[1].replace(",", "."));
    if (price <= 0) continue;
    let kg = parseWeight(line) ?? pendingWeight;
    pendingWeight = null;
    items.push({ text: name, price, kg, count: parseCount(line), line });
  }
  return items;
}
