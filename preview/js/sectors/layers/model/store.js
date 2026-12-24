// The egg store (design 2026-12-03): eggs in hand, oldest first. It counts from the farmer's own
// "eggs in the store now" count (s.storeFrom = { date, eggs }): each day logged after that adds its
// eggs (less cracked and used at home); every egg sale or honesty-box take removes eggs, oldest
// lay first. Sell by: 21 days from lay (best before 28). Pure.
import { addDays } from "../../../core/dates.js";

export const SELL_BY_DAYS = 21;
const n = (v) => (isFinite(+v) ? +v : 0);

export function storeOf(c) {
  const from = c.s?.storeFrom || null;
  const lots = [];
  if (from && n(from.eggs) > 0) lots.push({ date: from.date, eggs: n(from.eggs) });
  for (const d of c.data.days || []) {
    if (d.deleted || (from && d.date < from.date)) continue;
    let e = n(d.eggsTotal) - n(d.cracked) - n(d.usedHome);
    // the count day: the count already holds what was logged before it (older counts: the whole day)
    if (from && d.date === from.date) e = from.dayEggs == null ? 0 : e - n(from.dayEggs);
    if (e > 0) lots.push({ date: d.date, eggs: e });
  }
  lots.sort((a, b) => a.date.localeCompare(b.date));
  let sold = 0; for (const x of c.data.eggSales || []) if (!x.deleted && (!from || x.date >= from.date)) sold += n(x.eggs);
  if (from && from.daySold != null) sold = Math.max(0, sold - n(from.daySold)); // sold before the count, already out of it
  const laid = lots.reduce((t, l) => t + l.eggs, 0);
  let left = sold; let oldestLay = null;
  for (const l of lots) { if (left >= l.eggs) { left -= l.eggs; continue; } oldestLay = l.date; break; }
  const eggs = Math.max(0, laid - sold);
  const sellBy = oldestLay ? addDays(oldestLay, SELL_BY_DAYS) : null;
  return { eggs, dozens: eggs / 12, oldestLay, sellBy, over: !!sellBy && c.today > sellBy, short: sold > laid };
}
