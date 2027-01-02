// Backup to a file, and putting one back. The file is the whole of every ledger the person can read
// (services/export.js) with real dates kept as dates. Putting back only ADDS what is missing: a
// record that is there now, changed or deleted, is never touched, so it can't undo newer work.
import { store } from "../core/store.js";
import { auth } from "../core/auth.js";
import { session } from "./session.js";
import { exportLedger, photoFiles } from "./export.js";
import { updateProfile } from "./profile.js";
import { createLedger, createFarm } from "./ledgers.js";
import { splitChunks } from "./photo-codec.js";
import { pack, unpack } from "./unsaved.js";

export const BACKUP_DAYS = 30; const DAY = 86400000; const LS = "fl10-backup-at";
const RUNS = ["owner", "manager"]; const SKIP = new Set(["members", "private", "inviteIndex"]);
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const ms = (d) => (d instanceof Date ? d.getTime() : d ? Date.parse(d) : 0) || 0;

/** When this person last saved one (on any phone), as a Date, or null. */
export function lastBackup() {
  let here = 0; try { const j = JSON.parse(localStorage.getItem(LS) || "{}"); here = +j[auth.user?.uid] || 0; } catch (e) { /* blocked */ }
  const t = Math.max(here, ms(session.profile?.lastBackupAt)); return t ? new Date(t) : null;
}
/** Days since the last backup; since the first ledger was made when there has never been one. Null = nothing to back up. */
export function backupAge(now = Date.now()) {
  const mine = session.ledgers.filter((l) => RUNS.includes(l.role) && l.type !== "farm"); if (!mine.length) return null;
  const from = lastBackup()?.getTime() || Math.min(...mine.map((l) => ms(l.createdAt) || now));
  return Math.floor((now - from) / DAY);
}
export const backupDue = (now) => (backupAge(now) ?? 0) >= BACKUP_DAYS;

/** { name, text, records }: the file for every ledger I run or can read. Throws if any part couldn't be read. */
export async function makeBackup({ photos = true } = {}) {
  const ledgers = []; let records = 0, missed = 0;
  for (const l of session.ledgers) {
    const x = await exportLedger(l);
    for (const [c, list] of Object.entries(x.collections)) { if (!Array.isArray(list)) throw new Error(`Couldn't read ${c}`); records += list.length; }
    if (photos) { const files = await photoFiles(x); missed += (x.collections.photos || []).length - files.length; for (const f of files) f.photo.image = `data:image/jpeg;base64,${b64(f.bytes)}`; }
    ledgers.push(x);
  }
  const u = auth.user; const at = new Date();
  const out = { app: "Farm Ledger 10", backup: 2, exportedAt: at.toISOString(), account: { email: u.email, displayName: u.displayName }, ledgers };
  return { name: `farm-ledger-backup-${at.toISOString().slice(0, 10)}.json`, text: JSON.stringify(pack(out)), records, missed };
}
export function backupSaved() {
  const now = new Date(); try { const j = JSON.parse(localStorage.getItem(LS) || "{}"); j[auth.user.uid] = now.getTime(); localStorage.setItem(LS, JSON.stringify(j)); } catch (e) { /* blocked */ }
  session.setProfileLocal({ lastBackupAt: now }); updateProfile({ lastBackupAt: now }).catch(() => {});
}

/** Read a file's text. Throws an Error with plain words when it isn't one of ours. */
export function readBackup(text) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error("That file isn't a Farm Ledger backup, or it's damaged."); }
  if (!j || j.app !== "Farm Ledger 10" || !Array.isArray(j.ledgers) || !j.ledgers.every((x) => x?.ledger?.id && x.collections)) throw new Error("That file isn't a Farm Ledger backup.");
  return unpack(j);
}
// older files have their dates as text: the stamps the app needs as dates are turned back
const STAMPS = ["createdAt", "updatedAt", "deletedAt", "doneAt"];
function fixDates(r) { const o = { ...r }; for (const k of STAMPS) if (typeof o[k] === "string" && /^\d{4}-\d\d-\d\dT/.test(o[k])) o[k] = new Date(o[k]); return o; }

