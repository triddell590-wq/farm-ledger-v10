// Saving for the small-flock laying hens ledger (design 2026-12-03). One day record per flock per
// date (eggs and deaths update the same record); egg sales are an eggSales record (eggs, no £) plus,
// for the owner/manager, a money entry with paid/owing; customers carry no prices — those are the
// "egg-prices" money record. Workers record eggs and deaths only.
import { addRecord, updateRecord, softDelete, setMeta, asAction } from "../../services/records.js";
import { auth } from "../../core/auth.js";
import { canWrite } from "../../core/policy.js";
import { aliveAt } from "./model/flock.js";
import { ageWeeks } from "./model/hens.js";
import { EGG_PRICES_ID, eggPricesOf } from "./model/sales.js";

export const me = () => auth.user?.displayName || auth.user?.email || "";
const clean = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && !(typeof v === "number" && Number.isNaN(v))) r[k] = v; return r; };
const num = (v) => (v === "" || v == null || Number.isNaN(+String(v).replace(/,/g, "")) ? undefined : +String(v).replace(/,/g, ""));
const canMoney = (snap) => canWrite(snap.role, "finance");
// a day's record has a fixed id (flock + date), so two phones saving the same day offline land on
// one record — their fields merge — instead of making two
export const dayId = (flockId, date) => `day_${flockId}_${date}`;
const dayRec = (snap, flockId, date) => (snap.data.days || []).find((d) => !d.deleted && d.flockId === flockId && d.date === date) || null;

/** The day's eggs for one flock: updates that day's record if there is one. */
function saveDay_(snap, { flockId, date, eggs, cracked, usedHome, note }) {
  const f = snap.data.flocks.find((x) => x.id === flockId); const old = dayRec(snap, flockId, date);
  const data = clean({ eggsTotal: num(eggs) || 0, cracked: num(cracked), usedHome: num(usedHome), notes: note, partial: false, byName: me() });
  // a box cleared back to blank clears the old figure
  if (old) { updateRecord(snap.lid, "days", old, { ...data, cracked: num(cracked) ?? null, usedHome: num(usedHome) ?? null }); return old.id; }
  return addRecord(snap.lid, "days", clean({ houseId: f.houseId, flockId, date, alive: aliveAt(snap.c, f, date), wk: ageWeeks(f, date) ?? undefined, source: "manual", ...data }), dayId(flockId, date), { merge: true });
}
/** A death (or a cull) merged into that day's record. */
function addDeath_(snap, { flockId, date, n, cause }) {
  const f = snap.data.flocks.find((x) => x.id === flockId); const old = dayRec(snap, flockId, date);
  const deaths = [...(old?.deaths || [])]; const k = cause || "Found dead (unknown)";
  const m = deaths.find((y) => y.cause === k); if (m) m.n = +m.n + (+n || 1); else deaths.push({ cause: k, n: +n || 1 });
  const dead = deaths.filter((x) => !/^Culled/.test(x.cause)).reduce((t, x) => t + +x.n, 0); const culled = deaths.filter((x) => /^Culled/.test(x.cause)).reduce((t, x) => t + +x.n, 0);
  if (old) { updateRecord(snap.lid, "days", old, { deaths, dead, culled }); return old.id; }
  return addRecord(snap.lid, "days", clean({ houseId: f.houseId, flockId, date, deaths, dead, culled, alive: aliveAt(snap.c, f, date), wk: ageWeeks(f, date) ?? undefined, partial: true, byName: me() }), dayId(flockId, date), { merge: true });
}
/** An egg sale, honesty-box take or eggs given away: the eggs always, the £ only for money roles. */
function saveSale_(snap, { date, customerId, eggs, amount, paid = true, kind = "sale", sizes, houseId }) {
  const saleId = addRecord(snap.lid, "eggSales", clean({ date, kind, eggs: num(eggs) || 0, customerId: customerId || undefined, houseId: houseId || undefined, sizes: sizes && Object.values(sizes).some((x) => +x) ? sizes : undefined, byName: me() }));
  if (canMoney(snap) && num(amount)) {
    const fid = addRecord(snap.lid, "finance", clean({ kind: "revenue", category: "Eggs", amount: num(amount), date, paid: !!paid, paidOn: paid ? date : undefined, customerId: customerId || undefined, eggs: num(eggs) || 0, eggSaleId: saleId, source: "eggSale",
      note: kind === "honesty" ? "Honesty box" : undefined }));
    const rec = { id: saleId }; updateRecord(snap.lid, "eggSales", rec, { financeId: fid }, { history: false });
  }
  return saleId;
}
const markPaid_ = (snap, entry, date) => updateRecord(snap.lid, "finance", entry, { paid: true, paidOn: date });
function saveCustomer_(snap, v, old = null) {
  const data = clean({ name: v.name, phone: v.phone, note: v.note, usualEggs: num(v.usualEggs), orderDay: v.orderDay === "" || v.orderDay == null ? undefined : +v.orderDay });
  const id = old ? (updateRecord(snap.lid, "customers", old, data), old.id) : addRecord(snap.lid, "customers", data);
  if (canMoney(snap) && v.price !== undefined) { const p = eggPricesOf(snap.data.finance); saveEggPrices(snap, { perDozen: p.perDozen, byCustomer: { ...p.byCustomer, [id]: num(v.price) ?? null } }); }
  return id;
}
function saveEggPrices_(snap, { perDozen, byCustomer }) {
  const old = eggPricesOf(snap.data.finance).rec; const data = { perDozen: num(perDozen) ?? null, byCustomer: byCustomer || {} };
  return old ? updateRecord(snap.lid, "finance", old, data, { history: false }) : addRecord(snap.lid, "finance", { kind: "prices", category: "Egg prices", note: "Egg prices (not a money entry)", ...data }, EGG_PRICES_ID);
}
/** The farmer's "eggs in the store now" count: the store counts from here. */
const setStoreFrom_ = (snap, { date, eggs }) => {
  // what was already logged and sold that day is in the count, so the store adds only what comes after
  const dayEggs = (snap.data.days || []).filter((d) => !d.deleted && d.date === date).reduce((t, d) => t + (+d.eggsTotal || 0) - (+d.cracked || 0) - (+d.usedHome || 0), 0);
  const daySold = (snap.data.eggSales || []).filter((x) => !x.deleted && x.date === date).reduce((t, x) => t + (+x.eggs || 0), 0);
  return setMeta(snap.lid, "settings", { storeFrom: { date, eggs: num(eggs) || 0, dayEggs, daySold } });
};
const removeCustomer_ = (snap, c) => softDelete(snap.lid, "customers", c.id);

export const saveDay = asAction(saveDay_);
export const addDeath = asAction(addDeath_);
export const saveSale = asAction(saveSale_);
export const markPaid = asAction(markPaid_);
export const saveCustomer = asAction(saveCustomer_);
export const saveEggPrices = asAction(saveEggPrices_);
export const setStoreFrom = asAction(setStoreFrom_);
export const removeCustomer = asAction(removeCustomer_);
