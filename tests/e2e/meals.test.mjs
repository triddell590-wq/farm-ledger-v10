// Different meals at different prices for different groups, on the screens (Tom, 24 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
import { seedDairy } from "./dairy-seed.mjs";
import { seedSheep } from "./sheep-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const text = async (p) => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
async function farm(type, seed) {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: `meals-${type}@x.test` }); await H.onboard(p, { types: [type] }); const lid = await seed(p); return { p, lid, errors };
}
const save = async (p) => { await p.locator(".sheet .sheet-foot .btn").click(); await H.settle(p, 700); };
async function feedNewMeal(p, name, price, kg) {
  await H.settle(p, 500); const s = p.locator(".sheet");
  assert.equal(await s.locator("input[name=mealName]").isVisible(), false);
  await s.locator("select[name=mealId]").selectOption("+new");
  await s.locator("input[name=mealGroup]").fill(String(kg));
  assert.match(await s.locator(".sheet-foot").textContent(), /Name the meal/);
  await s.locator("input[name=mealName]").fill(name); await s.locator("input[name=mealPrice]").fill(String(price));
  assert.match(await s.locator("[data-sum]").textContent(), /Meal cost for the group/);
  await save(p);
}

test("beef: two groups on two meals, each at its own price; rename and re-price", async () => {
  const { p, lid, errors } = await farm("beef", seedBeef);
  const gids = await p.evaluate(async (lid) => {
    const { listRecords, addRecord, updateRecord, softDelete } = await import("./js/services/records.js");
    for (const f of await listRecords(lid, "feedGroups")) await softDelete(lid, "feedGroups", f.id);
    const a = (await listRecords(lid, "animals")).filter((x) => !x.offDate).slice(0, 4);
    const w = await addRecord(lid, "groups", { name: "ZWeanlings" }), f = await addRecord(lid, "groups", { name: "ZFinishers" });
    const ids = (await listRecords(lid, "groups")); const wid = ids.find((g) => g.name === "ZWeanlings").id, fid = ids.find((g) => g.name === "ZFinishers").id;
    for (let i = 0; i < 4; i++) await updateRecord(lid, "animals", a[i], { groupId: i < 2 ? wid : fid });
    return [wid, fid];
  }, lid);
  const group = async (i) => { await H.go(p, `/l/${lid}/groups/${gids[i]}`); await H.settle(p, 500); return text(p); }; const feed = (i) => p.locator(`.screen:last-child [data-feed="${gids[i]}"]`).click();
  await group(0); await feed(0); await feedNewMeal(p, "16% weanling nut", 400, 10);
  await group(1); await feed(1); await feedNewMeal(p, "Finisher blend", 250, 20);
  let t = await group(0); assert.match(t, /16% weanling nut ?5 kg ?10 kg/); assert.match(t, /Feed cost ?£2\.00 ?£4\.00/); // each, then the group
  t = await group(1); assert.match(t, /Finisher blend ?10 kg ?20 kg/); assert.match(t, /Feed cost ?£2\.50 ?£5\.00/);
  await H.go(p, `/l/${lid}/groups`); await H.settle(p, 500); assert.match(await text(p), /Feed for all groups ?£9\.00 a day/);
  await H.go(p, `/l/${lid}/feed`); await H.settle(p, 500); t = await text(p);
  assert.match(t, /Each meal/); assert.match(t, /£400 a tonne/); assert.match(t, /£250 a tonne/);
  if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/meals-feed.png`, fullPage: true });
  await p.locator("[data-price]").click(); await H.settle(p, 400);
  if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/meals-prices.png` });
  await p.locator(".sheet input[name=mn1]").fill("Weanling nut"); await p.locator(".sheet input[name=mp1]").fill("500"); await save(p);
  const saved = await p.evaluate(async (lid) => { const { listRecords } = await import("./js/services/records.js");
    return { fg: (await listRecords(lid, "feedGroups")).filter((g) => !g.deleted).map((g) => g.rations[0]), fin: (await listRecords(lid, "finance")).find((e) => e.id === "beef-prices") }; }, lid);
  assert.ok(saved.fg.some((r) => r.mealName === "Weanling nut")); assert.doesNotMatch(JSON.stringify(saved.fg), /500|perTonne|[pP]rice/);
  assert.equal(saved.fin.mealPrices.find((m) => m.name === "Weanling nut").perTonne, 500);
  await H.go(p, `/l/${lid}/groups`); await H.settle(p, 500); assert.match(await text(p), /Feed for all groups ?£10\.00 a day/);
  t = await group(0); assert.match(t, /Weanling nut ?5 kg ?10 kg/); await feed(0); await H.settle(p, 500);
  assert.match(await p.locator(".sheet select[name=mealId] option:checked").textContent(), /Weanling nut/);
  assert.equal(await p.locator(".sheet input[name=mealPrice]").isVisible(), false, "it already has a price");
  if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/meals-ration.png` });
  assert.deepEqual(errors, []); await p.context().close();
});

for (const [type, seed, path, open] of [["dairy", seedDairy, "groups", '[data-group="milking"]'], ["sheep", seedSheep, "feeding", "[data-mobfeed]"]]) {
  test(`${type}: a group's own meal and price`, async () => {
    const { p, lid, errors } = await farm(type, seed);
    await H.go(p, `/l/${lid}/${path}`); await H.settle(p, 500);
    await p.locator(open).first().click(); await H.settle(p, 500); await p.locator("[data-feed]").click(); await feedNewMeal(p, "18% nut", 350, 100);
    assert.match(await text(p), /18% nut.*100 kg/); assert.match(await text(p), /Feed cost.*£35\.00/);
    await H.go(p, `/l/${lid}/${path}`); await H.settle(p, 500); const t = await text(p); assert.match(t, /100 kg meal \(18% nut\) a day/); assert.match(t, /£35\.00 a day/);
    await H.go(p, `/l/${lid}/${type === "sheep" ? "feeding" : "feed"}`); await H.settle(p, 500);
    await p.locator("[data-prices]").click(); await H.settle(p, 400);
    await p.locator(".sheet [data-addmeal]").click(); await p.locator(".sheet input[name=mn1]").fill("Rolled barley"); await p.locator(".sheet input[name=mp1]").fill("210"); await save(p);
    assert.match(await text(p), /Rolled barley ?£210 a tonne/); assert.match(await text(p), /18% nut ?£350 a tonne/);
    assert.deepEqual(errors, []); await p.context().close();
  });
}
