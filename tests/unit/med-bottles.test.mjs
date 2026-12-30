// Every bottle is its own entry (Tom, 30 Dec): a second Pen & Strep must never hide or replace the first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeStores, storeFor, bottleLabel, bottleGaps, sameBottle } from "../../app/js/services/med-store.js";
const A = { id: "a", name: "Pen & Strep", batch: "PS1", expiry: "2027-03-01", source: "Bannside Vets", animals: { cattle: { wdMeat: 28, rateAmount: 1, rateKg: 25 } } };
const B = { id: "b", name: "Pen & Strep", batch: "PS2", expiry: "2027-09-01", source: "Bannside Vets" };
test("two bottles of the same medicine both stay, each with its own batch and expiry", () => {
  const m = mergeStores([A, B], [], ["cattle"]);
  assert.deepEqual(m.map((p) => [p.id, p.batch, p.expiry]), [["a", "PS1", "2027-03-01"], ["b", "PS2", "2027-09-01"]]);
  assert.deepEqual(m[1].animals, A.animals, "the second bottle uses the same label's dose and withdrawal");
  assert.equal(mergeStores([], [{ ledger: { id: "l", name: "Beef", type: "beef" }, products: [A, B, { ...A, id: "c" }] }]).length, 3, "even an identical bottle, in a ledger's own list");
});
test("a ledger's copy of the farm's bottle is one; a different batch is another bottle", () => {
  assert.deepEqual(mergeStores([A], [{ ...A, id: "x" }, { ...B, id: "y" }, { id: "z", name: "pen & strep" }]).map((p) => p.id), ["a", "y"]);
});
test("a finished bottle isn't offered when treating, but its record stays", () => {
  const list = mergeStores([{ ...A, finishedOn: "2026-12-01" }, B]);
  assert.equal(list.length, 2); assert.deepEqual(storeFor(list, "beef").map((p) => p.id), ["b"]); assert.equal(storeFor(list, "beef")[0].wdMeat, 28);
});
test("which bottle: batch and expiry are said only when there's a choice", () => {
  const l = storeFor(mergeStores([A, B, { id: "c", name: "Ivomec", batch: "I1" }]), "beef");
  assert.equal(bottleLabel(l[0], l, "2026-12-30"), "Pen & Strep · batch PS1 · exp 03/2027"); assert.equal(bottleLabel(l[2], l, "2026-12-30"), "Ivomec");
  assert.match(bottleLabel(l[0], l, "2027-04-01"), /OUT OF DATE/);
});
test("what DAERA still needs for a bottle", () => {
  assert.deepEqual(bottleGaps(A), ["date bought", "quantity bought"]);
  assert.deepEqual(bottleGaps({ ...A, boughtOn: "2026-12-30", quantity: "100 ml" }), []);
  assert.ok(sameBottle(A, { name: "pen & strep", batch: "ps1" }) && !sameBottle(A, B));
});
