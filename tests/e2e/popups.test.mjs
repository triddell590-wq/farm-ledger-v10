// Every pop-up in the + menu (Tom, 26 Dec): close to one screen when it opens, nothing cut off at the side,
// and whatever stops a save is in view, never inside the folded More details.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const LISTS = new Set(["weigh:beef", "check:pigs", "readings:pigs"]); // choosing from a list of cattle or rooms: that scrolls
for (const type of ["beef", "dairy", "sheep", "pigs", "layers", "broilers"]) {
  test(`${type}: every pop-up opens at about one screen`, async () => {
    const demo = ["beef", "dairy", "sheep"].includes(type); let p;
    const lidOf = () => p.evaluate(async (t) => (await import("./js/services/session.js")).session.sectorLedgers().find((l) => l.type === t).id, type);
    if (demo) { p = await H.phone(env, { query: "&demo=1", hash: "/farm/today" }); await p.waitForTimeout(1500); }
    else { p = await H.phone(env, { verified: true }); await H.signUp(p, { email: `all-${type}@x.test` }); await H.onboard(p, { types: [type] }); await Object.values(await import(`./${type}-seed.mjs`)).find((f) => typeof f === "function" && /^seed/.test(f.name))(p); }
    const errors = []; p.on("pageerror", (e) => errors.push(String(e))); const lid = await lidOf(); const today = `/l/${lid}/today`; await H.go(p, today); await H.settle(p, 500);
    const open = async () => { await p.locator(".fab").click(); await p.waitForTimeout(350); const m = p.locator(".sheet [data-more]"); if (await m.count()) await m.click(); };
    await open(); const ids = await p.evaluate(() => [...document.querySelectorAll(".sheet [data-q]")].map((b) => b.dataset.q)); const long = [];
    for (const id of ids) {
      if (!(await p.locator(".sheet [data-q]").count())) await open();
      await p.locator(`.sheet [data-q="${id}"]`).click(); await p.waitForTimeout(550);
      if (!(await p.locator(".sheet").count())) { await H.go(p, today); await H.settle(p, 300); continue; }
      if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/pop-${type}-${id}.png` });
      const m = await p.evaluate(() => { const s = [...document.querySelectorAll(".sheet")].pop(), b = s.querySelector(".sheet-body"); const B = b.getBoundingClientRect(); return { r: b.scrollHeight / b.clientHeight, side: [...b.querySelectorAll("input,select,.chip")].filter((e) => e.offsetParent && !(e.matches(".chip") && /auto|scroll/.test(getComputedStyle(e.parentElement).overflowX))).filter((e) => { const c = e.getBoundingClientRect(); return c.left < B.left - 1 || c.right > B.right + 1; }).map((e) => e.name || e.textContent.trim()) }; });
      if (m.r > 1.25 && !LISTS.has(`${id}:${type}`)) long.push(`${id} ${m.r.toFixed(2)}`); if (m.side.length) long.push(`${id} cut off: ${m.side.join()}`);
      await p.evaluate(() => document.querySelectorAll(".sheet-layer").forEach((l) => l.replaceChildren())); await p.evaluate(() => { location.hash = "#/farm/today"; }); await p.waitForTimeout(150); await H.go(p, today); await p.waitForTimeout(150);
      if (await p.locator(".sheet").count()) { await p.reload(); await p.waitForTimeout(1200); }
    }
    assert.deepEqual(long, []); assert.deepEqual(errors, []); await p.context().close();
  });
}
