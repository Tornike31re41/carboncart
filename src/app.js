import { CATEGORIES, SOURCE, byId } from "./data.js";
import { parseReceipt } from "./parse.js";
import { createMatcher } from "./match.js";
import { itemCo2, itemKg, summarize } from "./calc.js";
import { readReceipt } from "./ocr.js";

const $ = (s) => document.querySelector(s);
const fmt = (n, d = 1) => (n >= 100 ? Math.round(n).toLocaleString() : n.toFixed(d));

const params = new URLSearchParams(location.search);
let matcher;
async function getMatcher() {
  if (matcher) return matcher;
  if (params.get("ai") === "off") return (matcher = createMatcher(null));
  const ai = await import("./ai.js");
  ai.configureAI({ wasmBase: new URL("./vendor/ort/", document.baseURI).href, host: params.get("aihost") || undefined });
  matcher = createMatcher(ai.createEmbedder(onProgress));
  return matcher;
}

let items = [];

// ---------- progress ----------
function setStatus(text, progress) {
  $("#status").hidden = !text;
  $("#status-text").textContent = text || "";
  $("#bar").hidden = progress == null;
  if (progress != null) $("#bar").value = progress;
}
function onProgress(p) {
  if (p.phase === "ocr-load") setStatus("Getting the text reader ready…", null);
  if (p.phase === "ocr") setStatus(`Reading your receipt… ${Math.round(p.progress * 100)}%`, p.progress);
  if (p.phase === "ai-load") setStatus(`Loading the AI food matcher (one time): ${Math.round(p.loaded / 1e6)} of ${Math.round(p.total / 1e6)} MB`, p.loaded / p.total);
}

// ---------- flow ----------
async function scan(file) {
  $("#results").hidden = true;
  $("#hero").classList.add("compact");
  try {
    showPreview(file);
    setStatus("Getting the text reader ready…", null);
    const text = await readReceipt(file, onProgress);
    $("#ocr-text").textContent = text;
    const lines = parseReceipt(text);
    if (!lines.length) {
      setStatus("I couldn't find any items with prices. Try a sharper, straighter photo, or add items by hand below.");
      items = [];
      render();
      return;
    }
    setStatus("Matching items to foods…", null);
    const m = await getMatcher();
    const matches = await m.matchAll(lines.map((l) => l.text));
    items = lines.map((l, i) => ({ ...l, id: matches[i].id, method: matches[i].method, confidence: matches[i].confidence, kgOverride: null }));
    setStatus("");
    render();
  } catch (err) {
    console.error(err);
    setStatus(`Something went wrong: ${err.message || err}. Check your connection for the first run, then try again.`);
  }
}

function showPreview(file) {
  const url = URL.createObjectURL(file);
  $("#preview").src = url;
  $("#preview-wrap").hidden = false;
}

// ---------- rendering ----------
const options = [`<option value="">Not food / skip</option>`]
  .concat(CATEGORIES.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<option value="${c.id}">${c.name} (${c.co2} kg CO₂e/kg)</option>`))
  .join("");

function render() {
  const s = summarize(items);
  $("#results").hidden = false;
  $("#total").textContent = fmt(s.total);
  $("#car").textContent = s.total > 0 ? `About the same as driving ${fmt(s.carKm, 0)} km in an average petrol car.` : "";

  // swaps
  $("#swaps").replaceChildren(
    ...s.swaps.map((w) => {
      const li = document.createElement("li");
      const pct = Math.round((w.save / itemCo2(w.item)) * 100);
      li.innerHTML = `<span class="swap-from"></span> → <b class="swap-to"></b><span class="save">save ${fmt(w.save)} kg CO₂e (−${pct}%)</span>`;
      li.querySelector(".swap-from").textContent = w.from.name;
      li.querySelector(".swap-to").textContent = w.to.name;
      return li;
    }),
  );
  $("#swaps-card").hidden = s.swaps.length === 0;

  // groups
  const max = s.byGroup[0]?.[1] || 1;
  $("#groups").replaceChildren(
    ...s.byGroup.map(([g, v]) => {
      const row = document.createElement("div");
      row.className = "grow";
      row.innerHTML = `<span class="gname"></span><span class="gbar"><span></span></span><span class="gval"></span>`;
      row.querySelector(".gname").textContent = g;
      row.querySelector(".gbar span").style.width = `${(v / max) * 100}%`;
      row.querySelector(".gval").textContent = `${fmt(v)} kg`;
      return row;
    }),
  );

  // items
  const body = $("#items");
  body.replaceChildren(
    ...items.map((it, idx) => {
      const tr = document.createElement("div");
      tr.className = "item" + (it.id ? "" : " skipped");
      const kg = itemKg(it);
      const kgNote = it.kgOverride != null ? "you set" : it.kg != null ? "from receipt" : "typical, estimate";
      const badge = it.method === "ai" ? `<span class="badge ai" title="Matched by the AI model, please check">AI guess</span>` : it.method === "manual" ? "" : "";
      tr.innerHTML = `
        <div class="iname"><span class="raw"></span>${badge}</div>
        <select aria-label="Food category">${options}</select>
        <label class="kg"><input type="number" min="0" step="0.05" aria-label="Kilograms"> kg <small></small></label>
        <div class="ico2"></div>`;
      tr.querySelector(".raw").textContent = it.text;
      const sel = tr.querySelector("select");
      sel.value = it.id || "";
      sel.addEventListener("change", () => {
        it.id = sel.value || null;
        it.method = "manual";
        render();
      });
      const inp = tr.querySelector("input");
      inp.value = it.id ? +kg.toFixed(2) : "";
      inp.disabled = !it.id;
      inp.addEventListener("change", () => {
        const v = parseFloat(inp.value);
        it.kgOverride = isFinite(v) && v >= 0 ? v : null;
        render();
      });
      tr.querySelector("small").textContent = it.id ? kgNote : "";
      tr.querySelector(".ico2").textContent = it.id ? `${fmt(itemCo2(it))} kg CO₂e` : "—";
      tr.dataset.idx = idx;
      return tr;
    }),
  );

  const notes = [];
  if (s.estimated) notes.push(`${s.estimated} item${s.estimated > 1 ? "s use" : " uses"} a typical package size because the receipt shows no weight. Edit the kg to make it exact.`);
  if (s.unmatched) notes.push(`${s.unmatched} line${s.unmatched > 1 ? "s were" : " was"} skipped (not food, or not in the dataset). Pick a food if one is wrong.`);
  if (items.some((i) => i.method === "ai")) notes.push("Items marked “AI guess” were matched by meaning, not by keyword. Please check them.");
  $("#notes").replaceChildren(...notes.map((n) => Object.assign(document.createElement("li"), { textContent: n })));
}

// ---------- events ----------
$("#file").addEventListener("change", (e) => e.target.files[0] && scan(e.target.files[0]));
for (const b of document.querySelectorAll("[data-sample]")) {
  b.addEventListener("click", async () => {
    const res = await fetch(b.dataset.sample);
    const blob = await res.blob();
    scan(new File([blob], "sample.png", { type: blob.type }));
  });
}
$("#add").addEventListener("click", () => {
  items.push({ text: "Added by hand", price: 0, kg: null, count: 1, id: "beef", method: "manual", kgOverride: null });
  render();
  $("#items").lastElementChild?.querySelector("select")?.focus();
});
$("#source").href = SOURCE.url;
$("#source").textContent = SOURCE.title;

// expose for automated tests
window.__carboncart = { get items() { return items; }, summarize: () => summarize(items) };
