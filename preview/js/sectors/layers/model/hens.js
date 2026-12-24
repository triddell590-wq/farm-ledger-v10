// Small-flock laying hens (design 2026-12-03): hens alive, lay %, and the farm's size band — which
// decides the rules shown (under 50 · 50–349 · 350 and over). Pure. c = { data, today, s }.
import { addDays, daysBetween } from "../../../core/dates.js";
import { aliveAt, daysFor } from "./flock.js";

export const BANDS = {
  small: { max: 49, label: "Under 50 hens" },
  medium: { max: 349, label: "50 to 349 hens" },
  large: { label: "350 hens or more" },
};

/** Flocks with hens on `date`: placed on or before it and not gone before it. */
export function liveFlocks(c, date = c.today) {
  return (c.data.flocks || []).filter((f) => !f.deleted && f.placedDate && f.placedDate <= date && (!f.depopDate || f.depopDate >= date))
    .sort((a, b) => a.placedDate.localeCompare(b.placedDate));
}
/** Hens alive at the end of `date`, every flock together. */
export const hensNow = (c, date = c.today) => liveFlocks(c, date).reduce((t, f) => t + Math.max(0, aliveAt(c, f, date, { end: true })), 0);

// a day with only a death on it (eggs not counted yet) isn't a day of 0% laying
const counted = (d) => d && !(d.partial && !(+d.eggsTotal));
const dayOf = (c, f, date) => daysFor(c, f.id).find((d) => d.date === date && counted(d)) || null;
/** Lay % for one flock on one day: eggs ÷ hens alive at the start of the day. null with no record or no hens. */
export function layOn(c, f, date) {
  const d = dayOf(c, f, date); if (!d) return null;
  const hens = aliveAt(c, f, date); if (!(hens > 0)) return null;
  return ((+d.eggsTotal || 0) / hens) * 100;
}
/** Mean of the days that have a lay % between two dates (inclusive). */
export function layAvg(c, f, from, to) {
  const v = []; for (let d = from; d <= to; d = addDays(d, 1)) { const x = layOn(c, f, d); if (x != null) v.push(x); }
  return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null;
}
/** All live flocks together over a window: eggs ÷ hens on the days logged. */
function windowLay(c, from, to) {
  let eggs = 0, hens = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) for (const f of liveFlocks(c, d)) { const r = dayOf(c, f, d); const h = aliveAt(c, f, d); if (r && h > 0) { eggs += +r.eggsTotal || 0; hens += h; } }
  return hens ? (eggs / hens) * 100 : null;
}
/** This week's lay against last week's; drop in points (positive = laying less). */
export function layTrend(c, today = c.today) {
  const now = windowLay(c, addDays(today, -6), today); const before = windowLay(c, addDays(today, -13), addDays(today, -7));
  return { now, before, drop: now != null && before != null ? before - now : null };
}

/** The size band: the most hens alive on any day in the last 365 days (so a flock near 350 doesn't
 *  flip as hens die), unless the farmer has set it by hand. */
export function sizeBand(c, override = c.s?.sizeBand) {
  const first = (c.data.flocks || []).map((f) => f.placedDate).filter(Boolean).sort()[0];
  let from = addDays(c.today, -365); if (first && first > from) from = first;
  let most = 0; for (let d = from; d <= c.today; d = addDays(d, 1)) most = Math.max(most, hensNow(c, d));
  if (override && BANDS[override]) return { key: override, most, byHand: true };
  return { key: most <= BANDS.small.max ? "small" : most <= BANDS.medium.max ? "medium" : "large", most, byHand: false };
}
/** Age in weeks from the hatch date, or the age when they arrived plus the weeks since; null when
 *  neither is known (the old large-unit helper assumed 16 weeks at arrival — small flocks don't). */
export function ageWeeks(f, date) {
  if (!f || !date) return null;
  if (f.hatchDate) return Math.floor(daysBetween(f.hatchDate, date) / 7);
  if (f.ageAtPlacement != null && f.ageAtPlacement !== "" && f.placedDate) return +f.ageAtPlacement + Math.floor(daysBetween(f.placedDate, date) / 7);
  return null;
}
