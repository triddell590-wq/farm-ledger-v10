import * as H from "./harness.mjs"; const out = process.argv[2]; const env = await H.setup();
const list = { beef: ["today", "herd", "paperwork", "money", "more", "paperwork/fqa"], dairy: ["today", "paperwork"], sheep: ["today", "paperwork"] };
const p = await H.phone(env, { query: "&demo=1", hash: "/farm/today" }); await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/pg-farm.png` });
const ids = await p.evaluate(async () => Object.fromEntries((await import("./js/services/session.js")).session.sectorLedgers().map((l) => [l.type, l.id])));
for (const [t, ps] of Object.entries(list)) for (const r of ps) { await H.go(p, `/l/${ids[t]}/${r}`); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/pg-${t}-${r.replace("/", "-")}.png` }); }
const a = await p.evaluate(async (l) => (await (await import("./js/services/records.js")).listRecords(l, "animals")).find((x) => !x.offDate && x.dob).id, ids.beef); await H.go(p, `/l/${ids.beef}/animal/${a}`); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/pg-animal.png` });
await H.go(p, "/farm/more"); await p.screenshot({ path: `${out}/pg-farm-more.png` });
console.log(p.errors); await env.close();
