// One medicine store (review A #9). Products live in the farm space's `medProducts`; older Beef
// and Dairy ledgers (v9 migration, early entries) also hold some in their own `medProducts`.
// Nothing is moved: every reader merges the two the same way, so the farm store and each
// ledger's product list always agree. Every bottle is its own record (Tom, 30 Dec): two bottles of
// the same medicine both stay, each with its batch, expiry, supplier and quantity. A bottle taken out
// when it's empty gets `finishedOn`: it's no longer offered, but its record (and DAERA's purchase line) stays.
import { listRecords, watchRecords, addRecord, updateRecord } from "./records.js";
import { canRead, canWrite } from "../core/policy.js";
import { session } from "./session.js";
import { todayStr } from "../core/dates.js";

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
/** The bottles still on the shelf, as one ledger uses them. */
export const storeFor = (list, type) => (list || []).filter((p) => !p.deleted && !p.finishedOn).map((p) => forLedger(p, type));

// ---- one bottle ----
export const batchOf = (p) => String(p?.batch || p?.batchNumber || "").trim();
export const expiryOf = (p) => String(p?.expiry || p?.expiryDate || "").trim();
const same = (a, b) => a.toLowerCase().replace(/\s+/g, "") === b.toLowerCase().replace(/\s+/g, "");
/** The same medicine with the same batch number. */
export const sameBottle = (a, b) => key(a) === key(b) && same(batchOf(a), batchOf(b));
export const sameName = (a, b) => key(a) === key(b);
const my = (iso) => (/^\d{4}-\d\d/.test(iso) ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dmy = (iso) => (/^\d{4}-\d\d-\d\d/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("/") : iso);
/** A bottle in a dropdown: its batch and expiry are said when there's more than one of that medicine. */
export function bottleLabel(p, list = [], today = todayStr()) {
  const exp = expiryOf(p); const old = /^\d{4}-\d\d-\d\d$/.test(exp) && exp < today; const twins = list.filter((x) => key(x) === key(p));
  const which = twins.length > 1 ? [batchOf(p) ? `batch ${batchOf(p)}` : "no batch number", exp ? `exp ${my(exp)}` : "", !batchOf(p) && p.boughtOn ? `bought ${dmy(p.boughtOn)}` : ""] : [];
  return [p.name, ...which, old ? "OUT OF DATE" : ""].filter(Boolean).join(" \u00b7 ");
}
/** By name, then the bottle that goes out of date first. */
export const bottleSort = (a, b) => String(a.name).localeCompare(String(b.name)) || (expiryOf(a) || "9").localeCompare(expiryOf(b) || "9");
/** What DAERA's purchase page needs that this bottle doesn't have yet. */
export const bottleGaps = (p) => [[batchOf(p), "batch number"], [expiryOf(p), "expiry date"], [p.boughtOn, "date bought"], [p.quantity, "quantity bought"], [p.source, "who it was bought from"]].filter(([v]) => !String(v || "").trim()).map(([, w]) => w);

/**
 * farm: farm-space products; local: [{ ledger, products }] or a plain product list (one ledger).
 * kinds: the kinds of animal on the farm. Returns products with `animals` filled in, and
 * `local: true, lid, ledgerName` on those that come from a ledger. Records in one list are never merged:
 * each is a bottle. A ledger's copy of a bottle already there (same name and batch, or no batch and expiry
 * to tell it by) isn't shown twice. Bottles of the same medicine share the label's figures for each animal.
 */
export function mergeStores(farm = [], local = [], kinds = []) {
  const out = []; const shared = new Map();
  const put = (list, opts, extra) => {
    const before = [...out];
    for (const p of list || []) {
      if (p.deleted || !p.name) continue; const animals = animalsOf(p, opts); const k = key(p); shared.set(k, { ...animals, ...shared.get(k) });
      if (before.some((b) => sameName(b, p) && ((!batchOf(p) && !expiryOf(p)) || (sameBottle(b, p) && expiryOf(b) === expiryOf(p))))) continue;
      out.push({ ...p, animals: { ...animals }, ...extra });
    }
  };
  put(farm, { kinds }, {});
  const groups = Array.isArray(local) && local.length && local[0] && Array.isArray(local[0].products) ? local : [{ ledger: null, products: local }];
  for (const g of groups) put(g.products, { cattle: true }, { local: true, ...(g.ledger ? { lid: g.ledger.id, ledgerName: g.ledger.name, ledgerType: g.ledger.type } : {}) });
  for (const r of out) r.animals = { ...shared.get(key(r)), ...r.animals };
  return out;
}

/** "1 ml per 50 kg" or "2 ml each"; "" when the label dose hasn't been added. */
export const doseRateText = (l, unit = "ml") => (num(l?.rateAmount) > 0 && num(l?.rateKg) > 0 ? `${num(l.rateAmount)} ${unit} per ${num(l.rateKg)} kg` : num(l?.dosePerHead) > 0 ? `${num(l.dosePerHead)} ${unit} each` : "");
/** The bottle, as it is saved. */
export function cleanMedicine(v) {
  const out = { name: String(v.name || "").trim(), unit: v.unit || "ml" };
  for (const k of ["batch", "expiry", "source", "sourceAddress", "quantity", "boughtOn"]) if (k in v) out[k] = String(v[k] || "").trim();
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
/** Keep a medicine used in a ledger in the store, with what was entered as that ledger's kind of animal's
 *  dose and withdrawal. v.id = the bottle that was picked; otherwise the same name and batch (or just the
 *  name when no batch was typed). A bottle already there keeps everything it has and only gains a kind it
 *  didn't have; a batch that isn't there is another bottle (extra goes on that new one). Returns the bottle's id. */
export function rememberMedicine(ledger, known, v, extra = {}) {
  const { home, can } = storePlace(ledger); const rec = cleanMedicine(v); if (!can || !rec.name) return null;
  for (const k of Object.keys(rec)) if (rec[k] === "") delete rec[k];
  const kind = kindOf(ledger.type); const label = labelOf(v); const has = kind && Object.keys(label).length > 0; const list = known || [];
  const old = (v.id && list.find((p) => p.id === v.id)) || list.find((p) => (rec.batch ? sameBottle(p, rec) : sameName(p, rec)));
  if (!old) return addRecord(home, "medProducts", { ...extra, ...rec, ...(has ? { animals: { [kind]: label } } : {}) });
  const plain = asRecord(old);
  if (has && !plain.animals?.[kind]) updateRecord(placeOf(ledger, old), "medProducts", plain, { animals: { ...plain.animals, [kind]: label } });
  return old.id;
}
/** Where a bottle's record lives: the shared store, or the Beef or Dairy ledger whose own list it's in. */
export function placeOf(ledger, p) { const b = p.base || p; return b.local ? b.lid || ledger.id : storePlace(ledger).home; }
/** The bottle is empty: out of the store from today. Only this mark is written; treatments, the purchase
 *  and any disposal keep exactly what they had. */
export const finishBottle = (ledger, p, date = todayStr()) => updateRecord(placeOf(ledger, p), "medProducts", asRecord(p), { finishedOn: date });
export const unfinishBottle = (ledger, p) => updateRecord(placeOf(ledger, p), "medProducts", asRecord(p), { finishedOn: null });
/** Some or all of a bottle disposed of: DAERA's disposal line, kept on the bottle. gone = none of it left. */
export const disposeBottle = (ledger, p, { date, qty, how, gone = true }) => updateRecord(placeOf(ledger, p), "medProducts", asRecord(p), { disposals: [...(p.disposals || []), { date, qty: String(qty).trim(), how: String(how).trim() }], ...(gone ? { finishedOn: date } : {}) });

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
