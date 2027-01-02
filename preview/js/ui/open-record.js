// Opens the ledger's own form for what was said, photographed or done before, filled in as far as it
// can be. The form does the checking and the saving, so a record made this way is the same record.
import { loadSnap } from "../sectors/load.js";
import { bottleFor } from "../services/same-again.js";
import { fillForm, nextSheet, topSheet } from "./prefill.js";
import { toast } from "./toast.js";

const FIELDS = { beef: { med: "product", fresh: "__new", name: "productName" }, dairy: { med: "productId", fresh: "__new", name: "newName" }, sheep: { med: "productId", fresh: "_other", name: "productName" }, pigs: { med: "product", fresh: "__new", name: "productName" } };

const mobOf = (snap, id) => (id && snap.data.mobs.find((m) => m.id === id)) || null;

/** { product, productId, reason, who: [{ id, ids, kind }], dose, unit, date, days, quarters, n, sow } */
export async function openTreatment(ledger, p, { pick = false } = {}) {
  const snap = await loadSnap(ledger); const type = ledger.type; const who = p.who || []; const ids = [...new Set(who.flatMap((x) => x.ids || [x.id]))]; const f = FIELDS[type];
  if (!f) { const m = type === "layers" ? import("../sectors/layers/flows/health.js").then((x) => x.treatSheet(snap)) : import("../sectors/broilers/flows/paper.js").then((x) => x.medicineFlow(snap)); return m; }
  const before = topSheet();
  if (type === "beef") (await import("../sectors/beef/flows/treatment.js")).default(snap, { animalIds: ids });
  if (type === "dairy") (await import("../sectors/dairy/flows/treatment.js")).default(snap, { animalIds: ids, quarters: p.quarters || [], reason: p.reason || "" });
  if (type === "sheep") (await import("../sectors/sheep/flows/dose.js")).doseSheet(snap, { mob: mobOf(snap, who[0]?.id) });
  if (type === "pigs") { const sow = who[0]?.kind === "animal" || p.sow; (await import("../sectors/pigs/flows/treat.js")).default(snap, { batchId: who[0]?.kind === "batch" ? who[0].id : null, sowId: who[0]?.kind === "animal" ? who[0].id : null, sow }); }
  const sh = await nextSheet(before); if (!sh) return;
  const b = p.product ? bottleFor(snap.store, p) : {}; const med = b.id || (b.isNew ? f.fresh : "");
  const vals = [["date", p.date], [f.med, med], [f.name, b.isNew ? p.product : ""], ["reason", p.reason]];
  if (p.dose != null && (p.unit === "ml" || type !== "sheep")) {
    if (type === "beef") vals.push(["mode", "fixed"], ["unit", p.unit], ["dose", p.dose]);
    if (type === "dairy") vals.push(["dose", `${p.dose} ${p.unit}`]);
    if (type === "sheep") vals.push(["method", "same"], ["each", p.dose]);
    if (type === "pigs") vals.push(["dose", `${p.dose} ${p.unit} each`]);
  }
  if (p.days) vals.push([type === "beef" ? "course" : type === "dairy" ? "doses" : "days", type === "dairy" ? "" : p.days]);
  if (type === "sheep" && p.n) vals.push(["some", "true"], ["number", p.n]);
  if (type === "pigs" && p.n) vals.push(["pigs", p.n]);
  fillForm(sh, vals);
  if (b.choose) toast(`You have ${b.choose} bottles of ${p.product}. Pick the one you used`);
  if (pick && !who.length) setTimeout(() => sh.querySelector(".pick-row")?.click(), 350); // straight to "which animal?"
}

