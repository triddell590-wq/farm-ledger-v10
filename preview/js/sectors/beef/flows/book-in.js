// Book in (Tom, 30 Dec): one pop-up takes everything the MC2 needs that isn't already on the animals, then opens
// the load's own page with the checks, the filled-in papers and what to do. Also the food chain questions and "They've gone".
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { textField, segmented, checkRow } from "../../../ui/form.js";
import { chooseField, pair, moreDetails, moreSays, rowChips } from "../../../ui/med-form.js";
import { openSheet } from "../../../ui/sheet.js";
import { toast } from "../../../ui/toast.js";
import { canWrite, canWriteMeta } from "../../../core/policy.js";
import { todayStr } from "../../../core/dates.js";
import { cattleCount, listDate } from "../../../ui/format.js";
import { addRecord, updateRecord } from "../../../services/records.js";
import { farmSpace } from "../../../services/ledger-data.js";
import { confirmPicked } from "../../../ui/confirm-pick.js";
import { cattleRow, entrySheet, me } from "./common.js";
import { bookLoad, loadGone, updateLoad, setMeta } from "../actions.js";
import { PLANTS, openLoads, cattleOf, checkLoad, seller, defaultHow, recentMedicines, herdRestriction, fciPart } from "../model/booking.js";
import { shortName } from "../model/animals.js";
import { jobName } from "../model/duties.js";

