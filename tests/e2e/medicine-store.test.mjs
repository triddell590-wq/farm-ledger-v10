// Dosing each animal by its own weight, and the medicine store from every ledger (Tom, 25 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const text = async (p) => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
const shot = async (p, n, full = false) => { if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/med-${n}.png`, fullPage: full }); };
const recs = (p, lid, coll) => p.evaluate(async ([l, c]) => (await (await import("./js/services/records.js")).listRecords(l, c)).filter((r) => !r.deleted), [lid, coll]);
async function farm(types, seed) {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: `med-${types.join("")}@x.test` }); await H.onboard(p, { types }); const lid = seed ? await seed(p) : null; return { p, lid, errors };
}
const treat = (p, lid, ids) => p.evaluate(async ([lid, ids]) => {
  const { session } = await import("./js/services/session.js"); const { loadBeef } = await import("./js/sectors/beef/data.js");
  (await import("./js/sectors/beef/flows/treatment.js")).default(await loadBeef(session.ledger(lid)), { animalIds: ids });
}, [lid, ids]);
// what DAERA's purchase page needs for every bottle
const bought = async (s, { batch = "B1", expiry = "2028-06-01", quantity = "100 ml", source = "Bannside Vets" } = {}) => { for (const [k, v] of Object.entries({ batch, expiry, quantity, source })) await s.locator(`[name=${k}]`).fill(v); };
const foot = (p) => p.locator(".sheet .sheet-foot .btn").textContent();

test("each animal is dosed to its own weight, for wormers too; it follows every change", async () => {
  const { p, lid, errors } = await farm(["beef"], seedBeef);
  const cows = (await recs(p, lid, "animals")).filter((a) => a.sex === "Cow" && !a.offDate).slice(0, 3).map((a) => a.id);
  await H.go(p, `/l/${lid}/herd`); await H.settle(p, 500); await treat(p, lid, cows); await H.settle(p, 500); const s = p.locator(".sheet"); const dose = (i) => s.locator(`[data-dose="${cows[i]}"]`).textContent(); const w = (i) => s.locator(`[data-w="${cows[i]}"]`);
  await s.locator("[name=reason]").selectOption("Worm/fluke");
  await s.locator("[name=product]").selectOption({ label: "Draxxin 100 mg/ml" }); await H.settle(p, 300); // 2.5 ml per 100 kg
  await w(0).fill("600"); assert.equal(await dose(0), "15 ml"); assert.equal(await dose(1), "Add weight"); assert.equal(await dose(2), "Add weight");
  await w(1).fill("500"); assert.equal(await dose(1), "12.5 ml"); assert.equal(await dose(0), "15 ml");
  assert.match(await foot(p), /Add a weight for/); // never saved with a dose missing
  await w(2).fill("120"); assert.equal(await dose(2), "3 ml"); await w(1).fill("300"); assert.equal(await dose(1), "7.5 ml"); assert.equal(await dose(0), "15 ml");
  assert.match(await s.locator("[data-total]").textContent(), /25\.5 ml for 3 cattle/);
  assert.equal(await p.evaluate(() => document.activeElement?.dataset?.w != null), true, "typing isn't interrupted");
  await s.locator("[data-table]").scrollIntoViewIfNeeded(); await shot(p, "doses");
  await s.locator("[data-details] summary").click(); await s.locator("[data-check=heaviest]").click(); await H.settle(p, 200); assert.match(await dose(1), /^15 ml ?at 600 kg/);
  await s.locator("[data-check=heaviest]").click(); await H.settle(p, 200); assert.equal(await dose(1), "7.5 ml");
  // another product: the last one's rate and withdrawal don't stay on it
  await s.locator("[name=product]").selectOption({ label: "Ivomec Super" }); await H.settle(p, 200); assert.equal(await dose(1), "6 ml"); assert.equal(await s.locator("[name=wdMeat]").inputValue(), "66");
  await s.locator("[name=product]").selectOption("__new"); await H.settle(p, 200);
  assert.equal(await s.locator("[name=rate]").inputValue(), ""); assert.equal(await s.locator("[name=wdMeat]").inputValue(), ""); assert.equal(await dose(1), "Add the rate");
  await s.locator("[name=productName]").fill("Wormaway"); await s.locator("[name=rate]").fill("2"); await s.locator("[name=wdMeat]").fill("30"); assert.equal(await dose(1), "6 ml");
  await s.locator(".sheet-foot .btn").click(); await H.settle(p, 800);
  const med = (await recs(p, lid, "medicines")).filter((m) => m.productName === "Wormaway"); assert.deepEqual(med.map((m) => [m.doses[0].weightKg, m.doses[0].dose]).sort((a, b) => a[0] - b[0]), [[120, 2.4], [300, 6], [600, 12]]);
  await H.go(p, `/l/${lid}/medicines`); await H.settle(p, 600); assert.match(await text(p), /Wormaway ?Cattle 2 ml per 100 kg ?Meat 30 days/); // it's in the store for next time
  // the same three again with another medicine: the book has all of the first, then all of the second (Tom, 30 Dec)
  await H.go(p, `/l/${lid}/herd`); await H.settle(p, 400); await treat(p, lid, [...cows].reverse()); await H.settle(p, 500); await s.locator("[name=product]").selectOption({ label: "Ivomec Super" }); await s.locator("[name=reason]").selectOption("Worm/fluke"); for (const i of [0, 1, 2]) await w(i).fill("500"); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 800);
  await H.go(p, `/l/${lid}/paperwork/medicine`); await H.settle(p, 600); const lines = (await p.locator(".screen:last-child .dbk-use tr.tap").evaluateAll((r) => r.map((x) => [x.cells[0].textContent, x.cells[1].textContent]))).slice(-6);
  assert.deepEqual(lines.map((l) => l[0]), ["Wormaway", "Wormaway", "Wormaway", "Ivomec Super", "Ivomec Super", "Ivomec Super"]); assert.deepEqual(lines.slice(0, 3).map((l) => l[1]), lines.slice(3).map((l) => l[1]));
  assert.deepEqual(errors, []); await p.context().close();
});

test("beef: add a medicine to the store first, then pick it; it's reached from Paperwork, More and +", async () => {
  const { p, lid, errors } = await farm(["beef"], seedBeef);
  await H.go(p, `/l/${lid}/paperwork`); await H.settle(p, 500); await p.locator(`.screen:last-child a[href="#/l/${lid}/medicines"]`).first().click(); await H.settle(p, 600);
  await p.locator("[data-add]").click(); await H.settle(p, 400); const s = p.locator(".sheet");
  assert.match(await foot(p), /Name the medicine/); await s.locator("[name=name]").fill("Cydectin 10%"); await s.locator("[name=cattle_rateAmount]").fill("1"); assert.match(await foot(p), /how many kg/);
  await s.locator("[name=cattle_rateKg]").fill("50"); assert.match(await s.locator("[data-kind=cattle] [data-rate]").textContent(), /100 kg calf gets 2 ml, a 500 kg animal 10 ml/); await s.locator("[name=cattle_wdMeat]").fill("108"); assert.match(await foot(p), /Add the batch number/); await bought(s, { batch: "CY1" });
  await shot(p, "add"); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 700);
  assert.match(await text(p), /Cydectin 10%.*Cattle 1 ml per 50 kg ?Meat 108 days/); await shot(p, "store", true);
  assert.equal(await p.locator(".back-link").last().getAttribute("href"), `#/l/${lid}/paperwork`);
  // change it
  await p.locator(".med-row", { hasText: "Ivomec" }).click(); await H.settle(p, 400); await s.locator("[name=batch]").fill("NEW9"); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 600); assert.match(await text(p), /Batch NEW9/);
  const cow = (await recs(p, lid, "animals")).find((a) => a.sex === "Cow" && !a.offDate).id;
  await treat(p, lid, [cow]); await H.settle(p, 500); await s.locator("[name=product]").selectOption({ label: "Cydectin 10%" }); await H.settle(p, 200);
  await s.locator(`[data-w="${cow}"]`).fill("640"); assert.equal(await s.locator(`[data-dose="${cow}"]`).textContent(), "12.8 ml"); assert.equal(await s.locator("[name=wdMeat]").inputValue(), "108"); assert.equal(await s.locator("[name=batch]").inputValue(), "CY1");
  await p.reload(); await H.settle(p, 900);
  await H.go(p, `/l/${lid}/more`); await H.settle(p, 500); assert.match(await text(p), /Medicine store/);
  await p.setViewportSize({ width: 360, height: 780 }); await H.go(p, `/l/${lid}/medicines`); await H.settle(p, 500); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []); await p.context().close();
});

