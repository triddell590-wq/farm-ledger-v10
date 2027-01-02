// Everything written down on the farm that NIFAIS hasn't been told about yet (Tom's pick, Jan 2027:
// "Tonight's paperwork"). One job = one thing to enter: a birth, a move or a death, with the details
// taken from the farm's own records, each ready to copy. A detail that was never written down says so.
import { birthsToRegister } from "./beef/model/breeding.js";
import { nifaisDays } from "./beef/model/duties.js";
import { breedCode, colourCode, sexCode, tagParts } from "./beef/model/tags.js";
import { calfSteps, rulesFor } from "./dairy/model/duties.js";
import { toNotify } from "./sheep/model/paperwork.js";
import { notifyState, CAT_NAME } from "./pigs/model/paperwork.js";
import { addDays } from "../core/dates.js";

const dmy = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
const SEX = { F: "Female", M: "Male", B: "Male" };
const live = (l) => (l || []).filter((x) => !x.deleted);
const plus = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** [{ key, lid, type, kind: "birth"|"on"|"off"|"death", title, sub, due, late, fields: [[label, value, must?]], href, action }] */
export function nifaisJobs(snap) {
  const { lid, today, data, ledger } = snap; if (ledger.region && ledger.region !== "NI") return [];
  const out = []; const L = (h) => `#/l/${lid}/${h}`;
  const add = (j) => out.push({ lid, type: ledger.type, late: j.due < today, ...j, fields: j.fields.filter(([, v, must]) => v || must).map(([k, v]) => [k, String(v || "")]) });
  const animals = (ids) => (ids || []).map((id) => snap.ix.byId.get(id)).filter(Boolean);
  const tagsOf = (list) => list.map((a) => a.tag).filter(Boolean).join("\n");

  if (ledger.type === "beef") {
    const nd = nifaisDays(snap.s);
    for (const b of birthsToRegister(data, snap.s, today)) {
      const st = b.steps.find((x) => x.key === "nifais"); if (!st || st.done) continue; const a = b.animal; const dam = a.damId ? snap.ix.byId.get(a.damId) : null;
      add({ key: `birth:${a.id}`, kind: "birth", title: `Register ${dam ? `the calf of ${[dam.mgmtNo, dam.name].filter(Boolean).join(" ") || tagParts(dam.tag || "").tail}` : a.tag ? `calf ${tagParts(a.tag).tail}` : "a calf"}`, sub: `Born ${dmy(a.dob)}`, due: st.by, href: L(`animal/${a.id}`), action: { type: "reg", animalId: a.id, step: "nifais" },
        fields: [["Tag number", a.tag, true], ["Date of birth", dmy(a.dob), true], ["Sex", SEX[sexCode(a.sex)] || a.sex, true], ["Breed", breedCode(a.breed) || a.breed, true], ["Colour", colourCode(a.colour) || a.colour], ["Mother's tag", dam?.tag || a.damTag, true], ["Sire", a.sireText]] });
    }
    for (const m of live(data.movements)) {
      if (m.nifaisNotified || m.death || !m.date || !["on", "off"].includes(m.kind)) continue; const list = animals(m.animalIds); const on = m.kind === "on"; const load = m.loadId && live(data.loads).find((l) => l.id === m.loadId);
      const sale = !on && live(data.sales).find((s) => s.moveId === m.id);
      add({ key: `move:${m.id}`, kind: m.kind, title: `${plus(m.animalIds?.length || 0, "animal")} ${on ? "came in" : "went out"}`, sub: `${on ? m.from || "" : m.to || ""}`.trim(), due: addDays(m.date, on ? nd.moveOn : nd.moveOff), href: L("paperwork/movements"), action: { type: "notified", coll: "movements", id: m.id },
        fields: [[on ? "Date in" : "Date out", dmy(m.date), true], [list.length === 1 ? "Tag number" : `${list.length} tag numbers`, tagsOf(list), true], [on ? "From" : "To", on ? m.from : m.to, true], [on ? "Their herd number" : "Herd number it went to", on ? [...new Set(list.map((a) => a.fromHerdNo).filter(Boolean))].join("\n") : load?.factory?.herdNo || sale?.buyerHerdNo], ["Haulier", m.haulage || load?.haulier], ["MC2 number", m.mc2Serial || load?.serial]] });
    }
    for (const d of live(data.deaths)) if (!d.nifaisNotified && d.date) { const a = snap.ix.byId.get(d.animalId);
      add({ key: `death:${d.id}`, kind: "death", title: `${d.tag || a?.tag ? tagParts(d.tag || a.tag).tail : "An animal"} died`, sub: dmy(d.date), due: addDays(d.date, nd.death), href: L("paperwork/deaths"), action: { type: "notified", coll: "deaths", id: d.id }, fields: [["Tag number", d.tag || a?.tag, true], ["Date of death", dmy(d.date), true], ["Cause", d.causeText || d.cause], ["Where it went", d.disposal], ["Docket number", d.docketNo]] }); }
  }
  if (ledger.type === "dairy") {
    const R = rulesFor(snap.s);
    for (const r of calfSteps(snap.c || snap)) { const st = r.steps.find((x) => x.key === "nifais"); if (!st || st.done) continue; const a = r.a;
      add({ key: `birth:${a.id}`, kind: "birth", title: `Register ${r.dam ? `the calf of ${r.dam.cowNo || r.dam.name || tagParts(r.dam.tag || "").tail}` : "a calf"}`, sub: `Born ${dmy(a.dob)}`, due: st.due, href: L(`cow/${a.id}`), action: { type: "reg", animalId: a.id, step: "nifais" },
        fields: [["Tag number", a.tag, true], ["Date of birth", dmy(a.dob), true], ["Sex", SEX[sexCode(a.sex)] || a.sex, true], ["Breed", breedCode(a.breed) || a.breed, true], ["Colour", colourCode(a.colour) || a.colour], ["Mother's tag", r.dam?.tag || a.damTag, true], ["Sire", a.sire]] }); }
    for (const m of live(data.movements)) { if (m.nifaisDone || !m.date || m.date < addDays(today, -30)) continue; const on = m.direction === "on"; const list = animals(m.animalIds);
      add({ key: `move:${m.id}`, kind: on ? "on" : "off", title: `${plus(m.animalIds?.length || 0, "animal")} ${on ? "came in" : "went out"}`, sub: m.place || "", due: R.mode === "nifais" ? m.date : addDays(m.date, R.moveNifaisDays), href: L("paperwork/movements"), action: { type: "rec", coll: "movements", id: m.id, field: "nifaisDone" },
        fields: [[on ? "Date in" : "Date out", dmy(m.date), true], [list.length === 1 ? "Tag number" : `${list.length} tag numbers`, tagsOf(list), true], [on ? "From" : "To", m.place, true]] }); }
    for (const d of live(data.deaths)) if (!d.nifaisDone && d.date >= addDays(today, -30)) { const a = snap.ix.byId.get(d.animalId);
      add({ key: `death:${d.id}`, kind: "death", title: `${a ? a.cowNo || a.name || tagParts(a.tag || "").tail : "An animal"} died`, sub: dmy(d.date), due: addDays(d.date, R.deathDays), href: L("paperwork/deaths"), action: { type: "rec", coll: "deaths", id: d.id, field: "nifaisDone" }, fields: [["Tag number", a?.tag || d.tag, true], ["Date of death", dmy(d.date), true], ["Cause", d.cause], ["Collected by", d.collector || d.collectedBy]] }); }
  }
  if (ledger.type === "sheep") for (const { mv: m, due } of toNotify(data)) { const on = m.kind === "on";
    add({ key: `move:${m.id}`, kind: m.kind, title: `${m.count} sheep ${on ? "came in" : "went out"}`, sub: m.otherName || "", due, href: L(`movement/${m.id}`), action: { type: "sheep", id: m.id },
      fields: [[on ? "Date in" : "Date out", dmy(m.date), true], ["Number of sheep", String(m.count || ""), true], [on ? "From" : "To", m.otherName, true], ["Their flock number", m.otherFlock, true], ["Document number", m.docSerial], ["Haulier", m.haulier], ["Vehicle or transporter number", m.transporterNo], ["Tags", (m.tags || []).join("\n") || (m.tagFrom ? `${m.tagFrom} to ${m.tagTo || ""}` : "")]] }); }
  if (ledger.type === "pigs") for (const m of live(data.moves)) { const n = notifyState(m, today); if (!n.by) continue;
    add({ key: `move:${m.id}`, kind: "off", title: `${plus(+m.n || 0, "pig")} went out`, sub: m.toName || "", due: n.by, href: L("reg/pm1"), action: { type: "pigs", id: m.id },
      fields: [["Date out", dmy(m.date), true], ["Number of pigs", String(m.n || ""), true], ["Kind", CAT_NAME[m.category] || m.category], ["To", m.toName, true], ["Where to (herd or factory code)", m.toCode, true], ["ID mark", m.mark], ["Document number", m.docSerial], ["Haulier", m.haulier], ["Haulier's number", m.haulierAuth], ["Vehicle", m.vehicle]] }); }
  return out.sort((a, b) => String(a.due).localeCompare(String(b.due)));
}

/** NIFAIS has been told (or, on Undo, hasn't): written on the record itself, as ticking the job does. */
export async function markTold(snap, job, done) {
  const a = job.action;
  if (snap.ledger.type === "beef") return (await import("./beef/actions.js")).tickGenerated(snap.lid, snap, { key: job.key, action: a }, done);
  if (snap.ledger.type === "dairy") return (await import("./dairy/actions.js")).tickGenerated(snap.lid, snap, { key: job.key, action: a }, done);
  if (a.type === "sheep") return (await import("../services/records.js")).updateRecord(snap.lid, "movements", snap.data.movements.find((m) => m.id === a.id), { notifiedOn: done ? snap.today : null });
  return (await import("./pigs/actions.js")).tickGenerated(snap.lid, snap, { action: { type: "notify", id: a.id } }, done);
}
