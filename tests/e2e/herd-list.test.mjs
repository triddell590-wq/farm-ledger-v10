// A NIFAIS herd list from photos of its pages (tilted, with animals split over the page break):
// count, check, put one right, save; cattle already in the herd are filled in, never overwritten.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { fakeHerd, photographHerd } from "./herd-list-pages.mjs";

let env, p, lid; const errors = []; const herd = fakeHerd(26); const iso = (d) => d.split("/").reverse().join("-"); let shots, cut;
const animals = () => p.evaluate(async (lid) => (await import("./js/services/records.js")).listRecords(lid, "animals"), lid);
before(async () => {
  env = await H.setup(); p = await H.phone(env); p.on("pageerror", (e) => errors.push(String(e)));
  [shots, cut] = await Promise.all([photographHerd(env.browser, herd), photographHerd(env.browser, herd.slice(0, 8), { cutOff: true })]);
  await H.signUp(p); await H.onboard(p, { types: ["beef"] }); lid = await p.evaluate(() => window.__fl.session.sectorLedgers()[0].id);
  await p.evaluate(async ([lid, tag, dob]) => { await (await import("./js/sectors/beef/actions.js")).importHerdList(lid, { add: [{ tag, dob, sex: "Steer", breed: "AA", colour: "", status: "active" }] }); }, [lid, herd[1].tag, "2020-01-01"]);
});
after(async () => { await env.close(); });
const sheet = () => p.locator(".sheet").last();
const open = async () => { await H.go(p, `/l/${lid}/herd`); await p.locator("[data-import]").click(); await H.settle(p, 700); };
const choose = async (bufs) => { const [fc] = await Promise.all([p.waitForEvent("filechooser"), sheet().locator("[data-pick]").click()]); await fc.setFiles(bufs.map((buffer, i) => ({ name: `p${i}.jpg`, mimeType: "image/jpeg", buffer }))); await p.waitForFunction(() => { const b = [...document.querySelectorAll(".sheet .sheet-foot .btn")].pop(); return b && /Check/.test(b.textContent) && !b.disabled && document.querySelector("[data-drop]"); }, null, { timeout: 90000 }); };

test("a page with its side out of the picture says so, and doesn't pass as read", async () => {
  await open(); await choose(cut); assert.match(await sheet().textContent(), /out of the picture/);
  await sheet().locator("[data-drop]").first().click(); await H.settle(p, 200);
});
test("both pages: the whole herd, counted, and every ticked animal is right", async () => {
  await choose(shots); assert.match(await sheet().locator("[data-count]").textContent(), /26 of 26 cattle read/); await H.shot(p, "herd-list-pages");
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 900);
  assert.match(await sheet().locator("[data-summary]").textContent(), /26 of 26/); await H.shot(p, "herd-list-check");
  assert.ok(await sheet().locator('[data-tick][aria-checked="true"]').count() >= 18, "most need no attention");
});
test("cattle to look at are opened, put right and ticked", async () => {
  for (let n = 0; n < 12; n++) {
    const bad = sheet().locator(".hl-row", { hasText: /Tap to check|next page/ }).first(); if (!await bad.count()) break;
    const born = await bad.textContent(); await bad.locator("[data-edit]").click(); await H.settle(p, 700); const f = sheet(); if (!n) await H.shot(p, "herd-list-edit");
    const tag = (await f.locator('[name="tag"]').inputValue()).trim(), dob = await f.locator('[name="dob"]').inputValue(); const a = herd.find((x) => x.tag === tag) || herd.find((x) => iso(x.dob) === dob) ; assert.ok(a, `${tag} ${dob} ${born}`);
    if (a.tag !== tag) await f.locator('[name="tag"]').fill(a.tag);
    for (const [k, v] of [["damTag", a.dam], ["fqas", a.fqas], ["residencies", String(a.residencies)], ["status", a.status], ["sireText", a.sire === "N/A" ? "" : a.sire]]) await f.locator(`[name="${k}"]`).fill(v);
    await f.locator('[name="breed"]').selectOption(a.breed); await f.locator('[name="colour"]').selectOption(a.colour);
    await f.locator(".sheet-foot .btn").click(); await H.settle(p, 700);
  }
  assert.equal(await sheet().locator('[data-tick][aria-checked="false"]').count(), 0);
});
test("saved: every column lands on the right animal; what was typed in before is kept", async () => {
  await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 1200); const list = await animals(); assert.equal(list.length, 26);
  for (const [i, a] of herd.entries()) {
    const x = list.find((r) => r.tag === a.tag); assert.ok(x, a.tag); if (i === 1) { assert.equal(x.dob, "2020-01-01"); assert.equal(x.breed, "AA"); assert.equal(x.colour, a.colour); assert.equal(x.nifais.status, a.status.replace(/[^A-Z0-9]+/g, " ").trim()); continue; }
    assert.deepEqual([x.dob, x.breed, x.colour, /Cow|Heifer/.test(x.sex), x.damTag, x.sireText || "", x.bornInHerd ? iso(a.inDate) : x.onDate, x.nifais.fqas, x.nifais.residencies, x.nifais.progeny || ""], [iso(a.dob), a.breed, a.colour, a.sex === "F", a.dam, a.sire === "N/A" ? "" : a.sire, iso(a.inDate), a.fqas, +a.residencies, /\d/.test(a.progeny) ? iso(a.progeny) : ""], a.tag);
  }
  assert.deepEqual(errors, []);
});
