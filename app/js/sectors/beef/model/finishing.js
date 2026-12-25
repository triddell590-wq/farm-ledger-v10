// Finishing planner (design/10 §7): BCRS and processor-spec deadlines, estimated weight and
// carcase now, ready-by date, flags. Pure.
import { addMonths, addDays, daysBetween, shortDate } from "../../../core/dates.js";
import { classOf, onFarm, lastWeight, dlwg, bornInNI, daysOnHolding } from "./animals.js";
import { keptForBreeding } from "./breeding.js";
import { sexCode } from "./tags.js";
import { bcrsMonths, BCRS_RESIDENCY } from "./rules.js";

/** The last day an animal can be killed and still count for BCRS. DAERA goes by the year of
 *  slaughter and the limit drops every 1 January, so an animal still young enough on 31 December
 *  can be too old the next day: then 31 December is its last day (newYear: true). */
export function bcrsDeadline(a, s) {
  if (!a.dob) return null;
  const y0 = Number(a.dob.slice(0, 4)); let best = null;
  for (let y = y0 + 1; y <= y0 + 4; y++) {
    const months = bcrsMonths(y, s); const age = addMonths(a.dob, months); const end = `${y}-12-31`; const date = age < end ? age : end;
    if (date < `${y}-01-01`) continue; // already too old when this year starts
    if (!best || date > best.date) best = { date, months, ...(age > end ? { newYear: true } : {}) };
  }
  return best;
}
export const specDeadline = (a, s) => (a.dob ? addMonths(a.dob, s.processor.maxAgeMonths) : null);
export function koPct(a, s) { const sx = sexCode(a.sex); return s.processor.ko[sx === "F" ? "Heifer" : sx === "B" ? "Bull" : "Steer"] || 55; }

/** Animals whose age deadlines matter: everything but cows, stock bulls and kept replacements. */
export function deadlineAnimals(data, ix, today) {
  return data.animals.filter((a) => onFarm(a) && a.dob && !a.replacement && !a.stockBull && !["cow", "bull"].includes(classOf(ix, a, today)) && sexCode(a.sex) !== "" && (daysBetween(a.dob, today) > 300));
}

/** Traffic lights for the BCRS age limit (Tom, 25 Dec). green = 8 weeks or less to go; amber = 16
 *  weeks or less; red = over the BCRS age but still inside the processor's; over = past both.
 *  null = more than 16 weeks to go, or never eligible (not born in NI). */
export const LIGHT_DAYS = { green: 56, amber: 112 };
export const LIGHTS = ["green", "amber", "red"];
export const LIGHT_WORDS = { green: "8 weeks or less", amber: "8 to 16 weeks", red: "Over BCRS", over: "Over both limits" };
export function schemeLight(a, s, today) {
  if (!a.dob || !bornInNI(a)) return null;
  const bc = bcrsDeadline(a, s); if (!bc) return null;
  const left = daysBetween(today, bc.date);
  if (left > LIGHT_DAYS.amber) return null;
  if (left > LIGHT_DAYS.green) return { key: "amber", left, date: bc.date };
  if (left >= 0) return { key: "green", left, date: bc.date };
  const spec = specDeadline(a, s); const specLeft = daysBetween(today, spec);
  return { key: specLeft >= 0 ? "red" : "over", left: specLeft, date: spec };
}
/** Every light in the herd: Map(animal id → light). Heifers kept for breeding have none. */
export function schemeLights(data, s, ix, today) {
  const out = new Map();
  for (const a of deadlineAnimals(data, ix, today)) { if (keptForBreeding(data, s, ix, a, today)) continue; const l = schemeLight(a, s, today); if (l) out.set(a.id, l); }
  return out;
}
export function countLights(lights, ids) {
  const n = { green: 0, amber: 0, red: 0, over: 0 };
  for (const id of ids || lights.keys()) { const l = lights.get(id); if (l) n[l.key]++; }
  return n;
}

