// The NIFAIS "Herd Animal Details" list: cell text -> checked rows. Made-up tags only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readDate, readTag, readRow, checkList, joinPages, toAnimal, compareAnimal, headOf, parseListText } from "../../app/js/sectors/beef/model/herd-list.js";
import { tagCheckDigit } from "../../app/js/sectors/beef/model/tags.js";

const T = (lead, herd, a) => `${lead} ${herd} ${a} ${tagCheckDigit(herd, a)}`;
const TAG = T("XI 0", "934567", "0227"), DAM = T("UK 9", "934567", "0159");
const cell = (o = {}) => ({ tag: TAG, colour: "R", breed: "LIM", sex: "M", dob: "04/07/2025", age: "17", inDate: "14/09/2026", dam: DAM, sire: "N/A", status: "M , , , ,FQ,BVDN", progeny: "", fqas: "Y", residencies: "2", ...o });

test("dates are day first and must be real days", () => {
  assert.equal(readDate("04/07/2025"), "2025-07-04"); assert.equal(readDate("31/02/2025"), ""); assert.equal(readDate("Y"), "");
});
test("a tag counts as read only when its letters, figure and check digit all agree", () => {
  assert.deepEqual([readTag(TAG).ok, readTag(TAG).tag], [true, TAG]);
  assert.ok(readTag(TAG.replace("XI 0", "X10")).ok, "XI read as X1");
  assert.ok(!readTag(TAG.slice(0, -1) + ((+TAG.slice(-1) + 1) % 10)).ok, "wrong check digit");
  assert.ok(!readTag(TAG.replace("XI 0", "UK 0")).ok, "letters and figure disagree");
  assert.ok(!readTag(TAG.replace("XI 0 ", "")).ok, "no letters read");
  assert.ok(!readTag(`${TAG} ${DAM}`).ok, "two tags run together");
  assert.equal(readTag("UK 9 934567").part, "UK 9 934567"); assert.equal(readTag("934567").part, "", "never guesses UK or XI");
});
test("a clean row has every column and nothing to check", () => {
  const r = readRow(cell()); assert.deepEqual(r.check, []);
  assert.deepEqual([r.tag, r.colour, r.breed, r.sexCode, r.dob, r.age, r.inDate, r.damTag, r.sireText, r.status, r.bvd, r.fqas, r.residencies], [TAG, "R", "LIM", "M", "2025-07-04", 17, "2026-09-14", DAM, "", "M FQ BVDN", "BVDN", "Y", 2]);
});
test("whatever doesn't add up is flagged, not guessed", () => {
  const has = (o, k) => assert.ok(readRow(cell(o)).check.includes(k), `${k} ${JSON.stringify(o)}`);
  has({ status: "M FQP BVDN" }, "fqas"); has({ fqas: "60" }, "fqas"); has({ inDate: "01/01/2025" }, "inDate"); has({ residencies: "1" }, "residencies"); has({ residencies: "13" }, "residencies");
  has({ status: "M FQ BVDN M FQP BVDN" }, "status"); has({ breed: "QQ" }, "breed"); has({ colour: "" }, "colour"); has({ dam: "UK 9 934567" }, "damTag"); has({ sire: "372 21-59333" }, "sireText"); has({ doubt: ["colour"] }, "colour"); has({ sex: "F", age: "40", dob: "04/07/2023" }, "progeny");
  assert.equal(readRow(cell({ sire: "372 21- 59333- 10776" })).sireText, "372 21-59333-10776"); assert.deepEqual(readRow(cell({ status: "M FQP BVDN", fqas: "60" })).check, []);
});
test("the printed age backs up the birth date, however long ago it was printed", () => {
  const rows = checkList([readRow(cell()), readRow(cell({ age: "17" })), readRow(cell({ dob: "04/07/2024", age: "17" }))], "2027-02-01");
  assert.deepEqual(rows.map((r) => r.check.includes("dob")), [false, false, true]);
});
test("an animal split over two pages is joined only when both numbers prove", () => {
  const last = () => ({ ...readRow(cell({ tag: "XI 0 934567", dam: "UK 9 934567" })), cut: true }); const end = (t) => t.replace(/\D/g, "").slice(-5);
  const first = readRow(cell({ tag: T("UK 9", "945678", "0301") }));
  const [a] = joinPages([{ rows: [last()] }, { rows: [first], tail: { doubt: [], tag: end(TAG), dam: end(DAM) } }]); assert.deepEqual([a.tag, a.damTag, a.check], [TAG, DAM, []]);
  for (const tail of [{ doubt: [], tag: "02270", dam: end(DAM) }, { doubt: ["tag"], tag: end(TAG), dam: end(DAM) }, { doubt: [], tag: "0227", dam: end(DAM) }]) { const [b] = joinPages([{ rows: [last()] }, { rows: [first], tail }]); assert.ok(b.check.includes("tag"), JSON.stringify(tail)); }
  const line = joinPages([{ rows: [last()] }, { rows: [first], tail: { doubt: [], tag: `1${end(TAG)}`, dam: end(DAM) } }])[0]; assert.deepEqual([line.tag, line.check], [TAG, []], "the ruled line beside it read as a 1");
  for (const tag of [`2${end(TAG)}`, `1${end(TAG).slice(0, -1)}${(+end(TAG).slice(-1) + 1) % 10}`]) assert.ok(joinPages([{ rows: [last()] }, { rows: [first], tail: { doubt: [], tag, dam: end(DAM) } }])[0].check.includes("tag"), tag);
  assert.equal(joinPages([{ rows: [first] }, { rows: [first] }]).length, 1, "the same page twice");
});
test("to an animal: bought in or born here, moves, NIFAIS details", () => {
  const a = toAnimal(readRow(cell({ residencies: "3" })), "2026-12-24"); assert.deepEqual([a.sex, a.bornInHerd, a.onDate, a.prevMoves, a.bvd.status, a.nifais.fqas], ["Steer", false, "2026-09-14", 1, "BVDN", "Y"]);
  const h = toAnimal(readRow(cell({ sex: "F", inDate: "04/07/2025", residencies: "1", progeny: "29/04/2026" })), "2026-12-24"); assert.deepEqual([h.sex, h.bornInHerd, h.onDate, h.prevMoves, h.nifais.progeny], ["Cow", true, null, 0, "2026-04-29"]);
});
test("cattle already in the app: gaps are filled, nothing typed in is changed", () => {
  const n = toAnimal(readRow(cell()), "2026-12-24"); const { fill, differ } = compareAnimal({ tag: TAG, dob: "2025-07-05", breed: "Limousin", sex: "Steer" }, n);
  assert.deepEqual(differ, ["dob"]); assert.ok(!("dob" in fill)); assert.equal(fill.colour, "R"); assert.equal(fill.damTag, DAM);
});
test("the same list pasted as text", () => {
  const line = (t) => `${t}\tR\tLIM\tM\t04/07/2025\t17\t14/09/2026\t${DAM}\tN/A\tM , , ,VDF,FQ,BVDN\t\tY\t2`; const B = T("UK 9", "945678", "0301");
  const rows = parseListText(`Animal Number Colour\n${line(TAG)}\n${line(B)}`); assert.deepEqual(rows.map((r) => [r.tag, r.check.length]), [[TAG, 0], [B, 0]]); assert.equal(rows[0].damTag, DAM);
  assert.deepEqual(headOf("Herd Number : 934567\nAnimal Count: 55"), { count: 55, herdNo: "934567" }); assert.deepEqual(parseListText("nothing here"), []);
});
