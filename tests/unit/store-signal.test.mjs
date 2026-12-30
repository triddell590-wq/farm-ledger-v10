// Reads on a slow signal (core/store-firestore.js), with a made-up database whose server answers when told to.
import { test } from "node:test";
import assert from "node:assert/strict";
const asked = { server: 0 }; const D = { copy: [], server: [], ms: 0 };
const snapOf = (list, fromCache) => ({ metadata: { fromCache, hasPendingWrites: false }, empty: !list.length, exists: !!list.length, id: "x", data: () => list[0] || {}, docs: list.map((m) => ({ exists: true, id: "u1", data: () => ({ ...m }), ref: { path: m.p } })) });
const ref = { where: () => ref, get: (o) => (o?.source === "cache" ? Promise.resolve(snapOf(D.copy, true)) : (asked.server++, new Promise((r) => setTimeout(() => r(snapOf(D.server, false)), D.ms)))) };
const db = { enablePersistence: () => Promise.resolve(), onSnapshotsInSync() {}, doc: () => ref, collection: () => ref, collectionGroup: () => ref };
const kept = {}; Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true }); globalThis.addEventListener = () => {}; globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
globalThis.window = { firebase: { apps: [], initializeApp: () => ({ name: "[DEFAULT]", firestore: () => db }), firestore: {} } };
const { createFirestoreBackend } = await import("../../app/js/core/store-firestore.js");
const fresh = (over) => { Object.assign(D, { copy: [], server: [], ms: 0 }, over); return createFirestoreBackend({}); };
const time = async (f) => { const t = Date.now(); const v = await f(); return [v, Date.now() - t]; };
const M = (p, role = "owner") => ({ p, role, uid: "u1" }); const W = { where: [["uid", "==", "u1"]] };

test("my ledgers: the phone's copy answers a slow signal, and a different answer later is passed on", async () => {
  const B = fresh({ copy: [M("ledgers/A/members/u1")], server: [M("ledgers/A/members/u1"), M("ledgers/B/members/u1")], ms: 1100 }); let late = null;
  const [l, ms] = await time(() => B.queryGroup("members", { ...W, onLate: (x) => { late = x; } })); assert.equal(l.length, 1); assert.ok(ms < 900, `${ms}`);
  await new Promise((r) => setTimeout(r, 700)); assert.equal(late.length, 2);
});
test("an empty copy is never taken as 'no ledgers' while the server may still answer", async () => {
  const B = fresh({ server: [M("ledgers/A/members/u1")], ms: 1500 }); const [l] = await time(() => B.queryGroup("members", W)); assert.equal(l.length, 1);
});
test("after joining or adding a ledger the server gets its full time", async () => {
  const B = fresh({ copy: [M("a")], server: [M("a"), M("b")], ms: 1200 }); assert.equal((await B.queryGroup("members", { ...W, wait: true })).length, 2);
});
test("once the signal has been slow, known records come straight from the phone, until it picks up", async () => {
  const B = fresh({ copy: [M("a")], server: [M("a")], ms: 5 }); await B.query("ledgers/A/x", {}); D.ms = 900;
  const [, one] = await time(() => B.query("ledgers/A/x", {})); assert.ok(one >= 550); const [, two] = await time(() => B.query("ledgers/A/x", {})); assert.ok(two < 100, `${two}`);
  D.ms = 5; await B.query("ledgers/A/x", {}); await new Promise((r) => setTimeout(r, 1000)); D.server = [M("a"), M("c")]; assert.equal((await B.query("ledgers/A/x", {})).length, 2);
});
test("a profile that can't be read says so, so a blank one is never saved over it", async () => {
  const B = fresh(); const was = ref.get; ref.get = () => Promise.reject(Object.assign(new Error("offline"), { code: "unavailable" }));
  try { assert.equal(await B.get("users/u1"), null); await assert.rejects(B.get("users/u1", { sure: true })); } finally { ref.get = was; }
});