/** What a sentence meant (services/say.js), opened on the right form. others: ledgers a cost can go to. */
export async function openSaid(ledger, p, { payers = [] } = {}) {
  const id = p.who[0]?.id || null; const ids = [...new Set(p.who.flatMap((x) => x.ids || [x.id]))]; const type = ledger.type; const day = ["date", p.date];
  if (p.intent === "treatment") return openTreatment(ledger, p);
  const before = topSheet(); const then = async (vals) => { const s = await nextSheet(before); if (s) fillForm(s, vals); return s; }; const F = (path) => import(`../sectors/${type}/flows/${path}.js`);
  if (p.intent === "job") { const { taskSheet } = await import("../sectors/generic.js"); taskSheet(ledger); const t = p.text.replace(/^(please )?(remember to|remind me to|need to|dont forget to|don't forget to)\s+/i, ""); return then([["title", t[0].toUpperCase() + t.slice(1)], ["due", p.date]]); }
  if (p.intent === "feed" || p.intent === "money") {
    const { openMoneySheet } = await import("./money-sheet.js"); openMoneySheet(ledger, null, { choose: payers.length ? payers : null });
    return then([["kind", p.moneyIn ? "revenue" : "expense"], ["ledgerId", p.lid], ["category", p.intent === "feed" ? "Feed" : ""], ["amount", p.amount], day, ["supplier", p.moneyIn ? "" : p.from], ["note", p.intent === "feed" ? p.what : p.text], ["qty", p.tonnes ? `${p.tonnes} t` : ""]]);
  }
  const snap = await loadSnap(ledger);
  if (p.intent === "calving" && type === "beef") { (await F("calving")).default(snap, { damId: id }); return then([day, ["sex0", p.sexes[0]], ["alive0", p.dead ? "no" : ""]]).then(async (s) => { if (p.twins && s) { s.querySelector("[data-twin]")?.click(); fillForm(s, [["sex1", p.sexes[1]]]); } }); }
  if (p.intent === "calving" && type === "dairy") { (await F("calving")).default(snap, { animalId: id }); return then([day, ["n", p.twins ? "2" : ""], ["sex0", p.sexes[0]], ["sex1", p.twins ? p.sexes[1] : ""], ["alive0", p.dead ? "no" : ""]]); }
  if (p.intent === "death") {
    if (type === "dairy") { (await F("cow-edit")).offSheet(snap, { animalIds: ids }); return then([["why", "Died"], day]); }
    if (type === "beef") (await F("death")).default(snap, { animalId: id });
    else if (type === "sheep") (await F("events")).deathSheet(snap, { mob: mobOf(snap, id) });
    else if (type === "pigs") (await F("death")).default(snap, { sowId: id });
    else if (type === "layers") { (await F("day")).deathSheet(snap); return then([day, ["n", p.n]]); }
    else return (await import("../sectors/ui.js")).sectorModule(type).then((m) => m.fab({ ledger, role: ledger.role, where: "" }));
    return then([day, ["number", p.n], ["n", p.n]]);
  }
  if (p.intent === "weigh" && type === "beef") { (await F("weigh")).default(snap, { animalIds: ids }); const s = await nextSheet(before); if (s && ids.length === 1 && p.kg) for (const d of String(Math.round(p.kg))) s.querySelector(`[data-k="${d}"]`)?.click(); return; }
  if (p.intent === "move" && type === "beef") { (await F("move")).default(snap, { animalIds: ids }); return then([["groupId", p.to ? p.to.id : p.toText ? "__new" : ""], ["newName", p.to ? "" : p.toText && p.toText[0].toUpperCase() + p.toText.slice(1)], day]); }
  if (p.intent === "move" && type === "sheep") { (await F("events")).fieldMoveSheet(snap, { mob: mobOf(snap, id) }); return then([["field", p.to?.label || p.toText], day]); }
  if (p.intent === "sold" && type === "beef") { (await F("sale")).default(snap, { animalIds: ids }); return then([day]); }
  if (p.intent === "sold" && type === "dairy") { (await F("cow-edit")).offSheet(snap, { animalIds: ids }); return then([["why", "Sold"], day]); }
  if (p.intent === "sold" && type === "sheep") { (await F("move")).sellSheet(snap, { mob: mobOf(snap, id) }); return then([day]); }
  if (p.intent === "eggs" && type === "layers") { (await F("day")).dayLog(snap, { date: p.date || snap.today }); const s = await nextSheet(before); const box = s?.querySelectorAll('[name^="eggs-"]') || []; if (box.length === 1) fillForm(s, [[box[0].name, p.eggs]]); else if (s) toast(`Put the ${p.eggs} eggs against the right hens`); return; }
  // a ledger with no form for that: its own list of things to add
  const { sectorModule } = await import("../sectors/ui.js"); return (await sectorModule(type)).fab({ ledger, role: ledger.role, where: "" });
}
