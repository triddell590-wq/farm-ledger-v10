// DAERA's own record pages, drawn exactly as they are in its books (Tom, 30 Dec: official and medical
// records must be in the EXACT format DAERA has them). One place, so every ledger, the screen, the
// print-out and the inspector packs all show the same page. Pure: no DOM, no storage.
//
// Copied from (checked 30 Dec 2026):
//  - PPH Record Keeping Pack, Version 14, December 2025: use, purchase and disposal of veterinary
//    medicines, disease occurrences, feed record sheet
//  - MC3 Herd Register (25.26.216)
//  - SG3 Sheep Flock or Goat Herd Register: annual inventory, register of events
//  - PM2 Holding Register for Pigs: total number of pigs, register of events
//
// A record is { official: true, form, title, headers, rows, refs, days, keeper, mark, before }:
//  headers + rows are flat (the CSV); refs[i] is the record a line came from ("coll:id", or "bottle:id"
//  for one in the medicine store); days[i] its ISO date; before = pages that go in front of it.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const iso = (d) => /^\d{4}-\d\d-\d\d/.test(String(d || ""));
/** 01/01/2024, as DAERA's own examples are written. */
export const dmy = (d) => (iso(d) ? d.slice(0, 10).split("-").reverse().join("/") : String(d || ""));
const dm2 = (d) => (iso(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : String(d || ""));
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dMonY = (d) => (iso(d) ? `${d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : String(d || ""));
const monY = (d) => (iso(d) ? `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : String(d || ""));
const longDate = (d) => (iso(d) ? `${+d.slice(8, 10)} ${LONG[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : String(d || ""));
const DASH = "—";
const VMR = "The Veterinary Medicines Regulations 2013 (as amended)";
const VER = "Version 14 – December 2025";
const th = (label, attrs = "") => `<th${attrs ? " " + attrs : ""}>${label}</th>`;

// ---- the pages ----
// w: column widths (as measured on DAERA's page); chars: how many characters fit on a line of each column;
// lines: text lines a page holds (open columns) or a ruled line holds; ruled: how many ruled lines a page has.
const FORMS = {
  use: {
    title: "Use of Veterinary Medicines", w: [90, 83, 91, 75, 74, 64, 60, 53, 90, 74, 82], chars: [16, 20, 16, 13, 13, 11, 11, 9, 16, 12, 14], lines: 42.2, split: 1,
    top: `<p class="dt">Use of Veterinary Medicines</p><p class="ds">${VMR}</p>`,
    head: `<tr>${th("Name of Veterinary Medicine<sup>1</sup>", 'rowspan="2"')}${th("Identity of Animal/ Group Treated<sup>2</sup>", 'rowspan="2"')}${th("Person Administering Medicine", 'rowspan="2"')}${th("First Date of Use", 'rowspan="2"')}${th("Last Date of Use", 'rowspan="2"')}${th("Withdrawal Period and Date Withdrawal Period Ends<sup>3</sup>", 'colspan="3"')}${th("Total Quantity of Veterinary Medicine Used", 'rowspan="2"')}${th("Batch Number", 'rowspan="2"')}${th("Source of the Medicine", 'rowspan="2"')}</tr><tr>${th("Meat")}${th("Milk")}${th("Other")}</tr>`,
    foot: `<p class="df"><sup>1</sup>Homeopathic products should also be recorded.</p><p class="df"><sup>2</sup>Identities of single animals and animals treated within a cohort group <u>must</u> be traceable from these records.</p><p class="df"><sup>3</sup>This will be the withdrawal period specified for the veterinary medicine added to the last date of use.</p><p class="dv">${VER}</p>`,
  },
  purchase: {
    title: "Purchase of Veterinary Medicines", w: [73, 101, 78, 71, 78], chars: [10, 18, 13, 10, 14], lines: 41, two: true,
    head: `<tr class="dtin"><td colspan="5"><p class="dt">Purchase of Veterinary Medicines</p><p class="ds">${VMR}</p></td></tr><tr>${th("Date of Purchase")}${th("Name of Veterinary Medicine<sup>1</sup> and Quantity Purchased")}${th("Batch Number")}${th("Expiry Date")}${th("Suppliers of Veterinary Medicine")}</tr>`,
    foot: `<p class="df"><sup>1</sup>Homeopathic products should also be recorded.</p><p class="dc">YOU MUST RECORD THE FULL NAME AND ADDRESS OF THE SUPPLIER THE FIRST TIME YOU RECORD IT</p><p class="dv">${VER}</p>`,
  },
  disposal: {
    title: "Disposal of Veterinary Medicines", w: [152, 128, 180, 218, 143], chars: [27, 21, 32, 40, 25], lines: 45,
    top: `<p class="dt">Disposal of Veterinary Medicines</p><p class="ds">${VMR}</p>`,
    head: `<tr>${th("Name of Veterinary Medicine<sup>1</sup>")}${th("Date of Disposal")}${th("Quantity of product disposed")}${th("How and where it was disposed of")}${th("Batch Number")}</tr>`,
    foot: `<p class="df"><sup>1</sup>Homeopathic products should also be recorded.</p><p class="dv">${VER}</p>`,
  },
  disease: {
    title: "Record of Disease Occurrences in Herd", w: [66, 76, 160, 197, 39, 39, 59, 180], chars: [18, 12, 27, 33, 5, 5, 10, 30], ruled: 8, lines: 3, split: 0,
    head: `<tr class="dtin"><td colspan="8"><p class="ds"><b class="dt">Record of Disease Occurrences in Herd</b> - eg Tuberculosis, Brucellosis, Salmonella and Other Infectious Diseases to Be Recorded.</p></td></tr><tr>${th("Animal ID", 'rowspan="2"')}${th("Date", 'rowspan="2"')}${th("Type of Infection/Disease", 'rowspan="2"')}${th("Treatment (if applicable) – See Medicine Records", 'rowspan="2"')}${th("Animal Isolated", 'colspan="3"')}${th("Follow-up Notes", 'rowspan="2"')}</tr><tr>${th("Yes")}${th("No")}${th("Date")}</tr>`,
    foot: `<p class="ds">For a full list of notifiable diseases refer to <u>Notifiable diseases in Northern Ireland | Department of Agriculture, Environment and Rural Affairs (daera-ni.gov.uk)</u></p><p class="dv">${VER}</p>`,
  },
  feed: {
    title: "Feed Record Sheet", w: [63, 115, 133, 157, 136, 106, 120], chars: [10, 19, 22, 26, 22, 17, 20], ruled: 11, lines: 2,
    head: (first) => `<tr class="dtin"><td colspan="7"><p class="dt">Feed Record Sheet</p></td></tr>${first ? `<tr class="dtin"><td colspan="7"><p class="ds">A record of animal feed sold and purchased must be kept for 3 years to satisfy the legal requirements under the <b>Feed Hygiene Regulation (EC) 183/2005.</b></p><p class="ds">*Feed includes (but is not limited to) forages, cereals, complete or complementary feed, including mineral and liquid feeds and co-products.</p><p class="ds"><i>Examples of documents which can be kept to satisfy this requirement include invoices, receipts, delivery notes and feed labels.<br>Where these documents are not readily available a written record can be kept in the following format:</i></p></td></tr>` : ""}<tr>${th("Date of Purchase")}${th("Name of Feed*")}${th("Manufacturer of Feed")}${th("Supplier of Feed (includes cereals and co-products etc.)")}${th("Batch/Invoice Number")}${th("Quantity Purchased (wt)")}${th("Groups Fed (Number of Animals)")}</tr>`,
    foot: `<p class="dv">${VER}</p>`,
  },
  mc3: {
    title: "Herd Register (MC3)", w: [96, 89, 31, 31, 24, 54, 110, 54, 101, 55, 107, 6, 91], ruled: 20, numbered: true, own: 11, dates: [5, 7, 9],
    top: '<p class="mc3-tab"><span>MC3</span></p>',
    head: `<tr class="mc3-band">${`<td class="n"></td>`}<td colspan="2"><b class="half">INDIVIDUAL DETAILS</b></td><td colspan="7"></td><td class="k" colspan="4">DATE AND MANNER OF MOVEMENT ONTO HOLDING</td><td class="k" colspan="4">DATE AND MANNER OFF HOLDING OR DEATH</td><td class="gap"></td><td></td></tr>
<tr class="mc3-h"><td class="n"></td>${th("<b>1</b>Identification number (ear tag)")}${th("<b>2</b>Replacement tags/Retags<br>For replacement tag: Date of Replacement<br>For <u>Retags</u>: Retag number and date of retag")}${th("<b>3</b>Colour")}${th("<b>4</b>Breed Type")}${th("<b>5</b>Sex")}${th('<b>6</b>Date of Birth<span class="dmy"><i>D</i><i>M</i><i>Y</i></span>', 'colspan="3"')}${th("<b>7</b>Dam's identification number (for animals born into herd)")}${th('<b>8</b>Date of movement onto holding<span class="dmy"><i>D</i><i>M</i><i>Y</i></span>', 'colspan="3"')}${th("<b>9</b>Name and address of premises from which moved (and market lot No.)")}${th('<b>10</b>Date of movement off holding or date of death<span class="dmy"><i>D</i><i>M</i><i>Y</i></span>', 'colspan="3"')}${th('<b>11</b>(a) Name and address of premises to which moved <em>OR Lost/Stolen OR if dead</em><br>(b) Manner and place of disposal of carcass')}<td class="gap"></td>${th("<strong>FOR HERD KEEPER'S USE (OPTIONAL)</strong>")}</tr>`,
    foot: '<p class="mc3-off"><b>For Official Use:</b> <span></span></p>',
  },
  sg3: {
    title: "Flock Register (SG3)", w: [95, 91, 62, 107, 122, 107, 100], chars: [18, 17, 11, 21, 24, 21, 19], ruled: 8, lines: 3, split: 3, black: true,
    head: `<tr>${["Event code", "Date", "Number of animals", "Tag numbers or Movement Document", "Lost tag information", "Breed and Genotype, if known", "Own use"].map((h) => th(h)).join("")}</tr>
<tr class="key gap-top"><td><b>B</b> Births</td><td>Date of tagging (and year of birth)</td><td>Number of animals</td><td>Tag numbers</td><td>${DASH}</td><td>Breed/genotype</td><td rowspan="5"></td></tr><tr class="key"><td><b>RT</b> Replacement tags</td><td>Date of retagging</td><td>Number of animals</td><td>New tag number</td><td>Lost tag number (if old tag remaining)</td><td>Breed/genotype</td></tr><tr class="key"><td><b>ON</b> Moves on</td><td>Date of movement</td><td>Number of animals</td><td>Serial number of movement document</td><td>${DASH}</td><td>${DASH}</td></tr><tr class="key"><td><b>OFF</b> Moves off</td><td>Date of movement</td><td>Number of animals</td><td>Serial number of movement document</td><td>${DASH}</td><td>${DASH}</td></tr><tr class="key"><td><b>D</b> Deaths</td><td>Month and year</td><td>Number of animals</td><td>Tag numbers</td><td>${DASH}</td><td>Breed/genotype</td></tr>`,
    foot: "",
  },
  sg3inv: {
    title: "Annual Inventory", w: [76, 76, 76, 76, 76, 76, 76, 76, 76], ruled: 10, lines: 3, black: true, top: '<p class="dc-t">Annual Inventory</p>',
    head: `<tr>${th("Year", 'rowspan="2"')}${th("Date of Inventory", 'rowspan="2"')}${th("For sheep only", 'colspan="6"')}${th("For goats only")}</tr><tr>${["Number of ewes and shearlings (put to ram)", "Number of ewe lambs (put to ram)", "Number of Rams", "Number of other ewes over 1 year old", "Number of other lambs less than 1 year old", "Total number of sheep on holding", "Total number of goats on holding"].map((h) => th(h)).join("")}</tr>`,
    foot: "",
  },
  pm2: {
    title: "Holding Register for Pigs (PM2)", w: [39, 43, 45, 96, 82, 78, 83], ruled: 19, tall: true,
    head: `<tr>${th("Event Code*", 'rowspan="2"')}${th("Date", 'rowspan="2"')}${th("Number of Pigs", 'rowspan="2"')}${th("Serial Number of Movement Document", 'rowspan="2"')}${th("Replacement Identification (ID)", 'colspan="2"')}${th("Own Use", 'rowspan="2"')}</tr><tr>${th("Lost ID Mark (if known)")}${th("New ID Mark")}</tr>`,
    foot: `<div class="pm2-codes"><span>* Event Codes</span><b>B</b><span>Birth (when identified)</span><b>D</b><span>Death</span><span></span><b>OFF</b><span>Movement Off</span><b>ON</b><span>Movement On</span><span></span><b>B/OFF</b><span>Birth (when identified) and Movement Off</span><b>R</b><span>Lost or illegible ID mark replaced with a different ID mark</span></div>`,
  },
  pm2total: {
    title: "Total Number of Pigs on the Holding", w: [100, 110, 256], ruled: 18, tall: true,
    top: '<p class="pm2-bar">Total Number of Pigs on the Holding</p><p class="ds">Once per year record the total number of pigs on your holding in the table below.</p>',
    head: `<tr>${th("Date")}${th("Total Number of Pigs")}${th("Own Use")}</tr>`, foot: "",
  },
};
const HEADERS = {
  use: ["Name of Veterinary Medicine", "Identity of Animal/Group Treated", "Person Administering Medicine", "First Date of Use", "Last Date of Use", "Withdrawal Period and Date Withdrawal Period Ends: Meat", "Withdrawal Period and Date Withdrawal Period Ends: Milk", "Withdrawal Period and Date Withdrawal Period Ends: Other", "Total Quantity of Veterinary Medicine Used", "Batch Number", "Source of the Medicine"],
  purchase: ["Date of Purchase", "Name of Veterinary Medicine and Quantity Purchased", "Batch Number", "Expiry Date", "Suppliers of Veterinary Medicine"],
  disposal: ["Name of Veterinary Medicine", "Date of Disposal", "Quantity of product disposed", "How and where it was disposed of", "Batch Number"],
  disease: ["Animal ID", "Date", "Type of Infection/Disease", "Treatment (if applicable) – See Medicine Records", "Animal Isolated: Yes", "Animal Isolated: No", "Animal Isolated: Date", "Follow-up Notes"],
  feed: ["Date of Purchase", "Name of Feed", "Manufacturer of Feed", "Supplier of Feed (includes cereals and co-products etc.)", "Batch/Invoice Number", "Quantity Purchased (wt)", "Groups Fed (Number of Animals)"],
  mc3: ["1. Identification number (ear tag)", "2. Replacement tags/Retags", "3. Colour", "4. Breed Type", "5. Sex", "6. Date of Birth", "7. Dam's identification number (for animals born into herd)", "8. Date of movement onto holding", "9. Name and address of premises from which moved (and market lot No.)", "10. Date of movement off holding or date of death", "11. (a) Name and address of premises to which moved OR Lost/Stolen OR if dead (b) Manner and place of disposal of carcass", "For herd keeper's use (optional)"],
  sg3: ["Event code", "Date", "Number of animals", "Tag numbers or Movement Document", "Lost tag information", "Breed and Genotype, if known", "Own use"],
  sg3inv: ["Year", "Date of Inventory", "Number of ewes and shearlings (put to ram)", "Number of ewe lambs (put to ram)", "Number of Rams", "Number of other ewes over 1 year old", "Number of other lambs less than 1 year old", "Total number of sheep on holding", "Total number of goats on holding"],
  pm2: ["Event Code", "Date", "Number of Pigs", "Serial Number of Movement Document", "Replacement Identification (ID): Lost ID Mark (if known)", "Replacement Identification (ID): New ID Mark", "Own Use"],
  pm2total: ["Date", "Total Number of Pigs", "Own Use"],
};

/** items: [{ cells, day, ref }] in any order; books run oldest first. */
function book(form, items, { from = "", to = "", ...extra } = {}) {
  const list = items.filter((x) => (!from || !x.day || x.day >= from) && (!to || !x.day || x.day <= to)).map((x, i) => [x, i]).sort(([a, i], [b, j]) => String(a.day || "").localeCompare(String(b.day || "")) || i - j).map(([x]) => x);
  return { official: true, form, title: FORMS[form].title, headers: HEADERS[form], rows: list.map((x) => x.cells.map((c) => (c == null ? "" : String(c)))), refs: list.map((x) => x.ref || null), days: list.map((x) => x.day || ""), ...extra };
}
/** Lines from a date on, for a pack (official pages, or any register whose first column is an ISO date). */
export function within(doc, from) {
  const keep = (r, i) => (doc.days ? !doc.days[i] || doc.days[i] >= from : !/^\d{4}-\d\d-\d\d/.test(String(r[0])) || String(r[0]) >= from);
  const pick = (l) => l && l.filter((_, i) => keep(doc.rows[i], i));
  return { ...doc, rows: doc.rows.filter(keep), ...(doc.refs ? { refs: pick(doc.refs) } : {}), ...(doc.days ? { days: pick(doc.days) } : {}) };
}

// ---- the records ----
const has = (v) => v != null && v !== "";
/** "35 days" and the date it ends; "Nil" only for a withdrawal of none; blank when it wasn't recorded. */
export function withdrawal(n, end, unit = "day") {
  if (has(n) && +n === 0) return "Nil";
  return [has(n) ? `${n} ${unit}${+n === 1 ? "" : "s"}` : "", end ? dmy(end) + (/T\d\d:\d\d/.test(String(end)) ? ` ${String(end).slice(11, 16)}` : "") : ""].filter(Boolean).join(", ");
}
const NONE = Symbol("not applicable"); export const NOT_FOR = NONE;
/** uses: [{ name, ids, by, first, last, meat, milk, other, qty, batch, source, productId, ref }].
 *  A batch or source the record doesn't have is read from the bottle that was used. */
export function medicineUse(uses, { bottles = [], ...o } = {}) {
  const find = new Map(bottles.map((p) => [p.id, p])); const cell = (v) => (v === NONE ? DASH : v || "");
  return book("use", uses.map((u) => { const p = find.get(u.productId) || {}; const batch = u.batch || p.batch || p.batchNumber || "";
    return { day: u.first, ref: u.ref, cells: [u.name || p.name || "", (u.ids || []).filter(Boolean).join(", "), u.by || "", dmy(u.first), dmy(u.last || u.first), cell(u.meat), cell(u.milk), cell(u.other), u.qty || "", batch, u.source || p.source || ""] }; }), o);
}
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
/** The holding's purchases: every bottle ever put in the store (empty ones too), and older lines typed in
 *  a ledger. extra: [{ date, name, quantity, batch, expiry, supplier, address, ref }]. */
export function medicinePurchases(bottles = [], extra = [], o = {}) {
  const buys = bottles.filter((p) => !p.deleted && p.boughtOn).map((p) => ({ date: p.boughtOn, name: p.name, quantity: p.quantity, batch: p.batch || p.batchNumber, expiry: p.expiry || p.expiryDate, supplier: p.source, address: p.sourceAddress, ref: `bottle:${p.id}` }));
  const at = new Set(extra.map((e) => [norm(e.name), norm(e.batch), e.date].join("|"))); // the same purchase typed in both places
  const all = [...extra, ...buys.filter((b) => !b.batch || !at.has([norm(b.name), norm(b.batch), b.date].join("|")))].map((b, i) => [b, i]).sort(([a, i], [b, j]) => String(a.date || "").localeCompare(String(b.date || "")) || i - j).map(([b]) => b);
  const address = new Map(); for (const b of all) if (b.supplier && b.address && !address.has(norm(b.supplier))) address.set(norm(b.supplier), b.address);
  const seen = new Set();
  return book("purchase", all.map((b) => { const k = norm(b.supplier); const first = b.supplier && !seen.has(k); seen.add(k);
    return { day: b.date, ref: b.ref, cells: [dmy(b.date), [b.name, b.quantity].filter(Boolean).join(", "), b.batch || "", dmy(b.expiry), first && address.get(k) ? `${b.supplier}, ${address.get(k)}` : b.supplier || ""] }; }), o);
}
/** What was disposed of, from the bottles, and older lines typed in a ledger ({ name, date, qty, how, batch, ref }). */
export function medicineDisposals(bottles = [], extra = [], o = {}) {
  const list = [...bottles.filter((p) => !p.deleted).flatMap((p) => (p.disposals || []).map((d) => ({ name: p.name, batch: p.batch || p.batchNumber, date: d.date, qty: d.qty, how: d.how, ref: `bottle:${p.id}` }))), ...extra];
  return book("disposal", list.map((d) => ({ day: d.date, ref: d.ref, cells: [d.name || "", dmy(d.date), d.qty || "", d.how || "", d.batch || ""] })), o);
}
/** cases: [{ ids, date, what, treatment, isolated: true | false | null, isolatedOn, notes, ref }] */
export const diseaseRecord = (cases, o = {}) => book("disease", cases.map((x) => ({ day: x.date, ref: x.ref, cells: [(x.ids || []).filter(Boolean).join(", "), dmy(x.date), x.what || "", x.treatment || "", x.isolated === true ? "✓" : "", x.isolated === false ? "✓" : "", dmy(x.isolatedOn), x.notes || ""] })), o);
/** buys: [{ date, name, maker, supplier, batch, qty, groups, ref }] */
export const feedRecord = (buys, o = {}) => book("feed", buys.map((x) => ({ day: x.date, ref: x.ref, cells: [dmy(x.date), x.name || "", x.maker || "", x.supplier || "", x.batch || "", x.qty || "", x.groups || ""] })), o);
/** Feed bought, from a ledger's own money entries. The amount paid is never on the page. */
export const feedFromMoney = (finance, o) => feedRecord((finance || []).filter((e) => !e.deleted && e.kind === "expense" && /feed/i.test(e.category || "") && e.date).map((e) => ({ date: e.date, name: e.product || e.note || "", maker: e.maker, groups: e.fedTo, supplier: e.supplier, batch: e.batch, qty: e.qty || (e.kg ? weight(e.kg) : ""), ref: e.id ? `finance:${e.id}` : null })), o);
export const weight = (kg) => (!+kg ? "" : +kg >= 1000 ? `${+(+kg / 1000).toFixed(3)} t` : `${+kg} kg`);

/** The MC3's line for an animal. An animal given a different number stays under its first one (column 1),
 *  with the new number and the date in column 2, as the book asks. x: { colour, breed, sex, dam, own, ref }. */
export function mc3Line(a, x) {
  const reps = a.replacementTags || []; const old = reps.filter((r) => r.note === "old number"); let next = 0;
  const col2 = reps.map((r) => (r.note === "old number" ? `${old[++next]?.tag || a.tag || ""} ${dm2(r.date)}` : `${r.tag && r.tag !== "Same no." ? r.tag + " " : ""}${dm2(r.date)}`).trim()).filter(Boolean);
  const dead = a.offTo === "Dead";
  return { day: a.onDate || a.dob || "", ref: x.ref, cells: [old[0]?.tag || a.tag || "", [a.retag, ...col2].filter(Boolean).join("; "), x.colour || "", x.breed || "", x.sex || "", dmy(a.dob), x.dam || "", dmy(a.onDate), [a.fromText, a.lot ? `Lot ${a.lot}` : ""].filter(Boolean).join(", "), dmy(a.offDate), dead ? `Dead${a.disposal ? `: ${a.disposal}` : ""}` : [a.offTo, a.disposal].filter(Boolean).join(", "), x.own || ""] };
}
export const herdRegister = (lines, o = {}) => book("mc3", lines, o);

const CODE = { born: "B", retag: "RT", on: "ON", off: "OFF", died: "D" };
/** SG3: lines from registerLines(); breedOf(line) = breed and genotype if known. */
export function flockRegister(lines, { breedOf = () => "", inventories = [], ...o } = {}) {
  const items = lines.filter((l) => CODE[l.event]).map((l) => { const move = l.event === "on" || l.event === "off";
    return { day: l.date, ref: l.coll && l.ref?.id ? `${l.coll}:${l.ref.id}` : null, cells: [CODE[l.event], l.event === "born" ? `${dMonY(l.date)} (${l.birthYear || String(l.date).slice(0, 4)})` : l.event === "died" ? monY(l.date) : dMonY(l.date), l.number || "", move ? l.serial || "" : l.tags || "", l.event === "retag" ? l.lost || "Lost" : DASH, move ? DASH : breedOf(l) || "", move ? l.holding || "" : ""] }; });
  return book("sg3", items, { before: [annualInventory(inventories)], ...o });
}
export const annualInventory = (list, o = {}) => book("sg3inv", list.filter((i) => !i.deleted && i.countDate).map((i) => { const c = i.counts || {}; const sheep = ["ewes", "eweLambs", "rams", "otherAdults", "lambs"].reduce((n, k) => n + (+c[k] || 0), 0);
  return { day: i.countDate, ref: i.id ? `inventories:${i.id}` : null, cells: [i.year || i.countDate.slice(0, 4), dMonY(i.countDate), +c.ewes || 0, +c.eweLambs || 0, +c.rams || 0, +c.otherAdults || 0, +c.lambs || 0, sheep, +c.goats || 0] }; }), o);

/** PM2. events: [{ code, date, n, serial, lost, mark, own, ref }]; totals: [{ date, total, own, ref }] */
export const pigRegister = (events, totals, o = {}) => book("pm2", events.map((e) => ({ day: e.date, ref: e.ref, cells: [e.code, dm2(e.date), e.n, e.serial || (/ON|OFF/.test(e.code) ? "" : DASH), e.lost || "", e.mark || "", e.own || ""] })), { before: [pigTotals(totals)], ...o });
export const pigTotals = (list, o = {}) => book("pm2total", list.map((t) => ({ day: t.date, ref: t.ref, cells: [longDate(t.date), t.total, t.own || ""] })), o);

// ---- drawing ----
const linesOf = (text, chars) => String(text).split("\n").reduce((n, t) => n + Math.max(1, Math.ceil(t.length / chars)), 0);
const tall = (f, row, skip = -1) => Math.max(1, ...row.map((c, i) => (i === skip ? 1 : linesOf(c, f.chars?.[i] || 40))));
/** Lines too long for a page (a big group's tags) run on to the next, under the same medicine or event. */
function lay(f, doc) {
  const out = []; const cap = f.ruled ? f.ruled * f.lines : f.lines;
  doc.rows.forEach((row, i) => {
    const ref = doc.refs?.[i]; const parts = f.split != null ? row[f.split].split(/[,;] /) : [];
    const each = (p) => linesOf(p, f.chars[f.split]); const need = parts.reduce((n, p) => n + each(p), 0);
    if (f.split == null || parts.length < 2) return out.push({ row, ref, h: f.chars ? tall(f, row) : 1 });
    if (need <= cap - 1) return out.push({ row, ref, parts, h: Math.max(need, tall(f, row, f.split)) });
    let run = [], used = 0, page = 0;
    const flush = () => { if (!run.length) return; const r = page ? row.map((c, k) => (k === f.split ? "" : k === 0 ? `${c} (continued)` : "")) : row; out.push({ row: r, ref, parts: run, h: Math.max(used, tall(f, r, f.split)) }); page++; run = []; used = 0; };
    for (const p of parts) { if (used + each(p) > cap - 3) flush(); run.push(p); used += each(p); }
    flush();
  });
  const pages = [[]]; let left = f.ruled || cap;
  for (const x of out) { const h = f.ruled ? Math.max(1, Math.ceil(x.h / (f.lines || 99))) : x.h + 1 / 3; if (h > left && pages[pages.length - 1].length) { pages.push([]); left = f.ruled || cap; } x.rows = h; pages[pages.length - 1].push(x); left -= h; }
  return pages;
}
const cells = (f, x) => x.row.map((c, i) => {
  if (f.dates?.includes(i)) { const [d, m, y] = /^\d\d\/\d\d\/\d{4}$/.test(c) ? c.split("/") : [c, "", ""]; return `<td class="d">${esc(d)}</td><td class="d">${esc(m)}</td><td class="d">${esc(y.slice(2))}</td>`; }
  const body = x.parts && i === f.split ? x.parts.map((p) => `<span class="one">${esc(p)}</span>`).join("") : i === f.split && c && String(c).length <= 24 ? `<span class="one">${esc(c)}</span>` : esc(c).replace(/\n/g, "<br>");
  return `${i === f.own ? '<td class="gap"></td>' : ""}<td${String(c).length > 46 && f.numbered ? ' class="sm"' : ""}>${body}</td>`;
}).join("");
const tap = (ref) => (!ref ? "" : ref.startsWith("bottle:") ? ` data-bottle="${esc(ref.slice(7))}" class="tap" tabindex="0" role="button"` : ` data-rec="${esc(ref)}" class="tap" tabindex="0" role="button"`);
function sheet(f, list, first) {
  const cols = f.w.flatMap((w, i) => (f.dates?.includes(i) ? [w / 3, w / 3, w / 3] : [w])); const sum = f.w.reduce((a, b) => a + b, 0);
  const n = cols.length; const used = list.reduce((t, x) => t + (x.rows || 1), 0); const blank = f.ruled ? Math.max(0, f.ruled - used) : 0; let no = 0;
  const num = () => (f.numbered ? `<td class="n">${++no}</td>` : ""); const gapAt = f.numbered ? n - 2 : -1;
  const empty = (cls) => `<tr class="${cls}">${num()}${cols.map((_, i) => `<td${i === gapAt ? ' class="gap"' : ""}></td>`).join("")}</tr>`;
  return `<table class="${f.ruled ? "ruled" : "open"}"><colgroup>${f.numbered ? '<col style="width:3.2%">' : ""}${cols.map((w) => `<col style="width:${((w / sum) * (f.numbered ? 96.8 : 100)).toFixed(2)}%">`).join("")}</colgroup><thead>${typeof f.head === "function" ? f.head(first) : f.head}</thead><tbody>${
    list.map((x) => `<tr${tap(x.ref)}>${num()}${cells(f, x)}</tr>`).join("")}${f.ruled ? Array.from({ length: blank }, () => empty("blank")).join("") : empty("fill")}</tbody></table>`;
}
/** The pages of a record, as they are in DAERA's book. */
export function officialHtml(doc) {
  const f = FORMS[doc.form]; const pages = lay(f, doc); const out = [];
  const step = f.two ? 2 : 1; const total = Math.ceil(pages.length / step);
  for (let i = 0; i < pages.length; i += step) {
    const mark = [...(doc.keeper || []), doc.mark || "", `Page ${i / step + 1} of ${total}`].filter(Boolean).join(" · ");
    out.push(`<section class="dbk dbk-${doc.form}${f.tall ? " tall" : ""}${f.black ? " black" : ""}">${f.top || ""}${f.two ? `<div class="two">${sheet(f, pages[i])}${sheet(f, pages[i + 1] || [])}</div>` : sheet(f, pages[i], !i)}${f.foot || ""}<p class="dm">${esc(mark)}</p></section>`);
  }
  return (doc.before || []).map((d) => officialHtml({ keeper: doc.keeper, ...d })).join("") + out.join("");
}
