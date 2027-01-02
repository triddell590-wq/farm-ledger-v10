// The medicine store (Tom, 25 Dec): one list for the whole farm, opened from every ledger
// (#/l/<lid>/medicines) and from the farm (#/farm/medicines). Medicines are added here before they
// are used, with the label's dose and withdrawal for each kind of animal, so a treatment fills itself in.
// Every bottle is its own entry (Tom, 30 Dec), with what DAERA's purchase page asks for. An empty one is
// taken out of the store; its record stays, so nothing already written about it changes.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { textField, selectField, chipGroup, checkRow, wireForm, guardButton } from "../ui/form.js";
import { pair } from "../ui/med-form.js";
import { toast } from "../ui/toast.js";
import { session } from "../services/session.js";
import { updateRecord, addRecord, softDelete } from "../services/records.js";
import { watchStore, storePlace, placeOf, cleanMedicine, clearOld, asRecord, labelOf, doseRateText, farmKinds, kindOf, kindName, ANIMAL_KINDS, batchOf, expiryOf, bottleSort, bottleGaps, sameName, finishBottle, unfinishBottle, disposeBottle } from "../services/med-store.js";
import { todayStr, daysBetween } from "../core/dates.js";
import { listDateY, num } from "../ui/format.js";
import { makeScreen, largeTitle, backLink, emptyState, groupLabel, farmTabs } from "./common.js";

const UNITS = ["ml", "g", "dose", "tablet", "bolus", "tube"];
const SOON = 30;
/** late = out of date, soon = within 30 days, ok = the rest. */
export const expiryState = (p, today = todayStr()) => { if (!/^\d{4}-\d\d-\d\d$/.test(p.expiry || "")) return "ok"; const d = daysBetween(today, p.expiry); return d < 0 ? "late" : d <= SOON ? "soon" : "ok"; };
const typesOn = (ledger) => session.ledgers.filter((l) => l.farmId === ledger.farmId).map((l) => l.type);
const AN = { cattle: ["a 100 kg calf", 100, "a 500 kg animal", 500], sheep: ["a 20 kg lamb", 20, "a 70 kg ewe", 70], pigs: ["a 10 kg piglet", 10, "a 100 kg pig", 100], poultry: ["1 kg of birds", 1, "100 kg of birds", 100] };