test("every other ledger and the farm open the same store", async () => {
  const { p, errors } = await farm(["dairy", "sheep", "pigs", "layers", "broilers"]);
  const ls = await p.evaluate(async () => (await import("./js/services/session.js")).session.sectorLedgers().map((l) => ({ id: l.id, type: l.type })));
  const KIND = { dairy: "cattle", sheep: "sheep", pigs: "pigs", layers: "poultry", broilers: "poultry" };
  assert.equal(ls.length, 5); const s = p.locator(".sheet");
  for (const l of ls) {
    await H.go(p, `/l/${l.id}/more`); await H.settle(p, 500); await p.locator(`.screen:last-child a[href="#/l/${l.id}/medicines"]`).first().click(); await H.settle(p, 500);
    await p.locator(".screen:last-child [data-add]").click(); await H.settle(p, 400);
    assert.deepEqual(await s.locator("[data-kind]:not([hidden])").evaluateAll((x) => x.map((b) => b.dataset.kind)), [KIND[l.type]]); // its own animal ticked
    await s.locator("[name=name]").fill(`Med ${l.type}`); await s.locator(`[name=${KIND[l.type]}_wdMeat]`).fill("5"); await bought(s); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 500);
  }
  await H.go(p, "/farm/medicines"); await H.settle(p, 600); const t = await text(p); for (const l of ls) assert.match(t, new RegExp(`Med ${l.type}`));
  await H.go(p, "/farm/today"); await H.settle(p, 700); await p.locator(".fab").click(); await H.settle(p, 400); await s.locator('[data-l="medicine"]').click(); await H.settle(p, 500); await s.locator("[name=name]").fill("X"); assert.match(await foot(p), /which animals/);
  assert.deepEqual(errors, []); await p.context().close();
});

