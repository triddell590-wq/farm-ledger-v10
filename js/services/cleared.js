// Clearing notices. A cleared notice leaves the ledger homes, Farm → Today, the bell and the
// phone messages for the person who cleared it, on all their devices. The job behind it is never
// touched: it stays in "To do" until it is done.
//   stored as users/{uid}/notifyLog/{id} { key: "clear:<lid>:<notice key>", kind: "cleared",
//   sentAt, ledgerId, noticeKey, level, n, marks } — a place the live rules already allow, which
//   the hourly sender reads and prunes after 60 days.
// It comes back by itself when it changes for the worse: a higher level, more animals than before,
// something new in it (marks), or — for a legal one that is late — after a week still not done.
import { store } from "../core/store.js";
import { emit } from "../core/bus.js";
import { todayStr } from "../core/dates.js";
import { alertLevel } from "./today-rules.js";
import { logId, LOG_KEEP_DAYS } from "./notify-core.js";

export const LEGAL_LATE_DAYS = 7;
const RANK = { info: 0, due: 1, late: 2 };
const DAY = 86400000;
const entries = new Map(); // "<lid>|<notice key>" -> entry

const keyOf = (a) => String(a.key || `t:${a.title}`);
const slot = (lid, key) => `${lid}|${key}`;
const at = (d) => (d instanceof Date ? d.getTime() : Date.parse(d));
const countIn = (title) => { const m = /^(\d+) /.exec(String(title || "")); return m ? +m[1] : null; };
/** What is remembered about a notice when it is cleared. */
export function noticeFacts(a, today = todayStr()) {
  return { ledgerId: a.lid || a.ledgerId, noticeKey: keyOf(a), level: a.clearLevel || alertLevel(a, today), legal: !!a.legal, n: countIn(a.title), marks: (a.marks || []).map(String) };
}
/** Is this notice still covered by what was cleared? Pure. */
export function stillCleared(e, a, { today = todayStr(), now = Date.now() } = {}) {
  if (!e) return false;
  const age = now - at(e.sentAt); if (!(age < LOG_KEEP_DAYS * DAY)) return false;
  const f = noticeFacts(a, today);
  if ((RANK[f.level] ?? 0) > (RANK[e.level] ?? 0)) return false;
  if (f.legal && f.level === "late" && age >= LEGAL_LATE_DAYS * DAY) return false;
  if (f.n != null && e.n != null && f.n > e.n) return false;
  return f.marks.every((m) => (e.marks || []).includes(m));
}
export const isCleared = (lid, a, opts) => stillCleared(entries.get(slot(lid, keyOf(a))), a, opts);
/** A ledger's alerts without the cleared ones, each marked with its ledger so its card can be cleared. */
export const uncleared = (lid, alerts, opts) => alerts.filter((a) => !isCleared(lid, a, opts)).map((a) => ({ ...a, lid }));

/** Use these log entries (the sender does this per person). Returns true when anything changed. */
export function useCleared(list) {
  const print = () => [...entries].map(([k, e]) => `${k}@${at(e.sentAt)}`).sort().join();
  const before = print(); entries.clear();
  for (const e of list || []) if (e && e.kind === "cleared" && e.ledgerId && e.noticeKey) entries.set(slot(e.ledgerId, e.noticeKey), e);
  return print() !== before;
}
export async function loadCleared(uid) {
  const list = await store.query(`users/${uid}/notifyLog`, { where: [["kind", "==", "cleared"]] });
  if (useCleared(list)) emit("notices:changed");
}

const path = (uid, f) => `users/${uid}/notifyLog/${logId(`clear:${f.ledgerId}:${f.noticeKey}`)}`;
/** Clear notices (facts from noticeFacts). Works with no signal. Returns undo(). */
export function clearNotices(uid, facts) {
  const done = facts.map((f) => {
    const k = slot(f.ledgerId, f.noticeKey); const before = entries.get(k) || null;
    const e = { ...f, key: `clear:${f.ledgerId}:${f.noticeKey}`, kind: "cleared", sentAt: new Date() };
    entries.set(k, e); store.bg(store.set(path(uid, f), e), "clear notice");
    return { f, k, before };
  });
  emit("notices:changed");
  return () => {
    for (const { f, k, before } of done) {
      if (before) { entries.set(k, before); store.bg(store.set(path(uid, f), before), "clear notice"); }
      else { entries.delete(k); store.bg(store.remove(path(uid, f)), "clear notice"); }
    }
    emit("notices:changed");
  };
}
