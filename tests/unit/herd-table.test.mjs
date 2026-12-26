// Finding the rows of a NIFAIS list from the first quick read of a page. The words are what the reader
// really made of photos of the made-up herd in tests/e2e/herd-list-pages.mjs: [text, x, y, width, height].
import { test } from "node:test";
import assert from "node:assert/strict";
import { findRows } from "../../app/js/sectors/beef/model/herd-table.js";

const W = 2250; const words = (list) => list.map(([text, x, y, w, h]) => ({ text, x, y, w, h, conf: 80 }));
// 7 cattle: every birth date is there, but only two In Dates kept their slashes (26 December 2026)
const SEVEN = [
  ["912345",215,276,92,23],
  ["|03/022026",615,269,140,24],
  ["03/02/2026{912345",960,260,245,27],
  ["945678",221,392,92,23],
  ["17/102025|",624,383,134,24],
  ["02/09/2026",963,375,138,26],
  ["{945678",1119,374,89,24],
  ["956789",225,506,93,24],
  ["06/10/2025",618,474,144,60],
  ["14122026",971,489,134,24],
  ["|956789",1122,486,89,24],
  ["956789",231,617,92,26],
  ["14/03/2025",632,608,135,24],
  ["2512026956789",971,597,243,27],
  ["012345",237,731,90,24],
  ["14/02/2024",636,719,135,26],
  ["141022024",977,711,132,24],
  ["[912345",1127,708,89,24],
  ["15/06/2026",1607,695,131,26],
  ["912345",243,842,90,26],
  ["[22/012022|59",638,830,185,26],
  ["[28032026(Y",1605,803,170,26],
  ["05/01/2026",641,941,138,26],
  ["20102026|",980,932,135,26],
  ["967891",1133,929,86,54]
];
const SEVEN_MAY = [
  ["912345",215,276,92,23],
  ["|07/072026",615,269,140,24],
  ["0707202691235",960,260,245,27],
  ["945678",221,392,92,23],
  ["20/03/2026",621,383,138,24],
  ["03/02/2027|945678",963,374,245,27],
  ["956789",225,506,93,24],
  ["09/03/2026",618,474,146,60],
  ["17/052027|956789",971,486,240,27],
  ["956789",231,617,92,26],
  ["15/08/2025",632,608,135,24],
  ["281042027",971,599,135,26],
  ["956789",1125,597,89,24],
  ["012345",237,731,90,24],
  ["17/07/2024",636,719,135,26],
  ["171072024",977,711,132,24],
  ["[912345",1127,708,89,24],
  ["16/11/2026",1607,695,129,24],
  ["912345",243,842,90,26],
  ["|25/062022|59",638,830,185,26],
  ["2506202912345",977,818,242,29],
  ["[20/082026|Y",1605,803,170,26],
  ["[08/06/2026",641,941,138,26],
  ["23030207|",980,930,135,27],
  ["967891",1133,929,86,54]
];
const ONE = [
  ["|912345",222,284,101,32],
  ["[03/02/2026",629,276,138,24],
  ["03/02/2026|912345",971,269,242,26]
];

for (const [name, list] of [["26 December", SEVEN], ["29 May", SEVEN_MAY]]) test(`a short page whose In Dates lost their slashes is still found (${name})`, () => {
  const f = findRows(words(list), W); assert.ok(f, "the table is found"); assert.equal(f.rows.length, 7); assert.ok(!f.few);
  assert.ok(Math.abs(f.L1.a + f.L1.b * 600 - 632) < 15, "births"); assert.ok(Math.abs(f.L2.a + f.L2.b * 600 - 971) < 15, "In Dates");
});
test("two In Dates among seven births are enough to try, but only with the table's own lines to prove it", () => {
  const f = findRows(words(SEVEN).filter((w) => w.x < 940 || w.y < 400), W); assert.ok(f); assert.equal(f.few, true);
});
test("a last page with one animal on it is found, and marked as needing the same proof", () => {
  const f = findRows(words(ONE), W); assert.ok(f); assert.equal(f.few, true); assert.equal(f.rows.length, 1);
});
test("tags and stray figures are not dates, and a page with no pair of dates is not this table", () => {
  assert.equal(findRows(words([["912345", 200, 200, 90, 20], ["03/02/2026", 600, 300, 150, 20], ["945678", 200, 400, 90, 20]]), W), null);
  assert.equal(findRows(words(SEVEN).filter((w) => /^\D*\d{6}\D*$/.test(w.text)), W), null);
});
