// Medicine pop-ups (Tom, 26 Dec): one screen before anything is unfolded, same order in every ledger,
// nothing medical chosen for the person, and each poultry form saves what was typed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
import * as D from "./dairy-seed.mjs";
import * as Sh from "./sheep-seed.mjs";
import * as Pg from "./pigs-seed.mjs";
import * as Ly from "./layers-seed.mjs";
import * as Br from "./broilers-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const seedOf = (m) => Object.values(m).find((f) => typeof f === "function" && /^seed/.test(f.name));
const recs = (p, lid) => p.evaluate(async (l) => (await (await import("./js/services/records.js")).listRecords(l, "medicines")).filter((r) => !r.deleted), lid);
const T = [
  ["beef", seedBeef, "treatment.js", "default", {}, "product", ["reason", "wdMeat", "dose", "rate", "route"]],
  ["dairy", seedOf(D), "treatment.js", "default", {}, "productId", ["reason", "wdMilkHours", "wdMeatDays", "severity"]],
  ["sheep", seedOf(Sh), "dose.js", "doseSheet", {}, "productId", ["reason", "wd", "rateMl", "perKg", "heaviest"]],
  ["pigs", seedOf(Pg), "treat.js", "default", {}, "product", ["reason", "wdNew", "dose", "route"]],
  ["layers", seedOf(Ly), "health.js", "treatSheet", {}, "product", ["reason", "eggDays", "meatDays", "dose"]],
  ["broilers", seedOf(Br), "paper.js", "medicineFlow", {}, "pick", ["reason", "wdDays", "dose"]],
];
for (const [type, seed, file, fn, opts, med, blank] of T) {
  test(`${type}: fits one screen, medicine then reason, nothing chosen`, async () => {
    const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await H.signUp(p, { email: `pop-${type}@x.test` }); await H.onboard(p, { types: [type] }); await seed(p);
    const lid = await p.evaluate(async (t) => (await import("./js/services/session.js")).session.sectorLedgers().find((l) => l.type === t).id, type);
    await H.go(p, `/l/${lid}/today`); await H.settle(p, 500);
    await p.evaluate(async ([type, lid, file, fn, opts]) => { const { session } = await import("./js/services/session.js"); const d = await import(`./js/sectors/${type}/data.js`); const snap = await d[`load${type[0].toUpperCase()}${type.slice(1)}`](session.ledger(lid)); (await import(`./js/sectors/${type}/flows/${file}`))[fn](snap, opts); }, [type, lid, file, fn, opts]);
    await H.settle(p, 700); const s = p.locator(".sheet").last(); if (await s.locator("[data-h]").count()) { await s.locator("[data-h]").first().click(); await H.settle(p, 700); }
    const sh = p.locator(".sheet").last(); const val = (n) => sh.locator(`[name=${n}]`).inputValue();
    assert.equal(await val(med), ""); for (const k of blank) assert.equal(await val(k), "", `${k} starts empty`);
    const m = await p.evaluate(() => { const b = [...document.querySelectorAll(".sheet .sheet-body")].pop(); return [b.scrollHeight / b.clientHeight, b.scrollWidth <= b.clientWidth]; });
    assert.ok(m[0] <= 1.05, `fits: ${m[0]}`); assert.equal(m[1], true);
    const names = await sh.locator("select,input").evaluateAll((l) => l.map((i) => i.name)); assert.ok(names.indexOf(med) < names.indexOf("reason"), "medicine, then reason");
    assert.ok((await sh.locator("[data-detsum]").textContent()).length > 4, "says what's folded away");
    // a medicine that isn't in the store, saved with what was typed (the poultry forms)
    if (type === "layers" || type === "broilers") {
      const name = type === "layers" ? "productName" : "product"; const foot = sh.locator(".sheet-foot .btn"); const before = (await recs(p, lid)).length;
      if (await sh.locator("[data-chips=houseIds] .chip").count()) await sh.locator("[data-chips=houseIds] .chip").first().click();
      await sh.locator(`[name=${med}]`).selectOption("__new"); await sh.locator(`[name=${name}]`).fill("Solubenol"); await sh.locator("[name=reason]").fill("Worms"); await sh.locator("[name=batch]").fill("SB1"); await H.settle(p, 200);
      assert.match(await foot.textContent(), /withdrawal/); // never saved as nought by default
      for (const [k, v] of type === "layers" ? [["eggDays", "0"], ["meatDays", "4"]] : [["wdDays", "4"]]) await sh.locator(`[name=${k}]`).fill(v);
      await H.settle(p, 200); assert.match(await sh.locator("[data-wd]").textContent(), type === "layers" ? /No egg withdrawal.*Spent hens not before/ : /Withdrawal ends/);
      await foot.click(); await H.settle(p, 800); const l = await recs(p, lid); assert.equal(l.length, before + 1); const r = l.find((x) => x.batch === "SB1");
      assert.equal(r.productName || r.product, "Solubenol"); assert.equal(r.meatDays ?? r.wdDays, 4); assert.ok(r.productId, "kept in the store");
    }
    assert.deepEqual(errors, []); await p.context().close();
  });
}

