// The medicine store (Tom, 25 Dec): one list for the whole farm, opened from every ledger
// (#/l/<lid>/medicines) and from the farm (#/farm/medicines). Medicines are added here before they
// are used, with the label's dose and withdrawal for each kind of animal, so a treatment fills itself in.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { textField, selectField, chipGroup, wireForm, guardButton } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { session } from "../services/session.js";
import { updateRecord, addRecord, softDelete } from "../services/records.js";
import { watchStore, storePlace, cleanMedicine, clearOld, asRecord, labelOf, doseRateText, farmKinds, kindOf, kindName, ANIMAL_KINDS } from "../services/med-store.js";
import { todayStr, daysBetween } from "../core/dates.js";
import { listDateY, num } from "../ui/format.js";
import { makeScreen, largeTitle, backLink, emptyState, groupLabel, farmTabs } from "./common.js";

const UNITS = ["ml", "g", "dose", "tablet", "bolus", "tube"];
const SOON = 30;
/** late = out of date, soon = within 30 days, ok = the rest. */
export const expiryState = (p, today = todayStr()) => { if (!/^\d{4}-\d\d-\d\d$/.test(p.expiry || "")) return "ok"; const d = daysBetween(today, p.expiry); return d < 0 ? "late" : d <= SOON ? "soon" : "ok"; };
const typesOn = (ledger) => session.ledgers.filter((l) => l.farmId === ledger.farmId).map((l) => l.type);
const AN = { cattle: ["a 100 kg calf", 100, "a 500 kg animal", 500], sheep: ["a 20 kg lamb", 20, "a 70 kg ewe", 70], pigs: ["a 10 kg piglet", 10, "a 100 kg pig", 100], poultry: ["1 kg of birds", 1, "100 kg of birds", 100] };

