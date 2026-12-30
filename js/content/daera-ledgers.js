// Which lines go on DAERA's official pages, for every kind of ledger (the pages themselves are in
// daera-forms.js). x is a ledger's snapshot, or its `c`: { ledger, data, ix, s, meta, keeper, bottles }. Pure.
import { inOrder } from "../core/order.js";
import { medicineUse, medicinePurchases, medicineDisposals, diseaseRecord, feedRecord, feedFromMoney, herdRegister, mc3Line, flockRegister, pigRegister, withdrawal, weight, NOT_FOR } from "./daera-forms.js";
import { breedCode, sexCode, colourCode } from "../sectors/beef/model/tags.js";
import { registerLines } from "../sectors/sheep/model/paperwork.js";
import { addDays } from "../core/dates.js";
import { usesNifaisRegister } from "../sectors/beef/model/region.js";

/** The official pages a ledger has: [key, title]. key is the end of its address. */
const MEDS = [["medicine", "Use of Veterinary Medicines"], ["medpurchases", "Purchase of Veterinary Medicines"], ["disposal", "Disposal of Veterinary Medicines"], ["diseases", "Record of Disease Occurrences"], ["feedrecords", "Feed Record Sheet"]];
const OWN = { beef: [["register", "Herd Register (MC3)"]], dairy: [["register", "Herd Register (MC3)"]], sheep: [["register", "Flock Register (SG3)"]], pigs: [["pm2", "Holding Register (PM2)"]], layers: [], broilers: [] };
export const officialKeys = (type) => [...(OWN[type] || []), ...MEDS];
export const isOfficial = (type, key) => officialKeys(type).some(([k]) => k === key);
export const officialTitle = (type, key) => officialKeys(type).find(([k]) => k === key)?.[1];

const live = (l) => inOrder((l || []).filter((r) => !r.deleted)); // every page runs in the order things were done
const n = (v) => (v == null || v === "" ? "" : v);
const qty = (q, unit) => (n(q) === "" ? "" : `${q} ${unit || "ml"}`);
const ref = (coll, r) => (r.id ? `${coll}:${r.id}` : null);
/** A withdrawal counted from the last day of use, as DAERA's third footnote says. */
const wd = (days, last) => withdrawal(days, n(days) !== "" && +days > 0 && last ? addDays(String(last).slice(0, 10), +days) : null);
/** The same in hours (milk), to the hour the last dose allows. */
function wdHours(h, last) {
  if (n(h) === "") return ""; if (+h === 0) return "Nil"; if (!last) return withdrawal(h, null, "hour");
  const [d, t = "00:00"] = String(last).split("T"); const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +t.slice(0, 2), +t.slice(3, 5)) + +h * 3600000);
  return withdrawal(h, /T/.test(String(last)) ? x.toISOString().slice(0, 16) : x.toISOString().slice(0, 10), "hour");
}
/** "12 sheep" beside a group's name, so the animals treated can be traced. */
const group = (name, count, word) => (name ? `${name}${+count ? ` (${count} ${word})` : ""}` : +count ? `${count} ${word}` : "");

