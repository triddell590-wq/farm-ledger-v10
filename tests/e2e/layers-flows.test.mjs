// Laying hens for small flocks (design 2026-12-03) — the everyday flows, end to end.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedLayers } from "./layers-seed.mjs";

let env, p, lid; const errors = [];
before(async () => {
  env = await H.setup(); p = await H.phone(env, { verified: true }); p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: "hens@x.test" }); await H.onboard(p, { types: ["layers"] }); lid = await seedLayers(p);
});
after(async () => { await env.close(); });
const text = async () => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
const days = () => p.evaluate(async (lid) => (await (await import("./js/services/records.js")).listRecords(lid, "days")), lid);
const todays = async () => { const T = await p.evaluate(async () => (await import("./js/core/dates.js")).todayStr()); return (await days()).filter((d) => d.date === T && !d.deleted); };

test("Today: tabs, laying, store, owed, money — and the day's eggs in one box", async () => {
  await H.go(p, `/l/${lid}/today`);
  assert.deepEqual((await p.locator(".tabbar .tab span").allTextContents()), ["Today", "Eggs", "Hens", "Money", "More"]);
  const t = await text();
  assert.match(t, /Laying \d+(\.\d)?%/); assert.match(t, /In the store: [\d.]+ dozen/); assert.match(t, /Owed to you: £28\.00/); assert.match(t, /Cost a dozen|Sell eggs from the Eggs tab/); // on the first days of a month there may be no sales yet
  const box = p.locator(".screen:last-child input[name^=eggs-]");
  await box.fill("96"); await p.locator("[data-save-day]").click(); await H.settle(p, 500);
  await box.fill("98"); await p.locator("[data-save-day]").click(); await H.settle(p, 500);
  const today = await todays();
  assert.equal(today.length, 1, "the day was updated, not added twice"); assert.equal(today[0].eggsTotal, 98);
  assert.deepEqual(errors, []);
});

test("Today: a death goes into the same day", async () => {
  await p.locator('[data-flow="death"]').click(); await H.settle(p, 500);
  await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 500);
  const d = await todays();
  assert.equal(d.length, 1); assert.equal(d[0].dead, 1); assert.equal(d[0].eggsTotal, 98);
  assert.deepEqual(errors, []);
});

test("Eggs today form: a cleared box clears, another day shows that day, one record a day", async () => {
  const open = async () => { await H.go(p, `/l/${lid}/today`); await p.locator('[data-flow="eggsToday"]').click(); await H.settle(p, 500); };
  const f = (k) => p.locator(`.sheet input[name^="${k}-"]`).first();
  await open(); await f("cracked").fill("4"); await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 500);
  assert.equal((await todays())[0].cracked, 4);
  await open(); assert.equal(await f("cracked").inputValue(), "4");
  await f("cracked").fill(""); await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 500);
  assert.equal((await todays())[0].cracked ?? null, null, "blank clears the old figure");
  // pick a day 3 days back: the boxes show that day's eggs, not today's
  const [T3, eggs3] = await p.evaluate(async (lid) => { const { addDays, todayStr } = await import("./js/core/dates.js"); const d = addDays(todayStr(), -3);
    const r = (await (await import("./js/services/records.js")).listRecords(lid, "days")).find((x) => x.date === d && !x.deleted); return [d, r.eggsTotal]; }, lid);
  await open(); assert.equal(await f("eggs").inputValue(), "98");
  const [y, m, d] = T3.split("-"); const box = p.locator(".sheet .dp-text"); await box.fill(""); await box.pressSequentially(`${d}${m}${y}`); await box.press("Tab"); await H.settle(p, 300);
  assert.equal(await f("eggs").inputValue(), String(eggs3));
  await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 500); // saves that day as it was
  assert.equal(await p.locator(".sheet").count(), 0);
  const back = await p.evaluate(async ([lid, d]) => (await (await import("./js/services/records.js")).listRecords(lid, "days")).filter((x) => x.date === d && !x.deleted), [lid, T3]);
  assert.equal(back.length, 1); assert.equal(back[0].eggsTotal, eggs3);
  assert.deepEqual(errors, []);
});

