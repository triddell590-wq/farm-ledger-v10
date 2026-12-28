// Total meal, silage and cost a group has had so far (Tom, 28 Dec).
import test from "node:test";
import assert from "node:assert/strict";
import { mealBook, logPrices, priceWas } from "../../app/js/sectors/beef/model/meals.js";
import { feedTotals, groupCosts } from "../../app/js/sectors/beef/model/feed-costs.js";
import { feedEaten, mealToday, rationOn, stopRations } from "../../app/js/sectors/beef/model/feed.js";
import { moneyKeysIn } from "../../app/js/sectors/beef/model/prices.js";
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);
const animals = [{ id: "a", groupId: "f" }, { id: "b", groupId: "f" }];
const fg = { id: "1", groupId: "f", name: "Finishers", rations: [{ from: "2026-11-21", mealGroup: 20, silageGroup: 100, mealId: "blend", mealName: "Blend" }] };
const list = [{ id: "blend", name: "Blend", perTonne: 300 }];
const tot = (o = {}) => feedTotals({ fg, adjust: [], data: { animals }, today: "2026-12-10", meals: mealBook({ list, feedGroups: [fg] }), silagePrice: 40, money: true, ...o });

test("since it was first fed, and this month: meal, silage and cost", () => {
  const t = tot(); assert.equal(t.since, "2026-11-21"); // 20 days in all, 10 in December
  assert.equal(t.all.meal, 400); assert.equal(t.all.silage, 2000); near(t.all.mealCost, 120); near(t.all.silageCost, 80); near(t.all.cost, 200);
  assert.equal(t.month.meal, 200); near(t.month.cost, 100);
});
test("a change of feed or a one-off day only counts from its own day", () => {
  const g = { ...fg, rations: [...fg.rations, { from: "2026-12-01", mealGroup: 30, silageGroup: 100, mealId: "blend" }] };
  assert.equal(tot({ fg: g, adjust: [{ groupId: "1", date: "2026-12-05", meal: 0 }] }).all.meal, 200 + 9 * 30);
});
test("a price change leaves the days already fed at the old price", () => {
  const log = logPrices([], { list, silage: 40 }, { list: [{ id: "blend", perTonne: 400 }], silage: 50 }, "2026-12-01");
  const t = tot({ meals: mealBook({ list: [{ ...list[0], perTonne: 400 }], feedGroups: [fg], log }), silagePrice: 50 });
  near(t.all.mealCost, 0.2 * 300 + 0.2 * 400); near(t.all.silageCost, 40 + 50); near(t.month.mealCost, 80);
  const k = groupCosts({ feedGroups: [fg], adjust: [], data: { animals }, today: "2026-12-10", from: "2026-11-21", meals: mealBook({ list: [{ ...list[0], perTonne: 400 }], feedGroups: [fg], log }), silagePrice: 50 });
  near(k.cost, t.all.cost); near(k.dayCost, 8 + 5); // the day's cost is at today's price
});
test("price history: first price isn't a change; a mistake put back is as if it never happened", () => {
  assert.deepEqual(logPrices([], { general: null }, { general: 300 }, "2026-12-10"), []);
  let log = logPrices([], { general: 300 }, { general: 3000 }, "2026-12-10"); assert.equal(priceWas(log, "meal:", "2026-12-09", 3000), 300);
  assert.equal(priceWas(log, "meal:", "2026-12-10", 3000), 3000);
  log = logPrices(log, { general: 3000 }, { general: 320 }, "2026-12-10"); assert.deepEqual(log, [{ key: "meal:", to: "2026-12-10", perTonne: 300 }]);
  assert.deepEqual(logPrices(log, { general: 320 }, { general: 300 }, "2026-12-10"), []);
  log = logPrices(log, { general: 320 }, { general: 350 }, "2026-12-20"); assert.equal(priceWas(log, "meal:", "2026-12-15", 350), 320); assert.equal(priceWas(log, "meal:", "2026-12-01", 350), 300);
  assert.ok(moneyKeysIn({ priceLog: log }).length, "history is money: finance only");
});
test("stopping the feed keeps what was fed, and counts nothing after", () => {
  const g = { ...fg, rations: stopRations(fg.rations, "2026-12-01") }; const t = tot({ fg: g });
  assert.equal(t.all.meal, 200); assert.equal(t.month.meal, 0); assert.equal(rationOn(g, "2026-12-10"), null);
  const d = mealToday([g], [{ groupId: "1", date: "2026-12-10", meal: 9 }], { animals }, "2026-12-10"); assert.equal(d.kg, 0); assert.equal(d.rows[0].ration, null);
});
test("a new batch counts from the day picked; nothing is lost by putting it back", () => {
  const t = tot({ fg: { ...fg, totalFrom: "2026-12-06" } }); assert.equal(t.all.meal, 100); assert.equal(t.month, null); assert.equal(t.first, "2026-11-21");
});
test("moving or selling every animal keeps the feed they had in the group", () => {
  const move = { kind: "internal", date: "2026-12-01", groupId: "x", animalIds: ["a", "b"], fromGroups: { a: "f", b: "f" } };
  const gone = { animals: animals.map((a) => ({ ...a, groupId: "x" })), movements: [move] };
  assert.equal(tot({ data: gone }).all.meal, 200);
  assert.equal(feedEaten([{ id: "2", groupId: "x", rations: [{ from: "2026-11-21", mealGroup: 10 }] }], [], gone, "2026-11-21", "2026-12-10", 0).meal, 100, "the new group is fed from the move");
  assert.equal(tot({ data: { animals: animals.map((a) => ({ ...a, offDate: "2026-12-01" })) } }).all.meal, 200);
  assert.equal(tot({ data: { animals: [] }, headsOf: () => 0 }).all.meal, 380, "a dairy group empty today was fed until yesterday");
});
test("no price is said, never costed as free; workers get the weights", () => {
  assert.deepEqual(tot({ meals: mealBook({ feedGroups: [fg] }) }).all.unpriced, ["Blend"]);
  const w = tot({ meals: mealBook({ feedGroups: [fg] }), silagePrice: 0, money: false }); assert.equal(w.money, false); assert.equal(w.all.meal, 400);
  assert.equal(tot({ fg: { ...fg, rations: [] } }), null);
});
