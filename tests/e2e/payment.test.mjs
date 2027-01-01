// The Farm payment page: what it says in January, writing down a spread, the record, and who sees it.
import test, { before, after } from "node:test"; import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env, p; const SHOT = process.env.SHOT_DIR; const shot = async (n, o) => { if (SHOT) await p.screenshot({ path: `${SHOT}/pay-${n}.png`, ...o }); };
before(async () => { env = await H.setup(); p = await H.phone(env, { query: "&demo=1", hash: "/farm/today" }); await p.waitForTimeout(1200); });
after(async () => { await env.close(); });
const text = () => p.evaluate(() => document.querySelector(".pay")?.innerText || "");

test("the page opens from More and answers the first questions", async () => {
  await H.go(p, "/farm/more"); await p.click('a[href="#/farm/payment"]'); await p.waitForSelector(".pay [data-cond]"); const t = await text();
  for (const w of ["Can I spread today?", "Scheme training", "Soil health training", "The seven standards", "Tags and movements", "Dates coming up"]) assert.ok(t.includes(w), w);
  assert.equal(await p.$$eval('.pay a[href*="standard-"]', (l) => l.length), 7); await p.waitForTimeout(300); await shot("home", { fullPage: true });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits the phone's width");
});
test("ticking the soil training clears it", async () => {
  await p.click('[data-cond="soil"]'); await p.waitForTimeout(450); await shot("soil"); await p.click('.sheet [data-check="reg"]'); await p.click('.sheet [data-check="train"]'); await p.click(".sheet-foot .btn"); await p.waitForTimeout(700);
  assert.match(await p.$eval('[data-cond="soil"]', (b) => b.innerText), /Done/);
});
test("a spread is written down, and a closed date is pointed out", async () => {
  await p.click("[data-spread]"); await p.waitForTimeout(450); await shot("spread0"); assert.match(await p.$eval(".sheet-foot .btn", (b) => b.textContent), /fields/);
  await p.click(".sheet .chip"); await p.fill('.sheet [name="amount"]', "20000"); await p.evaluate(() => { const i = document.querySelector('.sheet [name="date"]'); i.value = "2026-11-20"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.waitForTimeout(200); assert.match(await p.$eval(".sheet [data-warn]", (x) => x.innerText), /isn't allowed on 20 Nov 2026/); await shot("spread1");
  await p.click('.sheet [data-seg="kind"] [data-value="fertiliser"]'); await p.waitForTimeout(150); await p.fill('.sheet [name="product"]', "27-0-0"); await p.fill('.sheet [name="amount"]', "40"); await p.waitForTimeout(150);
  await p.click(".sheet-foot .btn"); await p.waitForTimeout(700); assert.match(await text(), /Fertiliser · 27-0-0/);
});
test("standards and the nutrient record open, and the printout carries DAERA's headings", async () => {
  await H.go(p, "/farm/payment/standard-7"); await p.waitForSelector(".pay [data-check]"); await shot("std7", { fullPage: true }); const before = await p.$$eval('.pay [data-check][aria-checked="true"]', (l) => l.length);
  await p.click(".pay [data-check]"); await p.waitForTimeout(600); assert.equal(await p.$$eval('.pay [data-check][aria-checked="true"]', (l) => l.length), before + 1);
  await H.go(p, "/farm/payment/record"); await p.waitForSelector(".pay [data-print]"); await shot("record", { fullPage: true }); assert.match(await text(), /kg a hectare/);
  await p.evaluate(() => { window.print = () => {}; }); await p.click(".pay [data-print]"); await p.waitForSelector(".print-view"); const html = await p.$eval(".print-view", (x) => x.textContent);
  for (const w of ["Worksheet B", "Average number per year", "N produced per head per year", "Eligible agricultural area (ha)", "27-0-0"]) assert.ok(html.includes(w), w); assert.ok(!/£/.test(html));
});
test("the farm's Today says so, and no errors anywhere", async () => { await H.go(p, "/farm/today"); await p.waitForTimeout(900); await p.click("[data-alerts] > button"); await p.waitForTimeout(450); await shot("today"); assert.match(await p.$eval(".sheet", (x) => x.innerText), /Cattle genetics|Farm payment|Slurry, manure|harvested|Cow|calv/i); assert.deepEqual(p.errors, []); });
