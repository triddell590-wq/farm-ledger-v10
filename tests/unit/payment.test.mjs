import test from "node:test"; import assert from "node:assert/strict";
import { conditionRows, spreadOn, spreadWarnings, npk, nitrogenYear, standardRows, nextDates, paymentAlerts, lineOn, haOf } from "../../app/js/services/payment.js";
import { encode, cuts } from "../../app/js/ui/pdf.js";

test("conditions: dates, done, and 15% from the next year", () => {
  const r = (today, saved, o) => conditionRows(saved, { today, ...o });
  assert.deepEqual(r("2027-01-01").map((c) => c.state), ["todo", "todo", "wait"]);
  assert.equal(r("2027-05-16")[0].state, "late"); assert.equal(r("2027-05-16")[0].lost, 10); assert.equal(r("2028-01-02")[0].lost, 15);
  assert.equal(r("2027-05-16", { soil: { reg: "2026-01-01", train: "2027-01-01" } })[0].state, "done");
  assert.ok(!r("2027-01-01", {}, { cattle: false }).some((c) => c.id === "genetics"));
});
test("closed periods: first and last day of each", () => {
  const open = (k, d) => spreadOn(k, d).open;
  assert.deepEqual(["2026-10-14", "2026-10-15", "2027-01-31", "2027-02-01"].map((d) => open("slurry", d)), [true, false, false, true]);
  assert.deepEqual(["2026-10-30", "2026-10-31", "2027-01-31", "2027-02-01"].map((d) => open("fym", d)), [true, false, false, true]);
  assert.deepEqual(["2026-09-14", "2026-09-15", "2027-01-31", "2027-02-01"].map((d) => open("fertiliser", d)), [true, false, false, true]);
  assert.equal(spreadOn("slurry", "2026-11-01").until, "2027-02-01"); assert.equal(spreadOn("slurry", "2027-01-05").until, "2027-02-01");
  assert.deepEqual([spreadOn("slurry", "2027-02-10").water, spreadOn("slurry", "2027-02-10").max, spreadOn("slurry", "2027-03-01").water, spreadOn("slurry", "2027-03-01").max], [15, 30, 10, 50]);
  assert.equal(spreadOn("slurry", "2027-10-01").tight, true);
  assert.equal(spreadOn("fym", "2027-02-10").max, 50, "the lower February rate is for slurry only"); assert.equal(spreadOn("fym", "2027-02-10").water, 15);
});
test("writing down a spread: too much, too soon, wrong time", () => {
  const fields = [{ id: "a", name: "Far Hill", acreage: 10 / 0.404686 }];
  const w = (r, spreads = []) => spreadWarnings({ kind: "slurry", unit: "m3", fieldIds: ["a"], date: "2027-04-01", ...r }, { fields, spreads }).map((x) => x.level);
  assert.deepEqual(w({ amount: 500 }), []); assert.deepEqual(w({ amount: 520 }), ["late"]); assert.deepEqual(w({ amount: 400, date: "2027-02-10" }), ["late"]);
  assert.deepEqual(w({ amount: 120000, unit: "gal" }), ["late"]); assert.deepEqual(w({ amount: 105000, unit: "gal" }), []);
  assert.deepEqual(w({ amount: 10 }, [{ id: "x", kind: "slurry", date: "2027-03-20", fieldIds: ["a"] }]), ["due"]);
  assert.deepEqual(w({ amount: 10 }, [{ id: "x", kind: "slurry", date: "2027-03-11", fieldIds: ["a"] }]), []);
  assert.deepEqual(w({ amount: 10, date: "2026-12-01" }), ["late"]);
});
test("fertiliser names", () => { assert.deepEqual(npk("27-0-0"), [27, 0, 0]); assert.deepEqual(npk("25.5.5 + S"), [25, 5, 5]); assert.deepEqual(npk("CAN 27%"), [27, 0, 0]); assert.equal(npk("Urea"), null); });
test("nitrogen: DAERA's lines, six count days, kg a hectare", () => {
  const cow = { id: "c", sex: "Female", dob: "2018-03-01" }; const calf = { id: "k", sex: "Male", dob: "2026-03-10" }; const sold = { id: "s", sex: "Male", dob: "2024-05-01", offDate: "2026-06-15" };
  assert.equal(lineOn(cow, "2026-02-01", "beef", "2021-04-01"), "sucklerCow"); assert.equal(lineOn(cow, "2026-02-01", "dairy", "2021-04-01"), "dairyCow");
  assert.equal(lineOn(calf, "2026-02-01", "beef"), null); assert.equal(lineOn(calf, "2026-04-01", "beef"), "calf"); assert.equal(lineOn(sold, "2026-06-01", "beef"), "over2"); assert.equal(lineOn(sold, "2026-04-01", "beef"), "oneTwo"); assert.equal(lineOn(sold, "2026-08-01", "beef"), null);
  const y = nitrogenYear({ year: 2026, today: "2027-01-01", ha: 1, herds: [{ type: "beef", animals: [cow, calf, sold], calvings: [{ damId: "c", date: "2021-04-01" }] }], flocks: [{ mobs: [{ id: "m", class: "ewes" }], at: () => new Map([["m", 10]]) }] });
  const kg = Object.fromEntries(y.lines.map((l) => [l.line, l.kg])); assert.equal(kg.sucklerCow, 52); assert.equal(kg.ewe, 90); assert.equal(y.days.length, 6);
  assert.equal(y.total, y.lines.reduce((t, l) => t + l.kg, 0)); assert.equal(y.level, y.total > 170 ? "late" : y.total > 153 ? "due" : "ok");
  assert.equal(nitrogenYear({ year: 2027, today: "2027-01-01", ha: 10 }).perHa, null); assert.ok(Math.abs(haOf(10) - 4.05) < 0.01);
});
test("standards: late legal jobs land in the right one, once; ticks last a year", () => {
  const i = (id, title, o = {}) => ({ id, key: id, title, legal: true, level: "late", kind: "legal", ...o });
  const rows = standardRows({ today: "2027-01-01", items: [i("1", "Register calf 0421 on NIFAIS"), i("2", "Herd has no BVD result"), i("3", "3 cattle under withdrawal", { kind: "withdrawal" }), i("4", "Something", { legal: false })], ticks: { "4.poach": "2026-06-01", "4.feeders": "2025-06-01" } });
  const by = Object.fromEntries(rows.map((r) => [r.id, r])); assert.equal(by[7].gaps, 1); assert.equal(by[5].gaps, 1); assert.equal(rows.reduce((t, r) => t + r.gaps, 0), 2);
  assert.deepEqual(by[4].own.map((o) => o.done), [true, false, false]); assert.equal(by[4].state, "due");
});
test("dates and Today notices", () => {
  assert.deepEqual(nextDates("2027-01-01", 3).map((d) => d.date), ["2027-01-15", "2027-01-31", "2027-02-01"]);
  const t = (today, saved) => paymentAlerts(saved, { today }).map((a) => a.key);
  assert.ok(t("2027-01-01").includes("pay:soil:150")); assert.ok(!t("2027-01-01", { conditions: { soil: { reg: "x", train: "x" } } }).some((k) => /soil/.test(k)));
  assert.ok(t("2027-05-10").includes("pay:apply:2027:7")); assert.ok(!t("2027-05-10", { applied: { 2027: "2027-05-01" } }).some((k) => /apply/.test(k)));
  assert.ok(paymentAlerts({}, { today: "2027-05-10" }).every((a) => !/£/.test(a.title + a.body)));
});
test("pdf: letters a PDF font knows, ticks kept, pages cut between rows", () => {
  assert.equal(encode("£5")[0].hex, "a335"); assert.equal(encode("✓").some((r) => r.ding), true);
  const rows = [0, 10, 20, 30].map((y) => ({ y, h: 10 })); const c = cuts(rows, 40, 25);
  assert.deepEqual(c.map((x) => [x.from, x.to]), [[0, 20], [20, 40]]);
});
