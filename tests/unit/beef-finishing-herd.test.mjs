// Store and finishing herds (Tom, 24 Dec): no Breeding tab, no heat, serving or scheme-calving
// notices; legal jobs for a calf that is born anyway stay.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { beefSettings, beefBreeds, finishingMode } from "../../app/js/sectors/beef/model/rules.js";
import { indexHerd } from "../../app/js/sectors/beef/model/animals.js";
import { replacementHeifers } from "../../app/js/sectors/beef/model/breeding.js";
import { generatedTasks, beefAlerts } from "../../app/js/sectors/beef/model/duties.js";
import { buildSnap } from "../../app/js/sectors/beef/data.js";
import beef from "../../app/js/sectors/beef/index.js";
import { ledgerTabs } from "../../app/js/screens/ledger.js";

const T = "2026-10-15";
const herd = () => ({ animals: [
  { id: "h1", tag: "H1", sex: "Heifer", dob: "2025-01-10" }, { id: "h2", tag: "H2", sex: "Heifer", dob: "2025-01-12", replacement: true },
  { id: "h3", tag: "H3", sex: "Heifer", dob: "2025-01-12" }, { id: "h4", tag: "H4", sex: "Heifer", dob: "2024-12-01", groupId: "g" },
  { id: "c", tag: "C", sex: "Cow", dob: "2018-01-01" }, { id: "k", tag: "K", sex: "Bull", dob: "2026-08-20", damId: "c", bornInHerd: true, reg: { tagged: null, bvdSample: null, nifais: null } },
], services: [{ id: "s", kind: "AI", date: "2026-09-01", femaleIds: ["h3"] }], groups: [{ id: "g", name: "Shed", class: "finisher" }] });
const ledger = (beefTypes) => ({ id: "L", type: "beef", role: "owner", settings: beefTypes ? { beefTypes } : {} });
const snap = (types) => buildSnap(ledger(types), herd(), {}, { today: T });
const BREEDING = /^(sc|sc:.*|nsb|hw:.*|heifer:.*)$/;

test("which herds breed", () => {
  for (const [t, want] of [[null, true], [[], true], [["Suckler"], true], [["Pedigree", "Finishing"], true], [["Store"], false], [["Store", "Finishing"], false]]) assert.equal(beefBreeds(ledger(t)), want, String(t));
  assert.equal(finishingMode("2026-12-24"), "winter"); assert.equal(finishingMode("2026-02-01"), "winter"); assert.equal(finishingMode("2026-07-01"), "sales");
});
test("a finishing herd has no Breeding tab; others keep it", () => {
  const ids = (t) => ledgerTabs(ledger(t), beef).map((x) => x.id);
  assert.deepEqual(ids(["Finishing"]), ["today", "herd", "paperwork", "money", "more"]);
  assert.ok(ids(["Suckler", "Finishing"]).includes("breeding")); assert.ok(ids(null).includes("breeding"));
});
test("a finishing herd gets no breeding notices or jobs, but keeps a calf's legal ones", () => {
  const all = (t) => { const c = snap(t).c; return [...generatedTasks(c), ...beefAlerts(c)].map((x) => x.key); };
  assert.ok(all(["Suckler"]).some((k) => BREEDING.test(k)), "a suckler herd has them");
  const fin = all(["Store", "Finishing"]);
  assert.deepEqual(fin.filter((k) => BREEDING.test(k)), []);
  assert.ok(fin.includes("reg:k:nifais") && fin.includes("nif:k") && fin.includes("tag:k"));
});
test("heifers: all but the finishing group in a suckler herd; only marked or served ones when it also finishes", () => {
  const ids = (t) => { const s = snap(t); return replacementHeifers(s.data, s.ix, T, s.s).map((a) => a.id); };
  assert.deepEqual(ids(["Suckler"]), ["h1", "h2", "h3"]);
  assert.deepEqual(ids(["Suckler", "Finishing"]), ["h2", "h3"]);
  assert.deepEqual(ids(["Finishing"]), []);
  assert.equal(beefSettings(ledger(["Finishing"]), {}).breeds, false); assert.ok(indexHerd(herd()));
});