// ---- medicines used ----
const USES = {
  beef: (x) => live(x.data.medicines).filter((m) => !m.notUsed).map((m) => ({ name: m.productName, productId: m.productId, ids: m.animalTags?.length ? m.animalTags : [m.groupLabel], by: m.administeredBy, first: m.date, last: m.lastDate || m.date,
    meat: withdrawal(m.withdrawalMeatDays, +m.withdrawalMeatDays === 0 && n(m.withdrawalMeatDays) !== "" ? null : m.withdrawalEndDateMeat), milk: n(m.withdrawalMilkDays) !== "" || m.withdrawalEndDateMilk ? withdrawal(m.withdrawalMilkDays, m.withdrawalEndDateMilk) : NOT_FOR, other: m.withdrawalOther || NOT_FOR,
    qty: qty(m.quantity, m.quantityUnit), batch: m.batchNumber, source: m.source, ref: ref("medicines", m) })),
  dairy: (x) => { const dry = new Map(live(x.data.milkWithhold).filter((w) => w.dryCow && w.medId).map((w) => [w.medId, w]));
    return live(x.data.medicines).map((m) => { const last = String(m.lastDoseAt || m.date).slice(0, 10); const d = dry.get(m.id);
      const tags = m.animalTags?.length ? m.animalTags : (m.animalIds || []).map((id) => x.ix?.byId.get(id)).filter(Boolean).map((a) => a.tag || a.cowNo);
      return { name: m.productName, productId: m.productId, ids: tags, by: m.givenBy, first: m.date, last, meat: wd(m.wdMeatDays, last), milk: d ? `Calving + ${d.afterCalvingHours} hours` : wdHours(m.wdMilkHours, m.lastDoseAt || m.date), other: NOT_FOR, qty: m.totalUsed, batch: m.batch, source: m.source, ref: ref("medicines", m) }; }); },
  sheep: (x) => live(x.data.medicines).filter((m) => m.kind !== "disposal").map((m) => ({ name: m.productName, productId: m.productId, ids: m.tags?.length ? [...(m.mobName ? [group(m.mobName, m.numberTreated, "treated")] : []), ...m.tags] : [group(m.mobName, m.numberTreated, "treated")], by: m.givenBy, first: m.date, last: m.date, meat: wd(m.wdMeatDays, m.date), milk: NOT_FOR, other: NOT_FOR, qty: qty(m.totalDose, m.unit), batch: m.batch, source: m.source, ref: ref("medicines", m) })),
  pigs: (x) => live(x.data.medicines).filter((m) => m.kind === "use").map((m) => { const last = addDays(m.date, Math.max(1, +m.days || 1) - 1); const sow = m.sowId && x.ix?.byId.get(m.sowId);
    return { name: m.productName, productId: m.productId, ids: [sow ? sow.tag || `Sow ${sow.sowNo}` : group([m.batchName, m.pens?.length ? `pen ${m.pens.join("/")}` : ""].filter(Boolean).join(" "), m.pigs, "pigs")], by: m.givenBy, first: m.date, last, meat: withdrawal(m.wdMeatDays, +m.wdMeatDays ? m.withdrawalEndDateMeat || addDays(last, +m.wdMeatDays) : null), milk: NOT_FOR, other: NOT_FOR, qty: qty(m.quantity, m.quantityUnit), batch: m.batch, source: m.source, ref: ref("medicines", m) }; }),
  layers: (x) => inOrder([...live(x.data.medicines), ...live(x.data.vaccinations).filter((v) => v.source === "farm").map((v) => ({ ...v, vaccine: true }))]).map((m) => { if (m.vaccine) return vaccineUse(x, m); const last = m.lastDose || m.date; return { name: m.productName, productId: m.productId, ids: [flockName(x, m)], by: m.givenBy, first: m.date, last, meat: wd(m.meatDays, last), milk: NOT_FOR, other: n(m.eggDays) === "" ? "" : `Eggs: ${wd(m.eggDays, last)}`, qty: m.totalUsed, batch: m.batch, source: m.source, ref: ref("medicines", m) }; }),
  broilers: (x) => live(x.data.medicines).map((m) => { const last = addDays(m.date, Math.max(1, +m.days || 1) - 1); return { name: m.product || m.productName, productId: m.productId, ids: [cropName(x, m)], by: m.byName || m.givenBy, first: m.date, last, meat: wd(m.wdDays, last), milk: NOT_FOR, other: NOT_FOR, qty: m.totalUsed, batch: m.batch, source: m.source, ref: ref("medicines", m) }; }),
};
const vaccineUse = (x, v) => ({ name: v.product || v.disease, ids: [flockName(x, v)], by: v.givenBy || v.byName, first: v.date, last: v.date, meat: "", milk: NOT_FOR, other: "", qty: v.totalUsed || "", batch: v.batch, source: "", ref: ref("vaccinations", v) });
function flockName(x, r) {
  const f = live(x.data.flocks).find((k) => k.id === r.flockId); const h = live(x.data.houses).find((k) => k.id === (r.houseId || f?.houseId));
  return [h?.name, f ? group(f.name || `flock placed ${String(f.placedDate || "").split("-").reverse().join("/")}`, f.placed || f.birds || f.hens, "hens") : ""].filter(Boolean).join(", ");
}
function cropName(x, r) { const crop = x.ix?.cropById?.get(r.cropId); const h = x.ix?.houseById?.get(r.houseId || crop?.houseId); return group([h?.name, crop ? `crop ${crop.no || ""}`.trim() : ""].filter(Boolean).join(" "), crop?.placed, "birds placed"); }

