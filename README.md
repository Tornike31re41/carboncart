# CarbonCart

**Snap a grocery receipt and see its carbon footprint — privately, in your browser.**

CarbonCart reads a receipt photo, recognises each food, estimates its climate impact with peer-reviewed data, and shows the
easiest swaps that would cut the most emissions. It works with **English and Georgian** receipts, and nothing is uploaded.

Built for **GenHacks 2026** (Healthcare & Environmental track).

## What it does

1. **Read the receipt.** Tesseract OCR (English + Georgian) runs in the browser via WebAssembly. A mostly-English receipt is
   read a second time in English only, which fixes misreadings like "lb" turning into Georgian letters.
2. **Find the items.** A parser keeps lines with prices, skips totals, tax and payment lines (in both languages), and picks up
   weights such as `0.8 კგ`, `500g` or `1.10 lb @ 7.72/lb`.
3. **Recognise each food.**
   - Keywords first, including receipt abbreviations (`GRND BF`, `CHKN`, `MLK`) and Georgian words (`სულგუნი`, `ქათამი`).
   - Anything the keywords don't know goes to an **on-device AI model**: the multilingual sentence-embedding model
     `paraphrase-multilingual-MiniLM-L12-v2` (50+ languages, ~118 MB, via Transformers.js). It matches names by meaning,
     and its guesses are labelled "AI guess" so you can check them.
   - Non-food lines (dish soap, bags) are skipped.
4. **Calculate the footprint.** Each food's kg CO₂-equivalent per kg comes from Poore & Nemecek (2018). If the receipt shows
   no weight, CarbonCart uses a typical package size and says so; you can edit every weight and category.
5. **Suggest swaps** — e.g. beef → beans & lentils — and show how much each would save.

## Data

- **Emissions per kg of food:** Poore, J. & Nemecek, T. (2018). *Reducing food's environmental impacts through producers and
  consumers.* Science 360(6392), 987–992. Values as published by Our World in Data:
  <https://ourworldindata.org/grapher/ghg-per-kg-poore> (reference year 2010, whole supply chain, global averages).
  - Beef uses the beef-herd value (99.48 kg CO₂e/kg); beef from dairy herds is lower (33.30).
  - Sugar uses cane sugar (3.20); beet sugar is 1.81.
  - Foods not in the dataset (for example butter, oils, beer, snacks) are left out rather than guessed.
- **Car comparison:** the US EPA estimates an average passenger vehicle emits about 404 g of CO₂ per mile.
- **Typical package sizes** are our own simple defaults (for example 0.5 kg for meat, 1 L for milk), shown as estimates.

## Limits

- Results are estimates: real footprints depend on where and how food was produced.
- Receipt photos need to be fairly sharp and straight; crumpled or faded thermal paper reduces accuracy.
- Abbreviated receipt names vary by shop; unknown ones may need the AI model or a manual fix.

## Run it

```bash
npm install
npm run build      # outputs dist/
npx serve dist     # or any static web server
npm test
```

Open `?ai=off` to skip the AI model (keywords only).

## Built with

Tesseract.js, Transformers.js, ONNX Runtime Web, esbuild, plain HTML/CSS/JS. AI coding assistance: Claude (Anthropic),
which GenHacks allows when listed.

## License

MIT for this code. Tesseract (Apache-2.0), Transformers.js (Apache-2.0), ONNX Runtime (MIT); the AI model is
Apache-2.0 (sentence-transformers). Emissions data: Poore & Nemecek (2018) via Our World in Data (CC BY).
