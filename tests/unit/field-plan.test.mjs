import test from "node:test"; import assert from "node:assert/strict";
import { pIndexOf, soilState, needOf, manureHa, bagKgHa, extensive, pLimit, doneOn, planRow, hungriest, shopping, planWarnings, planGaps, stripPx, backFrom } from "../../app/js/services/field-plan.js";
import { P_LIMIT, P_LIMIT_LOW, P_LIMIT_CUT, MANURES, PH_TARGET } from "../../app/js/content/field-plan.js"; import { spreadOn } from "../../app/js/services/payment.js";
const HA = 0.404686; const near = (a, b, d = 0.05) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`);
const F = (o = {}) => ({ id: "a", name: "Far Hill", type: "Grazing", acreage: 10, soil: { date: "2025-11-20", p: "1", k: "1", ph: 5.6 }, ...o });
const npk = (product, bags) => { const [n, p, k] = product.split("-").map(Number); return { product, bags, n, p, k }; };
const ctx = { year: "2027", today: "2027-03-01" };

test("phosphorus index from the lab's figure: DAERA's bands", () => {
  assert.deepEqual([0, 9, 10, 15, 16, 20, 21, 25, 26, 45, 46, 90].map(pIndexOf), ["0", "0", "1", "1", "2-", "2-", "2+", "2+", "3", "3", "4", "4"]);
  assert.equal(pIndexOf(""), null); assert.equal(pIndexOf("x"), null);
});
test("a soil result counts for four years", () => {
  assert.equal(soilState(F(), "2029-11-20"), "ok"); assert.equal(soilState(F(), "2029-11-21"), "old"); assert.equal(soilState(F({ soil: null }), "2027-01-01"), "none"); assert.equal(soilState(F({ soil: { date: "2025-01-01" } }), "2027-01-01"), "none");
  assert.deepEqual([needOf(F(), "p"), needOf(F(), "ph"), needOf(F({ soil: { k: "3" } }), "k"), needOf(F({ soil: { k: "2-" } }), "k"), needOf(F({ soil: {} }), "ph")], ["low", "low", "plenty", "right", "none"]);
});
test("acres to hectares: 1,000 gallons an acre is 11 m³ a hectare, a bag an acre about 125 kg", () => {
  near(manureHa({ manure: "cattle", amount: 1000 }), 11.2, 0.1); near(manureHa({ manure: "cattleFym", amount: 10 }), 24.7, 0.1); near(bagKgHa([npk("25-5-5", 1)], "n"), 30.9, 0.1); near(bagKgHa([npk("25-5-5", 1)], "p"), 6.2, 0.1);
});
test("limits: both of DAERA's tables, cuts added up, and a well-fed cut on the higher one", () => {
  assert.equal(pLimit({ use: "graze" }, "1", false), 50); assert.equal(pLimit({ use: "graze" }, "1", true), 35); assert.equal(pLimit({ use: "graze" }, "2+", true), 0); assert.equal(pLimit({ use: "graze" }, "3", false), 0);
  assert.equal(pLimit({ use: "silage", cuts: 3 }, "2-", false), 95); assert.equal(pLimit({ use: "silage", cuts: 2 }, "1", true), 55); assert.equal(pLimit({ use: "silage", cuts: 1 }, "3", false), 20); assert.equal(pLimit({ use: "silage", cuts: 2 }, "3", false), 20);
  assert.equal(pLimit({ use: "silage", cuts: 2, ferts: [npk("27-0-0", 3)] }, "1", true), 95); assert.equal(pLimit({ use: "hay" }, "0", false), 80); assert.equal(pLimit({ use: "reseed" }, "4", false), 0); assert.equal(pLimit({ use: "graze" }, null, true), null);
});
test("extensive: under 60 from the bag over all the grass, or under 120 from manure", () => {
  const two = [F({ plan: { 2027: { use: "silage", ferts: [npk("27-0-0", 4)] } } }), F({ id: "b" })]; // 133 kg on half the farm = 67
  assert.equal(extensive(two, "2027").on, false); assert.equal(extensive([...two, F({ id: "c" })], "2027").on, true); assert.equal(extensive(two, "2027", 100).on, true); assert.equal(extensive(two, "2027", 150).on, false); assert.equal(extensive([], "2027").on, true);
});
test("one field: slurry counts first, then what room is left for the bag", () => {
  const plan = (p, soil) => planRow(F({ plan: { 2027: p }, ...(soil ? { soil } : {}) }), { ...ctx, low: false });
  let r = plan({ use: "graze", manure: "cattle", amount: 2500 }); near(r.fromManure, 16.8, 0.1); near(r.room, 33.2, 0.1); assert.equal(r.state, "ok");
  assert.equal(plan({ use: "graze", ferts: [npk("25-5-5", 2)] }).state, "ok"); assert.equal(plan({ use: "graze", ferts: [npk("10-26-26", 2)] }).state, "over");
  r = plan({ use: "graze", ferts: [npk("25-5-5", 1)] }, { date: "2020-01-01", p: "1" }); assert.equal(r.state, "soil");
  const rich = { date: "2025-11-20", p: "3" }; assert.equal(plan({ use: "graze", ferts: [npk("25-5-5", 1)] }, rich).state, "over"); assert.equal(plan({ use: "graze", ferts: [npk("27-0-0", 2)] }, rich).state, "ok");
  assert.equal(plan({ use: "graze", manure: "cattle", amount: 4000 }, rich).state, "ok", "slurry alone isn't held to the phosphate limit"); assert.equal(plan({ use: "graze", manure: "layer", amount: 2 }, rich).state, "over", "hen manure is"); assert.equal(plan({ use: "graze", manure: "layer", amount: 2 }, { k: "1" }).state, "soil");
  assert.equal(planRow(F(), ctx).state, "todo"); assert.equal(planRow(F({ type: "Tillage" }), ctx).state, "crop");
});
test("done against planned: shared by area, and only this year", () => {
  const a = F({ plan: { 2027: { use: "graze", manure: "cattle", amount: 2000 } } }), b = F({ id: "b", acreage: 30 }); const fields = [a, b]; const s = (o) => ({ id: "s", kind: "slurry", unit: "gal", date: "2027-02-20", fieldIds: ["a", "b"], ...o });
  near(doneOn(a, [s({ amount: 80000 })], fields, "2027").slurry, manureHa({ manure: "cattle", amount: 2000 })); near(doneOn(a, [s({ amount: 80000, date: "2026-02-20" })], fields, "2027").slurry, 0);
  const st = (sp) => planRow(a, { ...ctx, spreads: sp, fields }); assert.equal(st([s({ amount: 80000 })]).state, "ok"); assert.equal(st([s({ amount: 100000 })]).state, "changed"); assert.deepEqual(st([s({ kind: "fertiliser", unit: "bags", amount: 40, n: 27, p: 0 })]).ahead, ["fertiliser"]);
  near(doneOn(a, [s({ kind: "fertiliser", unit: "t", amount: 1, p: 10, fieldIds: ["a"] })], fields, "2027").p, 100 / (10 * HA), 0.1);
});
test("hungriest first, and what to buy", () => {
  const rows = [F({ id: "x", name: "X", soil: { p: "3", k: "0" } }), F({ id: "n", name: "N", soil: null }), F({ id: "t", name: "T", type: "Tillage", soil: { p: "0" } }), F({ id: "b", name: "B", soil: { p: "1", k: "2-" } }), F({ id: "a", name: "A", soil: { p: "1", k: "0" } })].map((f) => planRow(f, ctx));
  assert.deepEqual(hungriest(rows).map((r) => r.f.name), ["A", "B", "X", "N", "T"]);
  const p = (ferts, amount) => ({ 2027: { use: "graze", manure: "cattle", amount, ferts } });
  assert.deepEqual(shopping([F({ plan: p([npk("27-0-0", 2)], 1000) }), F({ id: "b", acreage: 5, plan: p([npk("27-0-0", 1)], 2000) })].map((f) => planRow(f, ctx))), [{ name: "Cattle slurry", unit: "gallons", amount: 20000 }, { name: "27-0-0", unit: "bags", amount: 25 }]);
});
test("writing down a spread: phosphate needs a soil result, a need and a plan", () => {
  const r = { kind: "fertiliser", product: "25-5-5", p: 5, n: 25, amount: 10, unit: "bags", date: "2027-04-01", fieldIds: ["a"] }; const w = (f, o) => planWarnings({ ...r, ...o }, { fields: [f], spreads: [], today: "2027-04-01", low: false }).map((x) => x.text).join();
  assert.match(w(F({ soil: null })), /only allowed with a soil result/); assert.match(w(F({ soil: { date: "2025-11-20", p: "4" } })), /doesn't need/); assert.match(w(F()), /no 2027 plan/);
  const ok = F({ plan: { 2027: { use: "graze", ferts: [npk("25-5-5", 1)] } } }); assert.equal(w(ok), ""); assert.match(w(ok, { amount: 15 }), /more than the plan/); assert.equal(w(F({ soil: null }), { p: 0 }), ""); assert.equal(w(F(), { kind: "spray" }), "");
});
test("gaps for standard 1, and strips drawn to scale", () => {
  const s = [{ kind: "fertiliser", unit: "bags", amount: 10, p: 5, date: "2027-03-01", fieldIds: ["a"] }];
  assert.equal(planGaps([F({ soil: null })], s, ctx).length, 1); assert.match(planGaps([F()], s, ctx)[0].text, /no plan/); assert.equal(planGaps([F({ plan: { 2027: { use: "graze" } } })], s, ctx).length, 0); assert.equal(planGaps([F({ soil: null })], [{ ...s[0], p: 0 }], ctx).length, 0);
  near(stripPx(10, 0, 17), 20 / (156543.03392 / 2 ** 17), 0.001);
});

test("the figures are the law's: Schedule 3 of S.R. 2019/81 as amended, typed out again from legislation.gov.uk", () => {
  assert.deepEqual(P_LIMIT, { reseed: [120, 80, 65, 50, 30, 0], graze: [80, 50, 35, 20, 0, 0], silage: [[100, 70, 55, 40, 20, 0], [25, 25, 25, 25, 0, 0], [15, 15, 15, 15, 0, 0], [10, 10, 10, 10, 0, 0]], hay: [80, 55, 43, 30, 0, 0] });
  assert.deepEqual(P_LIMIT_LOW, { reseed: [80, 65, 50, 30, 0, 0], graze: [50, 35, 20, 0, 0, 0], silage: [[70, 55, 40, 0, 0, 0]], hay: [55, 43, 30, 0, 0, 0] });
  assert.deepEqual([P_LIMIT_CUT.silage[0], P_LIMIT_CUT.hay], [[100, 70, 55, 40, 0, 0], [80, 55, 43, 30, 0, 0]]);
  const fed = [npk("27-0-0", 3)]; assert.equal(pLimit({ use: "silage", cuts: 1, ferts: fed }, "3", true), 0, "nothing at index 3 on an extensive farm"); assert.equal(pLimit({ use: "silage", cuts: 1, ferts: fed }, "3", false), 20);
  assert.deepEqual(Object.fromEntries(Object.entries(MANURES).filter(([k]) => k !== "freeRange").map(([k, m]) => [k, [m.n, ...m.p]])), { cattle: [2.6, 0.6, 1.2], pig: [3.6, 0.75, 1.5], cattleFym: [6, 1.9, 3.2], sheepFym: [7, 1.9, 3.2], broiler: [33, 9.6, 16], layer: [16, 7.8, 13] });
});
test("lime: CAFRE's targets, lower on peat", () => {
  assert.deepEqual(PH_TARGET, { mineral: 6.2, peat: 5.5 }); const n = (ph, peat) => needOf(F({ soil: { ph, peat } }), "ph"); assert.deepEqual([n(6.1), n(6.2), n(5.4, true), n(5.5, true), n(7.5)], ["low", "right", "low", "right", "right"]);
});
test("how far slurry stays back: the date, the slope and the kind of water", () => {
  const at = (kind, date, steep) => backFrom({ kind, steep }, spreadOn("slurry", date));
  assert.deepEqual([at("drain", "2027-04-01"), at("drain", "2027-02-10"), at("drain", "2027-04-01", true), at("lake", "2027-04-01"), at("lake", "2027-10-01"), at("lake", "2027-04-01", true), at("well", "2027-04-01"), at("supply", "2027-04-01"), at("sink", "2027-04-01")], [10, 15, 15, 20, 30, 30, 50, 250, 15]);
});
