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
  assert.match(t, /Laying \d+(\.\d)?%/); assert.match(t, /In the store: [\d.]+ dozen/); assert.match(t, /Owed to you: £28\.00/); assert.match(t, /Cost a dozen/);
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
  assert.deepEqual(errors, []);
});
