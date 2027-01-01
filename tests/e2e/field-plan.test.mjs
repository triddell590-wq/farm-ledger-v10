// Soil results, the field plan, DAERA's printed sheet and the map's Soil view.
import test, { before, after } from "node:test"; import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env, p; const SHOT = process.env.SHOT_DIR; const shot = async (n, o) => { await p.waitForTimeout(350); if (SHOT) await p.screenshot({ path: `${SHOT}/fp-${n}.png`, ...o }); };
before(async () => { env = await H.setup(); p = await H.phone(env, { query: "&demo=1", hash: "/farm/today" }); await p.waitForTimeout(1200); });
after(async () => { await env.close(); });
const text = (s = ".fp") => p.evaluate((q) => document.querySelector(q)?.innerText || "", s);
const date = (v) => p.evaluate((x) => { const i = document.querySelector('.sheet [name="date"]'); i.value = x; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); }, v);
const row = (name) => p.click(`.fp-row:has-text("${name}")`);
const soil = async (P, K, ph) => { await p.click(`.sheet [data-chips="p"] [data-value="${P}"]`); await p.click(`.sheet [data-chips="k"] [data-value="${K}"]`); await p.fill('.sheet [name="ph"]', ph); await date("2025-11-20"); };
const save = async (t = 1300) => { await p.click(".sheet-foot .btn"); await p.waitForTimeout(t); };
const answer = () => text(".sheet [data-answer]");

