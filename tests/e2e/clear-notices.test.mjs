// Clearing notices, and beef herds that don't breed (Tom, 24 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";

let env, p, lid;
before(async () => {
  env = await H.setup(); p = await H.phone(env); await H.signUp(p); await H.onboard(p, { types: ["beef"] });
  lid = await seedBeef(p); await H.go(p, "/farm/more"); await H.go(p, "/farm/today"); await H.settle(p, 1800);
});
after(() => env.close());
const titles = (sel) => p.locator(`${sel} .a-title`).allTextContents();
const cleared = () => p.evaluate(() => [...window.__fl.store.raw.values()].filter((v) => v && v.kind === "cleared").length);

test("Clear on Beef Today: the card goes, stays gone after moving about, and Undo brings it back", async () => {
  await H.go(p, `/l/${lid}/today`); await H.settle(p, 600);
  const first = (await titles("[data-alerts] .alert"))[0]; const card = () => p.locator(".screen .alert", { hasText: first });
  await p.screenshot({ path: `${H.SCREENS}clear-beef-today.png` });
  await card().getByRole("button", { name: /^Clear/ }).click(); await H.settle(p, 500);
  assert.equal(await card().count(), 0); assert.equal(await cleared(), 1);
  await p.locator(".toast button", { hasText: "Undo" }).click(); await H.settle(p, 500);
  assert.equal(await card().count(), 1); assert.equal(await cleared(), 0);
  await card().getByRole("button", { name: /^Clear/ }).click(); await H.settle(p, 400);
  await H.go(p, `/l/${lid}/herd`); await H.go(p, `/l/${lid}/today`); await H.settle(p, 400);
  assert.equal(await card().count(), 0);
  await H.go(p, "/farm/today"); await H.settle(p, 1200); assert.ok(!(await titles("[data-alerts] .alert")).includes(first));
  await H.go(p, "/notifications"); await H.settle(p, 1200); assert.ok(!(await titles(".nc-item")).includes(first));
  assert.deepEqual(p.errors, []);
});
test("Clear on Farm Today and inside the open list", async () => {
  await H.go(p, "/farm/today"); await H.settle(p, 1200);
  const before = await titles("[data-alerts] .alert"); assert.ok(before.length);
  await p.locator("[data-alerts] .alert [data-clear-notice]").first().click(); await H.settle(p, 500);
  assert.ok(!(await titles("[data-alerts] .alert")).includes(before[0]));
  await p.locator("[data-alerts] > .text-btn").click(); await H.settle(p, 500);
  const n = await p.locator(".sheet .alert:visible").count(); assert.ok(n >= 1);
  await p.locator(".sheet .alert:visible [data-clear-notice]").first().click(); await H.settle(p, 400);
  assert.equal(await p.locator(".sheet .alert:visible").count(), n - 1);
  await p.locator(".sheet [data-sheet-cancel]").first().click(); await H.settle(p, 500);
  assert.deepEqual(p.errors, []);
});
test("Needs attention: clear one, then clear all but the late legal jobs, with Undo; the job stays in To do", async () => {
  await H.go(p, "/notifications"); await H.settle(p, 1500);
  const all = p.locator(".nc-item"); const n = await all.count();
  await p.screenshot({ path: `${H.SCREENS}clear-centre.png` });
  await p.locator(".nc-clear:visible").first().click(); await H.settle(p, 900);
  assert.equal(await all.count(), n - 1); assert.equal(await p.evaluate(() => location.hash), "#/notifications", "clearing doesn't open the notice");
  await p.locator("[data-clear-all]").click(); await H.settle(p, 900);
  const left = await p.locator(".nc-row").evaluateAll((els) => els.map((e) => JSON.parse(e.querySelector("[data-clear-notice]").dataset.clearNotice)));
  assert.ok(left.every((f) => f.legal && f.level === "late"), JSON.stringify(left));
  await p.locator(".toast button", { hasText: "Undo" }).click(); await H.settle(p, 900);
  assert.equal(await all.count(), n - 1);
  await p.locator("[data-clear-all]").click(); await H.settle(p, 900);
  await H.go(p, `/l/${lid}/today`); assert.ok(await p.locator("[data-tasks] .task").count() >= 1);
  assert.deepEqual(p.errors, []);
});
test("Herd settings: store and finishing only → no Breeding tab, tiles, notices or + entries; back on again", async () => {
  const tabs = () => p.locator(".tabbar a, .tabbar button").allTextContents();
  const pick = async (names) => {
    await H.go(p, `/l/${lid}/more/settings`); await H.settle(p, 400);
    for (const c of await p.locator("[data-chips=beefTypes] .chip").all()) { const on = (await c.getAttribute("aria-checked")) === "true"; const want = names.includes((await c.textContent()).trim()); if (on !== want) await c.click(); }
    await p.screenshot({ path: `${H.SCREENS}clear-settings.png` });
    await p.locator("[data-save] .btn").click(); await H.settle(p, 1200);
  };
  assert.ok((await tabs()).join().includes("Breeding"));
  await pick(["Store", "Finishing"]);
  assert.ok(!(await tabs()).join().includes("Breeding"), "gone straight after saving");
  await H.go(p, `/l/${lid}/today`); await H.settle(p, 500);
  await p.screenshot({ path: `${H.SCREENS}clear-finishing-today.png`, fullPage: true });
  const text = await p.locator(".screen").last().innerText();
  assert.doesNotMatch(text, /bulling|serve by|breeding|Suckler Cow|heat/i); assert.match(text, /Silage|Finishing/);
  await p.locator(".fab").click(); await H.settle(p, 400);
  await p.getByRole("button", { name: "Something else…" }).click().catch(() => {}); await H.settle(p, 200);
  const entries = (await p.locator(".share-tile").allTextContents()).join("|"); assert.doesNotMatch(entries, /Bull in|Scan result/); assert.match(entries, /Calving/);
  await p.keyboard.press("Escape"); await H.settle(p, 400);
  // saving targets with the breeding boxes hidden keeps what was there
  await H.go(p, `/l/${lid}/targets`); assert.equal(await p.getByText("Calving season").count(), 0);
  await p.locator("[data-save]").click(); await H.settle(p, 400);
  const ms = await p.evaluate(async (l) => (await import("./js/services/records.js")).getMeta(l, "settings"), lid);
  assert.ok(ms.calvingSeason && ms.gestation.CH > 200 && ms.heiferServeKg);
  for (const r of ["herd", "paperwork", "tools", "groups"]) await H.go(p, `/l/${lid}/${r}`);
  await pick(["Suckler", "Finishing"]); assert.ok((await tabs()).join().includes("Breeding"));
  await H.go(p, `/l/${lid}/breeding/heifers`); assert.deepEqual(p.errors, []);
});
