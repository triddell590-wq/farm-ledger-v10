// Farm payment: works out, from records the farm already keeps, what could cost money off the Farm
// Sustainability Payment and what to do about it. The top half is pure (unit tested); the bottom half
// loads. £ never appears here: only percentages of the payment (money lives in `finance`).
import { CONDITIONS, STANDARDS, SPREAD, TIGHT, N_RATE, N_LIMIT, N_DEROGATED, COUNT_DAYS, APPLY, DATES } from "../content/farm-payment.js";
import { addMonths, daysBetween, shortDate } from "../core/dates.js";
import { extensive, planGaps } from "./field-plan.js";

const HA = 0.404686;
export const haOf = (acres) => (+acres || 0) * HA;

// ---- the three conditions ----
export function conditionRows(saved = {}, { today, cattle = true }) {
  return CONDITIONS.filter((c) => !c.cattle || cattle).map((c) => {
    const s = saved[c.id] || {}; const left = c.steps.filter(([k]) => !s[k]); const days = daysBetween(today, c.by);
    const state = !left.length ? "done" : !c.open ? "wait" : days < 0 ? "late" : "todo";
    const lost = days < 0 && today >= `${+c.by.slice(0, 4) + 1}-01-01` ? c.then : c.first;
    return { ...c, s, left, days, state, lost };
  });
}

// ---- can I spread today? ----
const inRange = (md, from, to) => (from <= to ? md >= from && md <= to : md >= from || md <= to);
export function spreadOn(kind, date) {
  const k = SPREAD[kind]; if (!k) return { open: true };
  const md = date.slice(5); const y = +date.slice(0, 4);
  if (inRange(md, k.from, k.to)) return { open: false, until: md >= k.from ? `${y + 1}-02-01` : `${y}-02-01` };
  const tight = !!k.tight && TIGHT(md);
  return { open: true, closes: `${y}-${k.from}`, tight, water: tight ? k.tightWater : k.water, lake: tight ? k.tightLake : k.lake, max: k.max ? (tight ? k.tightMax : k.max) : null };
}
const TO_BASE = { gal: 0.00454609, m3: 1, t: 1, bags: 50, kg: 1 }; // slurry → m³, manure → t, fertiliser → kg
export const baseAmount = (r) => (+r.amount > 0 ? +r.amount * (r.kind === "fertiliser" && r.unit === "t" ? 1000 : TO_BASE[r.unit] ?? 1) : 0);
/** "27-0-0", "25.5.5", "CAN 27%" → [N, P, K] per cent, or null. */
export function npk(text) {
  const t = String(text || ""); const m = /(\d{1,2}(?:\.\d)?)\s*[-:/\s.]\s*(\d{1,2})\s*[-:/\s.]\s*(\d{1,2})/.exec(t); if (m) return [+m[1], +m[2], +m[3]];
  const n = /(\d{1,2}(?:\.\d)?)\s*%/.exec(t); return n ? [+n[1], 0, 0] : null;
}
/** What to watch about a spread being written down: [{ level, text }]. Never stops it being saved. */
export function spreadWarnings(r, { fields = [], spreads = [] } = {}) {
  const out = []; const k = SPREAD[r.kind]; if (!k || !r.date) return out;
  const on = spreadOn(r.kind, r.date);
  if (!on.open) out.push({ level: "late", text: `${k.name} isn't allowed on ${shortDate(r.date)}. It opens on ${shortDate(on.until)}. Check the date.` });
  const ids = r.fieldIds || []; const ha = fields.filter((f) => ids.includes(f.id)).reduce((t, f) => t + haOf(f.acreage), 0);
  if (on.open && on.max && ha > 0 && baseAmount(r) / ha > on.max * 1.001) out.push({ level: "late", text: `That's ${Math.round(baseAmount(r) / ha)} ${r.kind === "fym" ? "tonnes" : "m³"} a hectare. The most at one time is ${on.max}${on.tight ? " at this time of year" : ""}.` });
  if (k.rest) for (const s of spreads) {
    if (s.id === r.id || s.kind !== r.kind || !s.date) continue; const gap = Math.abs(daysBetween(s.date, r.date));
    const f = fields.find((x) => ids.includes(x.id) && (s.fieldIds || []).includes(x.id));
    if (f && gap > 0 && gap < k.rest) { out.push({ level: "due", text: `${f.name} got ${k.name.toLowerCase()} on ${shortDate(s.date)}. Leave at least 3 weeks between.` }); break; }
  }
  return out;
}

