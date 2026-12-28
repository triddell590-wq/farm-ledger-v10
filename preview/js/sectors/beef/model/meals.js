// Different meals for different groups (Tom, 24 Dec): weanlings on a 15% protein nut, finishers on
// a beef blend, each with its own price. A ration names its meal (mealId, mealName — anyone who
// feeds can see it); the £ a tonne stays in the ledger's finance price record (mealPrices), which
// Workers and vets can't read. A ration with no mealId is plain "Meal" at the general price, so
// rations saved before this keep working out exactly as they did. Pure.
export const GENERAL = "";
const pos = (v) => (+v > 0 ? +v : null);
const clean = (s) => String(s || "").trim().replace(/\s+/g, " ");
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** Every meal the ledger knows: priced ones, plus any named on a ration. */
export function mealBook({ general = null, list = [], feedGroups = [], log = [] } = {}) {
  const by = new Map();
  for (const m of list || []) if (m?.id) by.set(m.id, { id: m.id, name: clean(m.name) || "Meal", perTonne: pos(m.perTonne), used: false });
  for (const g of feedGroups || []) if (!g.deleted) for (const r of g.rations || []) {
    if (!r.mealId) continue;
    const m = by.get(r.mealId); if (m) m.used = true; else by.set(r.mealId, { id: r.mealId, name: clean(r.mealName) || "Meal", perTonne: null, used: true });
  }
  const meals = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  const priceOf = (id) => (id ? by.get(id)?.perTonne : pos(general)) || 0;
  const nameOf = (id) => (id ? by.get(id)?.name || "Meal" : meals.length ? "Other meal" : "Meal");
  /** { mealId: kg } → what it cost, and the names of any fed meal that has no price yet. */
  const cost = (byMeal) => { let total = 0; const unpriced = [];
    for (const [id, kg] of Object.entries(byMeal || {})) { if (!(kg > 0)) continue; const p = priceOf(id); if (p) total += (kg / 1000) * p; else unpriced.push(nameOf(id)); }
    return { total, unpriced }; };
  /** The price of a meal, or of silage, on a day gone by. */
  const priceOn = (id, day) => priceWas(log, `meal:${id || ""}`, day, priceOf(id)) || 0;
  const silageOn = (day, now) => priceWas(log, "silage", day, now) || 0;
  return { meals, log, priceOn, silageOn, general: pos(general), priceOf, nameOf, cost, any: !!pos(general) || meals.some((m) => m.perTonne) };
}
/** Prices that have changed: [{ key: "meal:<id>" | "silage", to, perTonne }] = the price up to (not on) `to`,
 *  kept beside the prices in finance, so feed already eaten stays at its own price (Tom, 28 Dec). */
export function priceWas(log, key, day, now) {
  let hit = null; for (const e of log || []) if (e.key === key && e.to > day && (!hit || e.to < hit.to)) hit = e;
  return hit ? hit.perTonne : now;
}
/** The log after prices change from `from`. was/next = { general, list, silage }; a part left out of next
 *  isn't changing. A first price is not a change: it covers the days already fed. */
export function logPrices(log, was, next, from) {
  let out = [...(log || [])];
  const put = (key, old, now) => {
    if (!pos(old) || pos(old) === pos(now)) return;
    let at = pos(old), first = null; for (const e of out) if (e.key === key && e.to >= from && (!first || e.to < first.to)) first = e;
    if (first) at = first.perTonne;
    out = out.filter((e) => !(e.key === key && e.to >= from)); if (at !== pos(now)) out.push({ key, to: from, perTonne: at });
  };
  if (next.general !== undefined) put("meal:", was.general, next.general);
  if (next.silage !== undefined) put("silage", was.silage, next.silage);
  if (next.list) for (const m of was.list || []) put(`meal:${m.id}`, m.perTonne, next.list.find((x) => x.id === m.id)?.perTonne);
  return out.sort((a, b) => a.key.localeCompare(b.key) || a.to.localeCompare(b.to));
}
/** The stored form of the price list. */
export const priceList = (meals) => meals.map((m) => ({ id: m.id, name: clean(m.name), perTonne: pos(m.perTonne) }));

/** The meal called `name`: the one already known by that name, or a new one. The id comes from the
 *  name, so the same meal added on two phones with no signal is one meal, not two. */
export function mealNamed(book, name) {
  const old = book.meals.find((m) => same(m.name, name)); if (old) return { ...old, isNew: false };
  const base = clean(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "meal";
  let id = base; for (let i = 2; book.meals.some((m) => m.id === id); i++) id = `${base}-${i}`;
  return { id, name: clean(name), perTonne: null, used: false, isNew: true };
}
/** The price list with one meal added or changed. */
export const withMeal = (book, meal) => priceList([...book.meals.filter((m) => m.id !== meal.id), meal].sort((a, b) => a.name.localeCompare(b.name)));
