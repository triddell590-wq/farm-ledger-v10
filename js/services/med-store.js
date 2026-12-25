// One medicine store (review A #9). Products live in the farm space's `medProducts`; older Beef
// and Dairy ledgers (v9 migration, early entries) also hold some in their own `medProducts`.
// Nothing is moved: every reader merges the two the same way, so the farm store and each
// ledger's product list always agree. The farm's own product wins when both have the same name.
import { listRecords, watchRecords, addRecord, updateRecord } from "./records.js";
import { canRead, canWrite } from "../core/policy.js";
import { session } from "./session.js";

const key = (p) => String(p?.name || "").trim().toLowerCase().replace(/\s+/g, " ");

const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };

// ---- one medicine, several kinds of animal (Tom, 25 Dec): the bottle (name, batch, expiry) is shared
// by the whole farm; the dose and the withdrawal are kept for each kind, because the label's differ.
// Saved as `animals: { cattle: { rateAmount, rateKg, wdMeat … }, sheep: { … } }`.
export const ANIMAL_KINDS = [["cattle", "Cattle"], ["sheep", "Sheep"], ["pigs", "Pigs"], ["poultry", "Poultry"]];
export const kindName = (k) => (ANIMAL_KINDS.find(([id]) => id === k) || [k, k])[1];
const KIND_OF = { beef: "cattle", dairy: "cattle", sheep: "sheep", pigs: "pigs", layers: "poultry", broilers: "poultry" };
export const kindOf = (type) => KIND_OF[type] || null;
const LABEL = ["rateAmount", "rateKg", "dosePerHead", "wdMeat", "wdMilkHours", "wdEggs"];
/** Label figures as numbers, blanks left out. Older products have meat as wdMeatDays, milk in days. */
export function labelOf(v) {
  const out = {}; for (const k of LABEL) { const n = num(v[k]); if (n != null) out[k] = n; }
  if (out.wdMeat == null && num(v.wdMeatDays) != null) out.wdMeat = num(v.wdMeatDays);
  if (out.wdMilkHours == null && num(v.wdMilk) != null) out.wdMilkHours = num(v.wdMilk) * 24;
  return out;
}
/** The kinds a product is set up for. One saved before kinds existed counts for the only animal it can
 *  be: cattle from a Beef or Dairy list or with a milk withdrawal, poultry with an egg withdrawal, else
 *  the farm's only kind. If it could be several, none: it is never guessed. */
function animalsOf(p, { cattle = false, kinds = [] } = {}) {
  if (p.animals && Object.keys(p.animals).length) return p.animals;
  const l = labelOf(p); if (!Object.keys(l).length) return {};
  const k = cattle || l.wdMilkHours != null ? "cattle" : l.wdEggs != null ? "poultry" : kinds.length === 1 ? kinds[0] : null;
  return k ? { [k]: l } : {};
}
/** A product as one ledger uses it: only that kind of animal's dose and withdrawal. notSet = none yet. */
export function forLedger(p, type) {
  const l = p.animals?.[kindOf(type)] || null; const v = l || {};
  return { ...p, base: p, notSet: !l, rateAmount: v.rateAmount ?? null, rateKg: v.rateKg ?? null, dosePerHead: v.dosePerHead ?? null, wdMeat: v.wdMeat ?? null, wdMeatDays: v.wdMeat ?? null,
    wdMilkHours: v.wdMilkHours ?? null, wdMilk: v.wdMilkHours == null ? null : Math.ceil(v.wdMilkHours / 24), wdEggs: v.wdEggs ?? null };
}
export const storeFor = (list, type) => (list || []).filter((p) => !p.deleted).map((p) => forLedger(p, type));

/**
 * farm: farm-space products; local: [{ ledger, products }] or a plain product list (one ledger).
 * kinds: the kinds of animal on the farm. Returns products with `animals` filled in, and
 * `local: true, lid, ledgerName` on those that come from a ledger. The same name twice is one
 * medicine: the first (the farm's) wins, and keeps the other's figures for a kind it doesn't have.
 */
export function mergeStores(farm = [], local = [], kinds = []) {
  const out = []; const seen = new Map();
  const put = (p, opts, extra) => {
    if (p.deleted || !p.name) return; const k = key(p); const animals = animalsOf(p, opts); const was = seen.get(k);
    if (was) { was.animals = { ...animals, ...was.animals }; return; }
    const rec = { ...p, animals: { ...animals }, ...extra }; seen.set(k, rec); out.push(rec);
  };
  for (const p of farm) put(p, { kinds }, {});
  const groups = Array.isArray(local) && local.length && local[0] && Array.isArray(local[0].products) ? local : [{ ledger: null, products: local }];
  for (const g of groups) for (const p of g.products || []) put(p, { cattle: true }, { local: true, ...(g.ledger ? { lid: g.ledger.id, ledgerName: g.ledger.name, ledgerType: g.ledger.type } : {}) });
  return out;
}

