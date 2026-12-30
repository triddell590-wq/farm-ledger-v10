// Booking cattle in to the abattoir: what DAERA and the factory need, worked out from the records.
// Pure. Sources (checked 30 Dec 2026): DAERA Notification of Bovine Movements; MC2 (DMS 19.20.239) and the
// Food Chain Information page on its back; Bovine Animal and Herd Statuses; codes for use in a herd register;
// welfare in transport (over 65 km, late pregnancy, just calved); Dunbia NI's food chain form (28 days' medicines).
// A load = { ids, date, factory: { contactId, name, address, tel, herdNo }, by: "seller"|"buyer"|"haulier", haulier,
//   far, depart, duration, how: "paper"|"online", serial, fci, rang, given, notified, status: "booked"|"gone", saleId, moveId }
import { addDays, daysBetween } from "../../../core/dates.js";
import { mc2Html, fciHtml, PER_FORM } from "../../../content/mc2.js";
import { parseTag, normTag, breedCode, colourCode, sexCode, isFemale, DAERA_COLOURS } from "./tags.js";
import { onFarm, withdrawal, bornInNI } from "./animals.js";
import { dueInfo } from "./breeding.js";
import { bcrsDeadline } from "./finishing.js";
import { BCRS_RESIDENCY } from "./rules.js";
import { jobName, tbNext } from "./duties.js";
import { usesNifaisRegister } from "./region.js";
import { listDate } from "../../../ui/format.js";

/** NI plants that kill cattle (Food Standards Agency list, Jan 2026; phone numbers from their own sites). Their herd
 *  numbers aren't published: typed once, then kept with the contact. */
export const PLANTS = [
  { name: "ABP Lurgan", address: "33 Annesborough Industrial Estate, Lurgan, BT67 9JD", tel: "028 3832 3622" },
  { name: "ABP Newry", address: "Greenbank Industrial Estate, Warrenpoint Road, Newry, BT34 2PD", tel: "028 3026 3211" },
  { name: "Dunbia Dungannon", address: "Granville Industrial Estate, Dungannon, Co Tyrone, BT70 1NJ", tel: "028 8772 3350" },
  { name: "Foyle Campsie", address: "Lisahally, Campsie, Londonderry, BT47 6TJ", tel: "028 7186 0691" },
  { name: "Foyle Omagh", address: "52 Doogary Road, Omagh, Co Tyrone, BT79 0BQ", tel: "028 8224 3201" },
  { name: "Lakeview Farm Meats", address: "68 Largy Road, Crumlin, BT29 4RS", tel: "028 9445 4532" },
  { name: "Linden Foods", address: "Granville Industrial Estate, Dungannon, Co Tyrone, BT70 1NJ", tel: "028 8772 4777" },
  { name: "WD Meats", address: "Lower Newmills Road, Coleraine, BT52 2JR", tel: "028 7035 6111" },
];
/** NIFAIS Online asks for the first half of the plant's postcode. */
export const postHalf = (address) => (String(address || "").toUpperCase().match(/\b(BT\d{1,2})\s*\d[A-Z]{2}\b/) || [])[1] || "";

