// The medicine store (Tom, 25 Dec): one list for the whole farm, opened from every ledger
// (#/l/<lid>/medicines) and from the farm (#/farm/medicines). Medicines are added here before they
// are used, with the label's dose rate, so a treatment fills itself in and works out each dose.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { textField, selectField, wireForm, guardButton } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { session } from "../services/session.js";
import { updateRecord, addRecord, softDelete } from "../services/records.js";
import { watchStore, storePlace, cleanMedicine, doseRateText, meatDays, milkHours } from "../services/med-store.js";
import { todayStr, daysBetween } from "../core/dates.js";
import { listDateY, num } from "../ui/format.js";
import { makeScreen, largeTitle, backLink, emptyState, groupLabel, farmTabs } from "./common.js";

const UNITS = ["ml", "g", "dose", "tablet", "bolus", "tube"];
const SOON = 30;
/** late = out of date, soon = within 30 days, ok = the rest. */
export const expiryState = (p, today = todayStr()) => { if (!/^\d{4}-\d\d-\d\d$/.test(p.expiry || "")) return "ok"; const d = daysBetween(today, p.expiry); return d < 0 ? "late" : d <= SOON ? "soon" : "ok"; };
const typesOn = (ledger) => (ledger.type === "farm" ? session.ledgers.filter((l) => l.farmId === ledger.farmId) : [ledger]).map((l) => l.type);

/** Add a medicine, or change one (r). ledger = a sector ledger or the farm's own space. */
export function medicineSheet(ledger, r = null) {
  const { home, can } = storePlace(ledger); const types = typesOn(ledger);
  const milk = types.includes("dairy") || (r && milkHours(r) != null), eggs = types.includes("layers") || (r && r.wdEggs != null && r.wdEggs !== "");
  const days = (name, label, value) => textField({ name, label, value: value ?? "", inputmode: "numeric", placeholder: "0 if none" });
  const units = [...new Set([...UNITS, r?.unit].filter(Boolean))];
  const body = el(html`<form novalidate>
    <div class="form-group">${textField({ name: "name", label: "Medicine", value: r?.name || "", placeholder: "e.g. Draxxin", autofocus: !r })}
      ${selectField({ name: "unit", label: "Measured in", value: r?.unit || "ml", options: units.map((u) => ({ value: u, label: u })) })}</div>
    <p class="form-label">Dose, from the label</p>
    <div class="form-group">${textField({ name: "rateAmount", label: "Dose amount", value: r?.rateAmount ?? "", inputmode: "decimal", placeholder: "e.g. 1" })}${textField({ name: "rateKg", label: "for every (kg)", value: r?.rateKg ?? "", inputmode: "decimal", placeholder: "e.g. 50" })}
      ${textField({ name: "dosePerHead", label: "or the same for every animal", value: r?.dosePerHead ?? "", inputmode: "decimal", placeholder: "e.g. 2" })}</div>
    <p class="hint" data-rate></p>
    <p class="form-label">Withdrawal</p>
    <div class="form-group">${days("wdMeat", "Meat (days)", r && meatDays(r))}${milk ? days("wdMilkHours", "Milk (hours)", r && milkHours(r)) : ""}${eggs ? days("wdEggs", "Eggs (days)", r?.wdEggs) : ""}</div>
    <p class="form-label">On the bottle</p>
    <div class="form-group">${textField({ name: "batch", label: "Batch number", value: r?.batch || r?.batchNumber || "", optional: true })}${textField({ name: "expiry", label: "Expiry date", type: "date", value: r?.expiry || "", optional: true })}${textField({ name: "source", label: "Bought from", value: r?.source || "", optional: true })}</div>
    ${r && can ? html`<button type="button" class="text-btn danger" data-del style="margin-top:12px">Remove this medicine</button>` : ""}</form>`);
  if (!can) body.querySelectorAll("input,select").forEach((i) => (i.disabled = true));
  const btn = el(html`<button type="button" class="btn">Save medicine</button>`); const f = wireForm(body);
  const n = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;
  const missing = () => { const v = f.values(); if (!v.name.trim()) return "Name the medicine to save"; if (!!n(v.rateAmount) !== !!n(v.rateKg)) return n(v.rateAmount) ? "Say how many kg that dose is for" : "Add the dose amount"; return null; };
  const paint = () => {
    const v = f.values(); const per = n(v.rateAmount) && n(v.rateKg) ? n(v.rateAmount) / n(v.rateKg) : 0;
    body.querySelector("[data-rate]").textContent = per ? `A 100 kg calf gets ${num(per * 100, 1)} ${v.unit}, a 500 kg animal ${num(per * 500, 1)} ${v.unit}. Check that against the label.` : "Add this and each animal's dose is worked out from its weight.";
    guardButton(btn, "Save medicine", missing);
  };
  f.onChange(paint); paint();
  const start = JSON.stringify(f.values());
  const sh = openSheet({ title: r ? r.name : "Add a medicine", body, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(f.values()) !== start, discardTitle: "Discard this medicine?" });
  const at = r?.local && r.lid ? r.lid : home; // one kept in a Beef or Dairy ledger's own list is changed where it lives
  const plain = r && (({ local, lid, ledgerName, ledgerType, ...x }) => x)(r);
  btn.onclick = () => {
    if (missing()) return; const v = cleanMedicine(f.values());
    if (r) updateRecord(at, "medProducts", plain, v); else addRecord(home, "medProducts", v);
    sh.close(true, { force: true }); toast(`${v.name} ${r ? "saved" : "is in the medicine store"}`);
  };
  const d = body.querySelector("[data-del]");
  if (d) d.onclick = async () => { if (await confirmSheet({ title: `Remove ${r.name}?`, body: "Treatments already recorded with it stay as they are.", confirm: "Remove", danger: true })) { softDelete(at, "medProducts", r.id); sh.close(true, { force: true }); toast("Removed"); } };
  return sh.done;
}

