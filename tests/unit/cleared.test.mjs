// Clearing notices (services/cleared.js): cleared stays cleared until it gets worse, and the bell,
// the badge and the hourly sender's items all leave it out.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { stillCleared, noticeFacts, uncleared, useCleared, isCleared } from "../../app/js/services/cleared.js";
import { itemsFrom } from "../../app/js/services/notify-core.js";

const T = "2026-12-24"; const now = Date.parse("2026-12-24T09:00:00Z"); const DAY = 86400000;
const entry = (a, ago = 0) => ({ ...noticeFacts({ ...a, lid: "L" }, T), kind: "cleared", sentAt: new Date(now - ago * DAY) });
const o = { today: T, now };

test("a cleared notice stays away while nothing gets worse", () => {
  const a = { key: "silage", level: "due", title: "Silage runs out 2 Mar" };
  assert.equal(stillCleared(null, a, o), false);
  assert.equal(stillCleared(entry(a), a, o), true);
  assert.equal(stillCleared(entry(a, 20), a, o), true);
  assert.equal(stillCleared(entry(a, 61), a, o), false, "forgotten after 60 days, like the log");
});
test("it comes back when it turns late, covers more animals, or holds something new", () => {
  const tb = { key: "tb", level: "info", title: "TB test in 25 days" };
  assert.equal(stillCleared(entry(tb), { ...tb, title: "TB test in 20 days" }, o), true, "a smaller countdown isn't news");
  assert.equal(stillCleared(entry(tb), { ...tb, level: "late", title: "TB test overdue" }, o), false);
  const b = { key: "bvdu", level: "late", legal: true, title: "5 cattle over 30 days have no BVD result" };
  assert.equal(stillCleared(entry(b), { ...b, title: "4 cattle over 30 days have no BVD result" }, o), true);
  assert.equal(stillCleared(entry(b), { ...b, title: "6 cattle over 30 days have no BVD result" }, o), false);
  const wd = { key: "wd", level: "late", legal: true, title: "2 cattle under withdrawal", marks: ["a:2027-01-01", "b:2027-01-02"] };
  assert.equal(stillCleared(entry(wd), { ...wd, title: "1 animal under withdrawal", marks: ["b:2027-01-02"] }, o), true);
  assert.equal(stillCleared(entry(wd), { ...wd, marks: ["b:2027-01-02", "c:2027-01-09"] }, o), false, "another animal treated");
});
test("a late legal notice comes back after a week if it's still there; others don't", () => {
  const a = { key: "nif:1", level: "late", legal: true, title: "Register calf on NIFAIS" };
  assert.equal(stillCleared(entry(a, 6), a, o), true); assert.equal(stillCleared(entry(a, 7), a, o), false);
  assert.equal(stillCleared(entry({ ...a, legal: false }, 7), { ...a, legal: false }, o), true);
});
test("clearing is per ledger, and a home card and its bell item are the same notice", () => {
  const alert = { key: "tb", level: "due", title: "TB test in 12 days", href: "#/l/L/paperwork/tb" };
  useCleared([entry(alert)]);
  const at = { today: T, now };
  assert.equal(uncleared("L", [alert], at).length, 0);
  assert.equal(uncleared("M", [alert], at)[0].lid, "M");
  // the bell joins the alert with its job, which can read as late: still the same cleared notice
  const [item] = itemsFrom({ id: "L", type: "beef", role: "owner" }, [alert], [{ id: "tb30:x", title: "TB test: book the vet", due: "2026-12-20", href: alert.href }], T);
  assert.equal(item.level, "late"); assert.equal(isCleared("L", item, at), true);
  useCleared([]); assert.equal(isCleared("L", item, at), false);
});
