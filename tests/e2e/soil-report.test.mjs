// Reading the soil report from photos and from a PDF: every figure right, what doesn't agree is stopped, and it lands on the right fields.
import test, { before, after } from "node:test"; import assert from "node:assert/strict";
import * as H from "./harness.mjs"; import { fakeFields, photographReport, asPdf } from "./soil-report-pages.mjs";
let env, p, pics, odd; const errors = []; const SHOT = process.env.SHOT_DIR; const shot = async (n, o) => { await p.waitForTimeout(400); if (SHOT) await p.screenshot({ path: `${SHOT}/sr-${n}.png`, ...o }); };
before(async () => { env = await H.setup(); [p, pics, odd] = await Promise.all([H.phone(env, { query: "&demo=1", hash: "/farm/today" }), photographReport(env.browser), photographReport(env.browser, { odd: { "3/041/022/12": { ip: "2-" } } })]); p.on("pageerror", (e) => errors.push(String(e))); await p.waitForTimeout(1200); });
after(async () => { await env.close(); });
const sheet = () => p.locator(".sheet").last(); const text = (s = ".fp") => p.evaluate((q) => [...document.querySelectorAll(q)].pop()?.innerText || "", s);
const fields = () => p.evaluate(async () => { const { session } = await import("./js/services/session.js"); const { listRecords } = await import("./js/services/records.js"); return listRecords(session.farm().space.id, "fields"); });
const open = async () => { await H.go(p, "/farm/payment"); await H.go(p, "/farm/payment/fields"); await p.click(".fp [data-report]"); await sheet().locator("[data-pick]").waitFor(); };
const add = async (files) => { const [fc] = await Promise.all([p.waitForEvent("filechooser"), sheet().locator("[data-pick]").click()]); await fc.setFiles(files); await p.waitForTimeout(300); await p.waitForFunction(() => { const b = [...document.querySelectorAll(".sheet-foot .btn")].pop(); return b && !/Reading/.test(b.textContent); }, null, { timeout: 90000 }); };
const jpg = (name, buffer) => ({ name: `${name}.jpg`, mimeType: "image/jpeg", buffer });

test("a figure that doesn't agree with its square and its index is stopped", async () => {
  await open(); await shot("start"); await add([jpg("d", odd.det)]); assert.match(await text(".sheet"), /8 fields read/); assert.match(await text(".sheet"), /Summary Results are missing/);
  await p.locator(".sheet-foot .btn").last().click(); await p.waitForTimeout(900); const t = await text(".sheet"); assert.match(t, /1 field to check/); assert.match(t, /Tap to check: phosphorus, P index/); await shot("check-odd");
  assert.ok(await p.locator(".sheet-foot .btn").last().evaluate((b) => b.disabled || b.getAttribute("aria-disabled") === "true" || /still to check/.test(b.textContent + b.parentElement.textContent)));
  await sheet().locator(".sr-row").first().click(); await p.waitForTimeout(700); await shot("line-odd"); await sheet().locator('[data-chips="ip"] [data-value="0"]').click(); await p.locator(".sheet-foot .btn").last().click(); await p.waitForTimeout(700);
  assert.match(await text(".sheet"), /All 8 fields read/); await p.keyboard.press("Escape"); await p.waitForTimeout(500); const d = p.getByRole("button", { name: /^Discard/ }); if (await d.count()) await d.last().click(); await p.waitForTimeout(600);
});
test("the whole report as a PDF: every figure on every field is right", async () => {
  await p.evaluate(async () => { const { session } = await import("./js/services/session.js"); const { listRecords, updateRecord } = await import("./js/services/records.js"); const id = session.farm().space.id; const f = (await listRecords(id, "fields")).find((x) => x.name === "Low field"); updateRecord(id, "fields", f, { fieldNo: "3/041/022/4" }); });
  const before = (await fields()).length; await open(); await add([{ name: "report.pdf", mimeType: "application/pdf", buffer: asPdf([pics.letter, pics.sum, pics.det]) }]);
  const t = await text(".sheet"); assert.match(t, /8 fields read/); assert.match(t, /checked against each other/); assert.match(t, /1 page with no results table was passed over/); await shot("pages");
  await p.locator(".sheet-foot .btn").last().click(); await p.waitForTimeout(900); const c = await text(".sheet"); assert.match(c, /All 8 fields read/); assert.match(c, /Goes on Low field/); await shot("check"); assert.equal(await p.inputValue('.sheet [name="date"]'), "2026-11-03");
  await sheet().locator(".sr-row").nth(1).click(); await p.waitForTimeout(700); await shot("line"); await p.locator(".sheet-foot .btn").last().click(); await p.waitForTimeout(700);
  await p.locator(".sheet-foot .btn").last().click(); await p.waitForTimeout(1200); const all = await fields(); assert.equal(all.length, before + 7);
  for (const f of fakeFields) { const s = all.find((x) => x.fieldNo === f.no)?.soil; assert.ok(s, f.no); const a = (x) => (x === "" ? null : x);
    assert.deepEqual({ p: s.p, k: s.k, s: s.s, ph: s.ph, P: s.pMg, K: s.kMg, S: s.sMg, mg: s.mgMg, ca: s.caMg, som: s.som, peat: s.peat, lab: s.lab, env: s.env, lime: s.advice.lime, p2o5: s.advice.p2o5, k2o: s.advice.k2o, so3: s.advice.so3 }, { p: f.ip, k: f.ik, s: f.is, ph: f.ph, P: f.p, K: f.k, S: f.s, mg: f.mg, ca: f.ca, som: f.som, peat: f.ground === "PEATY", lab: f.lab, env: f.env, lime: a(f.lime), p2o5: a(f.p2o5), k2o: a(f.k2o), so3: a(f.so3) }, f.no); }
});
test("the field plan uses it: lime an acre, the potash advice and the codes", async () => {
  const t = await text(); assert.match(t, /022\/15 \(1.5 t\/ac\)/); assert.match(t, /Slurry first\s+022\/2, 022\/12, 022\/1\n/); assert.match(t, /022\/11[\s\S]{0,40}lab advises no fertiliser or lime/); await shot("plan", { fullPage: true }); await p.click('.fp-row:has-text("022/2")'); await p.waitForTimeout(700); const s = await text(".sheet"); assert.match(s, /Lime\s*1 t an acre/); assert.match(s, /24 units an acre/); assert.match(s, /Code G/); await shot("field");
  await sheet().locator("[data-soil]").click(); await p.waitForTimeout(900); await sheet().locator(".sr-all summary").click(); await p.waitForTimeout(200); assert.match(await text(".sheet"), /34.7%/); await shot("soil"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []);
});