const row = (p) => {
  const st = expiryState(p); const rate = doseRateText(p); const meat = meatDays(p), mh = milkHours(p);
  return html`<button type="button" class="row med-row" data-id="${p.id}"><span class="tile neutral">${raw(icon("syringe"))}</span><span class="main"><span class="primary"><b>${p.name}</b></span>
    <span class="secondary">${rate ? `Dose ${rate}` : "No dose rate yet"}</span>
    <span class="med-pills">${meat != null ? html`<span class="pill info">Meat ${meat ? `${meat} days` : "nil"}</span>` : html`<span class="pill due">${raw(icon("alert"))}Add the withdrawal</span>`}${mh != null ? html`<span class="pill info">Milk ${mh ? `${mh} h` : "nil"}</span>` : ""}${p.wdEggs ? html`<span class="pill info">Eggs ${p.wdEggs} days</span>` : ""}
      ${st === "late" ? html`<span class="pill late">${raw(icon("alert"))}Out of date</span>` : st === "soon" ? html`<span class="pill due">${raw(icon("clock"))}Expires ${listDateY(p.expiry).slice(4)}</span>` : ""}</span>
    ${p.batch || (p.expiry && st !== "soon") ? html`<span class="secondary">${[p.batch ? `Batch ${p.batch}` : "", /^\d{4}-/.test(p.expiry || "") && st !== "soon" ? `expiry ${listDateY(p.expiry).slice(4)}` : ""].filter(Boolean).join(" · ")}</span>` : ""}</span><span class="chev">${raw(icon("chevron"))}</span></button>`;
};

/** The list itself, for a ledger's page or the farm's. */
export function medicineStore(ledger, back) {
  const { can } = storePlace(ledger); const st = { q: "", list: null };
  const body = el(html`<div class="med-store">${backLink(back.href, back.label)}${largeTitle("Medicine store", "Every medicine on the farm, ready to pick when you treat")}
    ${can ? html`<button type="button" class="btn" data-add style="margin-bottom:12px">${raw(icon("plus"))}Add a medicine</button>` : ""}
    <div class="search-field" data-search hidden>${raw(icon("search"))}<input type="search" placeholder="Search medicines" aria-label="Search medicines" autocomplete="off"></div><div data-out></div></div>`);
  const paint = () => {
    const out = body.querySelector("[data-out]"); const all = [...(st.list || [])].sort((a, b) => a.name.localeCompare(b.name));
    body.querySelector("[data-search]").hidden = all.length < 8;
    if (!all.length) { out.replaceChildren(el(emptyState({ iconName: "syringe", title: "No medicines in the store yet", body: "Add each bottle once. When you treat, pick it and the dose, batch and withdrawal fill themselves in." }))); return; }
    const list = all.filter((p) => !st.q || `${p.name} ${p.batch || ""}`.toLowerCase().includes(st.q.toLowerCase()));
    const parts = [["Out of date", "late"], ["Expires within 30 days", "soon"], ["In the store", "ok"]].map(([h, k]) => [h, list.filter((p) => expiryState(p) === k)]).filter(([, l]) => l.length);
    out.replaceChildren(el(html`<div>${parts.length ? parts.map(([h, l]) => html`<div class="section">${groupLabel(h, l.length)}<div class="list">${l.map(row)}</div></div>`) : html`<div class="card pad ink-2" style="margin-top:12px">No medicine matches “${st.q}”.</div>`}</div>`));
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