// ---- nitrogen a hectare, DAERA's way (NAP Workbook, section 1) ----
const firstCalved = (a, calvings) => [a.calvedDateBase, ...calvings.filter((c) => !c.deleted && c.damId === a.id).map((c) => c.date)].filter(Boolean).sort()[0] || null;
/** Which worksheet line an animal is on that day, or null if it wasn't here. */
export function lineOn(a, day, type, calved) {
  const from = a.onDate || a.dob; const off = a.offDate || a.dateOff;
  if (a.deleted || (from && from > day) || (off && off <= day) || (!off && a.status === "gone") || (a.dob && a.dob > day)) return null;
  const female = /^(f|cow|heifer)/i.test(a.sex || ""); const over = (m) => !a.dob || addMonths(a.dob, m) <= day;
  if (female && ((calved && calved <= day) || /cow/i.test(a.sex || "") || (+a.lactationBase > 0 && !calved))) return type === "dairy" ? "dairyCow" : "sucklerCow";
  if (/^bull|^b$/i.test(a.sex || "") && over(24)) return "bull";
  return over(24) ? "over2" : over(12) ? "oneTwo" : "calf";
}
const SHEEP_LINE = { ewes: "ewe", ewesWithLambs: "ewe", hoggets: "ewe", rams: "ram", lambs: "lamb", eweLambs: "lamb", goats: "goat" };
/** herds: [{ type, animals, calvings }]; flocks: [{ mobs, at(day) → Map }]. Averages over DAERA's six count
 *  days (only those gone by, for a year still running). */
export function nitrogenYear({ herds = [], flocks = [], ha = 0, year, today, derogation = false, landSure = true }) {
  const days = COUNT_DAYS.map((d) => `${year}-${d}`).filter((d) => d <= today);
  const sheets = { dairy: {}, beef: {}, sheep: {} }; const add = (s, line, n) => { sheets[s][line] = (sheets[s][line] || 0) + n; };
  if (days.length) {
    for (const h of herds) for (const a of h.animals) { const c = firstCalved(a, h.calvings || []); for (const d of days) { const l = lineOn(a, d, h.type, c); if (l) add(h.type === "dairy" ? "dairy" : "beef", l, 1 / days.length); } }
    for (const f of flocks) for (const d of days) { const at = f.at(d); for (const m of f.mobs) { const n = at.get(m.id) || 0; if (n && !m.deleted) add("sheep", SHEEP_LINE[m.class] || "ewe", n / days.length); } }
  }
  const lines = Object.entries(sheets).flatMap(([sheet, o]) => Object.keys(N_RATE).filter((l) => o[l]).map((l) => ({ sheet, line: l, avg: Math.round(o[l] * 10) / 10, rate: N_RATE[l], kg: Math.round(Math.round(o[l] * 10) / 10 * N_RATE[l]) })));
  const total = lines.reduce((t, l) => t + l.kg, 0); const limit = derogation ? N_DEROGATED : N_LIMIT; const perHa = ha > 0 && days.length ? Math.round(total / ha) : null;
  return { year, days, lines, total, ha, perHa, limit, level: perHa == null || !landSure ? "none" : perHa > limit ? "late" : perHa > limit * 0.9 ? "due" : "ok" };
}

// ---- the seven standards ----
const YEAR = 365;
/** items: the ledgers' own notices (services/duties.js); extra: { stdId: [{ text, state, href }] }; ticks: { "1.stores": "2027-01-01" }. */
export function standardRows({ items = [], extra = {}, ticks = {}, today }) {
  const used = new Set();
  const by = (s) => items.filter((i) => s.auto && i.legal && i.kind !== "withdrawal" && i.level !== "info" && !used.has(i.id) && s.auto.test(`${i.title} ${i.key}`) && used.add(i.id));
  const order = ["7", "5", "6", "1"]; const found = {}; for (const id of order) found[id] = by(STANDARDS.find((s) => s.id === id));
  return STANDARDS.map((s) => {
    const fix = [...(found[s.id] || []).map((i) => ({ text: i.title, note: i.ledgerName || "", href: i.href, state: i.level === "late" ? "gap" : "due" })), ...(extra[s.id] || []).filter((x) => x.state === "gap" || x.state === "due")];
    const own = s.own.map(([k, text]) => { const on = ticks[`${s.id}.${k}`] || null; return { id: `${s.id}.${k}`, text, on, done: !!on && daysBetween(on, today) <= YEAR }; });
    const gaps = fix.filter((f) => f.state === "gap").length; const look = own.filter((o) => !o.done).length;
    return { ...s, fix, own, gaps, look, state: gaps ? "late" : fix.length || look ? "due" : "ok" };
  });
}

