// Every ledger has a Money tab, and one entry shows in both places: its ledger and the whole
// farm's Money, whichever it was typed into (Tom, 24 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env, p; const errors = []; let L = {};
const TYPES = ["beef", "sheep", "dairy", "pigs", "layers", "broilers"];
const text = async () => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
const sheet = () => p.locator(".sheet").last();
const save = async () => { await sheet().locator(".sheet-foot .btn").click(); await H.settle(p, 700); };
before(async () => {
  env = await H.setup(); p = await H.phone(env, { verified: true }); p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: "money-all@x.test" }); await H.onboard(p, { types: TYPES });
  L = await p.evaluate(() => Object.fromEntries(window.__fl.session.sectorLedgers().map((l) => [l.type, { id: l.id, name: l.name }])));
});
after(async () => { await env.close(); });

test("Overview → Money asks which part of the farm; the entry is on the overview and in that ledger only", async () => {
  await H.go(p, "/farm/money");
  for (const [i, t] of TYPES.entries()) {
    await p.locator(".fab").click(); await H.settle(p, 300);
    await sheet().locator("[name=amount]").fill(`${100 + i}.25`); await sheet().locator("[name=note]").fill(`Bill for ${t}`);
    assert.match(await sheet().locator(".sheet-foot").textContent(), /Choose which part of the farm/);
    await sheet().locator("[name=ledgerId]").selectOption(L[t].id); await save();
  }
  const o = await text(); for (const [i, t] of TYPES.entries()) assert.match(o, new RegExp(`Bill for ${t}.*${100 + i}\\.25`));
  for (const [i, t] of TYPES.entries()) {
    const other = TYPES[(i + 1) % 6];
    await H.go(p, `/l/${L[t].id}`); await H.settle(p, 300);
    await p.locator(".tabbar .tab", { hasText: "Money" }).click(); await H.settle(p, 700);
    const m = await text(); assert.match(m, new RegExp(`Bill for ${t}`), t); assert.match(m, new RegExp(`${100 + i}\\.25`)); assert.doesNotMatch(m, new RegExp(`Bill for ${other}`));
    assert.equal(await p.locator(".screen:last-child .back-link").count(), 0, `${t}: a tab has no back link`);
    assert.equal(await p.locator(".screen:last-child h1").first().textContent(), "Money");
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/money-${t}.png`, fullPage: true });
  }
  assert.deepEqual(errors, []);
});

test("added, changed and removed in a ledger: the overview follows", async () => {
  await H.go(p, `/l/${L.dairy.id}/money`); await H.settle(p, 500);
  await p.locator(".fab").click(); await H.settle(p, 300); assert.equal(await sheet().locator("[name=ledgerId]").count(), 0, "already in the ledger: nothing to choose");
  await sheet().locator("[name=amount]").fill("77.10"); await sheet().locator("[name=note]").fill("Parlour liners"); await save();
  assert.match(await text(), /Parlour liners/);
  await H.go(p, "/farm/money"); await H.settle(p, 400); assert.match(await text(), /Parlour liners/);
  await p.locator(".screen:last-child [data-i]", { hasText: "Parlour liners" }).click(); await H.settle(p, 400);
  await sheet().locator("[name=amount]").fill("88.20"); await save(); assert.match(await text(), /88\.20/);
  await H.go(p, `/l/${L.dairy.id}/money`); await H.settle(p, 500); assert.match(await text(), /88\.20/); assert.doesNotMatch(await text(), /77\.10/);
  // a change made elsewhere (another phone) shows without leaving the page
  await p.evaluate(async (lid) => { const { listRecords, softDelete } = await import("./js/services/records.js"); const r = (await listRecords(lid, "finance")).find((x) => x.note === "Parlour liners"); await softDelete(lid, "finance", r.id); }, L.dairy.id);
  await H.settle(p, 600); assert.doesNotMatch(await text(), /Parlour liners/);
  assert.deepEqual(errors, []);
});

test("the + on the farm's front page offers money for any part of the farm; shared costs stay with the farm", async () => {
  await H.go(p, "/farm/today"); await H.settle(p, 500); await p.locator(".fab").click(); await H.settle(p, 400);
  await p.locator('[data-l="money"]').click(); await H.settle(p, 700);
  await sheet().locator("[name=amount]").fill("55.55"); await sheet().locator("[name=note]").fill("Broiler shavings"); await sheet().locator("[name=ledgerId]").selectOption(L.broilers.id); await save();
  await H.go(p, `/l/${L.broilers.id}/money`); await H.settle(p, 500); assert.match(await text(), /Broiler shavings/);
  await H.go(p, "/farm/money"); await H.settle(p, 400); assert.match(await text(), /Broiler shavings/);
  assert.deepEqual(errors, []);
});

test("tab names fit on a phone, seven tabs included", async () => {
  for (const w of [390, 375, 360]) { await p.setViewportSize({ width: w, height: 800 });
    for (const t of TYPES) { await H.go(p, `/l/${L[t].id}/money`); await H.settle(p, 200);
      const cut = await p.locator(".tabbar .tab span").evaluateAll((s) => s.filter((x) => x.scrollWidth > x.clientWidth || x.getBoundingClientRect().right > (x.closest(".tab").nextElementSibling?.querySelector("span")?.getBoundingClientRect().left ?? innerWidth)).map((x) => `${x.textContent} ${x.scrollWidth}>${x.clientWidth}`));
      if (process.env.SHOT_DIR && t === "dairy") await p.locator(".tabbar").screenshot({ path: `${process.env.SHOT_DIR}/tabs-${w}.png` });
      assert.deepEqual(cut, [], `${t} at ${w}`); } }
});
