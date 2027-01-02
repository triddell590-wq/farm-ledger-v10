// Records the farm's online copy refused. The app says "saved" at once (that is right on a bad
// signal: it sends later), so when a save is turned down the record must not just vanish: it is
// kept here, on this phone, named in plain words, until it is sent again or given up on purpose.
// No signal is not a failure: Firestore keeps those writes itself and never rejects them.
import { on, emit } from "../core/bus.js";
import { resend } from "../core/store.js";
import { auth } from "../core/auth.js";
import { session } from "./session.js";
import { recordTitle, collWord, recordDay } from "../content/record-kinds.js";

const LS = "fl10-unsaved"; const MAX = 50;
let list = null;
const pack = (v) => (v instanceof Date ? { $date: v.toISOString() } : Array.isArray(v) ? v.map(pack) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, pack(x)])) : v);
const unpack = (v) => (Array.isArray(v) ? v.map(unpack) : v && typeof v === "object" ? (typeof v.$date === "string" ? new Date(v.$date) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]))) : v);
export { pack, unpack };
const read = () => { if (!list) { try { list = JSON.parse(localStorage.getItem(LS) || "[]"); } catch (e) { list = []; } } return list; };
function keep() {
  try { localStorage.setItem(LS, JSON.stringify(list)); } catch (e) { /* full or blocked: still listed until the app closes */ }
  emit("sync:state"); emit("unsaved:changed");
}
/** This person's refused saves, newest first: [{ id, title, kind, day, place, why, at }]. */
export const unsaved = () => read().filter((x) => x.uid === auth.user?.uid).slice().reverse();

const RECORD = /^ledgers\/([^/]+)\/([^/]+)\/([^/]+)$/;
const OPS = { set: "Save", update: "Change to", remove: "Delete" };
function describe(writes) {
  const w = writes.find((x) => RECORD.test(x.args[0]) && !/\/(tasks|meta)\//.test(x.args[0])) || writes.find((x) => RECORD.test(x.args[0]));
  if (!w) return null;
  const [, lid, coll] = RECORD.exec(w.args[0]); const l = session.ledger(lid); const d = w.args[1] || {};
  let title = ""; if (w.name === "set" && coll !== "meta") { try { title = recordTitle(l?.type || "", coll, d); } catch (e) { /* plain words below */ } }
  return { title: title || `${OPS[w.name]} ${coll === "meta" ? "settings" : collWord(coll).toLowerCase()}`, day: recordDay(d) || "", place: l?.name || "", n: writes.length };
}
const WHY = { "permission-denied": "You didn't have permission for this when it was sent.", "not-found": "The record it changes isn't there any more.", "resource-exhausted": "The farm's online copy was too busy, or had used up its free allowance for today.", unauthenticated: "You were signed out when it was sent." };
export const whyText = (code) => WHY[code] || "The farm's online copy didn't take it.";

/** A refused save. Returns the entry, or null when it isn't a farm record. */
export function noteRefused(d) {
  const code = d?.error?.code || "unknown"; if (code === "unavailable" || !d.writes?.length) return null;
  const say = describe(d.writes); if (!say) return null;
  const e = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, uid: auth.user?.uid, at: new Date().toISOString(), code, ...say, writes: pack(d.writes) };
  list = [...read(), e].slice(-MAX); keep(); return e;
}
/** Send one again. Resolves true when the online copy took it; it stays listed when it didn't. */
export async function tryAgain(id) {
  const e = read().find((x) => x.id === id); if (!e) return true;
  const writes = unpack(e.writes);
  try { await resend(writes); list = read().filter((x) => x.id !== id); keep(); return true; }
  catch (err) { if (err?.code !== "unavailable") { e.code = err?.code || "unknown"; keep(); } return false; }
}
export function giveUp(id) { list = read().filter((x) => x.id !== id); keep(); }
export function startUnsaved(onRefused) { on("store:error", (d) => { const e = noteRefused(d); if (e && onRefused) onRefused(e); }); }
