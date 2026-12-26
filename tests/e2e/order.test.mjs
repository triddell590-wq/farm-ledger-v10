// Tom, 26 Dec, stage 3: every ledger's first screen runs warnings, jobs, figures, money; the + menu
// is headed; the + button steps aside while you read down; list rows show one key figure.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });
const HOME = { beef: "today", dairy: "milking", sheep: "flock", pigs: "week", layers: "today", broilers: "crop" };
for (const type of Object.keys(HOME)) {
  test(`${type}: jobs come before money, and nothing is lost from the + menu`, async () => {
    const demo = ["beef", "dairy", "sheep"].includes(type); let p;
    if (demo) { p = await H.phone(env, { query: "&demo=1", hash: "/farm/today" }); await p.waitForTimeout(1500); }
    else { p = await H.phone(env, { verified: true }); await H.signUp(p, { email: `ord-${type}@x.test` }); await H.onboard(p, { types: [type] }); await Object.values(await import(`./${type}-seed.mjs`)).find((f) => typeof f === "function" && /^seed/.test(f.name))(p); }
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    const lid = await p.evaluate(async (t) => (await import("./js/services/session.js")).session.sectorLedgers().find((l) => l.type === t).id, type);
    await H.go(p, `/l/${lid}/${HOME[type]}`); await H.settle(p, 700);
    const y = await p.evaluate(() => { const s = [...document.querySelectorAll(".screen")].pop(); const top = (n) => n && n.getBoundingClientRect().top + scrollY;
      const label = (re) => [...s.querySelectorAll("h2, .mc-title, .label, .card, .t-strong")].find((n) => re.test(n.textContent.trim()));
      return { jobs: top(s.querySelector("[data-tasks]") || label(/^To do/)), alert: top(s.querySelector(".alert")), money: top(label(/^(Feed cost and margin|Milk margin|Money ·|Margin a pig|Money this month|Money per crop)/)) }; });
    assert.ok(y.money, "the money card is still there");
    if (y.jobs) assert.ok(y.jobs < y.money, "jobs above money"); if (y.alert) assert.ok(y.alert < y.money, "warnings above money"); if (y.alert && y.jobs && type !== "broilers") assert.ok(y.alert < y.jobs, "warnings above jobs");
    // the + steps aside going down, and comes back going up
    const away = () => p.evaluate(() => document.querySelector(".fab").classList.contains("away"));
    if (await p.evaluate(() => document.documentElement.scrollHeight > innerHeight * 2)) {
      await p.evaluate(() => scrollTo(0, 300)); await p.waitForTimeout(200); assert.equal(await away(), true);
      await p.evaluate(() => scrollTo(0, 200)); await p.waitForTimeout(200); assert.equal(await away(), false);
      await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(200); assert.equal(await away(), false, "back at the end of the page");
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    }
    await p.locator(".fab").click(); await H.settle(p, 400); const more = p.locator(".sheet [data-more]");
    if (await more.count()) { await more.click(); await p.waitForTimeout(200); assert.ok(await p.locator(".sheet .qa-head").count() >= 1); }
    const ids = await p.locator(".sheet [data-q]").evaluateAll((b) => b.map((x) => x.dataset.q)); assert.equal(new Set(ids).size, ids.length, "nothing twice");
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/s3-plus-${type}.png` });
    assert.deepEqual(errors, []); await p.context().close();
  });
}