test("opens from Farm payment and asks for soil results first", async () => {
  await H.go(p, "/farm/payment"); await p.click('a[href="#/farm/payment/fields"]'); await p.waitForSelector(".fp-row"); assert.match(await text(), /Add your soil results/); assert.equal(await p.$$eval(".fp-row", (l) => l.length), 3); await shot("empty", { fullPage: true });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
test("a soil result: the lab's figure picks the index, then the plan opens", async () => {
  await row("Low field"); await p.waitForSelector('.sheet [data-chips="p"]'); await shot("soil0"); assert.match(await text(".sheet-foot"), /phosphorus index/);
  await p.fill('.sheet [name="pMg"]', "12"); assert.equal(await p.$eval('.sheet [data-chips="p"] [aria-checked="true"]', (x) => x.dataset.value), "1");
  await soil("1", "0", "5.6"); await p.fill('.sheet [name="fieldNo"]', "3/041/022/4"); await shot("soil1"); await save();
  assert.match(await text(".sheet"), /Needs lime/); assert.match(await answer(), /Room for 55 kg/);
});
test("the plan: slurry counted first, bagged phosphate held to the limit", async () => {
  await p.click('.sheet [data-seg="cuts"] [data-value="2"]'); await p.fill('.sheet [name="amount"]', "3000"); await p.waitForTimeout(100); assert.match(await answer(), /slurry gives 20 of the 55/); await shot("plan1");
  await p.fill('.sheet [name="prod0"]', "10-26-26"); await p.fill('.sheet [name="bags0"]', "2"); await p.waitForTimeout(100); assert.match(await answer(), /Too much phosphate/); await shot("plan-over");
  await p.fill('.sheet [name="prod0"]', "25-5-5"); await p.waitForTimeout(100); assert.match(await answer(), /Inside the phosphate limit/);
  await p.click(".sheet [data-more]"); await p.fill('.sheet [name="prod1"]', "27-0-0"); await p.waitForTimeout(80); assert.match(await text(".sheet-foot"), /bags an acre/); await p.fill('.sheet [name="bags1"]', "1"); await save();
  const t = await text(); assert.match(t, /Silage, 2 cuts · 3,000 gal slurry · 2 bags 25-5-5 · 1 bag 27-0-0/); assert.match(t, /What the plan adds up to/);
});
test("a field with plenty is refused bagged phosphate; slurry is still fine", async () => {
  await row("Far Hill"); await p.waitForSelector('.sheet [data-chips="p"]'); await soil("3", "2+", "6.3"); await save(); assert.match(await answer(), /No phosphate needed/);
  await p.fill('.sheet [name="prod0"]', "25-5-5"); await p.fill('.sheet [name="bags0"]', "1"); await p.waitForTimeout(100); assert.match(await answer(), /No phosphate from the bag/); await p.fill('.sheet [name="prod0"]', "27-0-0"); await save();
  assert.match(await text(), /soil result to add/); await shot("list", { fullPage: true });
});
test("writing down phosphate on a field with no soil result is pointed out, and shows as one to fix", async () => {
  await H.go(p, "/farm/payment"); await p.click("[data-spread]"); await p.waitForTimeout(400); await p.click('.sheet [data-seg="kind"] [data-value="fertiliser"]'); await p.click('.sheet .chip:has-text("Long field")');
  await p.fill('.sheet [name="product"]', "25-5-5"); await p.fill('.sheet [name="amount"]', "10"); await p.waitForTimeout(150); assert.match(await text(".sheet [data-warn]"), /only allowed with a soil result/); await shot("warn"); await save();
  assert.match(await text(".pay"), /1 to fix/); await H.go(p, "/farm/payment/fields"); await p.waitForSelector(".fp-row"); assert.match(await text(), /1 field without a soil result/);
  await H.go(p, "/farm/payment/standard-1"); await p.waitForSelector(".pay [data-check]"); assert.match(await text(".pay"), /Long field: bagged phosphate with no soil result/);
});
test("the printed plan is DAERA's sheet, with the figures worked through", async () => {
  await H.go(p, "/farm/payment/fields"); await p.waitForSelector("[data-print]"); await p.evaluate(() => { window.print = () => {}; }); await p.click("[data-print]"); await p.waitForSelector(".print-view .fpt"); const t = await p.$eval(".print-view", (x) => x.textContent);
  for (const w of ["Phosphate (P2O5) planning sheet", "Grass/crop details", "Organic manure(including livestock manures)", "Chemical (P2O5) fertiliser", "Annex J*", "(F) x (G)", "(I) x (J)", "((H) + (K)) ÷ (B)", "(L)", "3/041/022/4 Low field", "First cut silage, Second cut silage", "1 (12 mg/l)", "Cattle slurry", "0.6"]) assert.ok(t.includes(w), w);
  const r = await p.$$eval(".fpt tbody tr", (l) => [...l[0].cells].map((c) => c.textContent)); const n = (i) => +r[i].replace(/,/g, ""); // K.. columns check against each other
  const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`); near(n(6) * n(7), n(8), 0.2); near(n(10) * 0.05, n(11), 0.2); near((n(8) + n(11)) / n(2), n(12), 0.3);
  if (SHOT) { await p.setViewportSize({ width: 1120, height: 760 }); await p.evaluate(() => { const v = document.querySelector(".print-view"); v.style.cssText = "left:0;top:0;width:1032px;z-index:9999"; }); await p.screenshot({ path: `${SHOT}/fp-print.png` }); await p.setViewportSize({ width: 390, height: 844 }); }
});
test("the map's Soil view: words and colours on the fields, a drain with its strip, and the plan from there", async () => {
  await p.evaluate(() => document.querySelector(".print-view")?.remove()); await p.evaluate(() => document.body.classList.remove("printing"));
  await H.go(p, "/farm/map"); await p.waitForSelector(".leaflet-container"); await p.waitForTimeout(600); await p.click('[data-mode="soil"]'); await p.waitForTimeout(300); assert.ok(await p.isVisible("[data-soilbar]")); assert.ok(await p.isVisible("[data-water]"));
  await p.click("[data-water]"); await p.waitForTimeout(400); await shot("water-pick"); await p.click('.sheet [data-k="drain"]'); await p.waitForTimeout(900); const b = await p.$eval("[data-map]", (m) => { const r = m.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  assert.ok(await p.isDisabled("[data-finish]")); await p.mouse.click(b.x + b.w * 0.25, b.y + b.h * 0.45); await p.waitForTimeout(350); await p.mouse.click(b.x + b.w * 0.75, b.y + b.h * 0.6); await p.waitForTimeout(350); await p.click("[data-finish]"); await p.waitForTimeout(500);
  await p.fill('.sheet [name="name"]', "Bottom sheugh"); await shot("water-save"); await save(900); assert.match(await text("[data-status]"), /Slurry stays 1[05] m from a drain/); assert.match(await text("[data-key]"), /Stay out/); await shot("map");
  await p.click('[data-need="ph"]'); await p.waitForTimeout(200); await shot("map-lime"); await p.click("[data-mode=photo]"); await p.waitForTimeout(200); assert.ok(!(await p.isVisible("[data-soilbar]")) && !(await p.isVisible("[data-water]")));
});
test("the plan opens from a field on the map", async () => {
  await p.click("[data-mode=soil]"); await p.click('[data-need="p"]'); await p.click('[data-list] [data-f]:has-text("Low field")'); await p.waitForTimeout(700); await shot("map-card"); await p.click("[data-card] [data-plan]"); await p.waitForSelector(".sheet [data-answer]"); assert.match(await text(".sheet"), /Soil report 20 Nov 2025/);
});
test("dark, bigger text and the iPhone's own PDF", async () => {
  const made = await p.evaluate(async () => { const at = (f) => new URL(`js/${f}.js`, document.baseURI).href; const { makePdf } = await import(at("ui/print")); const { planDoc } = await import(at("screens/field-plan")); const { loadPayment } = await import(at("services/payment")); const { session } = await import(at("services/session")); const doc = planDoc(await loadPayment(session.farm(), "2027-01-01")); const m = await makePdf(doc.__html, "", doc.title); return { pages: m.pages, name: m.file.name, bytes: [...new Uint8Array(await m.file.arrayBuffer())] }; });
  assert.equal(made.pages, 1); assert.equal(made.name, "Fertilisation plan 2027.pdf"); if (SHOT) (await import("node:fs")).writeFileSync(`${SHOT}/fp-plan.pdf`, Buffer.from(made.bytes));
  await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.documentElement.style.fontSize = "125%"; }); await shot("dark-plan"); await p.click(".sheet-head button"); await p.waitForTimeout(500);
  await H.go(p, "/farm/payment/fields"); await p.waitForSelector(".fp-row"); await shot("dark-list"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
test("no errors", () => { assert.deepEqual(p.errors || [], []); });
