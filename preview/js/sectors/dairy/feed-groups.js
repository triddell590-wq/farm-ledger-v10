// Dairy feed by group (Tom, 2 Dec): beef's feed system for the dairy herd. The groups are the
// herd's own — Milking, Dry, Heifers, Calves, Bulls — which keep themselves up to date from the
// calving and dry-off records, so there's nothing to move. Each group's feed is entered for the
// whole group; cost a head is worked out; the milking group's margin over feed is its milk (from
// the latest milk cheque) less its feed.
import { mealStock } from "../feed-stock.js";
import { canRead, canWrite, canWriteMeta } from "../../core/policy.js";
import { vatOf } from "../../services/vat.js";
import { setMeta } from "../../services/records.js";
import { mealToday, feedEaten, silageStock, pitGeom, silageList } from "../beef/model/feed.js";
import { groupCosts, feedCheck, feedTotals } from "../beef/model/feed-costs.js";
import { mealFedCost } from "../beef/feed-cards.js";
import { feedPricesOf, patchFeedPrices, feedFor } from "../feed-kit.js";
import { onFarm, groupOf, GROUP_NAMES } from "./model/cows.js";

export const FEED_GROUPS = ["milking", "dry", "heifer", "calf", "bull"];
// Monthly housed silage need, tonnes fresh weight (DAERA guide figures via Research A).
export const SILAGE_T_MONTH = { milking: 1.5, dry: 1.2, heifer: 0.9, calf: 0.3, bull: 1.2 };
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const key = (g) => String(g?.groupId || "").replace(/^dairy:/, "");
const winterStart = (today) => { const y = +today.slice(0, 4); return today.slice(5) >= "09-01" ? `${y}-09-01` : `${y - 1}-09-01`; };

/** Milk worth a cow a day from the latest milk cheque, or null. */
function milkPerCowDay(finance) {
  const ch = (finance || []).filter((r) => !r.deleted && r.kind === "revenue" && r.category === "Milk" && r.cheque).sort((a, b) => String(b.cheque.month || b.date).localeCompare(String(a.cheque.month || a.date)))[0];
  if (!ch || !+ch.amount || !+ch.cheque.cows) return null;
  const month = ch.cheque.month || String(ch.date).slice(0, 7); const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  return { value: +ch.amount / +ch.cheque.cows / days, note: `milk worth £${(+ch.amount / +ch.cheque.cows / days).toFixed(2)} a cow a day (${MONTH_NAMES[m - 1]} cheque)` };
}

/** Everything the dairy feed screens need from a dairy snap. */
export function dairyFeed(snap) {
  const { data, today, lid, role } = snap; const money = canRead(role, "finance");
  const live = data.animals.filter(onFarm);
  const counts = {}; const members = {};
  for (const a of live) { const g = groupOf(snap.ix, a, today); counts[g] = (counts[g] || 0) + 1; (members[g] = members[g] || []).push(a); }
  const feedGroups = (data.feedGroups || []).filter((f) => !f.deleted && String(f.groupId || "").startsWith("dairy:"));
  const headsOf = (g) => counts[key(g)] || 0;
  const sil = snap.meta.silage || {}; const blockKg = pitGeom(silageList(sil)[0] || {})?.blockKg || 0;
  const opts = { headsOf };
  const stock = silageList(sil).length || (sil.bales || []).length ? silageStock(sil, { feedGroups, adjust: data.feedAdjust || [], data, today, opts }) : null;
  const day = mealToday(feedGroups, data.feedAdjust || [], data, today, blockKg, opts);
  const prices = feedPricesOf(money ? data.finance : [], feedGroups);
  const winter = feedEaten(feedGroups, data.feedAdjust || [], data, winterStart(today), today, blockKg, { ...opts, book: prices.meals, silagePrice: +prices.silage || 0 });
  const milk = money ? milkPerCowDay(data.finance) : null;
  const costs = money ? groupCosts({ feedGroups, adjust: data.feedAdjust || [], data, ix: null, today, blockKg, meals: prices.meals, silagePrice: +prices.silage || 0,
    headsOf, membersOf: (g) => members[key(g)] || [], outputOf: (g) => (key(g) === "milking" ? milk || { value: null } : null) }) : null;
  const check = costs ? feedCheck(data.finance, { from: costs.from, today, mealFedCost: mealFedCost(costs) }, (e) => vatOf(e).net) : null;
  if (costs) Object.assign(costs, { check, byGroup: new Map(costs.rows.map((r) => [r.group.id, r])), valuePerKgLive: 0 });
  const mealLeft = money ? mealStock({ finance: data.finance, feedGroups, adjust: data.feedAdjust || [], data, today, blockKg, opts, dayKg: day.kg }) : null;
  const k = { lid, today, silage: sil, saveSilage: (c) => setMeta(lid, "silage", c), canSil: canWriteMeta(role, "silage"), canFeed: canWrite(role, "feedGroups"), money, canPrices: money && canWrite(role, "finance"), savePrices: (c) => patchFeedPrices(lid, data.finance, c) };
  const groups = FEED_GROUPS.filter((g) => counts[g] || feedFor(feedGroups, `dairy:${g}`)).map((g) => ({ key: g, id: `dairy:${g}`, name: GROUP_NAMES[g], heads: counts[g] || 0, fg: feedFor(feedGroups, `dairy:${g}`) }));
  return { k, mealLeft, counts, feedGroups, stock, day, winter, prices, costs, groups, blockKg, totalOf: (fg) => (fg ? feedTotals({ fg, adjust: data.feedAdjust || [], data, today, blockKg: blockKg, headsOf, meals: prices.meals, silagePrice: +prices.silage || 0, money }) : null), rowOf: new Map(day.rows.map((r) => [r.group.id, r])) };
}
export { MONTH_NAMES, winterStart };
