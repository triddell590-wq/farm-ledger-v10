// Small-flock egg money (design 2026-12-03): eggs sold, costs, cost a dozen, price a dozen, profit.
// Money entries are the farm's own records; nothing here is ever added to them. Pure.
import { owing } from "./sales.js";
import { aliveAt } from "./flock.js";
import { liveFlocks } from "./hens.js";

const inRange = (e, from, to) => !e.deleted && e.date >= from && e.date <= to;
const n = (v) => (isFinite(+v) ? +v : 0);

export function moneyFor(c, from, to) {
  const fin = c.data.finance || [];
  const eggSales = fin.filter((e) => inRange(e, from, to) && e.kind === "revenue" && (e.source === "eggSale" || e.category === "Eggs"));
  const otherIn = fin.filter((e) => inRange(e, from, to) && e.kind === "revenue" && !eggSales.includes(e)).reduce((t, e) => t + n(e.amount), 0);
  const sold = eggSales.reduce((t, e) => t + n(e.amount), 0); const eggsSold = eggSales.reduce((t, e) => t + n(e.eggs), 0);
  // price a dozen only from sales with an egg count (honesty-box takings without one would inflate it)
  const counted = eggSales.filter((e) => n(e.eggs) > 0).reduce((t, e) => t + n(e.amount), 0);
  const costs = fin.filter((e) => inRange(e, from, to) && e.kind === "expense").reduce((t, e) => t + n(e.amount), 0);
  const dozens = (c.data.days || []).filter((d) => inRange(d, from, to)).reduce((t, d) => t + n(d.eggsTotal), 0) / 12;
  return { sold, otherIn, costs, dozens, costPerDozen: dozens ? costs / dozens : null, pricePerDozen: eggsSold ? counted / (eggsSold / 12) : null, profit: sold + otherIn - costs, owing: owing(fin).total };
}

/** One flock's share: its own costs and sales, plus the rest split by hen numbers at `to`. */
export function flockShare(c, f, from, to) {
  const hens = (x) => Math.max(0, aliveAt(c, x, to, { end: true }));
  const all = liveFlocks(c, to); const total = all.reduce((t, x) => t + hens(x), 0); const share = total ? hens(f) / total : 0;
  const fin = (c.data.finance || []).filter((e) => inRange(e, from, to));
  const part = (kind) => fin.filter((e) => e.kind === kind).reduce((t, e) => t + (e.flockId === f.id ? n(e.amount) : e.flockId ? 0 : n(e.amount) * share), 0);
  const costs = part("expense"); const sold = part("revenue");
  return { costs, sold, profit: sold - costs };
}
