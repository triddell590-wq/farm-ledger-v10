// What goes on the sheet for the kitchen wall: jobs late or due in the next 7 days, and what can't be
// sold yet, from every ledger's own records. Pure once the snapshots and jobs are in hand.
import { addDays } from "../core/dates.js";
/** → { from, to, due: [{ day, late, title, type }], stops, more } — no more than `max` jobs, the rest counted. */
export function weekPlan({ tasks, stops, today, max = 12 }) {
  const to = addDays(today, 6); const seen = new Set();
  const due = tasks.filter((t) => !t.done && t.due && t.due <= to).filter((t) => { const k = `${t.ledger?.id}|${t.title}|${t.due}`; return !seen.has(k) && seen.add(k); })
    .sort((a, b) => String(a.due).localeCompare(String(b.due))).map((t) => ({ day: t.due < today ? today : t.due, late: t.due < today, title: t.title, type: t.ledger?.type }));
  return { from: today, to, due: due.slice(0, max), more: Math.max(0, due.length - max), stops: [...stops].sort((a, b) => String(a.until || "").localeCompare(String(b.until || ""))) };
}
