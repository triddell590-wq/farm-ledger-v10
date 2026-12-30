// Every ledger's official pages open from its paperwork, laid out as DAERA has them, on a phone (Tom, 30 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs"; import { seedSheep } from "./sheep-seed.mjs"; import { seedDairy } from "./dairy-seed.mjs"; import { seedPigs } from "./pigs-seed.mjs"; import { seedLayers } from "./layers-seed.mjs"; import { seedBroilers } from "./broilers-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const SEED = { beef: seedBeef, sheep: seedSheep, dairy: seedDairy, pigs: seedPigs, layers: seedLayers, broilers: seedBroilers };
const LIST = { beef: "paperwork", sheep: "paperwork", dairy: "paperwork", pigs: "pigs-paperwork", layers: "books", broilers: "paperwork" };
for (const [type, seed] of Object.entries(SEED)) test(`${type}: DAERA's official books`, async () => {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: `books-${type}@x.test` }); await H.onboard(p, { types: [type] }); await seed(p); const lid = await p.evaluate(async (t) => (await import("./js/services/session.js")).session.sectorLedgers().find((l) => l.type === t).id, type);
  const shot = async (n, full = true) => { if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/books-${type}-${n}.png`, fullPage: full }); };
  await H.go(p, `/l/${lid}/${LIST[type]}`); await H.settle(p, 900); await shot("list");
  const links = await p.locator(".screen:last-child [data-official] a").evaluateAll((a) => a.map((x) => x.getAttribute("href").slice(1))); assert.ok(links.length >= 5, `${type}: ${links}`);
  for (const h of links) {
    await H.go(p, h); await H.settle(p, 700); const scr = p.locator(".screen:last-child"); const key = h.split("/").pop();
    assert.ok(await scr.locator(".print-view.daera .dbk").count() >= 1, `${h} is DAERA's page`); assert.doesNotMatch(await scr.locator(".print-view.daera").textContent(), /£|undefined|NaN|\[object/, h);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${h}: only the page itself scrolls sideways`); await shot(key);
    // printed: exactly what's on the screen
    const printed = await p.evaluate(async () => { const o = window.print; let html = ""; window.print = () => { html = document.querySelector(".print-float").innerHTML; }; [...document.querySelectorAll(".screen:last-child button")].find((b) => b.matches("[data-print]") || /^\s*Print/.test(b.textContent)).click(); await new Promise((r) => setTimeout(r, 400)); window.print = o; dispatchEvent(new Event("afterprint")); return html; });
    assert.equal(printed.replace(/\s+/g, " "), (await scr.locator(".print-view.daera").innerHTML()).replace(/\s+/g, " "), `${h} prints the same`);
  }
  // a disease written in goes on the page
  await H.go(p, links.find((h) => /diseases$/.test(h))); await H.settle(p, 600); await p.evaluate(() => scrollTo(0, 0)); await p.locator(".screen:last-child [data-official-add]").click(); await H.settle(p, 400); const s = p.locator(".sheet");
  await s.locator("[name=what]").fill("Made-up fever"); await s.locator("[name=animals]").fill("T 101"); await shot("disease-sheet", false); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 800); assert.match(await p.locator(".screen:last-child .dbk-disease").last().textContent(), /T 101.*Made-up fever/s);
  // a medicine bought is added from the purchase page and shows there
  await H.go(p, links.find((h) => /medpurchases$/.test(h))); await H.settle(p, 600); await p.evaluate(() => scrollTo(0, 0)); await p.locator(".screen:last-child [data-official-add]").click(); await H.settle(p, 400);
  for (const [k, v] of Object.entries({ name: "Testamox", batch: "TX1", expiry: "2028-06-01", quantity: "100 ml", source: "Bannside Vets" })) await s.locator(`[name=${k}]`).fill(v); await s.locator(".sheet-foot .btn").click(); await H.settle(p, 900);
  assert.match(await p.locator(".screen:last-child .print-view.daera").textContent(), /Testamox, 100 ml/);
  // tapping a line opens that record, once
  await p.evaluate(() => scrollTo(0, 0)); await p.evaluate(() => document.querySelector(".screen:last-child .dbk tr[data-bottle]").click()); await H.settle(p, 500); assert.equal(await p.locator(".sheet").count(), 1); assert.match(await p.locator(".sheet").textContent(), /Testamox/); await p.reload(); await H.settle(p, 900);
  await H.go(p, links.find((h) => /diseases$/.test(h))); await H.settle(p, 600); await p.evaluate(() => [...document.querySelectorAll(".screen:last-child .dbk tr[data-rec]")].find((r) => /Made-up/.test(r.textContent)).click()); await H.settle(p, 500); assert.equal(await p.locator(".sheet").count(), 1, "one sheet"); await p.reload(); await H.settle(p, 900);
  // the inspector's pack is made of the same pages
  if (type !== "layers") {
    await H.go(p, `/l/${lid}/${["beef", "sheep"].includes(type) ? "paperwork/inspect" : "inspect"}`); await H.settle(p, 700); await shot("inspect");
    const pack = await p.evaluate(async () => { const b = document.querySelector(".screen:last-child [data-pdf], .screen:last-child [data-pack], .screen:last-child [data-print], .screen:last-child [data-all]"); if (!b) return null; const o = window.print; let out = ""; window.print = () => { out = document.querySelector(".print-float").innerHTML; }; b.click(); await new Promise((r) => setTimeout(r, 700)); window.print = o; dispatchEvent(new Event("afterprint")); return out; });
    for (const w of type === "dairy" ? ["Use of Veterinary Medicines", "Purchase of Veterinary Medicines", "Disposal of Veterinary Medicines"] : ["Use of Veterinary Medicines", "Purchase of Veterinary Medicines", "Made-up fever", "Feed Record Sheet"]) assert.ok((pack || "").includes(w), `${type} pack: ${w}`);
  }
  assert.deepEqual(errors, []); await p.context().close();
});