// A load whose sale was deleted is a load still to go.
const isOpen = (l, data) => l.status !== "gone" || (!!l.saleId && !(data.sales || []).some((s) => s.id === l.saleId));
export const openLoads = (data) => (data.loads || []).filter((l) => !l.deleted && isOpen(l, data)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
export const hasGone = (l, data) => !isOpen(l, data);
/** The cattle on a load: those still here, or every one of them once they've gone. */
export const cattleOf = (l, snap) => (l.ids || []).map((id) => snap.ix.byId.get(id)).filter((a) => a && (hasGone(l, snap.data) || onFarm(a)));
/** animal id → the load it's booked on. */
export function loadsByAnimal(data) { const m = new Map(); for (const l of openLoads(data)) for (const id of l.ids || []) m.set(id, l); return m; }

export const COLOURS = new Set(DAERA_COLOURS.map(([c]) => c));
/** An animal's line on the MC2, and what's missing or wrong on it. */
export function mc2Line(a) {
  const id = String(a.tag || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); const colour = colourCode(a.colour), breed = breedCode(a.breed), sex = sexCode(a.sex); const gaps = [];
  const p = parseTag(a.tag);
  if (!/^[A-Z]{2}\d{12}$/.test(id)) gaps.push("full tag number"); else if (p && !p.valid) gaps.push("tag number (its last digit doesn't fit)");
  if (!COLOURS.has(colour)) gaps.push("colour"); if (!/^[A-Z]{2,4}$/.test(breed)) gaps.push("breed"); if (!sex) gaps.push("sex"); if (!a.dob) gaps.push("date of birth");
  return { id, colour, breed, sex, dob: a.dob || "", gaps };
}
export function seller(snap) { const k = snap.meta?.keeper || {}; return { herdNo: k.herdNo || snap.s.herdNo || "", name: k.name || "", address: k.address || "", tel: k.phone || "" }; }

/** What the form still needs that isn't about one animal. */
export function formGaps(snap, l) {
  const f = seller(snap), t = l.factory || {}; const out = [];
  const miss = (o, who, keys) => { const m = keys.filter(([k]) => !String(o[k] || "").trim()).map(([, w]) => w); if (m.length) out.push(`${who} ${m.join(", ")}`); };
  miss(f, "Your", [["herdNo", "herd number"], ["name", "name"], ["address", "address"], ["tel", "phone number"]]);
  miss(t, "The factory's", [["name", "name"], ["address", "address"], ["tel", "phone number"], ...(l.how === "online" ? [["herdNo", "herd number"]] : [])]);
  if (l.by !== "seller" && !l.haulier) out.push("The haulier's name");
  if (l.far && !l.depart) out.push("The time they leave"); if (l.far && !l.duration) out.push("How long the journey takes");
  return out;
}

const list = (names) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]);
/** Everything that could stop them going, get them rejected or cost money. level: "stop" (can't go), "late" (sort it
 *  first), "due" (worth knowing). Judged on the day they go. */