/** What putting it back would do. [{ x, name, type, target (ledger or null), can, missing: [[coll, records]], metas, count }] */
export async function planRestore(file) {
  const out = [];
  for (const x of file.ledgers) {
    const target = session.ledger(x.ledger.id) || (x.ledger.type === "farm" ? session.farm()?.space : null) || null;
    const can = !target || RUNS.includes(target.role);
    const missing = []; const metas = []; let count = 0;
    for (const [coll, list] of Object.entries(x.collections)) {
      if (!Array.isArray(list) || SKIP.has(coll) || !list.length) continue;
      const have = target && can ? new Set((await store.query(`ledgers/${target.id}/${coll}`)).map((r) => r.id)) : new Set();
      const want = list.filter((r) => r.id && !have.has(r.id) && !r.deleted && (coll !== "photos" || r.image)); if (want.length) { missing.push([coll, want]); count += want.length; }
    }
    if (can) for (const [k, d] of Object.entries(x.meta || {})) if (!target || !(await store.get(`ledgers/${target.id}/meta/${k}`))) metas.push([k, d]);
    out.push({ x, name: x.ledger.type === "farm" ? "Whole farm (money, medicine store)" : x.ledger.name, type: x.ledger.type, target, can, missing, metas, count });
  }
  return out.sort((a, b) => (a.type === "farm" ? -1 : b.type === "farm" ? 1 : 0)); // the farm first: new ledgers go on it
}

/** Put the chosen plans back. onStep(done, total). Returns the number of records put back. */
export async function restore(plans, onStep = () => {}) {
  const uid = auth.user.uid; let done = 0; const total = plans.reduce((n, p) => n + p.count, 0); const farmOf = new Map();
  for (const p of plans) {
    let lid = p.target?.id;
    if (!lid && p.type === "farm") { lid = await createFarm({ farmName: p.x.ledger.farmName || p.x.ledger.name, region: p.x.ledger.region || "NI" }); farmOf.set(p.x.ledger.farmId, lid); }
    if (!lid) {
      const farmId = farmOf.get(p.x.ledger.farmId) || session.farm()?.farmId;
      lid = await createLedger({ type: p.type, name: p.x.ledger.name, farmId, farmName: session.farm()?.farmName || p.x.ledger.farmName, region: p.x.ledger.region || "NI", settings: p.x.ledger.settings || {} });
      if (!farmId) await session.load(true);
    }
    const now = new Date(); let b = store.batch(); let n = 0;
    const flush = async () => { if (!n) return; await b.commit(); done += n; onStep(done, total); b = store.batch(); n = 0; };
    for (const [coll, list] of p.missing) for (const r0 of list) {
      const { id, image, thumbMissing, file, ...r } = fixDates(r0);
      // the rules let a person add only under their own name; who first wrote it is kept beside it
      const rec = { ...r, createdAt: r.createdAt || now, createdBy: uid, updatedAt: now, updatedBy: uid, putBack: { on: now, firstBy: r0.createdBy || null } };
      if (coll === "photos") {
        await flush(); const parts = splitChunks(image.slice(image.indexOf(",") + 1)); const pb = store.batch();
        pb.set(`ledgers/${lid}/photos/${id}`, { ...rec, chunkCount: parts.length }); parts.forEach((data, i) => pb.set(`ledgers/${lid}/photos/${id}/chunks/${i}`, { n: i, data })); await pb.commit(); done++; onStep(done, total); continue;
      }
      b.set(`ledgers/${lid}/${coll}/${id}`, rec); if (++n >= 200) await flush();
    }
    await flush();
    for (const [k, d] of p.metas) { const { id, ...m } = d; await store.set(`ledgers/${lid}/meta/${k}`, m); }
  }
  await session.load(true);
  return done;
}