/** "1 ml per 50 kg" or "2 ml each"; "" when the label dose hasn't been added. */
export const doseRateText = (l, unit = "ml") => (num(l?.rateAmount) > 0 && num(l?.rateKg) > 0 ? `${num(l.rateAmount)} ${unit} per ${num(l.rateKg)} kg` : num(l?.dosePerHead) > 0 ? `${num(l.dosePerHead)} ${unit} each` : "");
/** The bottle, as it is saved. */
export function cleanMedicine(v) {
  const out = { name: String(v.name || "").trim(), unit: v.unit || "ml" };
  for (const k of ["batch", "expiry", "source"]) if (k in v) out[k] = String(v[k] || "").trim();
  return out;
}
/** Figures from before kinds, cleared once a medicine's kinds are saved, so they can't be read again. */
export function clearOld(p) { const out = {}; for (const k of [...LABEL, "wdMeatDays", "wdMilk"]) if (p[k] != null) out[k] = null; return out; }
/** A merged product as its own record again (without what the merge or a ledger's view added). */
export const asRecord = (p) => { const { local, lid, ledgerName, ledgerType, ...rec } = p.base || p; return rec; };
/** The kinds of animal on a farm. */
export const farmKinds = (farmId) => ANIMAL_KINDS.map(([k]) => k).filter((k) => session.ledgers.some((l) => l.farmId === farmId && kindOf(l.type) === k));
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
/** Put a medicine used or bought in a ledger into the store, with what was entered as that ledger's
 *  kind of animal's dose and withdrawal. One already there keeps its own figures and only gains a kind
 *  it didn't have; update: also its new batch, expiry and supplier. Returns its id. */
export function rememberMedicine(ledger, known, v, { update = false } = {}) {
  const { home, can } = storePlace(ledger); const rec = cleanMedicine(v); if (!can || !rec.name) return null;
  for (const k of Object.keys(rec)) if (rec[k] === "") delete rec[k];
  const kind = kindOf(ledger.type); const label = labelOf(v); const has = kind && Object.keys(label).length > 0;
  const old = (known || []).find((p) => key(p) === key(rec));
  if (!old) return addRecord(home, "medProducts", { ...rec, ...(has ? { animals: { [kind]: label } } : {}) });
  const plain = asRecord(old); const ch = {};
  if (update) for (const k of ["batch", "expiry", "source"]) if (rec[k] && rec[k] !== plain[k]) ch[k] = rec[k];
  if (has && !plain.animals?.[kind]) Object.assign(ch, { animals: { ...plain.animals, [kind]: label } });
  if (Object.keys(ch).length) updateRecord((old.base || old).local ? (old.base || old).lid || ledger.id : home, "medProducts", plain, ch);
  return old.id;
}

/** Sector ledgers on the farm whose own product lists still count (those the person can read). */
export const storeLedgers = (ledgers, farmId) => ledgers.filter((l) => l.type !== "farm" && l.farmId === farmId && ["beef", "dairy"].includes(l.type) && canRead(l.role, "medProducts"));

/** Watch the whole farm store: farm space + every readable sector ledger. cb(mergedList). */
export function watchFarmStore(space, ledgers, cb) {
  let farm = []; const local = new Map(); const subs = [];
  const fire = () => cb(mergeStores(farm, ledgers.map((l) => ({ ledger: l, products: local.get(l.id) || [] })), farmKinds(space.farmId)));
  subs.push(watchRecords(space.id, "medProducts", {}, (l) => { farm = l; fire(); }, () => fire()));
  for (const l of ledgers) subs.push(watchRecords(l.id, "medProducts", {}, (list) => { local.set(l.id, list); fire(); }, () => {}));
  return () => subs.forEach((u) => u && u());
}
export async function loadFarmStore(space, ledgers) {
  const farm = space ? await listRecords(space.id, "medProducts").catch(() => []) : [];
  const local = await Promise.all(ledgers.map(async (l) => ({ ledger: l, products: await listRecords(l.id, "medProducts").catch(() => []) })));
  return mergeStores(farm, local, space ? farmKinds(space.farmId) : []);
}

/** For a sector ledger: the farm store plus the other Beef/Dairy ledgers' own products (its own come with its data). */
const othersOf = (ledger) => storeLedgers(session.ledgers, ledger.farmId).filter((l) => l.id !== ledger.id);
export function loadFarmProducts(space, ledger) { return loadFarmStore(space, othersOf(ledger)); }
export function watchFarmProducts(space, ledger, cb) { return watchFarmStore(space, othersOf(ledger), cb); }
