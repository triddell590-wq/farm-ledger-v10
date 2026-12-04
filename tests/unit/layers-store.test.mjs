// Small-flock egg store, sales and what's owed (design 2026-12-03).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../app/js/core/dates.js";
import { storeOf } from "../../app/js/sectors/layers/model/store.js";
import { owing, priceFor, EGG_UNITS } from "../../app/js/sectors/layers/model/sales.js";

const T = "2026-12-04"; const d = (n) => addDays(T, n);
const mk = (days, sales, storeFrom = { date: d(-10), eggs: 24 }) => ({ today: T, s: { storeFrom }, data: { days, eggSales: sales } });

test("store: opening count plus eggs logged, less what's sold, oldest first", () => {
  const c = mk([{ flockId: "f", date: d(-2), eggsTotal: 100 }, { flockId: "f", date: d(-1), eggsTotal: 100, cracked: 5 }], [{ date: d(-1), eggs: 60 }, { date: T, eggs: 30 }]);
  const s = storeOf(c);
  assert.equal(s.eggs, 129); // 24 + 100 + 95 − 90
  assert.equal(s.dozens, 10.75);
  assert.equal(s.oldestLay, d(-2), "the opening 24 and 66 of day 1 went first");
  assert.equal(s.sellBy, addDays(d(-2), 21)); assert.equal(s.over, false); assert.equal(s.short, false);
});

test("store: eggs more than 21 days from lay are flagged", () => {
  const s = storeOf(mk([{ flockId: "f", date: d(-25), eggsTotal: 50 }], [], { date: d(-30), eggs: 0 }));
  assert.equal(s.oldestLay, d(-25)); assert.equal(s.over, true);
});

test("store: selling more than was logged shows 0, never a negative store", () => {
  const s = storeOf(mk([{ flockId: "f", date: d(-1), eggsTotal: 100 }], [{ date: T, eggs: 500 }], { date: d(-5), eggs: 0 }));
  assert.equal(s.eggs, 0); assert.equal(s.short, true); assert.equal(s.oldestLay, null);
});

test("store: days and sales before the store count don't count; eggs used at home do", () => {
  const s = storeOf(mk([{ flockId: "f", date: d(-20), eggsTotal: 999 }, { flockId: "f", date: d(-1), eggsTotal: 40, usedHome: 4 }], [{ date: d(-20), eggs: 999 }], { date: d(-5), eggs: 12 }));
  assert.equal(s.eggs, 48);
});

test("owing: unpaid egg sales only, by customer", () => {
  const fin = [{ source: "eggSale", kind: "revenue", amount: 28, paid: false, customerId: "cafe" }, { source: "eggSale", kind: "revenue", amount: 3, paid: false },
    { source: "eggSale", kind: "revenue", amount: 10, paid: true, customerId: "cafe" }, { source: "eggSale", kind: "revenue", amount: 5, paid: false, customerId: "cafe", deleted: true }, { kind: "revenue", amount: 99, paid: false }];
  const o = owing(fin);
  assert.equal(o.total, 31); assert.equal(o.byCustomer.get("cafe"), 28); assert.equal(o.byCustomer.get("none"), 3); assert.equal(o.entries.length, 2);
});

test("price: the customer's own price, else the usual price a dozen", () => {
  const p = { perDozen: 3, byCustomer: { cafe: 2.8 } };
  assert.equal(priceFor(p, "cafe"), 2.8); assert.equal(priceFor(p, "kelly"), 3); assert.equal(priceFor({}, "x"), null);
  assert.deepEqual(EGG_UNITS, { egg: 1, half: 6, dozen: 12, tray: 30 });
});
