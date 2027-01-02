// "Don't sell: 3 cattle, 1 mob" (Tom's pick for Today, Jan 2027): everything under a medicine
// withdrawal right now, in every ledger, worked out from the medicine records themselves. It is a
// state, not a notice, so it can't be cleared: it goes when the last day has passed.
import { onFarm as beefOn, withdrawal } from "./beef/model/animals.js";
import { onFarm as dairyOn, meatWithdrawal, cowLabel } from "./dairy/model/cows.js";

import { activeMobs } from "./sheep/model/mobs.js";
import { mobWithdrawal } from "./sheep/model/health.js";
import { withdrawalEnd as pigEnd } from "./pigs/model/batches.js";
import { liveFlocks } from "./layers/model/hens.js";
import { eggWithheld } from "./layers/model/health.js";
import { currentCrop, listOf } from "./broilers/model/crop.js";
import { withdrawalEnd as birdEnd } from "./broilers/model/paper.js";
import { tagParts } from "./beef/model/tags.js";
import { addDays } from "../core/dates.js";

/** [{ kind, name, until (last day it can't be sold), what, href }] for one ledger's snapshot. */
export function stopsOf(snap) {
  const { lid, today, data, ix } = snap; const type = snap.ledger.type; const L = (h) => `#/l/${lid}/${h}`; const out = [];
  const add = (kind, name, until, what, href) => out.push({ kind, name, until, what: what || "", href: L(href), type });
  if (type === "beef") for (const a of data.animals.filter(beefOn)) { const w = withdrawal(ix, a, today); if (w) add("cattle", tagParts(a.tag).tail + (a.name ? ` ${a.name}` : ""), w.until, w.product || w.med?.productName, `animal/${a.id}`); }
  if (type === "dairy") {
    for (const a of data.animals.filter(dairyOn)) { const w = meatWithdrawal(data.medicines, a, today); if (w) add("cows", cowLabel(a), w.until, w.product, `cow/${a.id}`); }
    for (const x of snap.brd?.withheld || []) out.push({ kind: "milk", name: cowLabel(x.cow), until: null, say: `OK from ${x.label}`, what: "", href: L("milking"), type });
  }
  // these keep the day it is clear again, so the last day it can't go is the day before
  if (type === "sheep") for (const m of activeMobs(data)) { const w = mobWithdrawal(data, m.id, today); if (w) add("mob", m.name, addDays(w.until, -1), w.med?.productName, `mob/${m.id}`); }
  if (type === "pigs") for (const b of data.batches) { if (snap.c.bf.get(b.id)?.final) continue; const u = pigEnd(b, data.medicines.filter((m) => !m.deleted)); if (u && u > today) add("pigs", b.no != null ? `Batch ${b.no}` : b.name || "Batch", addDays(u, -1), "", `batch/${b.id}`); }
  if (type === "pigs") for (const s of data.sows) { if (s.died || s.cull?.date) continue; const u = data.medicines.filter((m) => !m.deleted && m.withdrawalEndDateMeat && (m.sowId === s.id || (m.animalIds || []).includes(s.id))).map((m) => m.withdrawalEndDateMeat).sort().pop(); if (u && u > today) add("sows", s.name || s.sowNo || tagParts(s.tag).tail, addDays(u, -1), "", `sow/${s.id}`); }
  if (type === "layers") for (const f of liveFlocks(snap.c)) { const w = eggWithheld(snap.c, f.houseId); if (w) add("eggs", data.houses.find((h) => h.id === f.houseId)?.name || f.name || "Hens", addDays(w.until, -1), w.product, "hens"); }
  if (type === "broilers") for (const h of ix.houses) { const c = currentCrop(ix, h.id); if (!c || c.placedDate > today) continue; const u = listOf(ix.meds, c.id).filter((m) => !m.deleted).map(birdEnd).filter((x) => x > today).sort().pop(); if (u) add("birds", h.name, addDays(u, -1), "", "paperwork/medicines"); }
  return out;
}
const SAY = {
  cattle: (n) => (n === 1 ? "1 animal" : `${n} cattle`), cows: (n) => `${n} cow${n === 1 ? "" : "s"}`, milk: (n) => `milk from ${n} cow${n === 1 ? "" : "s"}`,
  mob: (n) => `${n} mob${n === 1 ? "" : "s"}`, pigs: (n) => `${n} pig batch${n === 1 ? "" : "es"}`, sows: (n) => `${n} sow${n === 1 ? "" : "s"}`, eggs: (n, l) => `eggs from ${n === 1 ? l[0].name : `${n} houses`}`, birds: (n, l) => `birds in ${n === 1 ? l[0].name : `${n} houses`}`,
};
/** "3 cattle, 1 mob" */
export function stopWords(stops) { return Object.keys(SAY).map((k) => { const l = stops.filter((s) => s.kind === k); return l.length ? SAY[k](l.length, l) : null; }).filter(Boolean).join(", "); }
/** Alert keys the red line already covers. */
export const coveredByStop = (a) => /^(wd$|withheld$|withheld:)/.test(a.key || "") || (/^wd:[^:]+$/.test(a.key || "") && !/after/.test(a.title || ""));