const fin = () => p.evaluate(async (lid) => (await (await import("./js/services/records.js")).listRecords(lid, "finance")), lid);
const storeEggs = async () => { await H.go(p, `/l/${lid}/eggs`); return +(await text()).match(/In the store\s*([\d,]+) eggs/)[1].replace(/,/g, ""); };
const sheet = () => p.locator(".sheet").last();
async function chip(label) { await sheet().locator(".chip, [role=radio], [role=checkbox]", { hasText: label }).first().click(); }

test("Eggs: sell 2 dozen to Mrs Kelly on credit, then mark it paid; the store drops by 24", async () => {
  const before = await storeEggs();
  await p.locator('[data-flow="sell"]').click(); await H.settle(p, 500);
  await chip("Mrs Kelly"); await sheet().locator("input[name=qty]").fill("2"); await H.settle(p, 200);
  assert.equal(await sheet().locator("input[name=amount]").inputValue(), "6.00", "her price: the usual £3 a dozen");
  await sheet().locator('[data-seg="paid"] [data-value="no"]').click();
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 600);
  assert.equal(await storeEggs(), before - 24);
  assert.match(await text(), /Owed to you\s*£34\.00/);
  await p.locator(".screen:last-child .row", { hasText: "Mrs Kelly" }).locator("[data-paid]").click(); await H.settle(p, 500);
  assert.match(await text(), /Owed to you\s*£28\.00/);
  const e = (await fin()).filter((x) => x.source === "eggSale" && x.amount === 6);
  assert.equal(e.length, 1); assert.equal(e[0].paid, true);
  assert.deepEqual(errors, []);
});

test("Eggs: the honesty box counts as eggs sold; over-selling warns and the store never goes below 0", async () => {
  await p.locator('[data-flow="honesty"]').click(); await H.settle(p, 500);
  await sheet().locator("input[name=amount]").fill("12.50"); await sheet().locator("input[name=eggs]").fill("48");
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 600);
  assert.ok((await fin()).some((x) => x.source === "eggSale" && x.amount === 12.5 && x.note === "Honesty box"));
  await p.locator('[data-flow="sell"]').click(); await H.settle(p, 500);
  await sheet().locator("input[name=qty]").fill("900"); await H.settle(p, 200);
  assert.match(await sheet().textContent(), /more than the \d+ eggs the store shows/);
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 600);
  assert.equal(await storeEggs(), 0);
  assert.match(await text(), /More eggs have been sold than counted/);
  assert.deepEqual(errors, []);
});

test("Hens: the flock, deaths and medicines; Salmonella only shows for 350 hens or more", async () => {
  await H.go(p, `/l/${lid}/hens`); let t = await text();
  assert.match(t, /50 to 349 hens/); assert.match(t, /Brown hens/); assert.match(t, /\d+ weeks old/); assert.match(t, /Laying this week/);
  assert.match(t, /Found dead \(unknown\)/); assert.match(t, /Bird Register count/); assert.doesNotMatch(t, /Salmonella/);
  await p.evaluate(async (lid) => (await import("./js/services/records.js")).setMeta(lid, "settings", { sizeBand: "large" }), lid); await H.settle(p, 600);
  t = await text(); assert.match(t, /350 hens or more \(set by you\)/); assert.match(t, /Salmonella sample/);
  await p.evaluate(async (lid) => (await import("./js/services/records.js")).setMeta(lid, "settings", { sizeBand: null }), lid); await H.settle(p, 400);
  assert.deepEqual(errors, []);
});