// ---- diseases ----
const SHEEP_DISEASE = { scab: "Sheep scab", bluetongue: "Bluetongue" };
const SALM = { SE: "Salmonella Enteritidis", ST: "Salmonella Typhimurium", mST: "Monophasic Salmonella Typhimurium", other: "Other Salmonella" };
/** Written in by the farmer (every ledger), plus what the ledger's own tests and reports already say. */
export function diseaseCases(type, x) {
  const d = x.data; const out = live(d.diseaseReports).map((r) => ({ ids: r.animals ? String(r.animals).split(/[,;\n]\s*/) : [], date: r.date, what: r.what || SHEEP_DISEASE[r.disease] || r.disease, treatment: r.treatment, isolated: r.isolated ?? null, isolatedOn: r.isolatedOn, ref: ref("diseaseReports", r),
    notes: [r.reportedTo && !r.what ? `Reported to ${r.reportedTo}${r.ref ? `, ref ${r.ref}` : ""}` : "", r.note, r.clearedOn ? `Cleared ${r.clearedOn.split("-").reverse().join("/")}` : ""].filter(Boolean).join(". ") }));
  if (type === "beef") for (const t of live(d.tbTests)) for (const [id, res] of Object.entries(t.results || {})) if (res === "reactor" || res === "IR") out.push({ ids: [x.ix?.byId.get(id)?.tag || ""], date: t.readingDate || t.date, what: `Tuberculosis (${res === "reactor" ? "reactor" : "inconclusive"})`, notes: t.vet ? `Tested by ${t.vet}` : "", ref: ref("tbTests", t) });
  if (type === "dairy") for (const t of live(d.tbTests)) if (/reactor|inconclusive/i.test(t.result || "")) out.push({ ids: [], date: t.date, what: `Tuberculosis (${t.result.toLowerCase()})`, notes: t.vet ? `Tested by ${t.vet}` : "", ref: ref("tbTests", t) });
  if (type === "layers") for (const t of live(d.salmSamples)) if (/enteritidis|typhimurium|other salmonella/i.test(t.result || "")) out.push({ ids: [flockName(x, t)], date: t.resultDate || t.date, what: /^other/i.test(t.result) ? t.result : `Salmonella (${t.result})`, ref: ref("salmSamples", t) });
  if (type === "broilers") for (const t of live(d.salmSamples)) if (SALM[t.result]) out.push({ ids: [cropName(x, t)], date: t.resultDate || t.date, what: SALM[t.result], ref: ref("salmSamples", t) });
  return out;
}

// ---- feed bought ----
const FEED = {
  sheep: (x) => live(x.data.feedRecords).map((f) => ({ date: f.date, name: f.feed, maker: f.maker, supplier: f.supplier, batch: f.batch, qty: n(f.tonnes) === "" ? "" : `${f.tonnes} t`, groups: f.mobName, ref: ref("feedRecords", f) })),
  pigs: (x) => live(x.data.feedDeliveries).map((f) => ({ date: f.date, name: f.ration, maker: f.maker, supplier: f.supplier, batch: f.docketNo, qty: weight(f.kg), groups: (f.batchIds || []).map((id) => x.ix?.batches.get(id)).filter(Boolean).map((b) => `B${b.no}`).join(", "), ref: ref("feedDeliveries", f) })),
  layers: (x) => live(x.data.feedDeliveries).map((f) => ({ date: f.date, name: f.ration || "Layer feed", maker: f.mill, supplier: f.supplier || f.mill, batch: f.ticket || f.batch, qty: weight(f.kg), groups: live(x.data.houses).find((h) => h.id === f.houseId)?.name, ref: ref("feedDeliveries", f) })),
  broilers: (x) => live(x.data.feedDeliveries).filter((f) => f.kind !== "return").map((f) => ({ date: f.date, name: f.ration, maker: f.mill, supplier: f.supplier || f.mill, batch: f.batch || f.docket, qty: weight(f.kg), groups: cropName(x, f), ref: ref("feedDeliveries", f) })),
};

