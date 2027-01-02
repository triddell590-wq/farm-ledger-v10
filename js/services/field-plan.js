// The field plan: what each field's soil needs, what's planned for it this year and what has gone on so far.
// All pure (unit tested in tests/unit/field-plan.test.mjs). A field carries its own soil result and plans:
//   field.soil = { date, pMg, p: "2-", k: "1", ph }
//   field.plan = { "2027": { use, cuts, manure, amount, ferts: [{ product, bags, n, p, k }] } }
// Amounts are kept the way a farmer says them: gallons, tonnes or bags an acre, for the whole year.
import { P_INDEX, P_BANDS, P_LIMIT, P_LIMIT_LOW, P_LIMIT_CUT, STEEP, WATERS, MANURES, SOIL_YEARS, PH_TARGET, LOW_BAG_N, LOW_MANURE_N, CUT_BAG_N, USES } from "../content/field-plan.js";
import { addMonths } from "../core/dates.js";

const HA = 0.404686, GAL = 0.00454609;
const ha = (f) => (+f.acreage || 0) * HA;
export const isGrass = (f) => !/tillage/i.test(f.type || "");
export const pIndexOf = (mg) => (mg === "" || mg == null || !(+mg >= 0) ? null : P_BANDS.find(([, top]) => Math.round(+mg) <= top)[0]);

/** none | old | ok: a result counts until four years after it was taken. */
export function soilState(f, today) {
  const s = f.soil; if (!s || !s.date || !P_INDEX.includes(s.p)) return "none";
  return addMonths(s.date, SOIL_YEARS * 12) < today ? "old" : "ok";
}
/** The report's environment codes (its section 4): H = extensive grazing with no fertiliser advice, F = priority habitat. */
export const hasCode = (f, c) => String(f.soil?.env || "").split(",").includes(c);
/** low | right | plenty | none, for the three things a farmer acts on. */
export function needOf(f, what) {
  const s = f.soil; if (!s || hasCode(f, "H")) return "none"; // the lab leaves these squares white
  if (what === "ph" && typeof s.advice?.lime === "number") return s.advice.lime > 0 ? "low" : "right"; // the lab has worked it out for this field
  if (what === "ph") return !(+s.ph > 0) ? "none" : +s.ph < PH_TARGET[s.peat ? "peat" : "mineral"] ? "low" : "right";
  const v = s[what]; if (!v) return "none";
  return v === "0" || v === "1" ? "low" : v === "3" || v === "4" ? "plenty" : "right";
}
/** Tonnes a hectare -> an acre, and kg a hectare -> units an acre, rounded the way the report does. */
export const limeAcre = (t) => Math.round((+t || 0) * HA * 10) / 10;
export const kgToUnits = (kg) => Math.round((+kg || 0) * 0.8);
/** Lime the reports ask for: what each field needs, and tonnes in all for the fields with acres. */
export const limeNeeds = (fields) => fields.filter((f) => isGrass(f) && f.soil?.advice?.lime > 0).map((f) => ({ f, acre: limeAcre(f.soil.advice.lime), all: limeAcre(f.soil.advice.lime) * (+f.acreage || 0) })).sort((a, b) => b.acre - a.acre);
const perHa = (perAcre) => (+perAcre || 0) / HA;
/** Manure planned, in m³ or tonnes a hectare. */
export const manureHa = (p) => { const m = MANURES[p?.manure]; return m && +p.amount > 0 ? perHa(p.amount) * (m.kind === "slurry" ? GAL : 1) : 0; };
export const bagKgHa = (ferts, k) => (ferts || []).reduce((t, x) => t + perHa(x.bags) * 50 * (+x[k] || 0) / 100, 0);

/** Is the farm's grass "extensively managed"? Averaged over all the grass, as DAERA does it. */
export function extensive(fields, year, manureN = null) {
  const grass = fields.filter(isGrass); const area = grass.reduce((t, f) => t + ha(f), 0);
  const bagN = area ? grass.reduce((t, f) => t + ha(f) * bagKgHa(f.plan?.[year]?.ferts, "n"), 0) / area : 0;
  const byBag = bagN < LOW_BAG_N, byManure = manureN != null && manureN < LOW_MANURE_N;
  return { on: byBag || byManure, bagN, byBag, byManure };
}
/** Most phosphate for the year, kg P2O5 a hectare. */
export function pLimit(p, index, low) {
  const i = P_INDEX.indexOf(index); if (i < 0 || !p?.use) return null;
  const cut = p.use === "silage" || p.use === "hay"; const t = !low ? P_LIMIT : cut && bagKgHa(p.ferts, "n") > CUT_BAG_N ? P_LIMIT_CUT : P_LIMIT_LOW;
  if (p.use !== "silage") return t[p.use][i];
  return t.silage.slice(0, Math.min(4, Math.max(1, +p.cuts || 1))).reduce((s, row) => s + row[i], 0);
}