test("pigs: a batch treated with a medicine new to the store saves numbers and its withdrawal", async () => {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: "pop-pigs2@x.test" }); await H.onboard(p, { types: ["pigs"] }); await seedOf(Pg)(p);
  const lid = await p.evaluate(async () => { const { session } = await import("./js/services/session.js"); const lid = session.sectorLedgers()[0].id; const snap = await (await import("./js/sectors/pigs/data.js")).loadPigs(session.ledger(lid));
    const b = snap.data.batches.find((x) => !x.closed && (x.numberIn != null || x.inDate)); (await import("./js/sectors/pigs/flows/treat.js")).default(snap, { batchId: b.id }); return lid; });
  await H.settle(p, 700); const s = p.locator(".sheet").last(); const foot = s.locator(".sheet-foot .btn"); const f = (n) => s.locator(`[name=${n}]`);
  assert.match(await foot.textContent(), /medicine/); await f("product").selectOption("__new"); await f("productName").fill("Bio Vaccine"); await f("reason").selectOption("Vaccine");
  assert.match(await foot.textContent(), /meat withdrawal/); await f("wdNew").fill("10"); assert.match(await foot.textContent(), /how it's given/); await f("route").selectOption("Injection");
  await f("medBatch").fill("PB7"); await f("pigs").fill("25"); await f("days").fill("2"); await H.settle(p, 200); assert.match(await s.locator("[data-wd]").textContent(), /meat 10 days, not for slaughter before/);
  await foot.click(); await H.settle(p, 800); const r = (await recs(p, lid)).find((x) => x.productName === "Bio Vaccine");
  assert.equal(r.pigs, 25); assert.equal(r.days, 2); assert.equal(r.wdMeatDays, 10); assert.equal(r.reason, "Vaccine"); assert.ok(r.productId);
  assert.deepEqual(errors, []); await p.context().close();
});

test("beef: Treat, Move and Edit from a group's own page; a new group keeps its spaces", async () => {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: "pop-group@x.test" }); await H.onboard(p, { types: ["beef"] }); const lid = await seedBeef(p); const s = p.locator(".sheet").last(); const foot = s.locator(".sheet-foot .btn");
  await H.go(p, `/l/${lid}/groups`); await H.settle(p, 500); await p.locator(".grp-row", { hasText: "Shed 2 finishers" }).click(); await H.settle(p, 600);
  const n = +(await p.locator(".screen:last-child .grp-head b").textContent()); assert.ok(n > 1);
  await p.locator("[data-act=treat]").click(); await H.settle(p, 500); assert.match(await s.locator(".pick-val").textContent(), new RegExp(`^${n} selected`));
  await s.locator("[name=product]").selectOption("__new"); await s.locator("[name=productName]").fill("Clostridial"); await s.locator("[name=reason]").selectOption("Vaccine"); await s.locator("[name=dose]").fill("2"); await s.locator("[name=wdMeat]").fill("0"); await foot.click(); await H.settle(p, 800);
  const m = (await recs(p, lid)).filter((x) => x.productName === "Clostridial"); assert.equal(m.length, n); assert.ok(m.every((x) => !x.route), "a route nobody chose isn't made up");
  await p.locator("[data-edit]").click(); await H.settle(p, 400); await s.locator("[name=spaces]").fill("2"); await foot.click(); await H.settle(p, 700); assert.match(await p.locator(".screen:last-child .grp-over").textContent(), new RegExp(`${n - 2} more than the 2 spaces`));
  await H.go(p, `/l/${lid}/groups`); await H.settle(p, 400); await p.locator("[data-new]").click(); await H.settle(p, 400); await s.locator("[name=name]").fill("ZNew"); await s.locator("[name=spaces]").fill("12"); await foot.click(); await H.settle(p, 700);
  await p.locator(".grp-row", { hasText: "ZNew" }).click(); await H.settle(p, 500); assert.match(await p.locator(".screen:last-child .grp-band").textContent(), /0 of 12 spaces/);
  assert.deepEqual(errors, []); await p.context().close();
});
