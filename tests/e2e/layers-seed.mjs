// A small-flock laying hens ledger for e2e tests (design 2026-12-03): 120 brown hens placed 30 weeks
// ago at 18 weeks old, free range, selling at the farm gate and to three regular customers.
//   40 days of egg counts (~85% laying), 2 deaths, the store counted 5 days ago (60 eggs), the Corner
//   Café's Friday order (10 dozen at £2.80 a dozen, last one still owing), Mrs Kelly, farm gate sales,
//   two feed bills, and a wormer three days ago with eggs withheld until 4 days' time. Written through the app's own records service on the in-memory backend.
export async function seedLayers(page) {
  return page.evaluate(async () => {
    const R = await import("./js/services/records.js");
    const { store } = await import("./js/core/store.js");
    const { addDays, todayStr } = await import("./js/core/dates.js");
    const { session } = window.__fl;
    await session.load(true);
    const L = session.ledgers.find((l) => l.type === "layers"); const lid = L.id; const T = todayStr(); const d = (n) => addDays(T, n);
    const add = (coll, data, id) => R.addRecord(lid, coll, data, id); const nid = () => store.newId();
    for (const coll of ["houses", "flocks"]) for (const r of await R.listRecords(lid, coll)) await store.remove(`ledgers/${lid}/${coll}/${r.id}`);
    R.setMeta(lid, "keeper", { name: "Tom Riddell", address: "Gulladuff, Magherafelt" });
    R.setMeta(lid, "settings", { storeFrom: { date: d(-5), eggs: 60 } }); // counted 5 days ago
    const h = nid(), f = nid(); add("houses", { name: "Hen house", order: 1, system: 1, places: 150 }, h);
    add("flocks", { houseId: h, name: "Brown hens", breed: "Lohmann Brown", placedDate: d(-30 * 7), placed: 120, ageAtPlacement: 18 }, f);
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    let alive = 120;
    for (let i = 40; i >= 1; i--) {
      const dead = i === 20 || i === 9 ? 1 : 0;
      add("days", { houseId: h, flockId: f, date: d(-i), eggsTotal: Math.round(alive * (0.82 + rnd() * 0.06)), dead, deaths: dead ? [{ cause: "Found dead (unknown)", n: 1 }] : [], alive, source: "manual" });
      alive -= dead;
    }
    const cafe = nid(), kelly = nid();
    add("customers", { name: "Corner Café", phone: "028 7965 0000", usualEggs: 120, orderDay: 5 }, cafe);
    add("customers", { name: "Mrs Kelly", usualEggs: 12 }, kelly);
    add("finance", { kind: "prices", category: "Egg prices", perDozen: 3, byCustomer: { [cafe]: 2.8 } }, "egg-prices");
    const sale = (date, eggs, amount, customerId, paid) => { const s = nid(), fi = nid();
      add("eggSales", { date, kind: "sale", eggs, customerId, financeId: fi }, s);
      add("finance", { kind: "revenue", category: "Eggs", amount, date, paid, paidOn: paid ? date : undefined, customerId, eggs, eggSaleId: s, source: "eggSale" }, fi); };
    for (const w of [35, 28, 21, 14, 7]) sale(d(-w), 120, 28, cafe, true);
    sale(d(-1), 120, 28, cafe, false);
    for (const w of [30, 16, 3]) sale(d(-w), 12, 3, kelly, true);
    for (const w of [33, 25, 12, 5, 2]) sale(d(-w), 36, 9, undefined, true);
    // a wormer three days ago: eggs withheld for a week (a legal "don't sell eggs" until then)
    add("medicines", { houseId: h, houseIds: [h], date: d(-3), productName: "Flubenvet", dose: "in feed, 7 days", doses: 7, intervalDays: 1, eggDays: 0, eggsOkFrom: d(4), reason: "Worms", byName: "Tom Riddell" });
    add("finance", { kind: "expense", category: "Feed", amount: 150, date: d(-30), note: "Layers pellets, 30 bags" });
    add("finance", { kind: "expense", category: "Feed", amount: 150, date: d(-8), note: "Layers pellets, 30 bags" });
    return lid;
  });
}
