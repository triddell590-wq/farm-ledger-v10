// BCRS traffic lights and the coloured Groups screen (Tom, 25 Dec).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const text = async (p) => (await p.locator(".screen:last-child").textContent()).replace(/\s+/g, " ");
const shot = async (p, n, full = true) => { if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/lights-${n}.png`, fullPage: full }); };

test("lights on Today, Finishing, Herd, the animal and Groups agree, and tapping one filters", async () => {
  const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await H.signUp(p, { email: "lights@x.test" }); await H.onboard(p, { types: ["beef"] }); const lid = await seedBeef(p);
  // four known ages, whatever the day: the limit is set to 26 months for this herd
  const ids = await p.evaluate(async (lid) => {
    const R = await import("./js/services/records.js"); const { addMonths, addDays, todayStr } = await import("./js/core/dates.js"); const T = todayStr();
    await R.setMeta(lid, "settings", { bcrsMonths: 26 });
    const g = (await R.listRecords(lid, "groups")).find((x) => x.name === "Shed 2 finishers");
    const fin = (await R.listRecords(lid, "animals")).filter((a) => a.groupId === g.id && !/^UK 3/.test(a.tag));
    const dob = [addMonths(addDays(T, 20), -26), addMonths(addDays(T, 90), -26), addMonths(addDays(T, 45), -30), addMonths(T, -32), addMonths(addDays(T, 200), -26)];
    for (let i = 0; i < fin.length; i++) await R.updateRecord(lid, "animals", fin[i], { dob: dob[i] });
    for (const a of (await R.listRecords(lid, "animals")).filter((x) => x.groupId !== g.id && !["Cow"].includes(x.sex) && !x.stockBull)) await R.updateRecord(lid, "animals", a, { dob: addDays(T, -200) });
    return { g: g.id, fin: fin.map((a) => a.id) };
  }, lid);
  const counts = (sel) => p.locator(`.screen:last-child ${sel} .tl-box b`).allTextContents();
  await H.go(p, `/l/${lid}`); await H.settle(p, 700);
  assert.deepEqual(await counts("[data-lights]"), ["1", "1", "1"]); await shot(p, "today");
  await p.locator("[data-lights] .tl-red").click(); await H.settle(p, 600);
  assert.equal(await p.locator(".finish-row").count(), 1); assert.match(await text(p), /over BCRS, processor still open/);
  await p.locator('[data-light="red"]').click(); await H.settle(p, 300);
  assert.equal(await p.locator(".finish-row").count(), 6); assert.match(await text(p), /Over both age limits/); await shot(p, "finishing");
  await H.go(p, `/l/${lid}/animal/${ids.fin[0]}`); await H.settle(p, 500); assert.match(await p.locator(".pill.tl-green").textContent(), /BCRS · \d+ days left/); await shot(p, "animal", false);
  await H.go(p, `/l/${lid}/groups`); await H.settle(p, 600); await shot(p, "groups");
  assert.equal(await p.locator(".screen:last-child .tl-box").count(), 0); // the list only says the one thing that needs attention
  assert.equal(await p.locator(".grp-row.kind-finisher .grp-flag").count(), 1); assert.equal((await p.locator(".grp-row.kind-finisher .grp-flag").textContent()).trim(), "2 over BCRS age"); // one over BCRS, one over both limits
  assert.equal((await p.locator(".grp-row.kind-finisher .grp-n").textContent()).trim().split(" ")[0], "6");
  await p.locator(".grp-row.kind-finisher").click(); await H.settle(p, 600); assert.match(p.url(), new RegExp(`/groups/${ids.g}$`)); await shot(p, "group");
  assert.deepEqual(await counts(".tl-strip"), ["1", "1", "1"]); assert.match(await text(p), /1 more is over both age limits/);
  const order = await p.locator(".screen:last-child .group-label").allTextContents(); assert.deepEqual(order.map((x) => x.trim()).filter((x) => x !== "Money a day"), ["BCRS age", "Feed a day", "Total so far, whole group", "Cattle"]);
  const over = await p.evaluate(() => [...document.querySelectorAll(".grp-table, .tl-box, .grp-band, .grp-acts .btn")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)); assert.deepEqual(over, []);
  await p.setViewportSize({ width: 360, height: 780 }); await H.settle(p, 300); await shot(p, "groups-360");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await p.emulateMedia({ colorScheme: "dark" }); await H.settle(p, 300); await shot(p, "groups-dark"); await p.emulateMedia({ colorScheme: "light" });
  await p.locator(".screen:last-child .tl-amber").click(); await H.settle(p, 600);
  assert.equal(await p.locator(".animal-row").count(), 1); assert.match(await p.locator(".animal-row").textContent(), /BCRS · \d+ weeks left/); await shot(p, "herd");
  await p.locator('[data-clear="light"]').click(); await H.settle(p, 300); assert.equal(await p.locator(".animal-row").count(), 6);
  await p.locator("[data-filter]").click(); await H.settle(p, 400); await p.locator('.sheet [data-light="green"]').click(); await H.settle(p, 300);
  assert.match(await p.locator(".sheet [data-done]").textContent(), /Show 1/); await shot(p, "filter", false);
  assert.deepEqual(errors, []); await p.context().close();
});
