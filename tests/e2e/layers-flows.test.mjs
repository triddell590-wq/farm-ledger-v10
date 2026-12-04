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
