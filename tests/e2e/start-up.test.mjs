// Opening the app with no signal, or one that never answers (Tom, 30 Dec): never waits on the internet.
// The real Firebase code runs, but every request off this computer is caught here: nothing reaches Google.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const LIMIT = +process.env.START_LIMIT || 3000, GIVE_UP = +process.env.START_GIVE_UP || 20000;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** A phone that signed in some time ago (its pass has run out, as after any hour away) with a farm saved on it. */
async function signedInPhone() {
  const ctx = await env.browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, hasTouch: true, isMobile: true }); const net = { mode: "good", asked: [] };
  await ctx.route((u) => u.hostname !== "localhost", async (r) => {
    const u = r.request().url(); net.asked.push(u.split("?")[0]);
    if (net.mode === "hang") return; // a bar of signal that never answers
    if (net.mode === "off") return r.abort("internetdisconnected");
    const now = Math.floor(Date.now() / 1000); const jwt = `${b64({ alg: "none" })}.${b64({ sub: "u1", user_id: "u1", iat: now - 7200, exp: now + 3600, auth_time: now })}.x`; const json = (o) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(o) });
    if (r.request().method() === "OPTIONS") return json({});
    if (/signInWithPassword/.test(u)) return json({ idToken: jwt, refreshToken: "r", localId: "u1", email: "start@x.test", expiresIn: "1" });
    if (/accounts:lookup/.test(u)) return json({ users: [{ localId: "u1", email: "start@x.test", emailVerified: true, ...net.user }] });
    if (/securetoken/.test(u)) return net.revoked ? r.fulfill({ status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: { code: 400, message: "USER_DISABLED" } }) }) : json({ access_token: jwt, id_token: jwt, refresh_token: "r", expires_in: "1", user_id: "u1" });
    return r.abort("internetdisconnected");
  });
  const p = await ctx.newPage(); const url = `${env.server.url}index.html?backend=firestore#/`;
  await p.goto(url); await p.waitForFunction(() => window.firebase?.apps.length && !document.getElementById("splash"), null, { timeout: 60000 });
  await p.evaluate(async () => {
    const f = window.firebase; await f.auth().signInWithEmailAndPassword("start@x.test", "made-up"); const db = f.firestore(); const now = new Date(); const base = { farmId: "F", farmName: "Test Farm", region: "NI", ownerUid: "u1", createdAt: now, updatedAt: now, settings: {} };
    db.doc("users/u1").set({ displayName: "Test", email: "start@x.test", region: "NI", createdAt: now, prefs: {} });
    db.doc("ledgers/F").set({ ...base, name: "Test Farm", type: "farm" }); db.doc("ledgers/B").set({ ...base, name: "Beef herd", type: "beef" });
    for (const l of ["F", "B"]) db.doc(`ledgers/${l}/members/u1`).set({ uid: "u1", role: "owner", addedAt: now, displayName: "Test", email: "start@x.test" });
// what a phone that has been used knows it has had from the server
    const R = await import("./js/sectors/registry.js"); const warm = ["users/u1", 'users/u1/notifyLog{"where":[["kind","==","cleared"]]}'];
    for (const [l, t] of [["F", "farm"], ["B", "beef"]]) warm.push(`ledgers/${l}`, ...R.collectionsFor(t).map((c) => `ledgers/${l}/${c}`), ...R.metaFor(t).map((m) => `ledgers/${l}/meta/${m}`));
    localStorage.setItem("fl10-warm-paths", JSON.stringify(warm)); await new Promise((r) => setTimeout(r, 1500));
  });
  await p.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then((r) => !!r.active), null, { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.close(); net.asked = [];
  return { ctx, net, url };
}
/** Open the app as if from the home screen, timing how long till the farm shows. */
async function open({ ctx, url }) {
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(String(e)));
  const t0 = Date.now(); await p.goto(url, { waitUntil: "commit" });
  let ok = false; const up = () => !document.getElementById("splash") && !!document.body && /Test Farm/.test(document.body.innerText);
  while (!ok && Date.now() - t0 < GIVE_UP) { ok = await p.evaluate(up).catch(() => false); if (!ok) await p.waitForTimeout(50); }
  return { p, ms: Date.now() - t0, ok, said: (await p.evaluate(() => document.body.innerText.slice(0, 200))).replace(/\s+/g, " ") };
}
for (const [mode, name] of [["off", "no signal"], ["hang", "a signal that never answers"]]) test(`opens to the farm with ${name}`, { timeout: 180000 }, async () => {
  const ph = await signedInPhone(); ph.net.mode = mode; if (mode === "off") await ph.ctx.setOffline(true);
  const r = await open(ph); console.log(`# ${name}: ${r.ok ? `${r.ms} ms` : `not open after ${r.ms} ms`} · ${r.said} · asked ${[...new Set(ph.net.asked)].join(" ")}`);
  assert.ok(r.ok && r.ms < LIMIT, `${r.ms} ms`); assert.deepEqual(r.p.errs, []); await ph.ctx.close();
});

test("the sign-in is still checked once open: a closed account is sent out, a good one stays", { timeout: 180000 }, async () => {
  const ph = await signedInPhone(); const r = await open(ph); assert.ok(r.ok); await r.p.waitForTimeout(1500);
  assert.ok(ph.net.asked.some((u) => /securetoken|accounts:lookup/.test(u)), "asked Google after opening"); assert.ok(!ph.net.asked.some((u) => /apis\.google\.com/.test(u)), "pop-up helper not fetched");
  assert.match(await r.p.evaluate(() => location.hash), /farm\/today/); assert.equal(await r.p.evaluate(() => /\[native code\]/.test(Function.prototype.toString.call(window.fetch))), true, "fetch put back"); await r.p.close();
  ph.net.revoked = true; const x = await open(ph); assert.ok(x.ok || /Create an account/.test(x.said)); await x.p.waitForFunction(() => /welcome/.test(location.hash), null, { timeout: 8000 }); await ph.ctx.close();
});