export function checkLoad(snap, l) {
  const { data, s, ix } = snap; const ms = snap.meta?.settings || {}; const date = l.date || snap.today; const cattle = cattleOf(l, snap); const out = [];
  const add = (key, level, who, title, body) => who.length && out.push({ key, level, ids: who.map((a) => a.id), title: title(list(who.map(jobName)), who.length > 1), body });
  const wd = cattle.filter((a) => withdrawal(ix, a, date)); const last = wd.map((a) => withdrawal(ix, a, date).until).sort().pop();
  add("wd", "stop", wd, (n, m) => `${n} ${m ? "are" : "is"} in withdrawal until ${listDate(last)}`, "Cattle in withdrawal can't go for slaughter. Take them off this load, or pick a later day.");
  if (ms.suspicion) out.push({ key: "suspicion", level: "stop", ids: [], title: `Your holding is restricted: ${ms.suspicion.what} suspected`, body: "Nothing can leave until DAERA says so." });
  const tb = tbNext(snap.c || snap); const over = tb ? daysBetween(tb, date) : 0;
  if (over > 0) out.push({ key: "tbtest", level: "late", ids: [], title: `Your TB test was due ${listDate(tb)}`, body: `${over >= 37 ? "Once it's 37 days overdue nothing can leave, not even for slaughter." : "At 37 days overdue nothing can leave, not even for slaughter."} If it's been done, record it in Paperwork.` });
  add("tb", "late", cattle.filter((a) => a.tb?.status && !/^(clear|otf|negative)$/i.test(a.tb.status)), (n, m) => `${n} ${m ? "have" : "has"} a TB status`, "They need a licence (MC2L) from DAERA, even to go for slaughter. An ordinary MC2 won't do. Ring DAERA first.");
  if (ms.tbStatus === "restricted" || ms.bvdRestricted) out.push({ key: "herd", level: "due", ids: [], title: `Your herd is restricted for ${[ms.tbStatus === "restricted" && "TB", ms.bvdRestricted && "BVD"].filter(Boolean).join(" and ")}`, body: "Cattle with no restriction of their own can still go straight to the factory. Use Part II of the food chain page, and tell the factory and its vet before they travel." });
  const young = cattle.filter((a) => !a.dob || a.dob >= "2016-03-01"); const bvd = (a) => String(a.bvd?.status || "").toUpperCase();
  add("bvd", "late", young.filter((a) => /^(BVDP|BVDI|BVDU|POS|DAMPI)/.test(bvd(a))), (n) => `${n}: no clear BVD result`, "Part 4 of the MC2 says every animal's last BVD test was negative, so don't sign it for these. Ring DAERA first.");
  const none = young.filter((a) => !bvd(a) || bvd(a) === "INDNEG");
  add("bvdnone", "due", none, (n, m) => `Check ${n} ${m ? "are" : "is"} BVD negative`, "There's no negative result for them in the app, and you sign for it in Part 4 of the MC2. Your NIFAIS herd list shows it (BVDN).");
  add("gaps", "late", cattle.filter((a) => mc2Line(a).gaps.length), (n) => `Details missing for ${n}`, cattle.map((a) => [a, mc2Line(a).gaps]).filter(([, g]) => g.length).map(([a, g]) => `${jobName(a)}: ${g.join(", ")}`).join(". ") + ".");
  const calfIn = (a) => { const d = isFemale(a) && dueInfo(data, s, ix, a); return d && !d.empty && d.date && (d.basis === "scan" || d.inCalf) && d.date >= snap.today ? d.date : null; };
  const heavy = cattle.filter((a) => calfIn(a) && daysBetween(date, calfIn(a)) <= 28);
  add("heavy", "stop", heavy, (n, m) => `${n} ${m ? "are" : "is"} too near calving to travel`, "It's against the law to transport a cow in the last tenth of her pregnancy (about the last 4 weeks).");
  add("incalf", "due", cattle.filter((a) => calfIn(a) && !heavy.includes(a)), (n, m) => `${n} ${m ? "are" : "is"} in calf`, "Make sure you mean to send them.");
  add("calved", "stop", cattle.filter((a) => { const c = (ix.calvings.get(a.id) || []).slice(-1)[0]; return c && daysBetween(c.date, date) >= 0 && daysBetween(c.date, date) < 7; }), (n) => `${n} calved less than a week before`, "They can't be transported for the first week after calving.");
  add("bull", "due", cattle.filter((a) => a.stockBull), (n) => `${n} is your stock bull`, "Make sure you mean to send him.");
  const clean = cattle.filter((a) => a.dob && bornInNI(a) && !/cow/i.test(a.sex || "") && !a.stockBull && !(ix.calvings.get(a.id) || []).length);
  add("bcrs", "due", clean.filter((a) => (bcrsDeadline(a, s)?.date || "9") < date), (n, m) => `${n} will be over the BCRS age that day`, "No BCRS payment for them.");
  add("resid", "due", clean.filter((a) => (bcrsDeadline(a, s)?.date || "9") >= date && a.onDate && daysBetween(a.onDate, date) < BCRS_RESIDENCY.days), (n, m) => `${n} won't be with you ${BCRS_RESIDENCY.days} days by then`, `BCRS needs ${BCRS_RESIDENCY.days} of the last ${BCRS_RESIDENCY.of} days with you.`);
  add("fqa", "due", cattle.filter((a) => a.onDate && daysBetween(a.onDate, date) < 90), (n) => `${n}: under 90 days with you`, "To be sold as farm quality assured they need 90 days in a row on assured farms. Check where they came from was assured.");
  const rank = { stop: 0, late: 1, due: 2 }; return out.map((x, i) => [x, i]).sort(([a, i], [b, j]) => rank[a.level] - rank[b.level] || i - j).map(([x]) => x);
}
export const stops = (snap, l) => checkLoad(snap, l).filter((x) => x.level === "stop");

