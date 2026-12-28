// Feed cost and margin over feed per feed group (Tom, 10 Nov). Pure.
// Money keeps only real invoices; this is "feed used" — what each group ate, valued at the meal
// price and a silage value per tonne — for cost per head and margin per group. It is never added to
// money out, so nothing is counted twice. A monthly check lines up feed invoices against meal fed.
import { addDays, daysBetween } from "../../../core/dates.js";
import { feedEaten, mealToday, feedMembers } from "./feed.js";
import { onFarm, dlwg } from "./animals.js";
import { mealBook } from "./meals.js";

const n = (v) => (isFinite(+v) ? +v : 0);
export const monthStart = (today) => `${today.slice(0, 7)}-01`;
/** Money entries that are feed bought (meal, nuts, concentrates, minerals…), not the price record. */
export const isFeedInvoice = (e) => e && !e.deleted && e.kind === "expense" && /feed|meal|nuts|concentrate|ration|blend/i.test(`${e.category || ""}`);

/**
 * Per feed group, from `from` to `today`: meal and silage fed and what they cost; today's cost a
 * head; margin over feed a head a day = (average daily gain of the group's cattle × value of a kg
 * live) − today's feed cost a head. valuePerKgLive = £/kg dead × kill-out %.
 */
// Weighing is optional (Tom, 20 Nov): gain comes from weights when there are any (two 14+ days
// apart — scales, tape or judged by eye, which counts as an estimate), otherwise the gain the farmer expects for the group, otherwise the herd's target gain for
// the class most of the group are in (Targets). gainSource says which, so estimates are labelled.
export function groupCosts({ feedGroups, adjust, data, ix, today, blockKg = 0, mealPrice = 0, meals = mealBook({ general: mealPrice }), silagePrice = 0, valuePerKgLive = 0, from = monthStart(today), targetGain = () => null, headsOf = null, membersOf = null, outputOf = null }) {
  // meals: the price book (meals.js) — each group's meal at its own price. A meal with no price isn't
  // costed as free: that group has no cost a head or margin, and `unpriced` names the meal.
  // headsOf/membersOf: groups that aren't lists of animals (sheep mobs, dairy groups). outputOf(g) gives
  // { value a head a day, note } when the output isn't weight gain (a milking cow's milk) — Tom, 2 Dec.
  const opts = headsOf ? { headsOf } : {};
  const tday = mealToday(feedGroups, adjust, data, today, blockKg, opts);
  const days = daysBetween(from, today) + 1;
  const rows = [];
  for (const r of tday.rows) {
    if (!r.ration) continue;
    const g = r.group; const eaten = feedEaten([g], adjust, data, from, today, blockKg, { ...opts, book: meals, silagePrice });
    const dayMeal = meals.cost({ [r.mealId]: r.meal }), fedMeal = { total: eaten.mealCost, unpriced: eaten.unpriced }; const silCost = (sil) => (sil / 1000) * silagePrice;
    const dayCost = dayMeal.total + silCost(r.silage); const known = !dayMeal.unpriced.length; const headDay = r.heads && known ? dayCost / r.heads : null;
    const ids = new Set(feedMembers(g, data));
    const members = membersOf ? membersOf(g) : (data.animals || []).filter((a) => ids.has(a.id) && onFarm(a));
    const dl = ix ? members.map((a) => dlwg(ix, a)).filter((d) => d && isFinite(d.value)) : []; const gains = dl.map((d) => d.value);
    const other = outputOf ? outputOf(g) : null;
    const expected = +g.expectedGain > 0 ? +g.expectedGain : null; const target = targetGain(members);
    const gain = gains.length ? gains.reduce((t, v) => t + v, 0) / gains.length : expected ?? (target > 0 ? target : null);
    const gainSource = gains.length ? (dl.some((d) => d.byEye) ? "eye" : "weighed") : expected != null ? "expected" : gain != null ? "target" : null;
    const valueHeadDay = other ? other.value ?? null : gain != null && valuePerKgLive ? gain * valuePerKgLive : null;
    const marginHeadDay = valueHeadDay != null && headDay != null ? valueHeadDay - headDay : null;
    rows.push({ group: g, heads: r.heads, mealId: r.mealId, mealName: r.mealId ? meals.nameOf(r.mealId) : "", unpricedToday: dayMeal.unpriced, unpriced: [...new Set([...dayMeal.unpriced, ...fedMeal.unpriced])], mealCost: fedMeal.total, mealDay: r.meal, silageDay: r.silage, dayCost, headDay,
      meal: eaten.meal, silage: eaten.silage, cost: fedMeal.total + eaten.silageCost, gain: other ? null : gain, gainSource: other ? (other.value != null ? "other" : null) : gainSource, valueNote: other?.note || null, weighed: gains.length, valueHeadDay, marginHeadDay,
      marginDay: marginHeadDay != null ? marginHeadDay * r.heads : null });
  }
  const tot = (k) => rows.reduce((t, x) => t + (x[k] || 0), 0);
  const withMargin = rows.filter((x) => x.marginDay != null);
  const estimated = withMargin.some((x) => !["weighed", "other"].includes(x.gainSource));
  return { from, days, rows, estimated, cost: tot("cost"), dayCost: tot("dayCost"), meal: tot("meal"), silage: tot("silage"), heads: tot("heads"), mealCost: tot("mealCost"),
    unpriced: [...new Set(rows.flatMap((x) => x.unpriced))], headDay: (() => { const c = rows.filter((x) => x.headDay != null); const h = c.reduce((t, x) => t + x.heads, 0); return h ? c.reduce((t, x) => t + x.dayCost, 0) / h : null; })(),
    marginDay: withMargin.length ? withMargin.reduce((t, x) => t + x.marginDay, 0) : null, priced: !!(meals.any || silagePrice) };
}

/** What one group has eaten and cost so far (Tom, 28 Dec): since it was first fed, or the day the farmer
 *  picked (totalFrom, e.g. a new batch), and this month when that is a different figure. */
export function feedTotals({ fg, adjust, data, today, blockKg = 0, headsOf = null, meals = mealBook(), silagePrice = 0, money = false }) {
  const first = (fg?.rations || []).filter((r) => !r.stopped).map((r) => r.from).sort()[0]; if (!first || first > today) return null;
  const since = fg.totalFrom && fg.totalFrom > first ? fg.totalFrom : first; const start = monthStart(today);
  const part = (from) => { const e = feedEaten([fg], adjust, data, from, today, blockKg, { ...(headsOf ? { headsOf } : {}), book: meals, silagePrice }); return { ...e, cost: e.mealCost + e.silageCost }; };
  return { first, since, money, silagePriced: silagePrice > 0, unmeasured: !blockKg && (fg.rations || []).some((r) => n(r.blocks) > 0), all: part(since), month: since < start ? part(start) : null };
}

/** This month: feed invoices (net of VAT where known) against the meal fed, valued at the meal price
 *  (mealFedCost when groups are on different meals; null when one of them has no price). */
export function feedCheck(finance, { from, today, mealFedKg, mealPrice, mealFedCost }, netOf = (e) => n(e.amount)) {
  const inv = (finance || []).filter((e) => isFeedInvoice(e) && e.date >= from && e.date <= today);
  const bought = inv.reduce((t, e) => t + netOf(e), 0);
  const fed = mealFedCost !== undefined ? mealFedCost : mealPrice ? (mealFedKg / 1000) * mealPrice : null;
  return { invoices: inv.length, bought, fed, diff: fed != null ? bought - fed : null };
}
void addDays;
