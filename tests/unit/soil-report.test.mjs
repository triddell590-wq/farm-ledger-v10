// What the soil report reader makes of each box, and how it proves one page against the other. Made-up results.
import test from "node:test"; import assert from "node:assert/strict";
import { readFieldNo, says, readFieldBox, readHeader, disagree, joinReport, toSoil, matchField } from "../../app/js/services/soil-report.js";
import { needOf, limeNeeds, limeAcre, kgToUnits, hungriest, planWarnings } from "../../app/js/services/field-plan.js";
import { pagePhotos, isPdf } from "../../app/js/services/pdf-photos.js";

test("field numbers, with a slash missed or read as a 1", () => {
  for (const [t, w] of [["3/041/022/4", "3/041/022/4"], ["3/041/022/12/A MED", "3/041/022/12/A"], ["3/041/022127", "3/041/022/27"], ["3041/022/4", "3/041/022/4"], ["3/041/022/12/8B MED", "3/041/022/12/B"], ["Grazing", null], ["05655711", null], ["3/041", null]]) assert.equal(readFieldNo(t), w, t);
});
test("a box only says what its column can say", () => {
  assert.equal(says("ph", "56"), 5.6); assert.equal(says("ph", "5"), null); assert.equal(says("p", "15"), null); assert.equal(says("p", "11.5"), 11.5); assert.equal(says("k", "233"), 233);
  assert.equal(says("ip", "2"), null); assert.equal(says("ip", "2-"), "2-"); assert.equal(says("ik", "3"), "3"); assert.equal(says("is", "2+"), null);
  assert.equal(says("lime", "3.2 (1.3)"), 3.2); assert.equal(says("lime", "27 (11)"), 2.7); assert.equal(says("lime", "3.2 (1.8)"), null); assert.equal(says("p2o5", "50 (40)"), 50); assert.equal(says("p2o5", "50 (46)"), null); assert.equal(says("k2o", "0"), 0); assert.equal(says("k2o", "", false), ""); assert.equal(says("k2o", "", true), null); assert.equal(says("env", "F,G,H"), "F,G,H"); assert.equal(says("env", "", false), "");
});
test("the field box and the heading", () => {
  assert.deepEqual(readFieldBox("3/041/022/2 PEATY Silage 1st into Grazing See F,G Env notes"), { ground: "PEATY", crop: "Grazing", was: "Silage, 1 cut", env: "F,G" }); assert.equal(readFieldBox("3/041/022/2 MED Hay into Hay").env, "");
  assert.deepEqual(readHeader("Report number Project: 26-009999 R: 10001 Date Received 03-11-2026 Date Reported 27-11-2026"), { received: "2026-11-03", reported: "2026-11-27", no: "26-009999" });
});
const V = { lab: "700101", field: "3/041/022/1", p: 11.5, k: 174, s: 13.8, ph: 5.6, ip: "1", ik: "2-", is: "3", lime: 3.2, p2o5: 50, k2o: 0, so3: 0, ground: "MED", crop: "Grazing", env: "" }; const C = { ph: "low", ip: "low", ik: "right", is: "right" };
const det = (v = {}, doubt = [], colour = C) => ({ layout: "det", header: { received: "2026-11-03" }, rows: [{ v: { ...V, ...v }, doubt, colour }] }); const { lab, lime, p2o5, k2o, so3, ground, crop, ...S } = V; const sum = (v = {}, doubt = []) => ({ layout: "sum", rows: [{ v: { ...S, mg: 142, ca: 1791, som: 9.1, ...v }, doubt, colour: C }] });
test("the lab figure, the index and the colour have to agree", () => {
  assert.equal(disagree({ v: V, colour: C }).size, 0); assert.deepEqual([...disagree({ v: { ...V, p: 17 }, colour: C })], ["p", "ip"]); assert.deepEqual([...disagree({ v: V, colour: { ...C, ik: "high" } })], ["ik"]); assert.deepEqual([...disagree({ v: V, colour: { ...C, ph: "right" } })], ["ph", "lime"]); assert.deepEqual([...disagree({ v: V, colour: { ph: "", ip: "", ik: "", is: "" } })], []);
});
test("two pages: one line, and anything that differs is looked at", () => {
  const a = joinReport([det(), sum()]); assert.equal(a.rows.length, 1); assert.deepEqual(a.rows[0].check, []); assert.equal(a.rows[0].v.mg, 142); assert.deepEqual(a.missing, { det: 0, sum: 0 });
  assert.deepEqual(joinReport([det({ s: 1.5 }), sum({ s: 11.5 }, ["s"])]).rows[0].check, ["s"]); // even an unsure read is a reason to look
  const worn = joinReport([det(), sum({ field: null }, ["field"])]); assert.equal(worn.rows.length, 1); assert.deepEqual(worn.rows[0].check, []); assert.deepEqual(joinReport([det(), sum({ field: "3/041/022/7" })]).rows[0].check, ["field"]);
  assert.deepEqual(joinReport([det({ p: 115 })]).rows[0].v.p, 11.5); assert.equal(joinReport([det()]).missing.sum, 1);
  const two = joinReport([det(), { ...det({ p: 24.1, ip: "2+", k: 203, ik: "2+", ph: 6.4, lime: 0 }, [], { ph: "right", ip: "right", ik: "right", is: "right" }) }]); assert.equal(two.rows.length, 2); assert.ok(two.rows.every((r) => r.check.includes("field")), "one number on two lines");
  const b = (f) => joinReport(f.map((x, i) => det({ field: x, k: 174 - i, lab: String(700100 + i) }))).rows.map((r) => [r.v.field, r.check.includes("field")]); assert.deepEqual(b(["3/041/022/7/A", "3/041/022/7/8"]), [["3/041/022/7/A", false], ["3/041/022/7/B", false]]); assert.deepEqual(b(["3/041/022/7/8"]), [["3/041/022/7/B", true]]);
});
test("what a field keeps, and what the plan makes of it", () => {
  const s = toSoil(joinReport([det(), sum()]).rows[0], { received: "2026-11-03" }); assert.equal(s.date, "2026-11-03"); assert.equal(s.advice.lime, 3.2); assert.equal(s.peat, false); assert.equal(limeAcre(3.2), 1.3); assert.equal(kgToUnits(50), 40);
  const f = { id: "a", name: "One", acreage: 10, soil: s }, h = { id: "h", name: "Moss", acreage: 5, soil: { ...s, env: "F,G,H", p: "0", advice: {} } }; assert.equal(needOf(f, "ph"), "low"); assert.equal(needOf({ soil: { ...s, ph: 6.1, advice: { lime: 0 } } }, "ph"), "right"); assert.equal(needOf(h, "p"), "none");
  assert.equal(limeNeeds([f, h])[0].all, 13); assert.equal(limeNeeds([f, h]).length, 1); assert.equal(hungriest([{ f: h, grass: true, index: "0" }, { f, grass: true, index: "1" }])[0].f.id, "a");
  assert.match(planWarnings({ kind: "slurry", date: "2027-03-01", fieldIds: ["h"], amount: 1, unit: "gal" }, { fields: [f, h], today: "2027-03-01" })[0].text, /Moss as priority habitat/);
  assert.equal(matchField("3/041/022/1", [{ id: "x", fieldNo: "3/041/22/1" }])?.id, "x"); assert.equal(matchField("3/041/022/1", [{ id: "x", fieldNo: "3/041/022/11" }]), null);
});
test("the photos in a scanned PDF come out whole, logos left behind", () => {
  const pic = (w, b) => Buffer.concat([Buffer.from(`1 0 obj\n<< /Subtype /Image /Width ${w} /Height ${w} /Filter /DCTDecode >>\nstream\n`), Buffer.from(b), Buffer.from("\nendstream\nendobj\n")]); const b = new Uint8Array(Buffer.concat([Buffer.from("%PDF-1.4\n"), pic(1500, [255, 216, 1, 2, 3]), pic(90, [255, 216, 9]), pic(1600, [255, 216, 7])]));
  assert.ok(isPdf(b)); const out = pagePhotos(b); assert.equal(out.length, 2); assert.deepEqual([...out[0]].slice(0, 5), [255, 216, 1, 2, 3]); assert.deepEqual(pagePhotos(new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj\nstream\nBT (text) Tj\nendstream"))), []);
});
