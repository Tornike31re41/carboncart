import { byId, SWAPS } from "./data.js";

// EPA: the average passenger vehicle emits about 404 g of CO2 per mile (≈ 0.251 kg per km).
export const CAR_KG_PER_KM = 0.404 / 1.609;

/** item: { id, kg (from receipt or null), count, kgOverride } -> kilograms used for the estimate */
export function itemKg(item) {
  if (item.kgOverride != null) return item.kgOverride;
  if (item.kg != null) return item.kg;
  const c = byId[item.id];
  return c ? c.typicalKg * (item.count || 1) : 0;
}

export function itemCo2(item) {
  const c = byId[item.id];
  return c ? c.co2 * itemKg(item) : 0;
}

export function summarize(items) {
  const counted = items.filter((i) => byId[i.id]);
  const total = counted.reduce((s, i) => s + itemCo2(i), 0);
  const byGroup = {};
  for (const i of counted) {
    const g = byId[i.id].group;
    byGroup[g] = (byGroup[g] || 0) + itemCo2(i);
  }
  const swaps = [];
  for (const i of counted) {
    for (const alt of SWAPS[i.id] || []) {
      const save = (byId[i.id].co2 - byId[alt].co2) * itemKg(i);
      if (save > 0.2) swaps.push({ item: i, from: byId[i.id], to: byId[alt], save });
    }
  }
  // best swap per item, biggest savings first
  const best = new Map();
  for (const s of swaps) if (!best.has(s.item) || best.get(s.item).save < s.save) best.set(s.item, s);
  return {
    total,
    carKm: total / CAR_KG_PER_KM,
    byGroup: Object.entries(byGroup).sort((a, b) => b[1] - a[1]),
    swaps: [...best.values()].sort((a, b) => b.save - a.save).slice(0, 3),
    unmatched: items.filter((i) => !byId[i.id]).length,
    estimated: counted.filter((i) => i.kg == null && i.kgOverride == null).length,
  };
}
