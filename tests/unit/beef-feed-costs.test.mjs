// Feed cost a head and margin over feed per group (Tom, 10 Nov); invoices against feed used.
import test from "node:test";
import assert from "node:assert/strict";
import { groupCosts, feedCheck, isFeedInvoice } from "../../app/js/sectors/beef/model/feed-costs.js";

const animals = [{ id: "a", groupId: "g" }, { id: "b", groupId: "g" }];
const ix = { weights: new Map([["a", [{ date: "2026-10-01", kg: 400 }, { date: "2026-10-31", kg: 430 }]], ["b", [{ date: "2026-10-01", kg: 410 }, { date: "2026-10-31", kg: 440 }]]]) };
const fg = { id: "f", groupId: "g", name: "Shed 2", rations: [{ from: "2026-11-01", mealGroup: 10, silageGroup: 50 }] };

test("cost a head a day, this month's cost, and margin over feed from weight gain", () => {
  const k = groupCosts({ feedGroups: [fg], adjust: [], data: { animals }, ix, today: "2026-11-10", mealPrice: 300, silagePrice: 40, valuePerKgLive: 3 });
  const r = k.rows[0];
  assert.equal(k.days, 10);
  assert.equal(r.dayCost, 10 / 1000 * 300 + 50 / 1000 * 40); // £3 meal + £2 silage
  assert.equal(r.headDay, 2.5);
  assert.equal(r.cost, 50); // 10 days × £5
  assert.equal(r.gain, 1); // 30 kg in 30 days
  assert.equal(r.marginHeadDay, 0.5); // 1 kg × £3 − £2.50
  assert.equal(k.marginDay, 1);
  assert.ok(k.priced);
});
test("no weighings or no price: no margin, and says so", () => {
  const k = groupCosts({ feedGroups: [fg], adjust: [], data: { animals }, ix: { weights: new Map() }, today: "2026-11-10", mealPrice: 300 });
  assert.equal(k.rows[0].marginHeadDay, null); assert.equal(k.marginDay, null);
  assert.equal(groupCosts({ feedGroups: [fg], adjust: [], data: { animals }, ix, today: "2026-11-10" }).priced, false);
});
test("feed invoices this month against meal fed; prices and sales aren't invoices", () => {
  const fin = [{ kind: "expense", category: "Feed", amount: 600, date: "2026-11-03" }, { kind: "expense", category: "Vet & medicine", amount: 90, date: "2026-11-04" },
    { kind: "prices", category: "Feed", amount: 0, date: "2026-11-01" }, { kind: "expense", category: "Feed", amount: 500, date: "2026-10-28" }];
  assert.equal(fin.filter(isFeedInvoice).length, 2);
  const c = feedCheck(fin, { from: "2026-11-01", today: "2026-11-10", mealFedKg: 1000, mealPrice: 300 });
  assert.deepEqual(c, { invoices: 1, bought: 600, fed: 300, diff: 300 });
  assert.equal(feedCheck(fin, { from: "2026-11-01", today: "2026-11-10", mealFedKg: 1000, mealPrice: 0 }).fed, null);
});

// Weighing is optional (Tom, 20 Nov): weights by eye, an expected gain, or the herd's target gain.
test("no scales: by-eye weights, then the expected gain, then the target gain — each labelled", () => {
  const base = { feedGroups: [fg], adjust: [], data: { animals }, today: "2026-11-10", mealPrice: 300, silagePrice: 40, valuePerKgLive: 3 };
  const eye = { weights: new Map([["a", [{ date: "2026-10-01", kg: 400, est: true }, { date: "2026-10-31", kg: 430, est: true }]]]) };
  assert.equal(groupCosts({ ...base, ix: eye }).rows[0].gainSource, "eye");
  const none = { weights: new Map() };
  const exp = groupCosts({ ...base, ix: none, feedGroups: [{ ...fg, expectedGain: 1.2 }], targetGain: () => 0.9 }).rows[0];
  assert.equal(exp.gainSource, "expected"); assert.equal(exp.gain, 1.2);
  const tgt = groupCosts({ ...base, ix: none, targetGain: () => 0.9 });
  assert.equal(tgt.rows[0].gainSource, "target"); assert.equal(tgt.rows[0].gain, 0.9); assert.equal(tgt.estimated, true);
  assert.ok(Math.abs(tgt.rows[0].marginHeadDay - (0.9 * 3 - 2.5)) < 1e-9);
  const cows = groupCosts({ ...base, ix: none, targetGain: () => null });
  assert.equal(cows.rows[0].marginHeadDay, null, "no gain for cows — no margin, not a made-up one");
});

// Groups that aren't lists of animals (sheep mobs, dairy groups) and margins from milk (Tom, 2 Dec).
test("a group's heads from its own count; a milking group's margin from milk, not gain", () => {
  const g = { id: "f", groupId: "dairy:milking", rations: [{ from: "2026-11-01", mealGroup: 70, silageGroup: 350 }] };
  const k = groupCosts({ feedGroups: [g], adjust: [], data: { animals: [] }, ix: null, today: "2026-11-10", mealPrice: 300, silagePrice: 40,
    headsOf: () => 7, membersOf: () => [], outputOf: () => ({ value: 12, note: "milk" }) });
  const r = k.rows[0];
  assert.equal(r.heads, 7); assert.equal(r.dayCost, 70 / 1000 * 300 + 350 / 1000 * 40); assert.equal(r.headDay, 5);
  assert.equal(r.marginHeadDay, 7); assert.equal(r.gainSource, "other"); assert.equal(r.valueNote, "milk"); assert.equal(k.estimated, false);
  const dry = groupCosts({ feedGroups: [g], adjust: [], data: { animals: [] }, ix: null, today: "2026-11-10", mealPrice: 300, headsOf: () => 7, membersOf: () => [], outputOf: () => ({ value: null }) });
  assert.equal(dry.rows[0].marginHeadDay, null, "dry cows: cost only");
});