// ---- dates ----
/** The next n dates of the farming year, from today. */
export function nextDates(today, n = 4, { skip = () => false } = {}) {
  const y = +today.slice(0, 4); return [y, y + 1].flatMap((yr) => DATES.map(([md, kind, text]) => ({ date: `${yr}-${md}`, kind, text }))).filter((d) => d.date >= today && !skip(d)).slice(0, n);
}
/** What the farm's Today page should say. saved = farm meta "payment". */
export function paymentAlerts(saved = {}, { today, cattle = true, slurrySaid = false }) {
  const href = "#/farm/payment"; const out = []; const y = today.slice(0, 4);
  for (const c of conditionRows(saved.conditions, { today, cattle })) {
    if (c.state === "late") out.push({ key: `pay:${c.id}:late`, level: "late", title: `${c.name}: the date has passed`, body: `${c.lost}% can come off the farm payment until it's done.`, href });
    else if (c.state === "todo" && c.days <= 150) out.push({ key: `pay:${c.id}:${c.days <= 30 ? 30 : 150}`, level: c.days <= 30 ? "due" : "info", date: c.by, title: `${c.name}: finish by ${shortDate(c.by)}`, body: `${c.left.map(([, t]) => t).join(" and ")} still to tick. Missing it takes ${c.first}% off the farm payment.`, href });
  }
  const apply = `${y}-${APPLY.md}`; const left = daysBetween(today, apply);
  if (left >= 0 && left <= 45 && !saved.applied?.[y]) out.push({ key: `pay:apply:${y}:${left <= 7 ? 7 : 45}`, level: left <= 7 ? "due" : "info", date: apply, title: `Farm payment application in by ${shortDate(apply)}`, body: "It comes off by 1% for each working day it's late.", href });
  const rec = `${y}-06-30`; const r = daysBetween(today, rec);
  if (r >= 0 && r <= 30 && !saved.recordDone?.[+y - 1]) out.push({ key: `pay:nap:${y}`, level: r <= 7 ? "due" : "info", date: rec, title: `${+y - 1} nutrient record ready by ${shortDate(rec)}`, body: "The app has most of it filled in.", href });
  for (const d of nextDates(today, 3)) if (d.kind !== "do" && daysBetween(today, d.date) <= 10 && !(slurrySaid && /^Slurry stops/.test(d.text))) out.push({ key: `pay:date:${d.date}`, level: "info", date: d.date, title: shortDate(d.date), body: d.text + ".", href });
  return out;
}

// ---- loading ----
export async function loadPayment(farm, today) {
  const [{ listRecords, getMeta }, { canRead }, { ledgerItems }] = await Promise.all([import("./records.js"), import("../core/policy.js"), import("./duties.js")]);
  const space = farm.space; const list = (l, c) => (l && canRead(l.role, c) ? listRecords(l.id, c).catch(() => []) : Promise.resolve([]));
  const ledgers = farm.ledgers.filter((l) => l.role !== "accountant");
  const [saved, fields, spreads, items] = await Promise.all([space ? getMeta(space.id, "payment").catch(() => null) : null, Promise.all([space, ...ledgers].map(async (l) => (await list(l, "fields")).map((f) => ({ ...f, ledger: l })))).then((x) => x.flat()), list(space, "spreads"), Promise.all(ledgers.map((l) => ledgerItems(l, { today }).catch(() => []))).then((x) => x.flat())]);
  const herds = [], flocks = [], extra = {};
  await Promise.all(ledgers.map(async (l) => {
    if (l.type === "beef" || l.type === "dairy") { const [animals, calvings] = await Promise.all([list(l, "animals"), list(l, "calvings")]); herds.push({ type: l.type, animals, calvings }); }
    if (l.type === "sheep") { const data = {}; await Promise.all(["mobs", "events", "lambCrops", "deaths", "movements"].map(async (c) => { data[c] = await list(l, c); })); const { countsAt } = await import("../sectors/sheep/model/mobs.js"); flocks.push({ mobs: data.mobs, at: (d) => countsAt(data, d) }); }
    if (l.type === "beef") { // the beef checklist already reads these records line by line
      const [{ loadBeef }, { fqaRows }] = await Promise.all([import("../sectors/beef/data.js"), import("../sectors/beef/fqa.js")]);
      const rows = fqaRows(await loadBeef(l), {});
      for (const s of STANDARDS) for (const r of rows) if (s.fqa?.includes(r.id)) (extra[s.id] = extra[s.id] || []).push({ text: r.text, note: r.note, state: r.state, href: r.link });
    }
  }));
  const s = saved || {}; const mapHa = fields.reduce((t, f) => t + haOf(f.acreage), 0);
  const since = [...herds.flatMap((h) => h.animals), ...flocks.flatMap((f) => f.mobs)].map((r) => (r.createdAt ? new Date(r.createdAt.toDate ? r.createdAt.toDate() : r.createdAt).toISOString().slice(0, 10) : "")).filter(Boolean).sort()[0] || null;
  const year = today.slice(0, 4); const full = +s.ha > 0 && since && since <= `${+year - 1}-02-01`; // last year's stock figure only counts when the app saw the whole year
  const manureN = full ? nitrogenYear({ herds, flocks, ha: +s.ha, year: +year - 1, today }).perHa : null; const grass = extensive(fields, year, manureN);
  (extra["1"] = extra["1"] || []).push(...planGaps(fields, spreads, { year, today }));
  return { farm, space, ledgers, year, grass, low: grass.on, grassWith: (f) => extensive(fields.map((x) => (x.id === f.id ? f : x)), year, manureN).on, saved: s, fields, spreads: spreads.sort((a, b) => String(b.date).localeCompare(String(a.date))), items, herds, flocks, extra, today, mapHa, ha: +s.ha > 0 ? +s.ha : mapHa, landSure: +s.ha > 0, cattle: ledgers.some((l) => l.type === "beef" || l.type === "dairy"), other: ledgers.some((l) => ["pigs", "layers", "broilers"].includes(l.type)),
    since }; // a year the app wasn't there for from the start can't be counted from its records alone
}
