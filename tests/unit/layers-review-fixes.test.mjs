// Fixes from the final review of the small-flock laying hens ledger (2026-12-05).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../app/js/core/dates.js";
import { storeOf } from "../../app/js/sectors/layers/model/store.js";
import { layOn, layTrend, ageWeeks } from "../../app/js/sectors/layers/model/hens.js";
import { canSell } from "../../app/js/sectors/layers/model/sales.js";

const T = "2026-12-05"; const d = (n) => addDays(T, n);
const flock = { id: "f1", houseId: "h1", placedDate: d(-100), placed: 100, ageAtPlacement: 18 };

test("a new ledger's first day: eggs logged after the store count are in the store", () => {
  // the count was taken this morning with nothing in the store and nothing logged yet
  const c = { today: T, s: { storeFrom: { date: T, eggs: 0, dayEggs: 0, daySold: 0 } }, data: { days: [{ flockId: "f1", date: T, eggsTotal: 30 }], eggSales: [{ date: T, eggs: 12 }] } };
  const s = storeOf(c);
  assert.equal(s.eggs, 18); assert.equal(s.short, false);
});

test("a recount later in the day: eggs and sales logged before it aren't counted twice", () => {
  // 40 logged and 12 sold before the count (the count of 28 already reflects both); 10 more logged after
  const c = { today: T, s: { storeFrom: { date: T, eggs: 28, dayEggs: 40, daySold: 12 } }, data: { days: [{ flockId: "f1", date: T, eggsTotal: 50 }], eggSales: [{ date: T, eggs: 12 }, { date: T, eggs: 6 }] } };
  assert.equal(storeOf(c).eggs, 28 + 10 - 6);
});

test("a death logged before the eggs isn't a day of 0% laying", () => {
  const days = []; for (let i = 1; i <= 13; i++) days.push({ flockId: "f1", date: d(-i), eggsTotal: 90 });
  days.push({ flockId: "f1", date: T, eggsTotal: 0, dead: 1, partial: true });
  const c = { today: T, s: {}, data: { flocks: [flock], days, birdMoves: [] } };
  assert.equal(layOn(c, flock, T), null, "no eggs counted yet");
  const t = layTrend(c); assert.ok(t.drop == null || t.drop < 5, `no false lay-drop (drop ${t.drop})`);
});

test("age is unknown — not made up — when there's no hatch date or age at arrival", () => {
  assert.equal(ageWeeks({ placedDate: d(-70) }, T), null);
  assert.equal(ageWeeks({ placedDate: d(-70), ageAtPlacement: 18 }, T), 28);
  assert.equal(ageWeeks({ hatchDate: d(-140) }, T), 20);
});

test("only the owner and manager sell eggs (the accountant can't write the egg records)", () => {
  assert.deepEqual(["owner", "manager", "worker", "viewer", "accountant"].map(canSell), [true, true, false, false, false]);
});

test("honesty-box takings with no egg count don't push up the price a dozen", async () => {
  const { moneyFor } = await import("../../app/js/sectors/layers/model/money.js");
  const fin = [{ kind: "revenue", source: "eggSale", amount: 30, eggs: 120, date: T }, { kind: "revenue", source: "eggSale", amount: 20, eggs: 0, date: T }];
  const m = moneyFor({ today: T, s: {}, data: { finance: fin, days: [] } }, d(-7), T);
  assert.equal(m.pricePerDozen, 3); assert.equal(m.sold, 50, "the takings still count as money in");
});
