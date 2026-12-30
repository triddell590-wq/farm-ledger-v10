// Official and medical records must be laid out exactly as DAERA has them in its own books (Tom, 30 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { officialHtml, within, medicinePurchases, mc3Line, herdRegister, withdrawal } from "../../app/js/content/daera-forms.js";
import { officialDoc, officialKeys } from "../../app/js/content/daera-ledgers.js";
import { latestFirst } from "../../app/js/core/order.js";
import { toHtmlTable } from "../../app/js/ui/print.js";

const text = (h) => h.replace(/<style.*?<\/style>/gs, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const heads = (h) => [...h.split("</thead>")[0].matchAll(/<th(?: [^>]*)?>(.*?)<\/th>/gs)].map((m) => text(m[1]));
const base = { ledger: { farmName: "Riverside" }, s: {}, meta: {}, ix: { byId: new Map(), batches: new Map() }, bottles: [], data: {} };
const X = (data = {}, extra = {}) => ({ ...base, ...extra, data });
const PEN = { id: "p1", name: "Pen & Strep", batch: "PS1", expiry: "2027-03-01", quantity: "100 ml", boughtOn: "2026-12-01", source: "Bannside Vets", sourceAddress: "1 Main St, Coleraine" };

test("Use of Veterinary Medicines: DAERA's title, columns in order, notes and version", () => {
  const h = officialHtml(officialDoc("beef", "medicine", X()));
  assert.match(text(h), /^Use of Veterinary Medicines The Veterinary Medicines Regulations 2013 \(as amended\) Name of Veterinary/);
  assert.deepEqual(heads(h), ["Name of Veterinary Medicine 1", "Identity of Animal/ Group Treated 2", "Person Administering Medicine", "First Date of Use", "Last Date of Use", "Withdrawal Period and Date Withdrawal Period Ends 3", "Total Quantity of Veterinary Medicine Used", "Batch Number", "Source of the Medicine", "Meat", "Milk", "Other"]);
  assert.match(text(h), /1 Homeopathic products should also be recorded\. 2 Identities of single animals and animals treated within a cohort group must be traceable from these records\. 3 This will be the withdrawal period specified for the veterinary medicine added to the last date of use\. Version 14 – December 2025/);
});
test("purchase, disposal, disease and feed pages carry DAERA's own words", () => {
  const p = text(officialHtml(officialDoc("beef", "medpurchases", X()))); assert.equal(p.match(/Purchase of Veterinary Medicines The Vet/g).length, 2, "two side by side");
  assert.match(p, /YOU MUST RECORD THE FULL NAME AND ADDRESS OF THE SUPPLIER THE FIRST TIME YOU RECORD IT/);
  assert.deepEqual(heads(officialHtml(officialDoc("beef", "disposal", X()))), ["Name of Veterinary Medicine 1", "Date of Disposal", "Quantity of product disposed", "How and where it was disposed of", "Batch Number"]);
  assert.deepEqual(heads(officialHtml(officialDoc("beef", "diseases", X()))), ["Animal ID", "Date", "Type of Infection/Disease", "Treatment (if applicable) – See Medicine Records", "Animal Isolated", "Follow-up Notes", "Yes", "No", "Date"]);
  const f = officialHtml(officialDoc("beef", "feedrecords", X()));
  assert.deepEqual(heads(f), ["Date of Purchase", "Name of Feed*", "Manufacturer of Feed", "Supplier of Feed (includes cereals and co-products etc.)", "Batch/Invoice Number", "Quantity Purchased (wt)", "Groups Fed (Number of Animals)"]);
  assert.match(text(f), /Where these documents are not readily available a written record can be kept in the following format:/); assert.equal(f.match(/<tr class="blank">/g).length, 11);
});
test("the registers: MC3 has 20 numbered lines with day, month and year apart; SG3 and PM2 their keys and codes", () => {
  const m = officialHtml(officialDoc("beef", "register", X({ animals: [{ id: "a", tag: "UK 9 123456 0001 2", colour: "Black", breed: "AA", sex: "F", dob: "2026-02-09", damTag: "UK 9 1" }] })));
  assert.deepEqual([...m.matchAll(/<td class="n">(\d+)<\/td>/g)].map((x) => +x[1]), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.match(m, /<td class="d">09<\/td><td class="d">02<\/td><td class="d">26<\/td>/); assert.match(text(m), /INDIVIDUAL DETAILS.*DATE AND MANNER OF MOVEMENT ONTO HOLDING DATE AND MANNER OFF HOLDING OR DEATH 1 Identification number/); assert.match(text(m), /For Official Use:/);
  const s = text(officialHtml(officialDoc("sheep", "register", X({ inventories: [{ id: "i", year: 2026, countDate: "2026-12-02", counts: { ewes: 100, eweLambs: 5, rams: 3, otherAdults: 2, lambs: 40, goats: 1 } }] }))));
  assert.match(s, /^Annual Inventory Year Date of Inventory For sheep only For goats only Number of ewes and shearlings \(put to ram\) Number of ewe lambs \(put to ram\) Number of Rams/); assert.match(s, /2026 02 Dec 2026 100 5 3 2 40 150 1 /); assert.match(s, /Event code Date Number of animals Tag numbers or Movement Document Lost tag information Breed and Genotype, if known Own use B Births/);
  const p = text(officialHtml(officialDoc("pigs", "pm2", X())));
  assert.match(p, /^Total Number of Pigs on the Holding Once per year/); assert.match(p, /Event Code\* Date Number of Pigs Serial Number of Movement Document Replacement Identification \(ID\) Own Use Lost ID Mark \(if known\) New ID Mark/); assert.match(p, /R Lost or illegible ID mark replaced with a different ID mark/);
});
test("every ledger has every medicine page, drawn the same on screen and printed", () => {
  for (const t of ["beef", "sheep", "dairy", "pigs", "layers", "broilers"]) for (const [k] of officialKeys(t)) {
    const d = officialDoc(t, k, X()); assert.ok(d.official, `${t} ${k}`); assert.equal(toHtmlTable(d), officialHtml(d)); assert.doesNotMatch(officialHtml(d), /£|undefined|null|NaN/, `${t} ${k}`);
  }
});
test("a withdrawal: period and end date; Nil only for none; blank when it was never recorded", () => {
  assert.equal(withdrawal(35, "2027-02-04"), "35 days, 04/02/2027"); assert.equal(withdrawal(0, null), "Nil"); assert.equal(withdrawal(null, null), ""); assert.equal(withdrawal("", ""), "");
  const row = (m) => officialDoc("beef", "medicine", X({ medicines: [{ id: "m", date: "2026-09-18", productName: "Draxxin", animalTags: ["T1", "T2"], administeredBy: "Seán", quantity: "12", quantityUnit: "ml", batchNumber: "B1", source: "Vet", ...m }] })).rows[0];
  assert.deepEqual(row({ withdrawalMeatDays: 44, withdrawalEndDateMeat: "2026-11-01" }), ["Draxxin", "T1, T2", "Seán", "18/09/2026", "18/09/2026", "44 days, 01/11/2026", "—", "—", "12 ml", "B1", "Vet"]);
  assert.equal(row({})[5], ""); assert.equal(row({ withdrawalMeatDays: 0, withdrawalEndDateMeat: "2026-09-18" })[5], "Nil");
});
test("each ledger's treatments fill the same page", () => {
  const go = (t, data, ex) => officialDoc(t, "medicine", X(data, ex)).rows[0];
  assert.deepEqual(go("dairy", { medicines: [{ id: "m", date: "2026-12-01", animalTags: ["UK 1"], productName: "Synulox", batch: "S1", source: "Vet", totalUsed: "3 tubes", givenBy: "Tom", wdMilkHours: 60, wdMeatDays: 7, lastDoseAt: "2026-12-02T07:00" }] }), ["Synulox", "UK 1", "Tom", "01/12/2026", "02/12/2026", "7 days, 09/12/2026", "60 hours, 04/12/2026 19:00", "—", "3 tubes", "S1", "Vet"]);
  assert.deepEqual(go("sheep", { medicines: [{ id: "m", kind: "use", date: "2026-12-01", mobName: "Ewes", numberTreated: 50, productName: "Cydectin", totalDose: 200, unit: "ml", wdMeatDays: 82, givenBy: "Tom", batch: "C1", source: "Vet" }] }).slice(0, 9), ["Cydectin", "Ewes (50 treated)", "Tom", "01/12/2026", "01/12/2026", "82 days, 21/02/2027", "—", "—", "200 ml"]);
  assert.deepEqual(go("layers", { houses: [{ id: "h", name: "House 1" }], flocks: [{ id: "f", houseId: "h", placedDate: "2026-05-01", placed: 200 }], medicines: [{ id: "m", houseId: "h", flockId: "f", date: "2026-12-01", lastDose: "2026-12-05", productName: "Flubenvet", eggDays: 0, meatDays: 7, totalUsed: "600 g", batch: "F", source: "Mill", givenBy: "Tom" }] }).slice(1, 9), ["House 1, flock placed 01/05/2026 (200 hens)", "Tom", "01/12/2026", "05/12/2026", "7 days, 12/12/2026", "—", "Eggs: Nil", "600 g"]);
});
test("a treatment without its own batch or supplier takes them from the bottle used", () => {
  const r = officialDoc("sheep", "medicine", X({ medicines: [{ id: "m", kind: "use", date: "2026-12-05", mobName: "Ewes", productId: "p1", productName: "Pen & Strep" }] }, { bottles: [{ ...PEN, finishedOn: "2026-12-20" }] })).rows[0];
  assert.deepEqual(r.slice(9), ["PS1", "Bannside Vets"]);
});
test("purchases: every bottle, the supplier's address the first time only, the same purchase never twice", () => {
  const d = medicinePurchases([{ ...PEN, id: "p2", batch: "PS2", boughtOn: "2026-12-10", sourceAddress: "" }, PEN, { ...PEN, id: "p3", batch: "PS3", boughtOn: "" }], [{ date: "2026-12-10", name: "pen & strep", batch: "PS 2", quantity: "100 ml", supplier: "Bannside Vets", ref: "purchases:x" }]);
  assert.deepEqual(d.rows, [["01/12/2026", "Pen & Strep, 100 ml", "PS1", "01/03/2027", "Bannside Vets, 1 Main St, Coleraine"], ["10/12/2026", "pen & strep, 100 ml", "PS 2", "", "Bannside Vets"]]);
  assert.deepEqual(d.refs, ["bottle:p1", "purchases:x"]);
});
test("taking an empty bottle out changes no medical record", () => {
  const data = { medicines: [{ id: "m", date: "2026-12-05", productName: "Pen & Strep", productId: "p1", animalTags: ["T1"], administeredBy: "Tom", quantity: "10", quantityUnit: "ml", withdrawalMeatDays: 28, withdrawalEndDateMeat: "2027-01-02" }] };
  const all = (b) => ["medicine", "medpurchases", "disposal"].map((k) => officialHtml(officialDoc("beef", k, X(data, { bottles: [b] }))));
  const before = { ...PEN, disposals: [{ date: "2026-12-18", qty: "5 ml", how: "Returned to vet practice, Bannside" }] };
  assert.deepEqual(all({ ...before, finishedOn: "2026-12-30" }), all(before)); assert.match(all(before)[2], /Returned to vet practice, Bannside/);
});
test("long lists run on to another page with the headings again; nothing is lost", () => {
  const tags = Array.from({ length: 90 }, (_, i) => `UK 9 123456 ${String(i).padStart(4, "0")} 1`);
  const h = officialHtml(officialDoc("beef", "medicine", X({ medicines: [{ id: "m", date: "2026-12-05", productName: "Ivomec", animalTags: tags }] })));
  assert.ok(h.match(/<section/g).length >= 3); assert.equal(h.match(/<section/g).length, h.match(/First Date of Use/g).length); for (const t of tags) assert.ok(h.includes(`>${t}<`), t); assert.match(h, /Ivomec \(continued\)/);
  const m = officialHtml(officialDoc("beef", "register", X({ animals: Array.from({ length: 41 }, (_, i) => ({ id: `a${i}`, tag: `T${i}`, dob: "2026-01-01" })) }))); assert.equal(m.match(/<section/g).length, 3);
});
test("an animal given a new number stays on its first one's line, with the retag in column 2", () => {
  const c = mc3Line({ tag: "UK NEW", dob: "2025-01-01", replacementTags: [{ tag: "UK OLD", date: "2026-03-04", note: "old number" }, { tag: "Same no.", date: "2026-05-06", note: "one tag" }], offTo: "Dead", disposal: "Collected by Foyle Proteins", offDate: "2026-06-01" }, {}).cells;
  assert.equal(c[0], "UK OLD"); assert.equal(c[1], "UK NEW 04/03/26; 06/05/26"); assert.equal(c[10], "Dead: Collected by Foyle Proteins"); assert.equal(herdRegister([]).headers.length, 12);
});
test("PM2 codes: pigs born and marked here are B/OFF, bought-in ones OFF; deaths D", () => {
  const d = officialDoc("pigs", "pm2", X({ litters: [{ id: "l", batchId: "b1" }], moves: [{ id: "1", direction: "on", date: "2026-10-01", n: 20, batchId: "b2", fromName: "Mart" }, { id: "2", direction: "off", date: "2026-11-01", n: 18, batchId: "b2", mark: "X" }, { id: "3", direction: "off", date: "2026-11-02", n: 9, batchId: "b1", mark: "X", docSerial: "S9" }], deaths: [{ id: "d", date: "2026-10-09", n: 1 }] }));
  assert.deepEqual(d.rows.map((r) => r.slice(0, 4)), [["ON", "01/10/26", "20", ""], ["D", "09/10/26", "1", "—"], ["OFF", "01/11/26", "18", ""], ["B/OFF", "02/11/26", "9", "S9"]]);
});
test("a pack takes the lines from a date on, with their records", () => {
  const d = medicinePurchases([PEN, { ...PEN, id: "p2", batch: "X", boughtOn: "2020-01-01" }]); const w = within(d, "2026-01-01"); assert.equal(w.rows.length, 1); assert.deepEqual(w.refs, ["bottle:p1"]);
  assert.equal(within({ headers: ["Date"], rows: [["2020-01-01"], ["2026-02-02"]] }, "2026-01-01").rows.length, 1);
});

test("same-day treatments run in the order they were done: all the drench, then all the spot-on (Tom, 30 Dec)", () => {
  const at = (s) => new Date(Date.UTC(2026, 11, 30, 10, 0, s)); const T = (i) => `UK 9 123456 ${String(i).padStart(4, "0")} 1`;
  const dose = (name, s, act) => Array.from({ length: 10 }, (_, i) => ({ id: `${(i * 7 + s) % 10}${name}`, date: "2026-12-30", productName: name, animalTags: [T(i + 1)], createdAt: at(s + (i % 2)), ...(act ? { actionId: name } : { courseId: name }) }));
  const all = [...dose("Spot-on", 40, true), ...dose("Drench", 5, false), { id: "0", date: "2026-12-29", productName: "Backdated", animalTags: [T(1)], createdAt: at(59) }].sort((a, b) => a.id.localeCompare(b.id));
  const r = officialDoc("beef", "medicine", X({ medicines: all })); assert.deepEqual(r.rows.map((x) => x[0]), ["Backdated", ...Array(10).fill("Drench"), ...Array(10).fill("Spot-on")]);
  const tags = Array.from({ length: 10 }, (_, i) => T(i + 1)); assert.deepEqual(r.rows.slice(1, 11).map((x) => x[1]), tags); assert.deepEqual(r.rows.slice(11).map((x) => x[1]), tags);
  assert.deepEqual(latestFirst(all).map((m) => m.productName).filter((x, i, l) => x !== l[i - 1]), ["Spot-on", "Drench", "Backdated"]);
  assert.ok(officialHtml(officialDoc("beef", "medicine", X({ medicines: all.slice(0, 18).map((m) => ({ ...m, withdrawalMeatDays: 28, withdrawalEndDateMeat: "2027-01-27" })) }))).match(/<section/g).length === 1, "18 treatments fit on a sheet");
});
