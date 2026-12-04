// Screenshots of the small-flock laying hens screens (design 2026-12-03) at 390x844, light and dark,
// into build/screens/l-*.png. Fails if any screen logs a JavaScript error.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as H from "./harness.mjs";
import { seedLayers } from "./layers-seed.mjs";

let env;
before(async () => { env = await H.setup(); });
after(async () => { await env.close(); });

for (const mode of ["light", "dark"]) {
  test(`laying hens screens (${mode})`, { timeout: 200000 }, async () => {
    const p = await H.phone(env, { dark: mode === "dark" }); const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await H.signUp(p, { email: `hens-${mode}@x.test` }); await H.onboard(p, { types: ["layers"] });
    const lid0 = await p.evaluate(() => window.__fl.session.ledgers.find((l) => l.type === "layers").id);
    await H.go(p, `/l/${lid0}/today`); await H.shot(p, `l-00-empty-today-${mode}`);
    const lid = await seedLayers(p);
    for (const [r, n] of [["today", "01-today"], ["eggs", "02-eggs"], ["hens", "03-hens"], ["money", "04-money"], ["layers-settings", "05-settings"], ["tools", "06-tools"]]) { await H.go(p, `/l/${lid}/${r}`); await H.shot(p, `l-${n}-${mode}`); }
    await H.go(p, `/l/${lid}/eggs`); await p.locator('[data-flow="sell"]').click(); await H.settle(p, 500); await H.shot(p, `l-07-sell-${mode}`);
    await p.keyboard.press("Escape"); await H.settle(p, 400);
    assert.deepEqual(errors, []);
    await p.context().close();
  });
}