test("Hens: add a second lot of hens", async () => {
  await p.locator('.screen:last-child [data-flow="flock"]', { hasText: "Add hens" }).click(); await H.settle(p, 500);
  await sheet().locator("input[name=name]").fill("Bluebells"); await sheet().locator("input[name=placed]").fill("30");
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 600);
  assert.match(await text(), /Bluebells/);
  // their first day of eggs gets the fixed flock+date record, so two phones offline share one record
  const fid = await p.evaluate(async (lid) => (await (await import("./js/services/records.js")).listRecords(lid, "flocks")).find((f) => f.name === "Bluebells").id, lid);
  await H.go(p, `/l/${lid}/today`); await p.locator(`input[name="eggs-${fid}"]`).fill("20"); await p.locator(`[data-save-day="${fid}"]`).click(); await H.settle(p, 500);
  const mine = (await todays()).filter((d) => d.flockId === fid);
  assert.equal(mine.length, 1); assert.equal(mine[0].id, `day_${fid}_${mine[0].date}`); assert.equal(mine[0].eggsTotal, 20);
  await H.go(p, `/l/${lid}/hens`);
  assert.deepEqual(errors, []);
});

test("Money tab: eggs sold, cost a dozen, profit; last month too", async () => {
  await H.go(p, `/l/${lid}/money`); let t = await text();
  assert.match(t, /Eggs sold/); assert.match(t, /Cost a dozen/); assert.match(t, /Price a dozen/); assert.match(t, /Profit/); assert.match(t, /Owed to you/);
  await p.locator('.screen:last-child .money-extra [data-value="last"]').click(); await H.settle(p, 400);
  assert.match(await text(), /Last month/);
  assert.deepEqual(errors, []);
});

test("Hen settings: set the size band by hand and the 'think about new hens' level", async () => {
  await H.go(p, `/l/${lid}/layers-settings`); assert.match(await text(), /Size of flock/);
  await p.locator('.screen:last-child [data-radio="sizeBand"] [data-value="large"], .screen:last-child [data-seg="sizeBand"] [data-value="large"]').first().click();
  await p.locator(".screen:last-child input[name=replaceBelow]").fill("60");
  await p.locator(".screen:last-child [data-save]").click(); await H.settle(p, 500);
  const s = await p.evaluate((lid) => window.__fl.store.raw.get(`ledgers/${lid}/meta/settings`), lid);
  assert.equal(s.sizeBand, "large"); assert.equal(s.replaceBelow, 60);
  await p.evaluate(async (lid) => (await import("./js/services/records.js")).setMeta(lid, "settings", { sizeBand: null }), lid);
  assert.deepEqual(errors, []);
});

test("a worker records eggs and deaths but never sees a £", async () => {
  await p.evaluate(async (lid) => { const { auth, store } = window.__fl; auth.addUser("helper@x.test", "three wet ewes", "Helper", "uHelper", true);
    store.seed(`ledgers/${lid}/members/uHelper`, { uid: "uHelper", role: "worker", addedAt: new Date(), addedBy: "x", displayName: "Helper", email: "helper@x.test" }); }, lid);
  await p.evaluate(async () => { const { auth, session } = window.__fl; await auth.signOut(); await auth.signIn("helper@x.test", "three wet ewes"); await session.load(true); });
  for (const tab of ["today", "eggs", "hens", "more"]) { await H.go(p, `/l/${lid}/${tab}`); await H.settle(p, 300); assert.doesNotMatch(await text(), /£/, `no £ on ${tab}`); }
  assert.deepEqual((await p.locator(".tabbar .tab span").allTextContents()), ["Today", "Eggs", "Hens", "More"]);
  assert.equal(await p.locator(".screen:last-child input[name^=eggs-]").count() >= 0, true);
  await H.go(p, `/l/${lid}/today`); assert.ok(await p.locator(".screen:last-child input[name^=eggs-]").count() >= 1, "the egg box is there");
  assert.deepEqual(errors, []);
});

test("setting up a new hen ledger: one question for the number of hens", async () => {
  const q = await H.phone(env, { verified: true }); const errs = []; q.on("pageerror", (e) => errs.push(String(e)));
  await H.signUp(q, { email: "newhens@x.test" }); await H.onboard(q, { types: ["layers"], numbers: { "layers.hens": "45" } });
  const nl = await q.evaluate(() => window.__fl.session.ledgers.find((l) => l.type === "layers").id);
  await H.go(q, `/l/${nl}/hens`); await H.settle(q, 400);
  const t = (await q.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
  assert.match(t, /45 hens/); assert.match(t, /Under 50 hens/);
  assert.deepEqual(errs, []); await q.context().close();
});