test("one medicine, a different dose and withdrawal for cattle, sheep and pigs", async () => {
  const { p, errors } = await farm(["beef", "sheep", "pigs"]); const s = p.locator(".sheet");
  const ls = await p.evaluate(async () => { const { session } = await import("./js/services/session.js"); const A = await import("./js/services/records.js"); const o = Object.fromEntries(session.sectorLedgers().map((l) => [l.type, l.id])); A.addRecord(o.sheep, "mobs", { name: "Ewes", count: 10 }); return o; });
  await H.go(p, `/l/${ls.beef}/medicines`); await H.settle(p, 500); await p.locator("[data-add]").click(); await H.settle(p, 400);
  await s.locator("[name=name]").fill("Ivomec"); await bought(s, { batch: "B77" }); await s.locator("[data-chips=kinds] .chip", { hasText: "Sheep" }).click();
  for (const [k, v] of Object.entries({ cattle_rateAmount: "1", cattle_rateKg: "50", cattle_wdMeat: "49", sheep_rateAmount: "1", sheep_rateKg: "25", sheep_wdMeat: "42" })) await s.locator(`[name=${k}]`).fill(v);
  await shot(p, "kinds"); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 700);
  for (const [t, first] of [["beef", "Cattle 1 ml per 50 kg ?Meat 49 days"], ["sheep", "Sheep 1 ml per 25 kg ?Meat 42 days"]]) { await H.go(p, `/l/${ls[t]}/medicines`); await H.settle(p, 500); assert.match(await text(p), new RegExp(`Ivomec ?${first}`)); }
  await shot(p, "kinds-list");
  // sheep: the sheep rate and withdrawal
  const open = (type, file, fn) => p.evaluate(async ([id, type, file, fn]) => { const { session } = await import("./js/services/session.js"); const d = await import(`./js/sectors/${type}/data.js`); const load = d[`load${type[0].toUpperCase()}${type.slice(1)}`]; const m = await import(`./js/sectors/${type}/flows/${file}`); m[fn](await load(session.ledger(id))); }, [ls[type], type, file, fn]);
  const shut = async () => { await p.reload(); await H.settle(p, 900); };
  await open("sheep", "dose.js", "doseSheet"); await H.settle(p, 500); await s.locator("[name=productId]").selectOption({ label: "Ivomec" }); await H.settle(p, 200);
  assert.deepEqual([await s.locator("[name=rateMl]").inputValue(), await s.locator("[name=perKg]").inputValue(), await s.locator("[name=wd]").inputValue()], ["1", "25", "42"]); await shut();
  // cattle: theirs
  await H.go(p, `/l/${ls.beef}/herd`); await p.evaluate(async (id) => { const { session } = await import("./js/services/session.js"); (await import("./js/sectors/beef/flows/treatment.js")).default(await (await import("./js/sectors/beef/data.js")).loadBeef(session.ledger(id))); }, ls.beef); await H.settle(p, 500);
  await s.locator("[name=product]").selectOption({ label: "Ivomec" }); await H.settle(p, 200); assert.deepEqual([await s.locator("[name=rate]").inputValue(), await s.locator("[name=wdMeat]").inputValue()], ["2", "49"]); await shut();
  // pigs: not set up, so nothing is borrowed: the withdrawal is asked for
  await H.go(p, `/l/${ls.pigs}/sows`); await open("pigs", "treat.js", "default"); await H.settle(p, 500); await s.locator("[name=product]").selectOption({ label: "Ivomec" }); await H.settle(p, 200);
  assert.equal(await s.locator("[name=dose]").inputValue(), ""); assert.equal(await s.locator("[name=wdNew]").inputValue(), ""); assert.equal(await s.locator("[data-notset]").isVisible(), true);
  assert.deepEqual(errors, []); await p.context().close();
});