/** The store's bottles once (those taken out too). */
const bottlesNow = (ledger) => new Promise((done) => { let stop = null, over = false; stop = watchStore(ledger, (l) => { if (over) return; over = true; done(l); setTimeout(() => stop && stop(), 0); }); if (!storePlace(ledger).home) done([]); });
/** Open a bottle from a line in DAERA's books. */
export async function openBottle(ledger, id) { const r = (await bottlesNow(ledger)).find((p) => p.id === id); if (r) medicineSheet(ledger, r); else toast("That bottle isn't in the store any more"); }
const called = (p) => `${p.name}${batchOf(p) ? ` (batch ${batchOf(p)})` : ""}`;
const HOW = ["Returned to vet practice", "Returned to supplier", "Licensed waste contractor", "Other"];
/** DAERA's disposal page: what was disposed of, how much, how and where. */
export function disposeSheet(ledger, p) {
  const body = el(html`<form novalidate class="med-form"><p class="hint" style="margin-top:0">${called(p)}</p><div class="form-group">
    ${pair(textField({ name: "date", label: "Date disposed of", type: "date", value: todayStr() }), textField({ name: "qty", label: "How much", placeholder: "e.g. 40 ml" }))}
    ${selectField({ name: "how", label: "How", value: "", options: [{ value: "", label: "Choose" }, ...HOW.map((h) => ({ value: h, label: h }))] })}
    ${textField({ name: "where", label: "Where", placeholder: "e.g. the practice's name" })}</div>
    ${checkRow("gone", "None of it is left", true, "Takes the bottle out of the store")}</form>`);
  const btn = el(html`<button type="button" class="btn">Save disposal</button>`); const f = wireForm(body);
  const missing = () => { const v = f.values(); return !v.date ? "Add the date" : !v.qty.trim() ? "Add how much" : !v.how ? "Say how it was disposed of" : !v.where.trim() ? "Say where it went" : null; };
  const paint = () => guardButton(btn, "Save disposal", missing); f.onChange(paint); paint();
  const sh = openSheet({ title: "Dispose of medicine", body, footer: btn, cancelText: "Cancel", isDirty: () => !!f.values().qty, discardTitle: "Discard this disposal?" });
  btn.onclick = () => { if (missing()) return; const v = f.values(); disposeBottle(ledger, p, { date: v.date, qty: v.qty, how: `${v.how === "Other" ? "" : `${v.how}, `}${v.where.trim()}`, gone: v.gone }); sh.close(true, { force: true }); toast(`Disposal recorded${v.gone ? `, and ${p.name} is out of the store` : ""}`); };
  return sh.done;
}
/** Which bottle was disposed of? other: for something that isn't in the store. */
export async function disposePicker(ledger, other = null) {
  const list = (await bottlesNow(ledger)).filter((p) => !p.finishedOn).sort(bottleSort); if (!list.length && other) return other();
  const body = el(html`<div>${list.length ? html`<div class="list">${list.map((p) => html`<button type="button" class="row no-lead" data-b="${p.id}"><span class="main"><span class="primary">${p.name}</span><span class="secondary">${bottleLine(p) || "No batch number yet"}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div>` : html`<p class="ink-2">The store is empty.</p>`}${other ? html`<button type="button" class="text-btn" data-other style="margin-top:12px">Something that isn't in the store</button>` : ""}</div>`);
  const sh = openSheet({ title: "Which bottle?", body, cancelText: "Cancel" }); const go = (fn) => { sh.close(true, { force: true }); setTimeout(fn, 60); };
  body.querySelectorAll("[data-b]").forEach((b) => (b.onclick = () => go(() => disposeSheet(ledger, list.find((p) => p.id === b.dataset.b)))));
  body.querySelector("[data-other]")?.addEventListener("click", () => go(other));
}

/** Add a bottle, or change one (r). like: another bottle of the same medicine, so its label is filled in.
 *  ledger = a sector ledger or the farm's own space. */
/** A photographed box: what its code and words say, with the last bottle of the same medicine for the doses.
 *  scan: { text, code, files }; keep: what had been typed already. */
export async function medicineFromScan(ledger, scan, keep = {}) {
  const [{ readMedicine, withCode }, { sameCode }, known] = await Promise.all([import("../services/read-paper.js"), import("../services/barcode.js"), bottlesNow(ledger).catch(() => [])]);
  const med = withCode(readMedicine(scan.text, { known: known.map((p) => p.name) }), scan.code); const newest = [...known].sort((a, b) => String(b.boughtOn || "").localeCompare(String(a.boughtOn || "")));
  const byCode = med.gtin ? newest.find((p) => sameCode(p.gtin, med.gtin)) : null; const like = byCode || (med.proved.has("name") ? newest.find((p) => sameName(p, { name: med.name })) : null) || null;
  return medicineSheet(ledger, null, { like, read: { ...med, name: like?.name || med.name, byCode: !!byCode }, scan, keep });
}
/** like: another bottle of this one. read, scan, keep: see medicineFromScan. */
export function medicineSheet(ledger, bottle = null, { like = null, read = null, scan = null, keep = {} } = {}) {
  const r = bottle; const from = bottle || like;
  const { home, can } = storePlace(ledger); const types = typesOn(ledger); const mine = kindOf(ledger.type);
  const farm = farmKinds(ledger.farmId);
  // a first box: the label's own dose and withdrawal, only when it gives one set of figures for one of the farm's animals
  const only = read && !like && !read.several ? (read.kinds.length === 1 ? read.kinds[0] : !read.kinds.length && farm.length === 1 ? farm[0] : null) : null;
  const fromLabel = only && farm.includes(only) ? labelOf({ rateAmount: read.rateAmount && read.rateKg ? read.rateAmount : null, rateKg: read.rateAmount && read.rateKg ? read.rateKg : null, wdMeat: read.wdMeat, ...(only === "cattle" ? { wdMilkHours: read.wdMilkHours } : {}) }) : {};
  const has = from?.animals || (Object.keys(fromLabel).length ? { [only]: fromLabel } : {});
  // this ledger's own animal first, then the others on the farm and any it's already set up for
  const kinds = ANIMAL_KINDS.map(([k]) => k).filter((k) => farm.includes(k) || has[k] || k === mine).sort((a, b) => (b === mine) - (a === mine));
  const picked = Object.keys(has).length ? Object.keys(has) : mine ? [mine] : kinds.length === 1 ? kinds : [];
  const old = from && !Object.keys(has).length ? labelOf(from) : {}; // saved before the app asked which animal
  const block = (k) => {
    const l = has[k] || {}; const n = (name, label, ph, mode = "numeric") => textField({ name: `${k}_${name}`, label, value: l[name] ?? "", inputmode: mode, placeholder: ph });
    return html`<div class="med-kind" data-kind="${k}" hidden><h3>${kindName(k)}</h3><div class="form-group">${pair(n("rateAmount", "Dose amount", "e.g. 1", "decimal"), n("rateKg", "for every (kg)", k === "cattle" ? "e.g. 50" : k === "sheep" ? "e.g. 5" : "e.g. 10", "decimal"))}
      ${n("dosePerHead", "Or the same for all", "e.g. 2", "decimal")}
      <div class="pair">${n("wdMeat", "Meat withdrawal (days)", "0 if none")}${k === "cattle" && (types.includes("dairy") || l.wdMilkHours != null) ? n("wdMilkHours", "Milk withdrawal (hours)", "0 if none") : ""}${k === "poultry" && (types.includes("layers") || l.wdEggs != null) ? n("wdEggs", "Egg withdrawal (days)", "0 if none") : ""}</div></div><p class="hint" data-rate></p></div>`;
  };
  const units = [...new Set([...UNITS, from?.unit].filter(Boolean))]; const gaps = r ? bottleGaps(r) : []; const gone = r?.finishedOn; const lid = `sup-${Math.random().toString(36).slice(2, 8)}`;
  const body = el(html`<form novalidate class="med-form">
    ${r && can ? html`<div class="bottle-acts">${gone ? html`<p class="hint" style="margin:0 0 8px">Taken out of the store on ${listDateY(gone).slice(4)}. Its records are kept.</p><button type="button" class="btn secondary" data-back>Put it back in the store</button>` : html`<button type="button" class="btn secondary" data-empty>${raw(icon("check"))}It's empty: take it out</button><button type="button" class="btn secondary" data-another>${raw(icon("plus"))}Add another bottle</button>`}</div>` : ""}
    ${gaps.length ? html`<p class="info-card" data-gaps style="margin-bottom:12px">${raw(icon("info"))}<span>DAERA's purchase page still needs: ${gaps.join(", ")}.</span></p>` : ""}
    ${!r && can ? html`<button type="button" class="btn secondary" data-scan style="margin-bottom:12px">${raw(icon("camera"))}${read ? "Photo another side of the box" : "Scan the box"}</button>` : ""}${read ? scanNote(read, like, fromLabel) : ""}
    <div class="form-group">${textField({ name: "name", label: "Medicine", value: from?.name || read?.name || keep.name || "", placeholder: "e.g. Draxxin", autofocus: !from })}
      ${selectField({ name: "unit", label: "Measured in", value: from?.unit || read?.unit || "ml", options: units.map((u) => ({ value: u, label: u })) })}</div>
    ${kinds.length > 1 ? html`<p class="form-label">Which animals is it for?</p>${chipGroup("kinds", kinds.map((k) => ({ value: k, label: kindName(k) })), picked)}` : ""}
    ${Object.keys(old).length ? html`<p class="hint" data-old>Saved before without saying which animal: ${[doseRateText(old, from.unit), old.wdMeat != null ? `meat ${old.wdMeat} days` : ""].filter(Boolean).join(", ")}. Check the label and add it to the right one.</p>` : ""}
    ${kinds.map(block)}
    <p class="form-label">On this bottle</p>
    <div class="form-group">${pair(textField({ name: "batch", label: "Batch number", value: batchOf(r) || read?.batch || keep.batch || "", placeholder: read ? "Couldn't read it" : "On the bottle" }), textField({ name: "expiry", label: "Expiry date", type: /^\d{4}-|^$/.test(expiryOf(r)) ? "date" : "text", value: expiryOf(r) || read?.expiry || keep.expiry || "" }))}</div>
    <p class="form-label">When you bought it</p>
    <div class="form-group">${pair(textField({ name: "boughtOn", label: "Date bought", type: "date", value: r ? r.boughtOn || "" : keep.boughtOn || todayStr() }), textField({ name: "quantity", label: "Quantity bought", value: r?.quantity || keep.quantity || read?.size || "", placeholder: "e.g. 100 ml" }))}
      ${textField({ name: "source", label: "Bought from", value: keep.source || from?.source || "", placeholder: "Vet or supplier's full name" })}<datalist id="${lid}"></datalist>
      <div data-addr hidden>${textField({ name: "sourceAddress", label: "Their address", value: r?.sourceAddress || "", placeholder: "DAERA needs it the first time" })}</div></div>
    ${toCheck(read, fromLabel).length ? html`<div class="form-group" style="margin-top:12px">${checkRow("checked", `I've checked the ${toCheck(read, fromLabel).join(", ")} against the box`, false)}</div>` : ""}
    ${r && can ? html`<div class="bottle-more">${gone ? "" : html`<button type="button" class="text-btn" data-dispose>Dispose of what's left</button>`}<button type="button" class="text-btn danger" data-del>Added by mistake: delete it</button></div>` : ""}</form>`);
  body.querySelector("[name=source]").setAttribute("list", lid);
  if (!can) body.querySelectorAll("input,select,.chip").forEach((i) => (i.disabled = true));
  const btn = el(html`<button type="button" class="btn">Save medicine</button>`); let known = []; const word = r ? "Save medicine" : "Save this bottle"; const f = wireForm(body);
  const n = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;
  const on = (v) => (kinds.length > 1 ? kinds.filter((k) => (v.kinds || []).includes(k)) : kinds);
  const missing = () => {
    const v = f.values(); if (!v.name.trim()) return "Name the medicine to save"; if (kinds.length && !on(v).length) return "Choose which animals it's for";
    for (const k of on(v)) { const a = n(v[`${k}_rateAmount`]), kg = n(v[`${k}_rateKg`]); const w = on(v).length > 1 ? `${kindName(k)}: ` : ""; if (!!a !== !!kg) return a ? `${w}${w ? "say" : "Say"} how many kg that dose is for` : `${w}${w ? "add" : "Add"} the dose amount`; }
    if (!r) { const need = [["batch", "Add the batch number"], ["expiry", "Add the expiry date"], ["boughtOn", "Add the date you bought it"], ["quantity", "Add how much you bought"], ["source", "Say who you bought it from"]].find(([x]) => !String(v[x] || "").trim()); if (need) return need[1]; }
    if (toCheck(read, fromLabel).length && !v.checked) return "Check it against the box, then tick";
    return null;
  };
  const paint = () => {
    const v = f.values(); const live = on(v);
    body.querySelectorAll("[data-kind]").forEach((b) => {
      const k = b.dataset.kind; b.hidden = !live.includes(k); const a = n(v[`${k}_rateAmount`]), kg = n(v[`${k}_rateKg`]); const [s1, w1, s2, w2] = AN[k];
      b.querySelector("[data-rate]").textContent = a && kg ? `So ${s1} gets ${num((a / kg) * w1, 2)} ${v.unit}, ${s2} ${num((a / kg) * w2, 1)} ${v.unit}. Check that against the label.` : k === "poultry" ? "Leave the dose blank if it goes in the water or feed." : "Add the label's dose and it fills in when you treat.";
    });
    const addrOf = known.find((p) => p.id !== r?.id && p.sourceAddress && sameName({ name: p.source }, { name: v.source })); body.querySelector("[data-addr]").hidden = !v.source.trim() || (!!addrOf && !v.sourceAddress);
    guardButton(btn, word, missing);
  };
  f.onChange(paint); paint();
  const start = read ? "" : JSON.stringify(f.values());
  const sh = openSheet({ title: r ? r.name : read ? "Check the medicine" : like ? `Another ${like.name}` : "Add a medicine", body, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(f.values()) !== start, discardTitle: "Discard this medicine?" });
  bottlesNow(ledger).then((l) => { known = l; body.querySelector("datalist").append(...[...new Set(l.map((p) => p.source).filter(Boolean))].map((s) => new Option(s))); paint(); }).catch(() => {});
  const at = r ? placeOf(ledger, r) : home; // one kept in a Beef or Dairy ledger's own list is changed where it lives
  btn.onclick = () => {
    if (missing()) return; const v = f.values(); const rec = cleanMedicine(v); if (body.querySelector("[data-addr]").hidden && !r?.sourceAddress) delete rec.sourceAddress;
    rec.animals = Object.fromEntries(on(v).map((k) => [k, labelOf(Object.fromEntries(["rateAmount", "rateKg", "dosePerHead", "wdMeat", "wdMilkHours", "wdEggs"].map((x) => [x, v[`${k}_${x}`]])))]));
    if (!r && (read?.gtin || like?.gtin)) rec.gtin = read?.gtin || like.gtin; // next time the stripes alone say what it is
    if (r) updateRecord(at, "medProducts", asRecord(r), { ...rec, ...clearOld(r) }); else addRecord(home, "medProducts", rec);
    sh.close(true, { force: true }); toast(`${rec.name} ${r ? "saved" : "is in the medicine store"}`);
  };
  const sc = body.querySelector("[data-scan]");
  if (sc) sc.onclick = async () => { const { pickFiles } = await import("../services/photo-image.js"); const files = await pickFiles({ camera: true, multiple: false }); if (!files.length) return; const v = f.values(); const typed = {}; for (const k of ["name", "batch", "expiry", "quantity", "source", "boughtOn"]) if (v[k] && v[k] !== (read?.[k] ?? "")) typed[k] = v[k];
    sh.close(true, { force: true }); setTimeout(() => import("../ui/photo-first.js").then((m) => m.photoFirst(files, { ledgers: [ledger], as: "medicine", more: scan, keep: typed })), 250); };
  const d = body.querySelector("[data-del]");
  if (d) d.onclick = async () => { if (await confirmSheet({ title: `Delete ${called(r)}?`, body: "Only for a bottle you never had: its line comes off the purchase record too. If it's just empty, choose “It's empty: take it out” instead. Treatments already recorded stay as they are.", confirm: "Delete", danger: true })) { softDelete(at, "medProducts", r.id); sh.close(true, { force: true }); toast("Deleted"); } };
  const act = (sel, fn) => body.querySelector(sel)?.addEventListener("click", () => { sh.close(true, { force: true }); fn(); });
  act("[data-empty]", () => { finishBottle(ledger, r); toast(`${called(r)} is out of the store. Its records haven't changed`, { action: "Undo", onAction: () => unfinishBottle(ledger, { ...r, finishedOn: todayStr() }) }); });
  act("[data-back]", () => { unfinishBottle(ledger, r); toast(`${called(r)} is back in the store`); });
  act("[data-another]", () => setTimeout(() => medicineSheet(ledger, null, { like: r }), 60)); act("[data-dispose]", () => setTimeout(() => disposeSheet(ledger, r), 60));
  return sh.done;
}

/** Read from the words, not proved by the code: looked at by the farmer before it can be saved. */
function toCheck(read, fromLabel = {}) {
  if (!read) return []; return [[read.batch && !read.proved.has("batch"), "batch number"], [read.expiry && !read.proved.has("expiry"), "expiry date"], [fromLabel.rateAmount != null, "dose"], [fromLabel.wdMeat != null || fromLabel.wdMilkHours != null, "withdrawal"]].filter(([x]) => x).map(([, w]) => w);
}
function scanNote(read, like, fromLabel) {
  const no = [[read.name, "the name"], [read.batch, "the batch number"], [read.expiry, "the expiry date"]].filter(([v]) => !v).map(([, w]) => w); const gone = read.expiry && read.expiry < todayStr();
  return html`<div class="info-card" data-scan-note style="margin-bottom:12px">${raw(icon("info"))}<span>${like ? `${read.byCode ? "You've scanned this one before" : "You've had this one before"}. The doses and withdrawals are the ones you saved then.` : Object.keys(fromLabel).length ? "Read from the box. Check every figure against the label." : read.several ? "The label has different doses or withdrawals on it. Put in the ones for your animals." : "The dose and withdrawal have to come from the label."}${no.length ? ` Couldn't read ${no.join(" or ")}: photo that side, or type it in.` : ""}</span></div>
    ${gone ? html`<div class="warn-card" style="margin-bottom:12px">${raw(icon("alert"))}<span>The expiry date read from it has passed. Check the box before you use it.</span></div>` : ""}`;
}

/** What tells one bottle from the next. */
const bottleLine = (p) => [batchOf(p) ? `Batch ${batchOf(p)}` : "", /^\d{4}-/.test(expiryOf(p)) ? `expiry ${listDateY(expiryOf(p)).slice(4)}` : expiryOf(p) ? `expiry ${expiryOf(p)}` : "", p.quantity || ""].filter(Boolean).join(" · ");
/** several: there's more than one bottle of it; first: the one that shows the doses. */
const row = (p, mine, several = false, first = true) => {
  const st = expiryState(p); const set = ANIMAL_KINDS.map(([k]) => k).filter((k) => p.animals?.[k]).sort((a, b) => (b === mine) - (a === mine));
  const line = (k) => { const l = p.animals[k]; const rate = doseRateText(l, p.unit); return html`<span class="med-for"><b>${kindName(k)}</b> <span class="ink-2">${rate || "no dose rate yet"}</span>
      <span class="med-pills">${l.wdMeat != null ? html`<span class="pill info">Meat ${l.wdMeat ? `${l.wdMeat} days` : "nil"}</span>` : html`<span class="pill due">${raw(icon("alert"))}Add the withdrawal</span>`}${l.wdMilkHours != null ? html`<span class="pill info">Milk ${l.wdMilkHours ? `${l.wdMilkHours} h` : "nil"}</span>` : ""}${l.wdEggs != null ? html`<span class="pill info">Eggs ${l.wdEggs ? `${l.wdEggs} days` : "nil"}</span>` : ""}</span></span>`; };
  return html`<button type="button" class="row med-row" data-id="${p.id}"><span class="tile neutral">${raw(icon("syringe"))}</span><span class="main"><span class="primary"><b>${p.name}</b></span>
    ${st === "late" ? html`<span class="med-pills"><span class="pill late">${raw(icon("alert"))}Out of date</span></span>` : st === "soon" ? html`<span class="med-pills"><span class="pill due">${raw(icon("clock"))}Expires ${listDateY(p.expiry).slice(4)}</span></span>` : ""}
    ${several ? html`<span class="bottle-id">${bottleLine(p) || "No batch number yet"}</span>` : ""}${!first ? "" : html`${set.map(line)}${!set.length ? html`<span class="med-pills"><span class="pill due">${raw(icon("alert"))}Add which animals it's for</span></span>` : mine && !set.includes(mine) ? html`<span class="secondary">No ${kindName(mine).toLowerCase()} dose yet</span>` : ""}`}
    ${!several && bottleLine(p) ? html`<span class="secondary">${bottleLine(p)}</span>` : ""}${bottleGaps(p).length ? html`<span class="secondary due-ink">Still needed: ${bottleGaps(p).join(", ")}</span>` : ""}</span><span class="chev">${raw(icon("chevron"))}</span></button>`;
};

/** The list itself, for a ledger's page or the farm's. */
export function medicineStore(ledger, back) {
  const { can } = storePlace(ledger); const st = { q: "", list: null };
  const body = el(html`<div class="med-store">${backLink(back.href, back.label)}${largeTitle("Medicine store", "Every bottle on the farm, with the dose for each kind of animal")}
    ${can ? html`<button type="button" class="btn" data-add style="margin-bottom:12px">${raw(icon("plus"))}Add a medicine</button>` : ""}
    <div class="search-field" data-search hidden>${raw(icon("search"))}<input type="search" placeholder="Search medicines" aria-label="Search medicines" autocomplete="off"></div><div data-out></div></div>`);
  const paint = () => {
    const out = body.querySelector("[data-out]"); const every = [...(st.list || [])].sort(bottleSort); const all = every.filter((p) => !p.finishedOn); const gone = every.filter((p) => p.finishedOn).sort((a, b) => b.finishedOn.localeCompare(a.finishedOn));
    body.querySelector("[data-search]").hidden = all.length < 8;
    if (!every.length) { out.replaceChildren(el(emptyState({ iconName: "syringe", title: "No medicines in the store yet", body: "Add every bottle you have, even two of the same. When you treat, pick the one you used and its dose, batch and withdrawal fill themselves in." }))); return; }
    const list = all.filter((p) => !st.q || `${p.name} ${batchOf(p)}`.toLowerCase().includes(st.q.toLowerCase()));
    const parts = [["Out of date", "late"], ["Expires within 30 days", "soon"], ["In the store", "ok"]].map(([h, k]) => [h, list.filter((p) => expiryState(p) === k)]).filter(([, l]) => l.length);
    out.replaceChildren(el(html`<div>${parts.length ? parts.map(([h, l]) => html`<div class="section">${groupLabel(h, l.length)}<div class="list">${l.map((p, i) => row(p, kindOf(ledger.type), all.filter((x) => sameName(x, p)).length > 1, !i || !sameName(l[i - 1], p)))}</div></div>`) : html`<div class="card pad ink-2" style="margin-top:12px">${st.q ? `No medicine matches “${st.q}”.` : "Every bottle is used up."}</div>`}
      ${gone.length ? html`<details class="more-box bottle-gone" ${raw(st.gone ? "open" : "")}><summary><span class="main"><b>Empty bottles</b><span>${gone.length} taken out, records kept</span></span>${raw(icon("chevron"))}</summary><div class="list">${gone.map((p) => html`<button type="button" class="row no-lead" data-id="${p.id}"><span class="main"><span class="primary">${p.name}</span><span class="secondary">${[bottleLine(p), `taken out ${listDateY(p.finishedOn).slice(4)}`].filter(Boolean).join(" · ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div></details>` : ""}</div>`));
    out.querySelector(".bottle-gone")?.addEventListener("toggle", (e) => { st.gone = e.target.open; });
    out.querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => medicineSheet(ledger, every.find((p) => p.id === b.dataset.id))));
  };
  body.querySelector("[data-search] input").addEventListener("input", (e) => { st.q = e.target.value.trim(); paint(); });
  body.querySelector("[data-add]")?.addEventListener("click", () => medicineSheet(ledger));
  const stop = watchStore(ledger, (list) => { st.list = list; paint(); });
  return { el: body, title: "Medicine store", depth: 1, destroy: stop, fab: can ? () => medicineSheet(ledger) : null };
}

/** #/farm/medicines */
export default async function farmMedicines() {
  const farm = session.farm(); const space = farm && farm.space; const back = { href: "#/farm/more", label: "More" };
  const s = space && storePlace(space).read ? medicineStore(space, back)
    : { el: el(html`<div>${backLink(back.href, back.label)}${largeTitle("Medicine store", farm?.farmName || "")}${emptyState({ iconName: "lock", title: "Only the farm's owner and managers see the whole farm's store", body: "Open it from your own ledger's More tab instead." })}</div>`), title: "Medicine store" };
  return makeScreen({ body: s.el, title: s.title, area: "farm", tab: "more", depth: 1, chrome: { tabs: farmTabs(), tab: "more", fab: s.fab || null }, destroy: s.destroy });
}
