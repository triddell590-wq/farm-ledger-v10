// Egg sales and customers (design 2026-12-03). The £ is in the ledger's money records: a sale is a
// revenue entry (source "eggSale") on the day it's made, with paid/owing; prices are the
// "egg-prices" record. Only owners, managers and the accountant read these. Pure.
export const EGG_PRICES_ID = "egg-prices";
export const EGG_UNITS = { egg: 1, half: 6, dozen: 12, tray: 30 };
export const UNIT_NAMES = { egg: "eggs", half: "half dozens", dozen: "dozens", tray: "trays of 30" };

/** Unpaid egg sales: total, by customer ("none" = farm gate), and the entries. */
export function owing(finance) {
  const entries = (finance || []).filter((e) => !e.deleted && e.source === "eggSale" && e.kind === "revenue" && e.paid === false);
  const byCustomer = new Map();
  for (const e of entries) { const k = e.customerId || "none"; byCustomer.set(k, (byCustomer.get(k) || 0) + (+e.amount || 0)); }
  return { total: entries.reduce((t, e) => t + (+e.amount || 0), 0), byCustomer, entries };
}
/** A dozen's price for a customer: their own, else the usual price. */
export function priceFor(prices, customerId) {
  const own = customerId && prices?.byCustomer?.[customerId];
  return +own > 0 ? +own : +prices?.perDozen > 0 ? +prices.perDozen : null;
}
export function eggPricesOf(finance) { const r = (finance || []).find((e) => e.id === EGG_PRICES_ID && !e.deleted); return r ? { perDozen: r.perDozen ?? null, byCustomer: r.byCustomer || {}, rec: r } : { perDozen: null, byCustomer: {}, rec: null }; }
import { canWrite } from "../../../core/policy.js";
/** Selling writes both the egg record and the money record: owner and manager (not the accountant,
 *  who can't write egg records, nor workers, who don't handle money). */
export const canSell = (role) => canWrite(role, "finance") && canWrite(role, "eggSales");