export const checkCard = (x, extra = "") => html`<div class="alert ${x.level === "due" ? "due" : "late"}" data-check-${x.key}><span class="a-icon">${raw(icon("alert"))}</span><div style="flex:1"><div class="a-title">${x.title}</div><div class="a-body">${x.body}</div>${extra}</div></div>`;
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** Press Book in: onto a load that's already booked, or a new one. */
export default function bookIn(snap, { animalIds = [] } = {}) {
  const open = openLoads(snap.data).filter((l) => l.date >= snap.today);
  if (!open.length) return bookSheet(snap, { animalIds });
  const body = el(html`<div><div class="list">${open.map((l) => html`<button type="button" class="row" data-to="${l.id}"><span class="tile">${raw(icon("truck"))}</span><span class="main"><span class="primary">${l.factory?.name || "Factory"}, ${listDate(l.date)}</span><span class="secondary">${cattleCount(cattleOf(l, snap).length)} booked in already</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}
    <button type="button" class="row" data-to=""><span class="tile">${raw(icon("plus"))}</span><span class="main"><span class="primary">A new load</span><span class="secondary">Another day or another factory</span></span><span class="chev">${raw(icon("chevron"))}</span></button></div></div>`);
  const sh = openSheet({ title: "Book in to which load?", body, cancelText: "Cancel", auto: true });
  body.querySelectorAll("[data-to]").forEach((b) => (b.onclick = () => { const l = open.find((x) => x.id === b.dataset.to); sh.close(true, { force: true }); setTimeout(() => bookSheet(snap, { load: l, animalIds }), 160); }));
}

/** The load itself: new, or change one. details: open the part with names and addresses. */
export function bookSheet(snap, { load = null, animalIds = [], details = false } = {}) {
  const ids = [...new Set([...(load ? cattleOf(load, snap).map((a) => a.id) : []), ...animalIds])];
  const last = [...(snap.data.loads || [])].filter((l) => !l.deleted && l.factory).sort((a, b) => b.date.localeCompare(a.date))[0]; const was = load || last || {};
  const kept = snap.contacts.filter((c) => !c.deleted && c.kind === "Processor");
  const places = [...kept.map((c) => { const p = PLANTS.find((x) => same(x.name, c.name)) || {}; return { key: `c:${c.id}`, contact: c, name: c.name, address: c.address || p.address || "", tel: c.phone || p.tel || "", herdNo: c.herdNo || "" }; }), ...PLANTS.filter((p) => !kept.some((c) => same(c.name, p.name))).map((p) => ({ key: `p:${p.name}`, herdNo: "", ...p }))].sort((a, b) => !!b.contact - !!a.contact || a.name.localeCompare(b.name));
  const start = was.factory && places.find((p) => same(p.name, was.factory.name)); const mine = seller(snap); const mayMine = canWriteMeta(snap.role, "keeper");
  const f0 = load?.factory || (start ? { ...start, herdNo: start.herdNo || was.factory.herdNo || "" } : was.factory) || {};
  const body = el(html`<form novalidate class="med-form book-form" data-sector="beef">
    <div class="form-group" data-top>
      ${chooseField("place", "Factory", [...places.map((p) => [p.key, p.name]), ["new", "Another factory"]], start ? start.key : f0.name ? "new" : "")}
      <div data-new>${textField({ name: "fname", label: "Factory's name", value: f0.name || "" })}</div>
      ${textField({ name: "date", label: "Day they go", type: "date", value: load?.date || "" })}</div>
    <div data-checks class="book-checks"></div>
    <div class="form-group"><div class="field seg-field"><span class="label">Who takes them</span>${segmented("by", [{ value: "seller", label: "Me" }, { value: "haulier", label: "Haulier" }, { value: "buyer", label: "Factory" }], was.by || "haulier")}</div>
      <div data-haul>${textField({ name: "haulier", label: "Haulier's name", value: was.haulier || "" })}</div></div>
    <div class="form-group">${checkRow("far", "Over 65 km (40 miles)", !!was.far)}
      <div data-far>${pair(textField({ name: "depart", label: "Leaving at", type: "time", value: load?.depart || "" }), textField({ name: "duration", label: "Journey takes", value: was.duration || "", placeholder: "e.g. 2 hours" }))}</div></div>
    <div class="form-group"><div class="field seg-field"><span class="label">Telling DAERA</span>${segmented("how", [{ value: "paper", label: "Paper MC2" }, { value: "online", label: "NIFAIS Online" }], load?.how || defaultHow(snap))}</div></div>
    ${moreDetails(html`<p class="form-label">The factory</p>${textField({ name: "address", label: "Address and postcode", value: f0.address || "" })}${pair(textField({ name: "tel", label: "Phone", type: "tel", value: f0.tel || "" }), textField({ name: "herdNo", label: "Herd number", value: f0.herdNo || "", inputmode: "numeric" }))}
      <p class="hint">Ask the factory for its herd number. The app keeps it for next time.</p>
      <p class="form-label">You, as on your herd book</p>${mayMine ? html`${textField({ name: "myName", label: "Name", value: mine.name })}${textField({ name: "myAddress", label: "Address and postcode", value: mine.address })}${pair(textField({ name: "myTel", label: "Phone", type: "tel", value: mine.tel }), textField({ name: "myHerd", label: "Herd number", value: mine.herdNo, inputmode: "numeric" }))}` : html`<p class="hint">The owner or a manager fills this in once.</p>`}`, { title: "Names and addresses", open: details })}
  </form>`);
  let F = null;
  const who = cattleRow(snap, { label: "Cattle", ids, onChange: () => { paint(); refresh(); } }); body.querySelector("[data-top]").prepend(who.node);
  const box = (n) => body.querySelector(`[name=${n}]`); const now = () => (F ? F.values() : {});
  const trial = (v) => ({ ...(load || {}), status: "booked", ids: who.ids(), date: v.date || snap.today });
  const bad = (v) => checkLoad(snap, trial(v)).filter((x) => x.level === "stop");
  const paint = () => {
    const v = now(); body.querySelector("[data-new]").hidden = v.place !== "new"; body.querySelector("[data-haul]").hidden = v.by === "seller"; body.querySelector("[data-far]").hidden = !v.far;
    const all = who.ids().length ? checkLoad(snap, trial(v)) : []; const show = all.filter((x) => x.level === "stop"); const rest = all.length - show.length;
    body.querySelector("[data-checks]").replaceChildren(el(html`<div>${show.map((x) => checkCard(x, x.ids.length && x.ids.length < who.ids().length ? html`<div class="a-actions"><button type="button" class="text-btn" data-off="${x.ids.join(",")}">Take ${x.ids.length === 1 ? "it" : "them"} off the load</button></div>` : ""))}${rest ? html`<p class="hint">${rest === 1 ? "1 thing" : `${rest} things`} to check, shown on the next screen.</p>` : ""}</div>`));
    const lack = [!v.address && "factory address", !v.tel && "factory phone", v.how === "online" && !v.herdNo && "factory herd number", mayMine && !v.myName && "your name", mayMine && !v.myAddress && "your address", mayMine && !v.myTel && "your phone", mayMine && !v.myHerd && "your herd number"].filter(Boolean);
    moreSays(body, v.place ? [lack.length ? `still needs ${lack.join(", ")}` : "all filled in"] : ["for the MC2"]);
  };
  const missing = (v) => (!who.ids().length ? "Choose the cattle" : !v.place || (v.place === "new" && !v.fname) ? "Choose the factory" : !v.date ? "Add the day they go" : bad(v).length ? (bad(v)[0].key === "wd" ? "In withdrawal that day" : "They can't go that day") : null);
  const { form, refresh } = entrySheet({
    title: load ? "Change the load" : "Book in", body, label: load ? "Save the load" : "Book in and see the papers", missing, dirty: () => who.ids().join() !== ids.join() || JSON.stringify(form.values()) !== first,
    async save(v, sh) {
      if (who.ambiguous() && !(await confirmPicked("Book in", who.ids().map((id) => snap.ix.byId.get(id)).filter(Boolean).map((a) => ({ short: shortName(a), tag: a.tag }))))) return;
      const p = places.find((x) => x.key === v.place); const factory = { name: p?.name || v.fname, address: v.address, tel: v.tel, herdNo: v.herdNo };
      const id = bookLoad(snap.lid, snap, load, { ids: who.ids(), date: v.date, factory, by: v.by, haulier: v.by === "seller" ? "" : v.haulier, far: !!v.far, depart: v.far ? v.depart : "", duration: v.far ? v.duration : "", how: v.how });
      keepFactory(snap, p?.contact || kept.find((c) => same(c.name, factory.name)), factory);
      if (mayMine && ["myName", "myAddress", "myTel", "myHerd"].some((k, i) => v[k] !== [mine.name, mine.address, mine.tel, mine.herdNo][i])) setMeta(snap.lid, "keeper", { name: v.myName, address: v.myAddress, phone: v.myTel, herdNo: v.myHerd });
      sh.close(true, { force: true }); toast(load ? "Load saved" : `${cattleCount(who.ids().length)} booked in`); location.hash = `#/l/${snap.lid}/load/${id}`;
    },
  });
  F = form; const first = JSON.stringify(form.values());
  form.onChange((n) => {
    if (n === "place") { const p = places.find((x) => x.key === now().place); for (const k of ["address", "tel", "herdNo"]) box(k).value = p ? p[k] : ""; if (!p) box("fname").value = ""; }
    paint(); refresh();
  });
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-off]"); if (!b) return; const off = b.dataset.off.split(","); who.set(who.ids().filter((id) => !off.includes(id))); paint(); refresh(); });
  paint(); refresh();
}
/** Keep the factory in the farm's contacts, so its details are there next time and for every ledger. */
function keepFactory(snap, contact, f) {
  const space = farmSpace(snap.ledger); if (!space || !canWrite(space.role, "contacts")) return;
  const want = { address: f.address, phone: f.tel, herdNo: f.herdNo };
  if (!contact) { addRecord(space.id, "contacts", { name: f.name, kind: "Processor", ...want }); return; }
  const ch = Object.fromEntries(Object.entries(want).filter(([k, v]) => v && v !== contact[k])); if (Object.keys(ch).length) updateRecord(space.id, "contacts", contact, ch);
}

