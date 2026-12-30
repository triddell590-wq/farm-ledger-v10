import { test } from "node:test";
import assert from "node:assert/strict";
import * as B from "../../app/js/sectors/beef/model/booking.js";
import { indexHerd } from "../../app/js/sectors/beef/model/animals.js";
import { beefSettings } from "../../app/js/sectors/beef/model/rules.js";
const T = "2026-12-30";
const A = (id, x = {}) => ({ id, tag: `UK 9 012345 01${id} ${x.k ?? 3}`, breed: "LIMX", colour: "Red", sex: "Steer", dob: "2024-12-06", status: "onFarm", onDate: "2025-01-10", bvd: { status: "BVDN" }, ...x });
const snap = (animals, more = {}, settings = {}) => { const data = { animals, medicines: [], calvings: [], services: [], scans: [], heats: [], weights: [], sales: [], movements: [], loads: [], groups: [], pds: [], deaths: [], weighings: [], tbTests: [], heats: [], ...more }; const s = beefSettings({ settings: {} }, settings); return { lid: "l", today: T, data, s, meta: { settings, keeper: {} }, ix: indexHerd(data), contacts: [] }; };
const load = (ids, x = {}) => ({ id: "L", status: "booked", ids, date: "2027-01-02", factory: {}, by: "haulier", ...x });
const keys = (s, l) => B.checkLoad(s, l).map((x) => `${x.level}:${x.key}`);

test("MC2 line: DAERA's codes, 14 characters, and what's missing", () => {
  const l = B.mc2Line(A("11")); assert.deepEqual([l.id, l.breed, l.colour, l.sex, l.dob], ["UK901234501113", "LIM", "R", "M", "2024-12-06"]); assert.deepEqual(l.gaps, []);
  assert.deepEqual(B.mc2Line({ id: "x", tag: "0111" }).gaps, ["full tag number", "colour", "breed", "sex", "date of birth"]);
  assert.match(B.mc2Line(A("11", { k: 4 })).gaps[0], /last digit/);
});
test("a clean animal has nothing against it; withdrawal is judged on the day it goes", () => {
  const m = { id: "m", animalIds: ["11"], animalTags: ["UK 9 012345 0111 3"], date: "2026-12-20", productName: "Draxxin", withdrawalMeatDays: 22, withdrawalEndDateMeat: "2027-01-11" };
  assert.deepEqual(keys(snap([A("11")]), load(["11"])), []);
  const s = snap([A("11")], { medicines: [m] }); assert.deepEqual(keys(s, load(["11"])), ["stop:wd"]); assert.deepEqual(keys(s, load(["11"], { date: "2027-01-20" })), []);
  assert.deepEqual(B.recentMedicines(s, load(["11"])).map((x) => [x.name, x.days]), [["Draxxin", 22]]); assert.equal(B.recentMedicines(s, load(["11"], { date: "2027-02-20" })).length, 0);
});
test("restrictions: own TB status, BVD, restricted herd, suspicion, just calved", () => {
  assert.deepEqual(keys(snap([A("11", { tb: { status: "IR" } })]), load(["11"])), ["late:tb"]);
  assert.deepEqual(keys(snap([A("11", { bvd: { status: "BVDP" } })]), load(["11"])), ["late:bvd"]);
  assert.deepEqual(keys(snap([A("11", { bvd: null })]), load(["11"])), ["due:bvdnone"]);
  assert.ok(keys(snap([A("11")], {}, { tbStatus: "restricted" }), load(["11"])).includes("due:herd"));
  assert.ok(keys(snap([A("11")], {}, { suspicion: { what: "Bluetongue", date: T } }), load(["11"])).includes("stop:suspicion"));
  assert.ok(keys(snap([A("11", { sex: "Cow" })], { calvings: [{ id: "c", damId: "11", date: "2026-12-29", calves: [] }] }), load(["11"])).includes("stop:calved"));
});
test("food chain: all four right is Part I, anything else Part II, unanswered isn't done", () => {
  const ok = { observed: true, sick: false, restricted: false, samples: false };
  assert.equal(B.fciPart(ok), 1); for (const x of [{ observed: false }, { sick: true }, { restricted: true }, { samples: true }]) assert.equal(B.fciPart({ ...ok, ...x }), 2);
  assert.equal(B.fciDone({ fci: ok }), true); assert.equal(B.fciDone({ fci: { ...ok, sick: null } }), false); assert.equal(B.fciDone({}), false);
});
test("nine cattle take two forms; a load whose sale was deleted is open again; postcode half", () => {
  const nine = Array.from({ length: 9 }, (_, i) => A(String(11 + i))); const s = snap(nine); assert.deepEqual(B.forms(load(nine.map((a) => a.id)), s).map((x) => x.length), [8, 1]);
  assert.equal((B.mc2Pages(s, load(nine.map((a) => a.id))).match(/class="dbk tall mc2"/g) || []).length, 2);
  const g = load(["11"], { status: "gone", saleId: "s1" }); assert.equal(B.openLoads({ loads: [g], sales: [{ id: "s1" }] }).length, 0); assert.equal(B.openLoads({ loads: [g], sales: [] }).length, 1);
  assert.equal(B.postHalf("Granville, BT70 1NJ"), "BT70"); assert.ok(B.PLANTS.every((p) => B.postHalf(p.address) && p.tel));
});