test("two bottles of the same medicine both stay; pick which was used; an empty one comes out and no record changes (Tom, 30 Dec)", async () => {
  const { p, lid, errors } = await farm(["beef"], seedBeef); const s = p.locator(".sheet");
  const add = async (batch, expiry) => { await H.go(p, `/l/${lid}/medicines`); await H.settle(p, 500); await p.locator(".screen:last-child [data-add]").click(); await H.settle(p, 400); await s.locator("[name=name]").fill("Pen & Strep"); await s.locator("[name=cattle_rateAmount]").fill("1"); await s.locator("[name=cattle_rateKg]").fill("25"); await s.locator("[name=cattle_wdMeat]").fill("28"); await bought(s, { batch, expiry }); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 700); };
  await add("PS1", "2027-03-01"); await add("PS2", "2027-09-01");
  const rows = p.locator(".screen:last-child .med-row", { hasText: "Pen & Strep" }); assert.equal(await rows.count(), 2, "both are in the store"); const t = await text(p); assert.match(t, /PS1/); assert.match(t, /PS2/); await shot(p, "two-bottles", true);
  // treat, choosing the first bottle
  const cow = (await recs(p, lid, "animals")).find((a) => a.sex === "Cow" && !a.offDate).id;
  await treat(p, lid, [cow]); await H.settle(p, 500); const opts = await s.locator("[name=product] option").allTextContents(); const label = opts.find((o) => /PS1/.test(o)); assert.ok(label && opts.some((o) => /PS2/.test(o)), opts.join("|"));
  await s.locator("[name=product]").selectOption({ label }); await H.settle(p, 200); assert.equal(await s.locator("[name=batch]").inputValue(), "PS1"); await shot(p, "which-bottle"); await s.locator(`[data-w="${cow}"]`).fill("500");
  if (/reason/i.test(await foot(p))) await s.locator("[name=reason]").selectOption({ index: 1 }); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 800);
  const meds = async () => JSON.stringify((await recs(p, lid, "medicines")).sort((a, b) => a.id.localeCompare(b.id))); const page = async (k) => { await H.go(p, `/l/${lid}/paperwork/${k}`); await H.settle(p, 600); return p.locator(".screen:last-child .print-view.daera").innerHTML(); };
  const before = [await meds(), await page("medicine"), await page("medpurchases"), await page("disposal")]; assert.match(before[1], /PS1/); assert.match(before[2], /PS1/); assert.match(before[2], /PS2/);
  // the first is empty: take it out
  await H.go(p, `/l/${lid}/medicines`); await H.settle(p, 500); await p.locator(".screen:last-child .med-row", { hasText: "PS1" }).click(); await H.settle(p, 400); await shot(p, "bottle"); await s.locator("[data-empty]").click(); await H.settle(p, 700); await shot(p, "taken-out", true);
  assert.deepEqual([await meds(), await page("medicine"), await page("medpurchases"), await page("disposal")], before, "not one record changed");
  await treat(p, lid, [cow]); await H.settle(p, 500); assert.equal((await s.locator("[name=product] option").allTextContents()).filter((o) => /Pen & Strep/.test(o)).length, 1, "only the bottle still in the store is offered");
  assert.deepEqual(errors, []); await p.context().close();
});
