// Small-flock money, warnings and jobs (design 2026-12-03).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../app/js/core/dates.js";
import { moneyFor, flockShare } from "../../app/js/sectors/layers/model/money.js";
import { layerAlerts, todayTasks } from "../../app/js/sectors/layers/model/flock-alerts.js";

const T = "2026-12-04"; const d = (n) => addDays(T, n);
const flock = { id: "f1", houseId: "h1", placedDate: d(-200), placed: 120, ageAtPlacement: 18 };
const mk = ({ today = T, days = [], finance = [], flocks = [flock], customers = [], s = {}, eggSales = [] } = {}) =>
  ({ today, region: "NI", s: { replaceBelow: 65, ...s }, data: { flocks, days, finance, customers, eggSales, birdMoves: [], salmSamples: [], medicines: [] } });

test("money: cost a dozen, price a dozen and profit for a month", () => {
  const days = []; for (let i = 0; i < 12; i++) days.push({ flockId: "f1", date: d(-i), eggsTotal: 120 }); // 1,440 eggs = 120 dozen
  const finance = [
    { kind: "revenue", category: "Eggs", amount: 600, eggs: 600, date: d(-3), source: "eggSale", paid: true },
    { kind: "expense", category: "Feed", amount: 180, date: d(-5) }, { kind: "expense", category: "Other", amount: 40, date: d(-6) },
    { kind: "prices", id: "egg-prices", perDozen: 3, date: d(-1) }, { kind: "expense", category: "Feed", amount: 999, date: d(-60) }];
  const m = moneyFor(mk({ days, finance }), d(-29), T);
  assert.equal(m.sold, 600); assert.equal(m.costs, 220); assert.equal(m.dozens, 120);
  assert.equal(m.costPerDozen.toFixed(2), "1.83"); assert.equal(m.pricePerDozen, 12); assert.equal(m.profit, 380);
});

test("money: a flock's share — its own costs plus shared costs by hen numbers", () => {
  const f2 = { ...flock, id: "f2", houseId: "h2", placed: 360 };
  const finance = [{ kind: "expense", category: "Feed", amount: 400, date: d(-2) }, { kind: "expense", category: "Animal Purchase", amount: 100, date: d(-2), flockId: "f2" }];
  const c = mk({ flocks: [flock, f2], finance });
  assert.equal(flockShare(c, flock, d(-29), T).costs, 100); // 120 of 480 hens
  assert.equal(flockShare(c, f2, d(-29), T).costs, 400); // 300 + its own 100
});

test("warnings: lay drop, a run of deaths, old eggs in the store", () => {
  const days = []; for (let i = 0; i < 14; i++) days.push({ flockId: "f1", date: d(-i), eggsTotal: i < 7 ? 86 : 96, dead: i === 0 ? 4 : 0 });
  const c = mk({ days, s: { storeFrom: { date: d(-40), eggs: 30 } } });
  c.data.eggSales = [{ date: d(-1), eggs: 2000 }]; // sells the lot except some
  const keys = layerAlerts(c).map((a) => a.key);
  assert.ok(keys.includes("lay-drop"), "80% → 72%");
  assert.ok(keys.includes("deaths"), "4 dead today in 120");
  const quiet = mk({ days: days.map((x) => ({ ...x, eggsTotal: 96, dead: 0 })) });
  assert.deepEqual(layerAlerts(quiet).map((a) => a.key).filter((k) => ["lay-drop", "deaths"].includes(k)), []);
  const old = mk({ days: [{ flockId: "f1", date: d(-25), eggsTotal: 60 }], s: { storeFrom: { date: d(-30), eggs: 0 } } });
  assert.ok(layerAlerts(old).some((a) => a.key === "store-old"));
});

test("jobs follow the size band: small has no Salmonella or register; large does", () => {
  const small = mk({ flocks: [{ ...flock, placed: 30 }], today: "2026-05-28" });
  assert.deepEqual(todayTasks(small).filter((t) => /salm|register/.test(t.key)), []);
  const medium = mk({ today: "2026-05-28", flocks: [{ ...flock, placedDate: "2026-01-01" }] });
  assert.ok(todayTasks(medium).some((t) => t.key.startsWith("register")), "bird count 1 June");
  assert.ok(!todayTasks(medium).some((t) => t.key.startsWith("salm")));
  const large = mk({ flocks: [{ ...flock, placed: 500, hatchDate: d(-30 * 7), placedDate: d(-14 * 7) }] });
  assert.ok(todayTasks(large).some((t) => t.key.startsWith("salm")), "30 weeks old, no sample yet");
});

test("jobs: a regular customer's order day, and replacing a tired flock", () => {
  const wd = new Date(T + "T12:00:00Z").getUTCDay();
  const c = mk({ customers: [{ id: "cafe", name: "Corner Café", usualEggs: 120, orderDay: wd }, { id: "k", name: "Mrs Kelly", usualEggs: 12, orderDay: (wd + 1) % 7 }] });
  const orders = todayTasks(c).filter((t) => t.key.startsWith("order"));
  assert.equal(orders.length, 1); assert.match(orders[0].title, /Corner Café/);
  const low = (n) => { const days = []; for (let i = 0; i < n; i++) days.push({ flockId: "f1", date: d(-i), eggsTotal: 72 }); for (let i = n; i < 40; i++) days.push({ flockId: "f1", date: d(-i), eggsTotal: 100 }); return days; };
  assert.ok(todayTasks(mk({ days: low(28) })).some((t) => t.key === "replace"), "60% for 28 days");
  assert.ok(!todayTasks(mk({ days: low(20) })).some((t) => t.key === "replace"), "only 20 days");
});
