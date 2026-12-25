// One medicine store (review A #9). Products live in the farm space's `medProducts`; older Beef
// and Dairy ledgers (v9 migration, early entries) also hold some in their own `medProducts`.
// Nothing is moved: every reader merges the two the same way, so the farm store and each
// ledger's product list always agree. The farm's own product wins when both have the same name.
import { listRecords, watchRecords, addRecord, updateRecord } from "./records.js";
import { canRead, canWrite } from "../core/policy.js";
import { session } from "./session.js";

/** Every reader sees the meat withdrawal, whichever ledger saved it. */
const withMeat = (p) => ((p.wdMeat == null || p.wdMeat === "") && p.wdMeatDays != null && p.wdMeatDays !== "" ? { ...p, wdMeat: p.wdMeatDays } : p);
const key = (p) => String(p?.name || "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * farm: farm-space products; local: [{ ledger, products }] or a plain product list (one ledger).
 * Returns products with `local: true, lid, ledgerName` on those that come from a ledger.
 */
export function mergeStores(farm = [], local = []) {
  const out = []; const seen = new Set();
  for (const p of farm) { if (p.deleted || !p.name) continue; const k = key(p); if (seen.has(k)) continue; seen.add(k); out.push(withMeat(p)); }
  const groups = Array.isArray(local) && local.length && local[0] && Array.isArray(local[0].products) ? local : [{ ledger: null, products: local }];
  for (const g of groups) for (const p of g.products || []) {
    if (p.deleted || !p.name) continue; const k = key(p); if (seen.has(k)) continue; seen.add(k);
    out.push({ ...withMeat(p), local: true, ...(g.ledger ? { lid: g.ledger.id, ledgerName: g.ledger.name, ledgerType: g.ledger.type } : {}) });
  }
  return out;
}

const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
/** Meat withdrawal in days (Dairy saves its own as wdMeatDays); null = not known. */
export const meatDays = (p) => num(p.wdMeat) ?? num(p.wdMeatDays);
/** Milk withdrawal in hours (older products have days); null = not known. */
export const milkHours = (p) => num(p.wdMilkHours) ?? (num(p.wdMilk) != null ? num(p.wdMilk) * 24 : null);
/** "1 ml per 50 kg" or "2 ml each"; "" when the label dose hasn't been added. */
export const doseRateText = (p) => (num(p.rateAmount) > 0 && num(p.rateKg) > 0 ? `${num(p.rateAmount)} ${p.unit || "ml"} per ${num(p.rateKg)} kg` : num(p.dosePerHead) > 0 ? `${num(p.dosePerHead)} ${p.unit || "ml"} each` : "");
/** A form's values as they are saved: numbers as numbers, every ledger's withdrawal fields filled. */
export function cleanMedicine(v) {
  const out = { name: String(v.name || "").trim(), unit: v.unit || "ml" };
  for (const k of ["rateAmount", "rateKg", "dosePerHead", "wdEggs"]) if (k in v) out[k] = num(v[k]);
  if ("wdMeat" in v) out.wdMeat = out.wdMeatDays = num(v.wdMeat);
  if ("wdMilkHours" in v) { const h = num(v.wdMilkHours); out.wdMilkHours = h; out.wdMilk = h == null ? null : Math.ceil(h / 24); }
  for (const k of ["batch", "expiry", "source"]) if (k in v) out[k] = String(v[k] || "").trim();
  return out;
}
/** Where this ledger's medicines are kept: the farm's shared store when the person can open it,
 *  otherwise a Beef or Dairy ledger's own list. home null = this person has no store. */
export function storePlace(ledger) {
  const space = ledger.type === "farm" ? ledger : session.farms?.().find((f) => f.farmId === ledger.farmId)?.space || null;
  if (space && canRead(space.role, "medProducts")) return { space, home: space.id, read: true, can: canWrite(space.role, "medProducts") };
  const own = ["beef", "dairy"].includes(ledger.type) && canRead(ledger.role, "medProducts");
  return { space: null, home: own ? ledger.id : null, read: own, can: own && canWrite(ledger.role, "medProducts") };
}
export function watchStore(ledger, cb) {
  const { space, home } = storePlace(ledger);
  if (space) return watchFarmStore(space, storeLedgers(session.ledgers, space.farmId), cb);
  return home ? watchRecords(home, "medProducts", {}, (l) => cb(mergeStores([], l)), () => cb([])) : () => {};
}
/** Put a medicine typed somewhere else (a treatment, a purchase) into the store. One already there
 *  only gets its new batch, expiry and supplier, and only when update is true. Returns its id. */
export function rememberMedicine(ledger, known, v, { update = false } = {}) {
  const { home, can } = storePlace(ledger); const rec = cleanMedicine(v); if (!can || !rec.name) return null;
  for (const k of Object.keys(rec)) if (rec[k] == null || rec[k] === "") delete rec[k];
  const old = (known || []).find((p) => key(p) === key(rec));
  if (!old) return addRecord(home, "medProducts", rec);
  if (update) {
    const { local, lid, ledgerName, ledgerType, ...plain } = old; const ch = {}; for (const k of ["batch", "expiry", "source"]) if (rec[k] && rec[k] !== old[k]) ch[k] = rec[k];
    if (Object.keys(ch).length) updateRecord(local ? lid || ledger.id : home, "medProducts", plain, ch);
  }
  return old.id;
}

/** Sector ledgers on the farm whose own product lists still count (those the person can read). */
export const storeLedgers = (ledgers, farmId) => ledgers.filter((l) => l.type !== "farm" && l.farmId === farmId && ["beef", "dairy"].includes(l.type) && canRead(l.role, "medProducts"));

/** Watch the whole farm store: farm space + every readable sector ledger. cb(mergedList). */
export function watchFarmStore(space, ledgers, cb) {
  let farm = []; const local = new Map(); const subs = [];
  const fire = () => cb(mergeStores(farm, ledgers.map((l) => ({ ledger: l, products: local.get(l.id) || [] }))));
  subs.push(watchRecords(space.id, "medProducts", {}, (l) => { farm = l; fire(); }, () => fire()));
  for (const l of ledgers) subs.push(watchRecords(l.id, "medProducts", {}, (list) => { local.set(l.id, list); fire(); }, () => {}));
  return () => subs.forEach((u) => u && u());
}
export async function loadFarmStore(space, ledgers) {
  const farm = space ? await listRecords(space.id, "medProducts").catch(() => []) : [];
  const local = await Promise.all(ledgers.map(async (l) => ({ ledger: l, products: await listRecords(l.id, "medProducts").catch(() => []) })));
  return mergeStores(farm, local);
}

/** For a sector ledger: the farm store plus the other Beef/Dairy ledgers' own products (its own come with its data). */
const othersOf = (ledger) => storeLedgers(session.ledgers, ledger.farmId).filter((l) => l.id !== ledger.id);
export function loadFarmProducts(space, ledger) { return loadFarmStore(space, othersOf(ledger)); }
export function watchFarmProducts(space, ledger, cb) { return watchFarmStore(space, othersOf(ledger), cb); }
