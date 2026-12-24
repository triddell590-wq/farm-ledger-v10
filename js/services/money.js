// Money entries: ledgers/{lid}/finance/{id} = { kind: 'revenue'|'expense', category, amount (£),
// date 'YYYY-MM-DD', note, vat?, lines?, source?, split? } — v9's shape, so Tom's records move as-is.
// Where an entry lives (Builder decision, see ARCHITECTURE.md §3): in the ledger it belongs to;
// "Whole farm" entries (rates, insurance, shared diesel) in the farm space. Overview → Money adds
// them all up; each ledger's Money tab shows its own (sectors/ledger-money.js).
import { listRecords, watchRecords, getRecord, addRecord, updateRecord } from "./records.js";
import { canRead } from "../core/policy.js";
import { farmSpace } from "./ledger-data.js";
import { VAT_SETTINGS_ID, vatPeriods, vatReturn } from "./vat.js";
import { todayStr } from "../core/dates.js";

export const EXPENSE_CATEGORIES = ["Animal Purchase", "Feed", "Vet & medicine", "Medicine", "Fertiliser", "Diesel", "Contractor", "Machinery Maintenance", "Bedding", "Rent & rates", "Insurance", "Wages", "Miscellaneous"];
export const REVENUE_CATEGORIES = ["Livestock Sales", "Milk", "Eggs", "Crop Sales", "Subsidy", "Other Income"];

export function periodRange(period, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (period === "month") return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  // NI tax year default: 6 April – 5 April (design/01 §7.2 "April–April").
  const tyStart = (yr) => new Date(yr, 3, 6);
  const start = now >= tyStart(y) ? tyStart(y) : tyStart(y - 1);
  if (period === "ytd") return [iso(start), iso(now)];
  const ls = new Date(start.getFullYear() - 1, 3, 6); const le = new Date(start.getFullYear(), 3, 5);
  return [iso(ls), iso(le)];
}

/** Money for ledgers the person may read finance in. Returns { rows, byLedger, byCat, totalIn, totalOut }. */
export async function moneyFor(ledgers, [from, to]) {
  const rows = [];
  await Promise.all(ledgers.map(async (l) => {
    if (!canRead(l.role, "finance")) return;
    try { (await listRecords(l.id, "finance")).forEach((r) => { if ((r.kind === "revenue" || r.kind === "expense") && (!from || r.date >= from) && (!to || r.date <= to)) rows.push({ ...r, ledger: l }); }); } catch (e) { /* no access */ }
  }));
  const byLedger = new Map(); const byCat = new Map(); let totalIn = 0, totalOut = 0;
  for (const r of rows) {
    const a = Number(r.amount) || 0; const k = r.ledger.id;
    if (!byLedger.has(k)) byLedger.set(k, { ledger: r.ledger, in: 0, out: 0 });
    if (r.kind === "revenue") { totalIn += a; byLedger.get(k).in += a; }
    else { totalOut += a; byLedger.get(k).out += a; byCat.set(r.category || "Other", (byCat.get(r.category || "Other") || 0) + a); }
  }
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { rows, byLedger: [...byLedger.values()], byCat: [...byCat.entries()].sort((a, b) => b[1] - a[1]), totalIn, totalOut };
}

/** Call `cb` (once for a burst of changes) whenever money in any of these ledgers changes, on this
 *  phone or someone else's. Returns stop(). */
export function watchMoney(ledgers, cb) {
  let t = null; const first = new Set();
  const subs = ledgers.filter((l) => canRead(l.role, "finance")).map((l) => watchRecords(l.id, "finance", {}, () => {
    if (!first.has(l.id)) { first.add(l.id); return; } // the list as it already stands
    clearTimeout(t); t = setTimeout(cb, 60);
  }, () => {}));
  return () => { clearTimeout(t); subs.forEach((u) => typeof u === "function" && u()); };
}

// The farm's VAT set-up, shared by everyone who sees the money (so it lives in the farm space's
// finance, where the accountant can read it): registered "yes" | "no", returns, stagger (vat.js).
const VAT_DEFAULTS = { registered: "yes", returns: "quarterly", stagger: 1 };
const spaceOf = (ledger) => (ledger.type === "farm" ? ledger : farmSpace(ledger));
export async function vatSettings(ledger) {
  const space = spaceOf(ledger); if (!space) return { ...VAT_DEFAULTS };
  const r = await getRecord(space.id, "finance", VAT_SETTINGS_ID).catch(() => null);
  return { ...VAT_DEFAULTS, ...(r || {}) };
}
export async function saveVatSettings(ledger, s) {
  const space = spaceOf(ledger); if (!space) return;
  const data = { kind: "settings", registered: s.registered, returns: s.returns, stagger: +s.stagger || 1 };
  const old = await getRecord(space.id, "finance", VAT_SETTINGS_ID).catch(() => null);
  return old ? updateRecord(space.id, "finance", old, data, { history: false }) : addRecord(space.id, "finance", data, VAT_SETTINGS_ID);
}

/** The VAT return for one period (0 = the current one, 1 = the one before…), or null when the farm isn't VAT registered. */
export async function vatPeriodFor(ledgers, at = 0) {
  const s = ledgers.length ? await vatSettings(ledgers[0]) : null;
  if (!s || s.registered === "no") return null;
  const periods = vatPeriods(s, todayStr(), 8); const p = periods[Math.min(at, periods.length - 1)];
  const m = await moneyFor(ledgers, [p.from, p.to]);
  return { periods, period: p, ...vatReturn(m.rows, p.from, p.to) };
}
