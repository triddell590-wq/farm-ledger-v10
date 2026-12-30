// The order things were done in (Tom, 30 Dec: 10 calves drenched, then spot-on, came out mixed up).
// By date; within a day by when it was saved; animals treated in one go stay together, by tag. Pure.
const ms = (v) => (v == null ? 0 : typeof v.toMillis === "function" ? v.toMillis() : v.seconds != null ? v.seconds * 1000 : +new Date(v) || 0);
const go = (r) => r.actionId || r.courseId || r.id || r;
const tag = (r) => String(r.tag || r.animalTags?.[0] || r.tags?.[0] || "");
const sorter = (list, dir) => {
  const start = new Map(); for (const r of list) { const k = go(r), t = ms(r.createdAt); if (!start.has(k) || t < start.get(k)) start.set(k, t); }
  return [...list].sort((a, b) => dir * (String(a.date || "").localeCompare(String(b.date || "")) || start.get(go(a)) - start.get(go(b)) || (go(a) === go(b) ? 0 : String(go(a)).localeCompare(String(go(b))))) || tag(a).localeCompare(tag(b), "en", { numeric: true }) || ms(a.createdAt) - ms(b.createdAt));
};
/** First done first, as a record book runs. */
export const inOrder = (list) => sorter(list || [], 1);
/** Last done first, as the app's own lists run. */
export const latestFirst = (list) => sorter(list || [], -1);
/** The same for lists whose rows are one whole job each: compare two records. */
export const byFirst = (a, b) => String(a.date || "").localeCompare(String(b.date || "")) || ms(a.createdAt) - ms(b.createdAt);
export const byLatest = (a, b) => byFirst(b, a);