/** Add a medicine, or change one (r). ledger = a sector ledger or the farm's own space. */
export function medicineSheet(ledger, r = null) {
  const { home, can } = storePlace(ledger); const types = typesOn(ledger); const mine = kindOf(ledger.type);
  const has = r?.animals || {}; const farm = farmKinds(ledger.farmId);
  // this ledger's own animal first, then the others on the farm and any it's already set up for
  const kinds = ANIMAL_KINDS.map(([k]) => k).filter((k) => farm.includes(k) || has[k] || k === mine).sort((a, b) => (b === mine) - (a === mine));
  const picked = Object.keys(has).length ? Object.keys(has) : mine ? [mine] : kinds.length === 1 ? kinds : [];
  const old = r && !Object.keys(has).length ? labelOf(r) : {}; // saved before the app asked which animal
  const block = (k) => {
    const l = has[k] || {}; const n = (name, label, ph, mode = "numeric") => textField({ name: `${k}_${name}`, label, value: l[name] ?? "", inputmode: mode, placeholder: ph });
    return html`<div class="med-kind" data-kind="${k}" hidden><h3>${kindName(k)}</h3><div class="form-group">${n("rateAmount", "Dose amount", "e.g. 1", "decimal")}${n("rateKg", "for every (kg)", k === "cattle" ? "e.g. 50" : k === "sheep" ? "e.g. 5" : "e.g. 10", "decimal")}
      ${n("dosePerHead", "or the same for every animal", "e.g. 2", "decimal")}</div><p class="hint" data-rate></p>
      <div class="form-group">${n("wdMeat", "Meat withdrawal (days)", "0 if none")}${k === "cattle" && (types.includes("dairy") || l.wdMilkHours != null) ? n("wdMilkHours", "Milk withdrawal (hours)", "0 if none") : ""}${k === "poultry" && (types.includes("layers") || l.wdEggs != null) ? n("wdEggs", "Egg withdrawal (days)", "0 if none") : ""}</div></div>`;
  };
  const units = [...new Set([...UNITS, r?.unit].filter(Boolean))];
  const body = el(html`<form novalidate>
    <div class="form-group">${textField({ name: "name", label: "Medicine", value: r?.name || "", placeholder: "e.g. Draxxin", autofocus: !r })}
      ${selectField({ name: "unit", label: "Measured in", value: r?.unit || "ml", options: units.map((u) => ({ value: u, label: u })) })}</div>
    ${kinds.length > 1 ? html`<p class="form-label">Which animals is it for?</p>${chipGroup("kinds", kinds.map((k) => ({ value: k, label: kindName(k) })), picked)}<p class="hint">The label's dose and withdrawal can differ for each, so each has its own.</p>` : ""}
    ${Object.keys(old).length ? html`<p class="hint" data-old>Saved before without saying which animal: ${[doseRateText(old, r.unit), old.wdMeat != null ? `meat ${old.wdMeat} days` : ""].filter(Boolean).join(", ")}. Check the label and add it to the right one.</p>` : ""}
    ${kinds.map(block)}
    <p class="form-label">On the bottle</p>
    <div class="form-group">${textField({ name: "batch", label: "Batch number", value: r?.batch || r?.batchNumber || "", optional: true })}${textField({ name: "expiry", label: "Expiry date", type: "date", value: r?.expiry || "", optional: true })}${textField({ name: "source", label: "Bought from", value: r?.source || "", optional: true })}</div>
    ${r && can ? html`<button type="button" class="text-btn danger" data-del style="margin-top:12px">Remove this medicine</button>` : ""}</form>`);
  if (!can) body.querySelectorAll("input,select,.chip").forEach((i) => (i.disabled = true));
  const btn = el(html`<button type="button" class="btn">Save medicine</button>`); const f = wireForm(body);
  const n = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;
  const on = (v) => (kinds.length > 1 ? kinds.filter((k) => (v.kinds || []).includes(k)) : kinds);
  const missing = () => {
    const v = f.values(); if (!v.name.trim()) return "Name the medicine to save"; if (kinds.length && !on(v).length) return "Choose which animals it's for";
    for (const k of on(v)) { const a = n(v[`${k}_rateAmount`]), kg = n(v[`${k}_rateKg`]); const w = on(v).length > 1 ? `${kindName(k)}: ` : ""; if (!!a !== !!kg) return a ? `${w}${w ? "say" : "Say"} how many kg that dose is for` : `${w}${w ? "add" : "Add"} the dose amount`; }
    return null;
  };
  const paint = () => {
    const v = f.values(); const live = on(v);
    body.querySelectorAll("[data-kind]").forEach((b) => {
      const k = b.dataset.kind; b.hidden = !live.includes(k); const a = n(v[`${k}_rateAmount`]), kg = n(v[`${k}_rateKg`]); const [s1, w1, s2, w2] = AN[k];
      b.querySelector("[data-rate]").textContent = a && kg ? `So ${s1} gets ${num((a / kg) * w1, 2)} ${v.unit}, ${s2} ${num((a / kg) * w2, 1)} ${v.unit}. Check that against the label.` : k === "poultry" ? "Leave the dose blank if it goes in the water or feed." : "Add the label's dose and it fills in when you treat.";
    });
    guardButton(btn, "Save medicine", missing);
  };
  f.onChange(paint); paint();
  const start = JSON.stringify(f.values());
  const sh = openSheet({ title: r ? r.name : "Add a medicine", body, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(f.values()) !== start, discardTitle: "Discard this medicine?" });
  const at = r?.local && r.lid ? r.lid : home; // one kept in a Beef or Dairy ledger's own list is changed where it lives
  btn.onclick = () => {
    if (missing()) return; const v = f.values(); const rec = cleanMedicine(v);
    rec.animals = Object.fromEntries(on(v).map((k) => [k, labelOf(Object.fromEntries(["rateAmount", "rateKg", "dosePerHead", "wdMeat", "wdMilkHours", "wdEggs"].map((x) => [x, v[`${k}_${x}`]])))]));
    if (r) updateRecord(at, "medProducts", asRecord(r), { ...rec, ...clearOld(r) }); else addRecord(home, "medProducts", rec);
    sh.close(true, { force: true }); toast(`${rec.name} ${r ? "saved" : "is in the medicine store"}`);
  };
  const d = body.querySelector("[data-del]");
  if (d) d.onclick = async () => { if (await confirmSheet({ title: `Remove ${r.name}?`, body: "Treatments already recorded with it stay as they are.", confirm: "Remove", danger: true })) { softDelete(at, "medProducts", r.id); sh.close(true, { force: true }); toast("Removed"); } };
  return sh.done;
}

const row = (p, mine) => {
  const st = expiryState(p); const set = ANIMAL_KINDS.map(([k]) => k).filter((k) => p.animals?.[k]).sort((a, b) => (b === mine) - (a === mine));
  const line = (k) => { const l = p.animals[k]; const rate = doseRateText(l, p.unit); return html`<span class="med-for"><b>${kindName(k)}</b> <span class="ink-2">${rate || "no dose rate yet"}</span>
      <span class="med-pills">${l.wdMeat != null ? html`<span class="pill info">Meat ${l.wdMeat ? `${l.wdMeat} days` : "nil"}</span>` : html`<span class="pill due">${raw(icon("alert"))}Add the withdrawal</span>`}${l.wdMilkHours != null ? html`<span class="pill info">Milk ${l.wdMilkHours ? `${l.wdMilkHours} h` : "nil"}</span>` : ""}${l.wdEggs != null ? html`<span class="pill info">Eggs ${l.wdEggs ? `${l.wdEggs} days` : "nil"}</span>` : ""}</span></span>`; };
  return html`<button type="button" class="row med-row" data-id="${p.id}"><span class="tile neutral">${raw(icon("syringe"))}</span><span class="main"><span class="primary"><b>${p.name}</b></span>
    ${st === "late" ? html`<span class="med-pills"><span class="pill late">${raw(icon("alert"))}Out of date</span></span>` : st === "soon" ? html`<span class="med-pills"><span class="pill due">${raw(icon("clock"))}Expires ${listDateY(p.expiry).slice(4)}</span></span>` : ""}
    ${set.map(line)}${!set.length ? html`<span class="med-pills"><span class="pill due">${raw(icon("alert"))}Add which animals it's for</span></span>` : mine && !set.includes(mine) ? html`<span class="secondary">No ${kindName(mine).toLowerCase()} dose yet</span>` : ""}
    ${p.batch || (p.expiry && st !== "soon") ? html`<span class="secondary">${[p.batch ? `Batch ${p.batch}` : "", /^\d{4}-/.test(p.expiry || "") && st !== "soon" ? `expiry ${listDateY(p.expiry).slice(4)}` : ""].filter(Boolean).join(" · ")}</span>` : ""}</span><span class="chev">${raw(icon("chevron"))}</span></button>`;
};

/** The list itself, for a ledger's page or the farm's. */
export function medicineStore(ledger, back) {
  const { can } = storePlace(ledger); const st = { q: "", list: null };
  const body = el(html`<div class="med-store">${backLink(back.href, back.label)}${largeTitle("Medicine store", "One store for the whole farm, with the dose for each kind of animal")}
    ${can ? html`<button type="button" class="btn" data-add style="margin-bottom:12px">${raw(icon("plus"))}Add a medicine</button>` : ""}
    <div class="search-field" data-search hidden>${raw(icon("search"))}<input type="search" placeholder="Search medicines" aria-label="Search medicines" autocomplete="off"></div><div data-out></div></div>`);
  const paint = () => {
    const out = body.querySelector("[data-out]"); const all = [...(st.list || [])].sort((a, b) => a.name.localeCompare(b.name));
    body.querySelector("[data-search]").hidden = all.length < 8;
    if (!all.length) { out.replaceChildren(el(emptyState({ iconName: "syringe", title: "No medicines in the store yet", body: "Add each bottle once. When you treat, pick it and the dose, batch and withdrawal fill themselves in." }))); return; }
    const list = all.filter((p) => !st.q || `${p.name} ${p.batch || ""}`.toLowerCase().includes(st.q.toLowerCase()));
    const parts = [["Out of date", "late"], ["Expires within 30 days", "soon"], ["In the store", "ok"]].map(([h, k]) => [h, list.filter((p) => expiryState(p) === k)]).filter(([, l]) => l.length);
    out.replaceChildren(el(html`<div>${parts.length ? parts.map(([h, l]) => html`<div class="section">${groupLabel(h, l.length)}<div class="list">${l.map((p) => row(p, kindOf(ledger.type)))}</div></div>`) : html`<div class="card pad ink-2" style="margin-top:12px">No medicine matches “${st.q}”.</div>`}</div>`));
    out.querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => medicineSheet(ledger, all.find((p) => p.id === b.dataset.id))));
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
