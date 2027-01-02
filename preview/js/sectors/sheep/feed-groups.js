// Sheep feed by mob (Tom, 2 Dec): beef's feed groups for the flock. Each mob is a group: its feed is
// entered for the whole mob a day, the cost a head is worked out from the mob's count, and for
// lambs the margin over feed comes from their gain (expected, or 0.25 kg a day) × the lamb price.
import { mealStock } from "../feed-stock.js";
import { canRead, canWrite } from "../../core/policy.js";
import { vatOf } from "../../services/vat.js";
import { mealToday, feedEaten } from "../beef/model/feed.js";
import { groupCosts, feedCheck, feedTotals } from "../beef/model/feed-costs.js";
import { mealFedCost } from "../beef/feed-cards.js";
import { feedPricesOf, patchFeedPrices, feedFor } from "../feed-kit.js";
import { activeMobs } from "./model/mobs.js";

// Growing sheep: about 0.25 kg a day (AHDB lamb finishing guide); ewes and rams aren't valued on gain.
export const LAMB_GAIN = 0.25;
const GROWING = new Set(["lambs", "eweLambs", "hoggets"]);
export const LAMB_KO = 0.46; // kill-out, lamb
const winterStart = (today) => { const y = +today.slice(0, 4); return today.slice(5) >= "09-01" ? `${y}-09-01` : `${y - 1}-09-01`; };

export function sheepFeed(snap) {
  const { data, today, lid, role } = snap; const money = canRead(role, "finance");
  const mobs = activeMobs(data); const byId = new Map(mobs.map((m) => [m.id, m]));
  const mobOf = (g) => byId.get(String(g?.groupId || "").replace(/^sheep:/, ""));
  const feedGroups = (data.feedGroups || []).filter((f) => !f.deleted && String(f.groupId || "").startsWith("sheep:") && mobOf(f));
  const headsOf = (g) => snap.counts.get(mobOf(g)?.id) || 0; const opts = { headsOf };
  const day = mealToday(feedGroups, data.feedAdjust || [], data, today, 0, opts);
  const prices = feedPricesOf(money ? data.finance : [], feedGroups);
  const winter = feedEaten(feedGroups, data.feedAdjust || [], data, winterStart(today), today, 0, { ...opts, book: prices.meals, silagePrice: +prices.silage || 0 });
  const valueKg = (+prices.lambPpk || 0) / 100 * LAMB_KO;
  const costs = money ? groupCosts({ feedGroups, adjust: data.feedAdjust || [], data, ix: null, today, meals: prices.meals, silagePrice: +prices.silage || 0, valuePerKgLive: valueKg,
    headsOf, membersOf: () => [], targetGain: () => null, outputOf: (g) => (GROWING.has(mobOf(g)?.class) ? null : { value: null }) }) : null;
  // growing mobs without an expected gain use the guide figure
  if (costs) for (const r of costs.rows) if (r.gain == null && GROWING.has(mobOf(r.group)?.class) && valueKg && r.headDay != null) {
    r.gain = LAMB_GAIN; r.gainSource = "target"; r.valueHeadDay = LAMB_GAIN * valueKg; r.marginHeadDay = r.valueHeadDay - r.headDay; r.marginDay = r.marginHeadDay * r.heads;
  }
  if (costs) { const wm = costs.rows.filter((r) => r.marginDay != null); costs.marginDay = wm.length ? wm.reduce((t, r) => t + r.marginDay, 0) : null; costs.estimated = wm.some((r) => r.gainSource !== "weighed");
    costs.check = feedCheck(data.finance, { from: costs.from, today, mealFedCost: mealFedCost(costs) }, (e) => vatOf(e).net); costs.byGroup = new Map(costs.rows.map((r) => [r.group.id, r])); costs.valuePerKgLive = valueKg; }
  const mealLeft = money ? mealStock({ finance: data.finance, feedGroups, adjust: data.feedAdjust || [], data, today, opts, dayKg: day.kg }) : null;
  const k = { lid, today, silage: {}, saveSilage: () => {}, canSil: false, canFeed: canWrite(role, "feedGroups"), money, canPrices: money && canWrite(role, "finance"), savePrices: (c) => patchFeedPrices(lid, data.finance, c) };
  const groups = mobs.map((m) => ({ mob: m, id: `sheep:${m.id}`, name: m.name, heads: snap.counts.get(m.id) || 0, growing: GROWING.has(m.class), fg: feedFor(feedGroups, `sheep:${m.id}`) }));
  return { k, mealLeft, feedGroups, day, winter, prices, costs, groups, valueKg, totalOf: (fg) => (fg ? feedTotals({ fg, adjust: data.feedAdjust || [], data, today, blockKg: 0, headsOf, meals: prices.meals, silagePrice: +prices.silage || 0, money }) : null), rowOf: new Map(day.rows.map((r) => [r.group.id, r])) };
}