export function finishingFacts(data, s, ix, a, today) {
  const bc = bornInNI(a) ? bcrsDeadline(a, s) : null;
  const spec = specDeadline(a, s);
  const lw = lastWeight(ix, a); const g = dlwg(ix, a);
  const gain = g && g.value > 0 ? g.value : s.dlwgTarget.finisher;
  const estNow = lw ? lw.kg + gain * Math.max(0, daysBetween(lw.date, today)) : null;
  const ko = koPct(a, s) / 100;
  const estCarcase = estNow ? estNow * ko : null;
  const target = s.targetCarcaseKg;
  const readyBy = estNow ? (estCarcase >= target ? today : addDays(today, Math.ceil((target / ko - estNow) / gain))) : null;
  const deadlines = [bc && { kind: "bcrs", label: `BCRS (${bc.months} months)`, date: bc.date }, spec && { kind: "spec", label: `Processor spec (${s.processor.maxAgeMonths} m)`, date: spec }].filter(Boolean)
    .map((d) => ({ ...d, left: daysBetween(today, d.date) })).filter((d) => d.left >= -366);
  const nearest = deadlines.filter((d) => d.left >= 0).sort((x, y) => x.left - y.left)[0] || deadlines.sort((x, y) => y.left - x.left)[0] || null;
  const flags = [];
  if (bc && readyBy && readyBy > bc.date && bc.date >= today) flags.push({ level: "due", text: "Will miss BCRS at current gain" });
  if (!bc && a.dob) flags.push({ level: "info", text: "Not eligible for BCRS: not born in NI" });
  if (estCarcase && estCarcase > s.processor.maxCarcase) flags.push({ level: "due", text: `Too heavy for spec (${Math.round(estCarcase)} kg carcase)` });
  if ((+a.prevMoves || 0) + (a.onDate ? 1 : 0) >= s.processor.maxMoves) flags.push({ level: "due", text: `${ordinal((+a.prevMoves || 0) + (a.onDate ? 1 : 0))} move — out of spec` });
  if (bc && daysOnHolding(a, today) < BCRS_RESIDENCY.days) {
    const met = addDays(a.onDate || a.dob, BCRS_RESIDENCY.days); const near = daysBetween(today, bc.date);
    flags.push({ level: near >= 0 && near <= LIGHT_DAYS.amber ? "due" : "info", text: met > bc.date ? `Can't count for BCRS: over the age before it's been here ${BCRS_RESIDENCY.days} days` : `Must be here until ${shortDate(met)} to count for BCRS (${BCRS_RESIDENCY.days} days with you)` });
  }
  return { bcrs: bc, spec, lw, gain: g ? g.value : null, estNow, estCarcase, ko: ko * 100, readyBy, deadlines, nearest, flags };
}

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/** Deadline alerts at 60, 30 and 14 days (info / due / due); on or past the day = late. */
export function deadlineLevel(left) { if (left < 0) return null; if (left === 0) return "late"; if (left <= 30) return "due"; if (left <= 60) return "info"; return null; }

/** Buy-in calculator (design/10 §6.5). */
export function maxBid({ weightIn, saleWeight, koPct = 55, salePricePerKg, days, dailyCost, targetMargin = 0 }) {
  const value = saleWeight * (koPct / 100) * salePricePerKg;
  const bid = value - days * dailyCost - targetMargin;
  return { saleValue: value, maxBid: bid, breakEvenPerKg: weightIn ? (value - days * dailyCost) / weightIn : null, perKgAtMax: weightIn ? bid / weightIn : null };
}
/** Adjusted 200-day weight and % of dam weight (design/10 §10). */
export function adj200({ weanKg, birthKg = 40, ageDays, damKg }) {
  if (!(weanKg > 0 && ageDays > 0)) return null;
  const v = ((weanKg - birthKg) / ageDays) * 200 + birthKg;
  return { adj200: v, pctOfDam: damKg ? (v / damKg) * 100 : null };
}
export { onFarm };