const TO_BASE = { gal: GAL, m3: 1, t: 1, bags: 50, kg: 1 };
/** What has gone on a field this year, a hectare: one record over several fields is shared by area. */
export function doneOn(f, spreads, fields, year) {
  const out = { slurry: 0, fym: 0, fert: 0, p: 0, n: 0 };
  for (const r of spreads) {
    if (r.deleted || !String(r.date).startsWith(String(year)) || !(r.fieldIds || []).includes(f.id)) continue;
    const area = fields.filter((x) => r.fieldIds.includes(x.id)).reduce((t, x) => t + ha(x), 0); if (!area) continue;
    const base = (+r.amount || 0) * (r.kind === "fertiliser" && r.unit === "t" ? 1000 : TO_BASE[r.unit] ?? 1) / area;
    if (r.kind === "slurry" || r.kind === "fym") out[r.kind] += base;
    if (r.kind === "fertiliser") { out.fert += base; out.p += base * (+r.p || 0) / 100; out.n += base * (+r.n || 0) / 100; }
  }
  return out;
}

const OVER = 1.03; // measuring isn't exact: 3% over isn't worth stopping anyone for
/** One field's whole story. state: crop | todo | soil | over | changed | ok */
export function planRow(f, { year, today, low = true, spreads = [], fields = [f] }) {
  const p = f.plan?.[year] || null; const soil = soilState(f, today); const index = f.soil?.p || null; const grass = isGrass(f); const area = ha(f);
  const m = MANURES[p?.manure]; const mHa = manureHa(p); const each = m && index ? m.p[index === "0" || index === "1" ? 0 : 1] : null;
  const fromManure = each != null ? mHa * each : 0; const fromBag = bagKgHa(p?.ferts, "p"); const limit = p ? pLimit(p, index, low) : null;
  const tested = fromBag > 0 || (!!m?.high && mHa > 0); // these need a soil result and a plan by law
  const total = fromManure + fromBag; const room = limit == null ? null : Math.max(0, limit - fromManure);
  const done = doneOn(f, spreads, fields, year);
  const ahead = p?.use ? [done.slurry > (m?.kind === "slurry" ? mHa : 0) * OVER + 0.01 && "slurry", done.fym > (m?.kind === "fym" ? mHa : 0) * OVER + 0.01 && "manure", done.fert > bagKgHa((p.ferts || []).map((x) => ({ ...x, all: 100 })), "all") * OVER + 0.01 && "fertiliser"].filter(Boolean) : [];
  const unplanned = !p?.use && done.p > 0;
  const state = !grass ? "crop" : (tested || done.p > 0) && soil !== "ok" ? "soil" : !p?.use ? "todo" : tested && total > limit + 0.5 ? "over" : ahead.length ? "changed" : "ok";
  return { f, p, soil, index, grass, area, m, mHa, each, fromManure, fromBag, limit, room, total, tested, done, ahead, unplanned, state, use: p?.use ? USES[p.use] + (p.use === "silage" ? `, ${p.cuts || 1} ${+p.cuts > 1 ? "cuts" : "cut"}` : "") : "" };
}
const RANK = Object.fromEntries(P_INDEX.map((x, i) => [x, i]));
/** Hungriest first: shortest of phosphate, then of potash. Fields with no result after them, ploughed ground last. */
export const hungriest = (rows) => [...rows].sort((a, b) => (b.grass - a.grass) || (hasCode(a.f, "H") - hasCode(b.f, "H")) || ((RANK[a.index] ?? 9) - (RANK[b.index] ?? 9)) || ((RANK[a.f.soil?.k] ?? 9) - (RANK[b.f.soil?.k] ?? 9)) || String(a.f.name).localeCompare(String(b.f.name)));

