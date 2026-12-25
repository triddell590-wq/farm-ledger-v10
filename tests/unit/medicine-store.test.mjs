// The medicine store's rules: withdrawal read the same whichever ledger saved it, clean numbers, dose text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeStores, cleanMedicine, doseRateText, meatDays, milkHours } from "../../app/js/services/med-store.js";
import { expiryState } from "../../app/js/screens/medicine-store.js";
test("a Dairy product's meat withdrawal is seen by every ledger; nil stays nil and unknown stays unknown", () => {
  const [a, b, c] = mergeStores([{ id: "1", name: "Metacam", wdMeatDays: 15 }, { id: "2", name: "Orbeseal", wdMeatDays: 0 }], [{ id: "3", name: "Mystery" }]);
  assert.equal(a.wdMeat, 15); assert.equal(b.wdMeat, 0); assert.equal(c.wdMeat, undefined); assert.equal(meatDays(c), null); assert.equal(meatDays(b), 0);
  assert.equal(milkHours({ wdMilk: 4 }), 96); assert.equal(milkHours({ wdMilkHours: 84 }), 84); assert.equal(milkHours({ wdMilk: "" }), null);
});
test("what the form saves: numbers, both withdrawal fields, nothing made up", () => {
  const v = cleanMedicine({ name: " Ivomec ", unit: "ml", rateAmount: "1", rateKg: "50", dosePerHead: "", wdMeat: "66", wdMilkHours: "84", batch: " B1 ", expiry: "" });
  assert.deepEqual(v, { name: "Ivomec", unit: "ml", rateAmount: 1, rateKg: 50, dosePerHead: null, wdMeat: 66, wdMeatDays: 66, wdMilkHours: 84, wdMilk: 4, batch: "B1", expiry: "" });
  assert.equal(cleanMedicine({ name: "X", rateAmount: "2,5" }).rateAmount, 2.5); assert.equal(cleanMedicine({ name: "X", wdMeat: "" }).wdMeat, null);
  assert.equal(doseRateText(v), "1 ml per 50 kg"); assert.equal(doseRateText({ dosePerHead: 2, unit: "dose" }), "2 dose each"); assert.equal(doseRateText({}), "");
});
test("expiry: out of date the day after, soon within 30 days; a typed month isn't guessed at", () => {
  const at = (expiry) => expiryState({ expiry }, "2026-12-25");
  assert.equal(at("2026-12-24"), "late"); assert.equal(at("2026-12-25"), "soon"); assert.equal(at("2027-01-24"), "soon"); assert.equal(at("2027-01-25"), "ok"); assert.equal(at("06/2027"), "ok"); assert.equal(at(""), "ok");
});
