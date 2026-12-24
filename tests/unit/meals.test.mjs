// Different meals at different prices for different groups (Tom, 24 Dec).
import test from "node:test";
import assert from "node:assert/strict";
import { mealBook, mealNamed, withMeal } from "../../app/js/sectors/beef/model/meals.js";
import { groupCosts, feedCheck } from "../../app/js/sectors/beef/model/feed-costs.js";
import { mealToday, feedEaten } from "../../app/js/sectors/beef/model/feed.js";
import { mealFedCost } from "../../app/js/sectors/beef/feed-cards.js";
import { moneyKeysIn } from "../../app/js/sectors/beef/model/prices.js";

const data = { animals: [{ id: "a", groupId: "w" }, { id: "b", groupId: "w" }, { id: "c", groupId: "f" }, { id: "d", groupId: "f" }] };
const wean = { id: "1", groupId: "w", name: "Weanlings", rations: [{ from: "2026-12-01", mealGroup: 10, mealId: "nut", mealName: "15% protein nut" }] };
const fin = { id: "2", groupId: "f", name: "Finishers", rations: [{ from: "2026-12-01", mealGroup: 20, mealId: "blend", mealName: "Beef meal blend" }] };
const list = [{ id: "nut", name: "15% protein nut", perTonne: 400 }, { id: "blend", name: "Beef meal blend", perTonne: 250 }];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);
const run = (feedGroups, meals, adjust = []) => groupCosts({ feedGroups, adjust, data, ix: { weights: new Map() }, today: "2026-12-10", meals, valuePerKgLive: 3, targetGain: () => 1 });

test("each group's cost, margin and month use its own meal's price", () => {
  const k = run([wean, fin], mealBook({ general: 300, list, feedGroups: [wean, fin] }));
  near(k.rows[0].headDay, 2); near(k.rows[1].headDay, 2.5); // 5 kg × £400/t, 10 kg × £250/t
  near(k.rows[0].cost, 40); near(k.rows[1].cost, 50); near(k.dayCost, 9); near(k.headDay, 2.25);
  near(k.rows[0].marginHeadDay, 1); near(k.rows[1].marginHeadDay, 0.5);
  assert.equal(k.rows[0].mealName, "15% protein nut"); assert.deepEqual(k.unpriced, []); near(mealFedCost(k), 90);
});
test("changing meal part way keeps the earlier days at the old meal's price; a day's change counts too", () => {
  const g = { ...wean, rations: [...wean.rations, { from: "2026-12-06", mealGroup: 10, mealId: "blend", mealName: "Beef meal blend" }] };
  const e = feedEaten([g], [{ groupId: "1", date: "2026-12-10", meal: 0 }], data, "2026-12-01", "2026-12-10", 0);
  assert.deepEqual(e.byMeal, { nut: 50, blend: 40 }); assert.equal(e.meal, 90);
  near(run([g], mealBook({ list, feedGroups: [g] })).rows[0].cost, 50 * 0.4 + 50 * 0.25);
});
test("a ration with no named meal still uses the one general price", () => {
  const old = { ...fin, rations: [{ from: "2026-12-01", mealGroup: 20 }] };
  near(run([old], mealBook({ general: 300, list })).rows[0].headDay, 3);
  assert.deepEqual(mealToday([old, wean], [], data, "2026-12-10").byMeal, { "": 20, nut: 10 });
});
test("a meal with no price is named, not costed as free or at another meal's price", () => {
  const book = mealBook({ general: 300, list: [list[0]], feedGroups: [wean, fin] }); const k = run([wean, fin], book);
  assert.deepEqual(k.unpriced, ["Beef meal blend"]); assert.equal(k.rows[1].headDay, null); assert.equal(k.rows[1].marginHeadDay, null);
  near(k.headDay, 2); assert.equal(mealFedCost(k), null);
  assert.equal(feedCheck([], { from: "2026-12-01", today: "2026-12-10", mealFedCost: mealFedCost(k) }).fed, null);
});
test("adding a meal: same name is the same meal; the id comes from the name", () => {
  const book = mealBook({ list });
  assert.equal(mealNamed(book, " beef  MEAL blend ").id, "blend"); assert.equal(mealNamed(book, "Calf nut 18%").id, "calf-nut-18");
  assert.equal(mealNamed(mealBook({ list: [{ id: "calf-nut", name: "Renamed" }] }), "Calf nut").id, "calf-nut-2");
  assert.equal(withMeal(book, { id: "x", name: "X", perTonne: 200 }).length, 3);
});
test("the price stays out of the ration, where workers could read it", () => {
  assert.deepEqual(moneyKeysIn(wean), []); assert.equal(moneyKeysIn({ mealPrices: list }).length, 3);
  const worker = mealBook({ feedGroups: [wean, fin] }); assert.equal(worker.meals.length, 2); assert.equal(worker.any, false); assert.equal(worker.nameOf("nut"), "15% protein nut");
});
