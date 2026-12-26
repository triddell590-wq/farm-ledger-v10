// A short last page of the NIFAIS list. The dates here are fixed on purpose: the made-up herd is built
// from the date, and on 26 December 2026 the quick first read lost the slashes from most of the In Dates
// on page 2, so the whole page came back as "No cattle found".
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { fakeHerd, photographHerd } from "./herd-list-pages.mjs";

let env, p; const iso = (d) => d.split("/").reverse().join("-");
before(async () => { env = await H.setup(); p = await H.phone(env); });
after(async () => { await env.close(); });
const read = async (herd, day) => {
  const shots = await photographHerd(env.browser, herd); assert.equal(shots.length, 2);
  return p.evaluate(async ([shots, day]) => {
    const { readHerdPage } = await import("./js/sectors/beef/herd-photo.js"), { joinPages, checkList } = await import("./js/sectors/beef/model/herd-list.js"); const pages = [];
    for (const s of shots) pages.push(await readHerdPage(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/jpeg" })));
    return { per: pages.map((x) => x.rows?.length || 0), rows: checkList(joinPages(pages.filter((x) => x.rows)), day) };
  }, [shots.map((s) => s.toString("base64")), day]);
};
const SPLIT = 18; // this animal runs over the page break, which cuts through the letters of its status code
for (const [n, day, last] of [[26, "2026-12-26", 7], [26, "2027-05-29", 7], [20, "2026-12-26", 1]]) test(`${n} cattle on ${day}: the last page (${last}) is read, every column right`, async () => {
  const herd = fakeHerd(n, new Date(`${day}T12:00:00`)); const { per, rows } = await read(herd, day);
  assert.deepEqual(per, [19, last]); assert.equal(rows.length, n);
  herd.forEach((a, i) => {
    const x = rows.find((r) => r.tag === a.tag); assert.ok(x, `${a.tag} read`); const cut = i === SPLIT;
    assert.deepEqual([x.colour, x.breed, x.sexCode, x.dob, x.age, x.inDate, x.damTag, x.sireText, x.progeny, x.fqas, x.residencies], [a.colour, a.breed, a.sex, iso(a.dob), a.age, iso(a.inDate), a.dam, a.sire === "N/A" ? "" : a.sire, /\d/.test(a.progeny) ? iso(a.progeny) : "", a.fqas, +a.residencies], a.tag);
    if (cut) assert.ok(x.check.includes("status"), "a status cut in half is never passed as proved"); else assert.equal(x.status, a.status.replace(/[^A-Z0-9]+/g, " ").trim(), a.tag);
  });
});
test("a day count that lost a figure (22 read as 2) is never passed as proved", async () => {
  const day = "2028-02-17", herd = fakeHerd(26, new Date(`${day}T12:00:00`)); const { rows } = await read(herd, day); assert.equal(rows.length, 26);
  for (const a of herd) { const x = rows.find((r) => r.tag === a.tag); assert.ok(x, a.tag); if (!x.check.length) assert.deepEqual([x.fqas, x.residencies], [a.fqas, +a.residencies], a.tag); }
});