/** The four food chain questions, in DAERA's words. Works out which part of the page to use; the keeper signs it. */
export function fciSheet(snap, load) {
  const q = load.fci || {}; const cattle = cattleOf(load, snap); const meds = recentMedicines(snap, load); const herd = herdRestriction(snap);
  const yn = (name, label, v) => rowChips(name, label, [["yes", "Yes"], ["no", "No"]], v == null ? [] : [v ? "yes" : "no"]);
  const more = (key, inner) => html`<div data-when="${key}" hidden>${inner}</div>`;
  const body = el(html`<form novalidate class="med-form fci-form" data-sector="beef">
    <p class="hint">The law says the factory must have this. Answer for the ${cattle.length === 1 ? "animal" : `${cattle.length} cattle`} on this load.</p>
    <div class="form-group">${yn("observed", "1. Have withdrawal periods been observed for all medicines and treatments?", q.observed)}
      ${more("observed", html`${textField({ name: "med", label: "Medicine", value: q.med || "" })}${textField({ name: "medWhy", label: "Date given, and why", value: q.medWhy || "" })}${textField({ name: "medPeriod", label: "Withdrawal period", value: q.medPeriod || "" })}`)}</div>
    <p class="hint" data-meds>${meds.length ? `In your records, the last 28 days: ${[...new Set(meds.map((m) => m.name))].join(", ")}. All clear by ${listDate(load.date)}.` : "Your records show no medicines for them in the 28 days before."}</p>
    <div class="form-group">${yn("sick", "2. Are any showing signs of a disease or condition that may affect the safety of meat?", q.sick)}${more("sick", textField({ name: "sickText", label: "The signs, or what the vet said", value: q.sickText || "" }))}</div>
    <div class="form-group">${yn("restricted", "3. Is the holding or area restricted for animal health or other reasons?", q.restricted ?? (herd ? true : null))}${more("restricted", textField({ name: "restrictedText", label: "Details", value: q.restrictedText || herd }))}</div>
    <div class="form-group">${yn("samples", "4. Have samples shown any may have been exposed to a disease or to residues?", q.samples)}${more("samples", textField({ name: "samplesText", label: "Details", value: q.samplesText || "" }))}</div>
    <div class="form-group" data-which hidden></div>
    <p class="hint" data-part></p></form>`);
  const which = cattleRow(snap, { label: "Which cattle", ids: q.ids?.length ? q.ids : cattle.map((a) => a.id), filter: (a) => cattle.some((c) => c.id === a.id), onChange: () => refresh() }); body.querySelector("[data-which]").append(which.node);
  const read = (v) => ({ observed: v.observed ? v.observed === "yes" : null, sick: v.sick ? v.sick === "yes" : null, restricted: v.restricted ? v.restricted === "yes" : null, samples: v.samples ? v.samples === "yes" : null });
  const paint = (v) => {
    const a = read(v); body.querySelector('[data-when="observed"]').hidden = a.observed !== false; for (const k of ["sick", "restricted", "samples"]) body.querySelector(`[data-when="${k}"]`).hidden = a[k] !== true;
    const done = Object.values(a).every((x) => x !== null); const some = a.observed === false || a.sick || a.samples; body.querySelector("[data-which]").hidden = !some || a.restricted || cattle.length < 2;
    body.querySelector("[data-part]").textContent = !done ? "" : fciPart(a) === 1 ? "That's Part I: sign and date it on the back of the pink page." : `That's Part II.${a.restricted || a.samples ? " Tell the factory and its vet before they travel." : ""}${a.observed === false ? " Ring the factory first: they may not take them." : ""}`;
  };
  const missing = (v) => { const a = read(v); return Object.values(a).some((x) => x === null) ? "Answer all four" : a.observed === false && !(v.med && v.medWhy && v.medPeriod) ? "Add the medicine details" : a.sick && !v.sickText ? "Describe the signs" : (a.restricted && !v.restrictedText) || (a.samples && !v.samplesText) ? "Add the details" : (a.observed === false || a.sick || a.samples) && !a.restricted && !which.ids().length ? "Choose which cattle" : null; };
  const { form, refresh } = entrySheet({ title: "Food chain information", body, label: "Save", missing, save(v, sh) {
    const a = read(v); const some = a.observed === false || a.sick || a.samples;
    updateLoad(snap.lid, load, { fci: { ...a, med: a.observed ? "" : v.med, medWhy: a.observed ? "" : v.medWhy, medPeriod: a.observed ? "" : v.medPeriod, sickText: a.sick ? v.sickText : "", restrictedText: a.restricted ? v.restrictedText : "", samplesText: a.samples ? v.samplesText : "", ids: some && !a.restricted ? which.ids() : [], by: me(), on: todayStr(), for: cattle.map((x) => x.id) } });
    sh.close(true, { force: true }); toast("Food chain answers saved");
  } });
  form.onChange(() => paint(form.values())); paint(form.values());
}

