// The medicine store's rules: withdrawal read the same whichever ledger saved it, clean numbers, dose text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeStores, storeFor, cleanMedicine, doseRateText, labelOf } from "../../app/js/services/med-store.js";
import { expiryState } from "../../app/js/screens/medicine-store.js";
const both = { id: "1", name: "Ivomec", unit: "ml", batch: "B1", animals: { cattle: { rateAmount: 1, rateKg: 50, wdMeat: 66 }, sheep: { rateAmount: 1, rateKg: 25, wdMeat: 42 } } };
test("one medicine, each ledger its own animal's dose and withdrawal; an animal it isn't set up for gets none", () => {
  const see = (type) => storeFor(mergeStores([both]), type)[0];
  for (const t of ["beef", "dairy"]) assert.deepEqual([see(t).rateKg, see(t).wdMeat, see(t).batch], [50, 66, "B1"]);
  assert.deepEqual([see("sheep").rateKg, see("sheep").wdMeat, see("sheep").batch, see("sheep").notSet], [25, 42, "B1", false]);
  for (const t of ["pigs", "layers", "broilers"]) assert.deepEqual([see(t).rateKg, see(t).wdMeat, see(t).wdMeatDays, see(t).notSet], [null, null, null, true]);
});
test("medicines saved before: counted for the only animal they can be, otherwise never guessed", () => {
  const kindsOf = (p, kinds) => mergeStores([{ id: "1", name: "X", ...p }], [], kinds)[0].animals;
  assert.deepEqual(kindsOf({ wdMilkHours: 84, wdMeatDays: 7 }, ["cattle", "sheep"]), { cattle: { wdMilkHours: 84, wdMeat: 7 } });
  assert.deepEqual(kindsOf({ wdMeat: "14" }, ["sheep"]), { sheep: { wdMeat: 14 } }); assert.deepEqual(kindsOf({ wdMeat: 14 }, ["cattle", "sheep"]), {});
  assert.deepEqual(mergeStores([], [{ id: "2", name: "Y", wdMeatDays: 0, wdMilk: 4 }])[0].animals, { cattle: { wdMeat: 0, wdMilkHours: 96 } }); // a Beef or Dairy list
});
test("the same medicine in the farm store and a cattle ledger is one, with both animals' figures", () => {
  const [m, ...rest] = mergeStores([{ id: "f", name: "Ivomec", animals: { sheep: { wdMeat: 42 } } }], [{ id: "l", name: " ivomec ", wdMeat: 66 }]);
  assert.equal(rest.length, 0); assert.equal(m.id, "f"); assert.deepEqual(m.animals, { sheep: { wdMeat: 42 }, cattle: { wdMeat: 66 } });
});
test("what the form saves: numbers, blanks left out, nothing made up", () => {
  assert.deepEqual(cleanMedicine({ name: " Ivomec ", batch: " B1 ", expiry: "" }), { name: "Ivomec", unit: "ml", batch: "B1", expiry: "" });
  assert.deepEqual(labelOf({ rateAmount: "2,5", rateKg: "50", dosePerHead: "", wdMeat: "0" }), { rateAmount: 2.5, rateKg: 50, wdMeat: 0 });
  assert.equal(doseRateText({ rateAmount: 1, rateKg: 50 }, "ml"), "1 ml per 50 kg"); assert.equal(doseRateText({ dosePerHead: 2 }, "dose"), "2 dose each"); assert.equal(doseRateText({}), "");
});
test("expiry: out of date the day after, soon within 30 days; a typed month isn't guessed at", () => {
  const at = (expiry) => expiryState({ expiry }, "2026-12-25");
  assert.equal(at("2026-12-24"), "late"); assert.equal(at("2026-12-25"), "soon"); assert.equal(at("2027-01-24"), "soon"); assert.equal(at("2027-01-25"), "ok"); assert.equal(at("06/2027"), "ok"); assert.equal(at(""), "ok");
});