/** Medicines given to the load's cattle in the days before they go; the factory's own form asks for 28 days. */
export function recentMedicines(snap, l, days = 28) {
  const from = addDays(l.date || snap.today, -days); const out = [];
  for (const a of cattleOf(l, snap)) for (const m of snap.data.medicines || []) {
    if (m.deleted || m.notUsed || (m.lastDate || m.date) < from) continue;
    if (!((m.animalIds || []).includes(a.id) || (m.animalTags || []).some((t) => normTag(t) === normTag(a.tag)))) continue;
    out.push({ id: a.id, tag: a.tag, name: m.productName || "", date: m.date, last: m.lastDate || m.date, reason: m.reason || "", days: m.withdrawalMeatDays ?? null, ends: m.withdrawalEndDateMeat || "", batch: m.batchNumber || "", vet: m.vet || m.source || "" });
  }
  return out.sort((a, b) => a.last.localeCompare(b.last) || a.tag.localeCompare(b.tag));
}

/** Why the herd's own records say the third food chain statement isn't true. */
export function herdRestriction(snap) {
  const ms = snap.meta?.settings || {};
  return [ms.tbStatus === "restricted" && "TB: herd restricted, moving direct to slaughter", ms.bvdRestricted && "BVD: herd restricted, moving direct to slaughter", ms.suspicion && `${ms.suspicion.what} suspected`].filter(Boolean).join("; ");
}
export const fciDone = (l) => !!l.fci && ["observed", "sick", "restricted", "samples"].every((k) => typeof l.fci[k] === "boolean");
export const fciPart = (q) => (q.observed && !q.sick && !q.restricted && !q.samples ? 1 : 2);
export const forms = (l, snap) => { const c = cattleOf(l, snap); return Array.from({ length: Math.max(1, Math.ceil(c.length / PER_FORM)) }, (_, i) => c.slice(i * PER_FORM, (i + 1) * PER_FORM)); };
export const serials = (l) => String(l.serial || "").split(/[,;/\s]+/).map((x) => x.replace(/^V/i, "")).filter(Boolean);

/** The filled-in MC2s, 8 cattle to each. */
export function mc2Pages(snap, l) {
  const from = seller(snap), no = serials(l);
  return forms(l, snap).map((c, i) => mc2Html({ serial: no[i], lines: c.map(mc2Line), from, to: l.factory, date: l.date, by: l.by, haulier: l.by === "seller" ? from.name : l.haulier, far: l.far, depart: l.depart, duration: l.duration })).join("");
}
/** The food chain page for the back of each one. The holding being restricted touches them all; the rest only the cattle named. */
export function fciPages(snap, l) {
  const q = l.fci || {};
  return forms(l, snap).map((c) => {
    if (!fciDone(l)) return fciHtml({ part: 0 });
    const about = q.restricted || !(q.ids || []).length ? c : c.filter((a) => q.ids.includes(a.id));
    if (fciPart(q) === 1 || !about.length) return fciHtml({ part: 1 });
    return fciHtml({ part: 2, ids: about.map((a) => mc2Line(a).id), observed: q.observed, med: q.med, medWhy: q.medWhy, medPeriod: q.medPeriod, sick: q.sick, sickText: q.sickText, restricted: q.restricted, restrictedText: q.restrictedText, samples: q.samples, samplesText: q.samplesText });
  }).join("");
}

/** Has DAERA been told? Before they go it's on the load, after that on the movement in the register. */
export const toldOn = (snap, l) => { const m = l.moveId && hasGone(l, snap.data) && (snap.data.movements || []).find((x) => x.id === l.moveId); return m ? m.nifaisNotified || null : l.notified || null; };
export const defaultHow = (snap) => { const past = (snap.data.loads || []).filter((l) => !l.deleted).sort((a, b) => b.date.localeCompare(a.date))[0]; return past?.how || (usesNifaisRegister(snap.s) ? "online" : "paper"); };