// ---- the holding's own register ----
function mc3(type, x, o) {
  const all = live(x.data.animals); const tag = (id) => x.ix?.byId.get(id)?.tag || "";
  const rows = all.filter((a) => (!o.onFarmOnly || !a.offDate) && (!o.to || (a.onDate || a.dob || "") <= o.to) && (!o.from || (a.offDate || "9999") >= o.from)).sort((a, b) => String(a.tag).localeCompare(String(b.tag)))
    .map((a) => mc3Line(a, { colour: colourCode(a.colour), breed: breedCode(a.breed), sex: sexCode(a.sex), dam: a.damTag || (a.damId ? tag(a.damId) : ""), own: type === "dairy" ? a.cowNo : a.mgmtNo, ref: ref("animals", a) }));
  const nifais = type === "dairy" ? x.s?.registerMode === "nifais" : !!x.s && usesNifaisRegister(x.s);
  return herdRegister(rows, { mark: nifais ? "Herd register kept on NIFAIS Online — this is a working copy" : "" });
}
function sg3(x) {
  const mob = (id) => live(x.data.mobs).find((m) => m.id === id);
  return flockRegister(registerLines(x.data), { breedOf: (l) => mob(l.mobId)?.breed || "", inventories: live(x.data.inventories) });
}
const PIG_PLACE = (code, name) => [code, name].filter(Boolean).join(" ");
/** Pigs born here and marked as they leave are B/OFF (birth when identified, and movement off); pigs from a batch that came on are OFF. */
export function pigEvents(x) {
  const moves = live(x.data.moves); const cameOn = new Set(moves.filter((m) => m.direction === "on").map((m) => m.batchId));
  const born = (m) => m.direction === "off" && m.mark && m.batchId && !cameOn.has(m.batchId) && live(x.data.litters).some((l) => l.batchId === m.batchId);
  return [...moves.map((m) => ({ code: m.direction === "on" ? "ON" : born(m) ? "B/OFF" : "OFF", date: m.date, n: m.n, serial: m.docSerial, own: m.direction === "on" ? PIG_PLACE(m.fromCode, m.fromName) : PIG_PLACE(m.toCode, m.toName), ref: ref("moves", m) })),
    ...live(x.data.deaths).map((r) => ({ code: "D", date: r.date, n: r.n || 1, own: r.stage || "", ref: ref("deaths", r) }))];
}
const pm2 = (x) => pigRegister(pigEvents(x), live(x.data.inventories).filter((i) => i.date).map((i) => ({ date: i.date, total: i.total, ref: ref("inventories", i) })));

const NUMBER = { beef: "Herd no.", dairy: "Herd no.", sheep: "Flock no.", pigs: "Herd mark", layers: "Bird Register", broilers: "Bird Register" };
function keeperLine(type, x) {
  const k = x.keeper || x.meta?.keeper || {}; const s = x.s || {}; const no = { beef: k.herdNo || s.herdNo, dairy: s.herdNo || k.herdNo, sheep: s.flockNo || k.flockNo, pigs: s.herdMark, layers: s.registerNo, broilers: s.registerNo }[type];
  return [k.name || s.keeperName || x.ledger?.farmName || "", k.address || "", no ? `${NUMBER[type]} ${no}` : ""].filter(Boolean);
}
/** One official page set for a ledger, or null when `key` isn't one. o: { from, to, onFarmOnly } */
export function officialDoc(type, key, x, o = {}) {
  const span = { from: o.from, to: o.to }; const d = x.data; let doc = null;
  if (key === "medicine") doc = medicineUse(USES[type](x), { bottles: x.bottles, ...span });
  else if (key === "medpurchases") doc = medicinePurchases(inOrder(x.bottles), type === "beef" ? live(d.purchases).filter((p) => p.kind === "medicine").map((p) => ({ date: p.date, name: p.productName, quantity: p.quantity, batch: p.batchNumber, expiry: p.expiryDate, supplier: p.supplier, address: p.supplierAddress, ref: ref("purchases", p) })) : [], span);
  else if (key === "disposal") doc = medicineDisposals(inOrder(x.bottles), live(d.medicines).filter((m) => m.notUsed || m.kind === "disposal").map((m) => ({ name: m.productName, batch: m.batchNumber || m.batch, date: m.disposalDate || m.date, qty: m.disposalQty, how: m.disposalMethod, ref: ref("medicines", m) })), span);
  else if (key === "diseases") doc = diseaseRecord(diseaseCases(type, x), span);
  else if (key === "feedrecords") doc = FEED[type] ? feedRecord(FEED[type](x), span) : feedFromMoney(d.finance, span);
  else if (key === "register" && (type === "beef" || type === "dairy")) doc = mc3(type, x, o);
  else if (key === "register" && type === "sheep") doc = sg3(x);
  else if (key === "pm2" && type === "pigs") doc = pm2(x);
  return doc && { ...doc, key, keeper: keeperLine(type, x) };
}
