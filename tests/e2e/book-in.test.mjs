// Book in (Tom, 30 Dec): pressing it gives everything needed to send cattle to the abattoir. The MC2 filled in as
// DAERA has it, the food chain page, the checks, what to do in order, then off the farm and waiting for the kill sheet.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const recs = (p, lid, c) => p.evaluate(async ([l, c]) => (await (await import("./js/services/records.js")).listRecords(l, c)).filter((r) => !r.deleted), [lid, c]);
const text = async (l) => (await l.textContent()).replace(/\s+/g, " ").trim();
const shot = async (p, n, full = true) => { if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/book-${n}.png`, fullPage: full }); };
const start = async (email) => { const p = await H.phone(env, { verified: true }); const errors = []; p.on("pageerror", (e) => errors.push(String(e))); await H.signUp(p, { email }); await H.onboard(p, { types: ["beef"] }); return { p, errors, lid: await seedBeef(p) }; };

test("book in from Finishing: withdrawal stops it, then the papers, the steps, gone, DAERA told, kill sheet", { timeout: 180000 }, async () => {
  const { p, errors, lid } = await start("book@x.test"); const s = p.locator(".sheet").last(); const foot = s.locator(".sheet-foot .btn"); const scr = p.locator(".screen:last-child"); const plus = (n) => p.evaluate(async (n) => { const d = await import("./js/core/dates.js"); return d.addDays(d.todayStr(), n); }, n);
  const T = await plus(0), day = await plus(3); const animals = await recs(p, lid, "animals"); const by = (no) => animals.find((a) => a.tag.includes(` ${no} `));
  await H.go(p, `/l/${lid}/finishing`); await H.settle(p, 700); await scr.locator(`[data-book="${by("0108").id}"]`).click(); await H.settle(p, 600);
  assert.equal((await foot.textContent()).trim(), "Choose the factory"); await shot(p, "sheet-blank", false);
  const fit = await p.evaluate(() => { const b = [...document.querySelectorAll(".sheet .sheet-body")].pop(); return [b.scrollHeight / b.clientHeight, b.scrollWidth <= b.clientWidth]; }); assert.ok(fit[0] <= 1.05, `fits one screen: ${fit[0]}`); assert.equal(fit[1], true);
  await s.locator("[name=place]").selectOption({ label: "Dunbia Dungannon" }); await s.locator("[name=date]").fill(day); await H.settle(p, 300);
  // 0108 had Draxxin last week: it can't go, and the way out is one tap
  assert.match(await text(s.locator("[data-check-wd]")), /0108.* is in withdrawal until/); assert.equal((await foot.textContent()).trim(), "In withdrawal that day"); await shot(p, "sheet-withdrawal", false);
  await s.locator(".pick-row").first().click(); await H.settle(p, 500); const pick = p.locator(".sheet").last();
  await p.evaluate(async ([a, b]) => { for (const id of [a, b]) [...document.querySelectorAll(".sheet")].pop().querySelector(`[data-aid="${id}"]`)?.click(); }, [by("0111").id, by("0112").id]); await H.settle(p, 300); await pick.locator(".sheet-foot .btn").click(); await H.settle(p, 500);
  await s.locator("[data-off]").click(); await H.settle(p, 300); assert.match(await text(s.locator(".pick-val")), /^2 selected/); assert.equal((await foot.textContent()).trim(), "Book in and see the papers");
  await s.locator("[name=haulier]").fill("J Haulier"); await s.locator('[data-check="far"]').click(); await s.locator("[name=depart]").fill("07:30"); await s.locator("[name=duration]").fill("2 hours");
  assert.match(await text(s.locator("[data-detsum]")), /Still needs your phone/); await shot(p, "sheet-full", false); await foot.click(); await H.settle(p, 900);
  const load = (await recs(p, lid, "loads"))[0]; assert.match(p.url(), new RegExp(`/load/${load.id}$`)); assert.equal(load.factory.address, "Granville Industrial Estate, Dungannon, Co Tyrone, BT70 1NJ"); assert.deepEqual([...load.ids].sort(), [by("0111").id, by("0112").id].sort());
  assert.ok(await p.evaluate(async () => { const { session } = await import("./js/services/session.js"); const R = await import("./js/services/records.js"); return (await R.listRecords(session.farm().space.id, "contacts")).some((c) => c.name === "Dunbia Dungannon" && c.kind === "Processor" && c.phone); }), "factory kept in Contacts");
  // the load says what's missing, and it's filled in once
  assert.match(await text(scr), /Not ready to go yet/); assert.match(await text(scr.locator("[data-check-form]")), /Your phone number/); await shot(p, "load");
  await scr.locator('[data-check-form] [data-act="details"]').click(); await H.settle(p, 500); await s.locator("[name=myTel]").fill("028 7000 0000"); await foot.click(); await H.settle(p, 800); assert.equal(await scr.locator("[data-check-form]").count(), 0);
  // the MC2 as DAERA has it
  await scr.locator('[data-act="mc2"]').click(); await H.settle(p, 500); const mc = await text(s.locator(".dbk.mc2")); await shot(p, "mc2", false);
  for (const w of [/NOTIFICATION OF CATTLE MOVEMENT/, /Herd No\. 123456/, /TOM RIDDELL/, /DUNBIA DUNGANNON/, /028 7000 0000/, /J HAULIER/, /07:30/, /2 HOURS/, /I\/We hereby notify DAERA that the 2/, new RegExp(day.split("-").reverse().join("/")), /not a valid MC2/]) assert.match(mc, w); assert.doesNotMatch(mc, /£|undefined|NaN|null/);
  assert.equal((await s.locator(".mc-ids tbody tr").first().locator("td").allTextContents()).slice(0, 14).join(""), by("0111").tag.replace(/\s/g, "") < by("0112").tag.replace(/\s/g, "") && load.ids[0] === by("0111").id ? by("0111").tag.replace(/\s/g, "") : by("0112").tag.replace(/\s/g, ""));
  const printed = await p.evaluate(async () => { const o = window.print; let h = ""; window.print = () => { h = document.querySelector(".print-float").innerHTML; }; [...document.querySelectorAll(".sheet")].pop().querySelector(".sheet-foot .btn").click(); await new Promise((r) => setTimeout(r, 300)); window.print = o; return h; }); assert.match(printed, /mc2/); await H.settle(p, 1700);
  await s.locator("[data-sheet-cancel]").click(); await H.settle(p, 400);
  // the food chain questions: nothing answered for him
  await scr.locator('[data-act="fci"]').click(); await H.settle(p, 500); assert.equal((await foot.textContent()).trim(), "Answer all four"); assert.equal(await s.locator(".chip[aria-checked=true]").count(), 0); await shot(p, "fci", false);
  for (const [k, v] of [["observed", "yes"], ["sick", "no"], ["restricted", "no"], ["samples", "no"]]) await s.locator(`[data-chips=${k}] [data-value=${v}]`).click();
  assert.match(await text(s.locator("[data-part]")), /Part I: sign and date/); await foot.click(); await H.settle(p, 700); assert.match(await text(scr), /sign Part I\./);
  await scr.locator('[data-act="fci-page"]').click(); await H.settle(p, 400); assert.match(await text(s), /The herd is not under restriction for animal health or other reasons/); await s.locator("[data-sheet-cancel]").click(); await H.settle(p, 400);
  for (const k of ["rang", "given"]) { await scr.locator(`[data-tick=${k}]`).click(); await H.settle(p, 300); } await scr.locator("[name=serial]").fill("V1234567"); await scr.locator("[name=serial]").dispatchEvent("change"); await H.settle(p, 500);
  assert.match(await text(scr), /Nothing stopping them going/); await shot(p, "load-ready"); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // the bits round about know they're booked
  await H.go(p, `/l/${lid}/finishing`); await H.settle(p, 600); assert.match(await text(scr.locator(".load-card")), /Dunbia Dungannon.*2 cattle booked in/); await shot(p, "finishing");
  await H.go(p, `/l/${lid}/animal/${by("0111").id}`); await H.settle(p, 500); assert.match(await text(scr), /Booked in: Dunbia Dungannon/); await shot(p, "animal", false);
  // a second press offers the load that's there
  await H.go(p, `/l/${lid}/animal/${by("0113") ? by("0113").id : by("0600")?.id || animals.find((a) => /^UK 3/.test(a.tag)).id}`); await H.settle(p, 500); await scr.locator("[data-bookin]").click(); await H.settle(p, 500); assert.match(await text(s), /Book in to which load\?.*Dunbia Dungannon/); await shot(p, "which-load", false); await s.locator("[data-sheet-cancel]").first().click(); await H.settle(p, 400);
  // gone: off the farm, not yet told, kill sheet awaited
  await H.go(p, `/l/${lid}/load/${load.id}`); await H.settle(p, 600); await scr.locator('[data-act="gone"]').click(); await H.settle(p, 500); assert.equal(await s.locator("[name=date]").inputValue(), T); await shot(p, "gone-sheet", false); await foot.click(); await H.settle(p, 900);
  const mv = (await recs(p, lid, "movements")).find((m) => m.loadId === load.id); assert.equal(mv.nifaisNotified, null, "the factory doesn't notify for you"); assert.equal(mv.mc2Serial, "V1234567"); assert.equal(mv.animalIds.length, 2);
  assert.ok((await recs(p, lid, "animals")).filter((a) => load.ids.includes(a.id)).every((a) => a.offDate === T)); const sale = (await recs(p, lid, "sales")).find((x) => x.loadId === load.id); assert.equal(sale.awaitingKillSheet, true); assert.match(await text(scr), /white page still has to go to DAERA/); await shot(p, "load-gone");
  await H.go(p, `/l/${lid}/today`); await H.settle(p, 600); const td = await text(p.locator("body")); assert.match(td, /Add the kill sheet for/); assert.match(td, /2 moved off to Dunbia Dungannon/);
  await H.go(p, `/l/${lid}/load/${load.id}`); await H.settle(p, 500); await scr.locator("[data-tick=told]").click(); await H.settle(p, 600); assert.equal((await recs(p, lid, "movements")).find((m) => m.id === mv.id).nifaisNotified, T); assert.match(await text(scr), /DAERA has been told/);
  await H.go(p, `/l/${lid}/paperwork/movements`); await H.settle(p, 600); assert.match(await text(scr), /V1234567/);
  await H.go(p, `/l/${lid}/sale/${sale.id}`); await H.settle(p, 500); assert.match(await text(scr), /MC2 and food chain papers/);
  assert.deepEqual(errors, []); await p.context().close();
});

test("NIFAIS Online and a TB restricted herd: told before they leave, Part II filled in, the factory warned; cancel puts them back", { timeout: 120000 }, async () => {
  const { p, errors, lid } = await start("book2@x.test"); const s = p.locator(".sheet").last(); const foot = s.locator(".sheet-foot .btn"); const scr = p.locator(".screen:last-child");
  await p.evaluate(async (l) => { const R = await import("./js/services/records.js"); await R.setMeta(l, "settings", { registerMode: "nifais", tbStatus: "restricted" }); }, lid);
  const a = (await recs(p, lid, "animals")).find((x) => x.tag.includes(" 0111 ")); const day = await p.evaluate(async () => { const d = await import("./js/core/dates.js"); return d.addDays(d.todayStr(), 1); });
  await H.go(p, `/l/${lid}/animal/${a.id}`); await H.settle(p, 600); await scr.locator("[data-bookin]").click(); await H.settle(p, 600);
  await s.locator("[name=place]").selectOption("new"); await s.locator("[name=fname]").fill("Made-up Meats"); await s.locator("[name=date]").fill(day); assert.equal(await s.locator("[data-seg=how] [aria-checked=true]").getAttribute("data-value"), "online");
  await s.locator("[data-seg=by] [data-value=seller]").click(); await s.locator("[data-details] summary").click(); await s.locator("[name=address]").fill("1 Test Road, Newry, BT34 2PD"); await s.locator("[name=tel]").fill("028 3000 0000"); await s.locator("[name=herdNo]").fill("999999"); await s.locator("[name=myTel]").fill("028 7000 0000"); await foot.click(); await H.settle(p, 900);
  const t = await text(scr); assert.match(t, /Before they leave the farm/); assert.match(t, /Factory's herd number\s*999999/); assert.match(t, /First half of its postcode\s*BT34/); assert.match(t, /Your herd is restricted for TB/); assert.match(t, /Details|Nothing stopping/); await shot(p, "online");
  await scr.locator('[data-act="fci"]').click(); await H.settle(p, 500); assert.equal(await s.locator("[data-chips=restricted] [aria-checked=true]").getAttribute("data-value"), "yes");
  for (const [k, v] of [["observed", "yes"], ["sick", "no"], ["samples", "no"]]) await s.locator(`[data-chips=${k}] [data-value=${v}]`).click(); assert.match(await text(s.locator("[data-part]")), /Part II\. Tell the factory and its vet/); await shot(p, "fci-restricted", false); await foot.click(); await H.settle(p, 700);
  await scr.locator('[data-act="fci-page"]').click(); await H.settle(p, 400); const page = await text(s.locator(".dbk.fci")); assert.ok(page.includes(a.tag.replace(/\s/g, ""))); assert.match(page, /TB: herd restricted, moving direct to slaughter/); await s.locator("[data-sheet-cancel]").click(); await H.settle(p, 400);
  await scr.locator('[data-act="cancel"]').click(); await H.settle(p, 400); await p.getByRole("button", { name: "Cancel the load" }).click(); await H.settle(p, 700); assert.equal((await recs(p, lid, "loads")).length, 0); assert.match(p.url(), /finishing$/); assert.equal((await recs(p, lid, "animals")).find((x) => x.id === a.id).status, "onFarm");
  assert.deepEqual(errors, []); await p.context().close();
});