/** What the plan adds up to: [{ name, amount, unit }] in gallons, tonnes and bags. */
export function shopping(rows) {
  const t = new Map(); const add = (name, unit, n) => { if (n > 0) { const k = `${name}|${unit}`; t.set(k, { name, unit, amount: (t.get(k)?.amount || 0) + n }); } };
  for (const r of rows) { const ac = +r.f.acreage || 0; if (!r.grass) continue; if (r.m) add(r.m.name, r.m.kind === "slurry" ? "gallons" : "tonnes", ac * (+r.p.amount || 0)); for (const x of r.p?.ferts || []) add(x.product, "bags", ac * (+x.bags || 0)); }
  return [...t.values()];
}

/** What the plan says about a spread being written down. Never stops it being saved. */
export function planWarnings(r, { fields = [], spreads = [], today, low = true }) {
  const out = []; if (!r.date || r.kind === "spray") return out; const year = r.date.slice(0, 4);
  const on = fields.filter((f) => (r.fieldIds || []).includes(f.id) && isGrass(f)); const bagP = r.kind === "fertiliser" && +r.p > 0;
  const names = (l) => (l.length > 2 ? `${l.length} of these fields` : l.map((f) => f.name).join(" and "));
  if (bagP) {
    const bare = on.filter((f) => soilState(f, r.date) !== "ok"); const full = on.filter((f) => !bare.includes(f) && (pLimit(f.plan?.[year]?.use ? f.plan[year] : { use: "reseed" }, f.soil.p, low) === 0)); const none = on.filter((f) => !bare.includes(f) && !full.includes(f) && !f.plan?.[year]?.use);
    if (bare.length) out.push({ level: "late", text: `This has phosphate in it. That's only allowed with a soil result from the last 4 years, and there isn't one for ${names(bare)}.` });
    if (full.length) out.push({ level: "late", text: `The soil doesn't need bagged phosphate on ${names(full)}, so it isn't allowed there.` });
    if (none.length) out.push({ level: "late", text: `This has phosphate in it, so it has to be in a field plan first. There's no ${year} plan for ${names(none)}.` });
    if (out.length) return out;
  }
  const wild = on.filter((f) => hasCode(f, "H") || hasCode(f, "F"));
  if (wild.length) out.push({ level: "due", text: `The soil report marks ${names(wild)} as ${wild.every((f) => hasCode(f, "F")) ? "priority habitat" : wild.some((f) => hasCode(f, "F")) ? "priority habitat or extensive grazing" : "extensive grazing, with no fertiliser advised"}. Check before you spread there.` });
  const all = [...spreads.filter((s) => s.id !== r.id), r];
  const past = on.filter((f) => f.plan?.[year]?.use && planRow(f, { year, today: today || r.date, low, spreads: all, fields }).ahead.includes({ slurry: "slurry", fym: "manure", fertiliser: "fertiliser" }[r.kind]));
  if (past.length) out.push({ level: "due", text: `That's more than the plan for ${names(past)}. Save it, then change the plan within 7 days.` });
  return out;
}
/** Gaps an inspector could pick up, for standard 1. */
export function planGaps(fields, spreads, { year, today }) {
  const href = "#/farm/payment/fields"; const out = [];
  for (const f of fields) { if (!isGrass(f)) continue; const r = planRow(f, { year, today, spreads, fields }); if (!(r.done.p > 0)) continue;
    if (r.soil !== "ok") out.push({ text: `${f.name}: bagged phosphate with no soil result`, note: "It needs one from the last 4 years", state: "gap", href });
    else if (r.unplanned) out.push({ text: `${f.name}: bagged phosphate with no plan`, note: "It has to be planned before it's spread", state: "gap", href }); }
  return out;
}
/** How far manure stays from a marked water (metres). on = spreadOn("slurry", date). */
export const backFrom = (w, on) => { const k = WATERS[w.kind]; return k.metres || (w.steep ? Math.max(STEEP[k.buffer], on[k.buffer]) : on[k.buffer]); };
/** Leaflet wants pixels: how wide a strip `metres` each side of a line is at this zoom. */
export const stripPx = (metres, lat, zoom) => (2 * metres * 2 ** zoom) / (156543.03392 * Math.cos((lat * Math.PI) / 180));