/** They've gone: off the farm, into the register, waiting for the kill sheet. */
export function goneSheet(snap, load) {
  const cattle = cattleOf(load, snap); const paper = load.how !== "online";
  const body = el(html`<form novalidate class="med-form" data-sector="beef"><p class="hint" style="margin-top:0">${cattle.map(jobName).join(", ")} to ${load.factory?.name || "the factory"}</p>
    <div class="form-group">${textField({ name: "date", label: "Day they left", type: "date", value: load.date > snap.today ? snap.today : load.date })}${paper ? textField({ name: "serial", label: "MC2 number", value: load.serial || "", optional: true }) : ""}</div>
    <div class="form-group">${checkRow("told", paper ? "White page (MC2A) sent to DAERA" : "Told DAERA on NIFAIS Online", !!load.notified, paper ? "Has to go the day they leave. If not yet, it stays on your Today list." : "Should be done before they leave.")}</div>
    <div data-stop></div></form>`);
  const bad = (v) => checkLoad(snap, { ...load, date: v.date || snap.today }).filter((x) => x.key === "wd");
  const paint = (v) => body.querySelector("[data-stop]").replaceChildren(el(html`<div>${bad(v).map((x) => checkCard(x))}</div>`));
  const { form } = entrySheet({ title: "They've gone", body, label: `Take ${cattle.length === 1 ? "it" : `${cattle.length}`} off the farm`, missing: (v) => (!v.date ? "Add the day" : v.date > snap.today ? "That day hasn't come yet" : bad(v).length ? "In withdrawal that day" : null), save(v, sh) {
    const r = loadGone(snap.lid, snap, load, { date: v.date, serial: v.serial ?? load.serial ?? "", notified: v.told ? load.notified || snap.today : null });
    sh.close(true, { force: true }); toast(`${cattleCount(cattle.length)} off the farm · ${v.told ? "" : "tell DAERA today, and "}add the kill sheet when it comes`); return r;
  } });
  form.onChange(() => paint(form.values())); paint(form.values());
}
