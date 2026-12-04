// Small-flock laying hens (design 2026-12-03): hens alive, lay %, size band.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../app/js/core/dates.js";
import { liveFlocks, hensNow, layOn, layAvg, layTrend, sizeBand, BANDS } from "../../app/js/sectors/layers/model/hens.js";

const T = "2026-12-04"; const d = (n) => addDays(T, n);
const flock = { id: "f1", houseId: "h1", placedDate: d(-60), placed: 120, ageAtPlacement: 18 };
const mk = (days = [], flocks = [flock], extra = {}) => ({ today: T, data: { flocks, days, birdMoves: [] }, s: {}, ...extra });

test("hens now: placed less deaths", () => {
  const c = mk([{ flockId: "f1", date: d(-3), eggsTotal: 90, dead: 1 }, { flockId: "f1", date: d(-1), eggsTotal: 95, dead: 2, culled: 1 }]);
  assert.equal(hensNow(c), 116);
  assert.deepEqual(liveFlocks(c).map((f) => f.id), ["f1"]);
});

test("lay % is eggs ÷ hens alive at the start of that day", () => {
  const c = mk([{ flockId: "f1", date: d(-2), eggsTotal: 60, dead: 20 }, { flockId: "f1", date: d(-1), eggsTotal: 75, dead: 0 }]);
  assert.equal(layOn(c, flock, d(-2)), 50); // 60 ÷ 120
  assert.equal(layOn(c, flock, d(-1)), 75); // 75 ÷ 100
  assert.equal(layOn(c, flock, d(-5)), null, "no record that day");
});

test("no hens: lay % is null, never a division by zero", () => {
  const gone = { ...flock, id: "f2", placed: 10 };
  const c = mk([{ flockId: "f2", date: d(-2), eggsTotal: 0, dead: 10 }, { flockId: "f2", date: d(-1), eggsTotal: 0 }], [gone]);
  assert.equal(layOn(c, gone, d(-1)), null);
  assert.equal(hensNow(c), 0);
  const t = layTrend(c); assert.ok(t.now === null || Number.isFinite(t.now), "a finite % or none, never Infinity"); // the day 10 hens were there they laid 0: 0% is right
});

test("a flock with no hatch date or age still counts hens and lay", () => {
  const bare = { id: "f3", houseId: "h1", placedDate: d(-30), placed: 40 };
  const c = mk([{ flockId: "f3", date: d(-1), eggsTotal: 30 }], [bare]);
  assert.equal(hensNow(c), 40);
  assert.equal(layOn(c, bare, d(-1)), 75);
});

test("lay trend: this week against last week, in points", () => {
  const days = [];
  for (let i = 1; i <= 14; i++) days.push({ flockId: "f1", date: d(-i + 1), eggsTotal: i <= 7 ? 84 : 96 }); // 70% then 80%
  const t = layTrend(mk(days));
  assert.equal(Math.round(t.now), 70); assert.equal(Math.round(t.before), 80); assert.equal(Math.round(t.drop), 10);
  assert.equal(Math.round(layAvg(mk(days), flock, d(-6), T)), 70);
});

test("size band: the most hens in the last year, or set by hand", () => {
  assert.equal(sizeBand(mk()).key, "medium"); // 120
  assert.equal(sizeBand(mk([], [{ ...flock, placed: 30 }])).key, "small");
  const big = { ...flock, placedDate: d(-200), placed: 400 };
  const c = mk([{ flockId: "f1", date: d(-150), eggsTotal: 300, dead: 100 }], [big]);
  assert.equal(hensNow(c), 300);
  assert.deepEqual(sizeBand(c), { key: "large", most: 400, byHand: false });
  assert.deepEqual(sizeBand(mk(), "large"), { key: "large", most: 120, byHand: true });
  assert.equal(BANDS.small.max, 49); assert.equal(BANDS.medium.max, 349);
});
