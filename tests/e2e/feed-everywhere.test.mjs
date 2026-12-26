// Beef's feed system in dairy and sheep, pig batch feed money, dairy Paperwork tab (Tom, 2 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedDairy } from "./dairy-seed.mjs";
import { seedSheep } from "./sheep-seed.mjs";
import { seedPigs } from "./pigs-seed.mjs";

let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const text = async (p) => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
async function farm(type, seed) {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: `feed-${type}@x.test` }); await H.onboard(p, { types: [type] }); const lid = await seed(p); return { p, lid, errors };
}
async function setFeed(p, meal, silage) {
  await H.settle(p, 500);
  await p.locator(".sheet input[name=mealGroup]").fill(String(meal));
  if (silage != null) await p.locator(".sheet input[name=silageGroup]").fill(String(silage));
  await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 700);
}

test("dairy: Paperwork is a tab; Feed and silage has the fodder budget; Cows → Groups sets each group's feed", async () => {
  const { p, lid, errors } = await farm("dairy", seedDairy);
  await H.go(p, `/l/${lid}/milking`);
  const tabs = await p.locator(".tabbar .tab").allTextContents();
  assert.deepEqual(tabs.map((t) => t.trim()), ["Milking", "Cows", "Fertility", "Milk", "Paperwork", "Money", "More"]);
  await H.go(p, `/l/${lid}/paperwork`); assert.match(await text(p), /Medicine/);
  assert.equal(await p.locator(".screen:last-child .back-link").count(), 0, "a tab has no back link");
  await H.go(p, `/l/${lid}/groups`); assert.match(await text(p), /Milking/);
  await p.locator('[data-group="milking"]').click(); await H.settle(p, 500); await p.locator("[data-feed]").click(); await setFeed(p, 280, 1400);
  assert.match(await text(p), /Meal ?[\d.]+ kg ?280 kg/); assert.match(await text(p), /See the \d+ cows/);
  await H.go(p, `/l/${lid}/groups`); const t = await text(p); assert.match(t, /280 kg meal \+ 1,400 kg silage a day/);
  await H.go(p, `/l/${lid}/feed`); const f = await text(p);
  assert.match(f, /Silage a day/); assert.match(f, /Meal a day/); assert.match(f, /Milking/);
  assert.match(f, /Fodder budget|No silage recorded/);
  assert.deepEqual(errors, []); await p.context().close();
});

test("sheep: Mobs → Feeding sets a mob's feed; the mob's page shows it", async () => {
  const { p, lid, errors } = await farm("sheep", seedSheep);
  await H.go(p, `/l/${lid}/feeding`); assert.match(await text(p), /What each mob eats/);
  await p.locator("[data-mobfeed]").first().click(); await H.settle(p, 500); await p.locator("[data-feed]").click(); await setFeed(p, 60, null);
  await H.go(p, `/l/${lid}/feeding`);
  assert.match(await text(p), /60 kg meal a day/);
  await p.locator("[data-mobfeed]").first().click(); await H.settle(p, 500); await p.getByText("Open the mob").click(); await H.settle(p, 500); assert.match(await text(p), /Fed 60 kg meal a day/);
  assert.deepEqual(errors, []); await p.context().close();
});

test("pigs: Batches shows feed money for the owner, no errors", async () => {
  const { p, lid, errors } = await farm("pigs", seedPigs);
  await H.go(p, `/l/${lid}/batches`); const t = await text(p);
  assert.match(t, /Feed so far/); assert.doesNotMatch(t, /a kg gained/, "one fact a row"); await p.locator(".pg-batch-row").last().click(); await H.settle(p, 500); assert.match(await text(p), /Feed money so far/);
  assert.deepEqual(errors, []); await p.context().close();
});
