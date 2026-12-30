// Treatment / mastitis (design/12 §6.1) — the most-used entry. Udder picker for mastitis,
// product from the store with milk withdrawal in hours, course → a job at each milking, and a
// live "Milk out of the tank until …" panel worked out from the farm's milking times.
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { textField, selectField } from "../../../ui/form.js";
import { chooseField, pair, moreDetails, moreSays, NOT_SET, givenDay } from "../../../ui/med-form.js";
import { toast } from "../../../ui/toast.js";
import { todayStr } from "../../../core/dates.js";
import { cowPickRow, entrySheet, chipsField, nowHM } from "./common.js";
import { udderHtml, dIcon } from "../ui.js";
import { withdrawalFor, milkingsIn } from "../model/milking.js";
import { isDry } from "../model/cows.js";
import { saveTreatment, editTreatment, me } from "../actions.js";
import { photoStrip } from "../../../ui/photo-strip.js";
import { BTV_LICENCE_NOTE } from "../model/content.js";
import { rememberMedicine, bottleLabel, bottleSort } from "../../../services/med-store.js";
import { checkDate } from "../../../core/sanity.js";

const REASONS = ["Mastitis", "Lame", "Fresh cow", "Pneumonia", "BTV-3 vaccine", "Other"];
// Product groups for the list (review B #7): what a product is, from its type or its name.
export const PRODUCT_GROUPS = [["inmilk", "In-milk tubes"], ["dry", "Dry cow tubes"], ["injectable", "Injectables"], ["vaccine", "Vaccines"], ["other", "Other"]];
export function productGroup(p) {
  const k = String(p?.kind || ""); const n = String(p?.name || "");
  if (/dry cow/i.test(k) || /\bDC\b|dry ?cow|orbeseal|teat ?seal|cepravin|ubroseal/i.test(n)) return "dry";
  if (/intramammary|in-milk/i.test(k) || /\bLC\b|lactat|in-?milk|intramammary|tube/i.test(n)) return "inmilk";
  if (/vaccine/i.test(k) || /vacc|bovilis|bultavo|rispoval|bovipast|tracherine|bovela|leptavoid|huskvac/i.test(n)) return "vaccine";
  if (/inject/i.test(k) || /inj|draxxin|metacam|pen ?& ?strep|betamox|excenel|naxcel|ketofen|alamycin|marbocyl|engemycin/i.test(n)) return "injectable";
  return "other";
}
/** The product used most for mastitis on this farm (by id, then by name). */
export function usualMastitisProduct(snap, store) {
  const count = new Map();
  for (const m of snap.data.medicines || []) { if (m.deleted || m.reason !== "Mastitis") continue; const p = store.find((x) => (m.productId && x.id === m.productId) || (m.productName && String(x.name).toLowerCase() === String(m.productName).toLowerCase())); if (p) count.set(p.id, (count.get(p.id) || 0) + 1); }
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? store.find((x) => x.id === best[0]) : store.find((p) => productGroup(p) === "inmilk") || null;
}
/** A vaccine or a dry-cow tube for a milking cow's mastitis is almost always the wrong pick. */
export function mastitisWarning(reason, p, anyMilking) {
  if (reason !== "Mastitis" || !p || !anyMilking) return "";
  const g = productGroup(p);
  return g === "vaccine" ? `${p.name} is a vaccine — it won't treat mastitis, and it puts no milk withdrawal on the cow.` : g === "dry" ? `${p.name} is a dry cow tube — it's for drying off, not for a milking cow's mastitis.` : "";
}
const MARKS = ["Red leg band", "Spray", "AMS flag", "Collar"];

export default function treatmentSheet(snap, { reason = "", animalIds = [], quarters = [], edit = null } = {}) {
  // edit: a saved medicines record — the same form, filled in, saving changes (review B #1)
  if (edit) { reason = edit.reason || reason; animalIds = edit.animalIds || []; quarters = edit.quarters || []; }
  const quarterSel = new Set(quarters);
  const store = snap.store.filter((p) => !p.deleted).sort(bottleSort);
  const opt = (p) => html`<option value="${p.id}">${bottleLabel(p, store)}${p.wdMilkHours != null ? ` · milk ${p.wdMilkHours} h` : ""}</option>`;
  const usual = usualMastitisProduct(snap, store); // first in the list, never chosen for them
  const grouped = [["Used most for mastitis", usual ? [usual] : []], ...PRODUCT_GROUPS.map(([g, label]) => [label, store.filter((p) => p !== usual && productGroup(p) === g)])].filter(([, l]) => l.length);
  const cowRow = cowPickRow(snap, { label: reason === "BTV-3 vaccine" ? "Cows" : "Cow", multi: true, ids: animalIds, title: "Which cow?", onChange: () => setTimeout(update, 0) });
  const body = el(html`<form novalidate class="treat med-form">
    <div class="form-group"><div data-cow></div>
      <div class="field"><label for="tr-prod">Medicine (which bottle)</label><select id="tr-prod" name="productId"><option value="">Choose</option>${edit && !store.some((p) => p.id === edit.productId) && edit.productName ? html`<option value="__cur">${edit.productName}</option>` : ""}${grouped.map(([label, l]) => html`<optgroup label="${label}">${l.map(opt)}</optgroup>`)}<option value="__new">Not in the store yet: add it</option></select></div>
      <div data-prodwarn></div>
      <div data-newprod hidden>${textField({ name: "newName", label: "Its name", placeholder: "e.g. Synulox LC" })}${chooseField("kind", "Type", ["Intramammary tube", "Dry cow tube", "Injection", "Vaccine", "Other"])}</div>${NOT_SET("cattle")}
      ${chooseField("reason", "Reason", REASONS, reason)}
      <div data-mast><div class="udder-row"><span class="label">Quarters<small>from behind the cow</small></span><div data-udder></div></div>
        ${chooseField("severity", "Severity", [["Mild", "Mild (milk only)"], ["Moderate", "Moderate (udder)"], ["Severe", "Severe (cow sick)"]], edit?.severity || "")}</div>
      ${pair(textField({ name: "wdMilkHours", label: "Milk withdrawal (hours)", inputmode: "numeric", placeholder: "0 if none" }), textField({ name: "wdMeatDays", label: "Meat withdrawal (days)", inputmode: "numeric", placeholder: "0 if none" }))}
      ${pair(textField({ name: "doses", label: "Doses in the course", inputmode: "numeric", value: "1" }), selectField({ name: "intervalH", label: "Every", value: String(edit?.intervalH || 12), options: [{ value: "12", label: "12 hours" }, { value: "24", label: "24 hours" }, { value: "48", label: "48 hours" }] }))}
      ${pair(textField({ name: "batch", label: "Batch", placeholder: "On the box" }), textField({ name: "dose", label: "Dose", placeholder: "1 tube a quarter" }))}
      ${textField({ name: "totalUsed", label: "Total used, whole course", placeholder: "e.g. 3 tubes" })}
    </div>
    <div data-btv hidden class="info-card" style="margin-top:12px">${raw(dIcon("info", 22))}<span>${BTV_LICENCE_NOTE}. No reporting deadline is set yet; the record exports as a list your vet can use.</span></div>
    ${moreDetails(html`<div class="field"><label>Date</label><input type="date" name="date" value="${todayStr()}"></div><div class="field"><label>Time</label><input type="time" name="time" value="${nowHM()}"></div>
      ${textField({ name: "givenBy", label: "Given by", value: me() })}
      ${textField({ name: "expiry", label: "Expiry", optional: true, placeholder: "06/2027" })}
      <div data-marks>${chipsField("marks", "Marked with", MARKS, [], { multi: true })}</div><div data-photos></div>`, { open: !!edit })}
    <div class="wd-keep" data-panel role="status"></div>
  </form>`);
  body.querySelector("[data-cow]").appendChild(cowRow.node);
  const udder = body.querySelector("[data-udder]");
  const drawUdder = () => { udder.innerHTML = udderHtml(quarterSel).s; };
  drawUdder();
  udder.addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (!b) return; const q = b.dataset.q; quarterSel.has(q) ? quarterSel.delete(q) : quarterSel.add(q); drawUdder(); setTimeout(update, 0); });

  const prod = () => store.find((p) => p.id === body.querySelector("[name=productId]").value) || null;
  body.querySelector("[name=productId]").addEventListener("change", () => {
    const p = prod(); const isNew = body.querySelector("[name=productId]").value === "__new";
    body.querySelector("[data-newprod]").hidden = !isNew; body.querySelector("[data-notset]").hidden = !p?.notSet;
    if (p) {
      const set = (n, v) => { const i = body.querySelector(`[name=${n}]`); if (v != null && v !== "") i.value = v; };
      for (const k of ["wdMilkHours", "wdMeatDays"]) body.querySelector(`[name=${k}]`).value = p[k] ?? ""; // blank when there's none for cattle: another medicine's must not stay
      set("batch", p.batch); set("expiry", p.expiry); set("dose", p.dose);
      if (p.course?.doses) { set("doses", p.course.doses); }
    }
  });
  const values = () => es.form.values();
  // the total for DAERA's book works itself out from the dose, the course and the cows, until it's typed
  const total = body.querySelector("[name=totalUsed]"); let auto = total.value = edit?.totalUsed || "";
  const paintTotal = (v) => {
    const m = /^\s*(\d+(?:[.,]\d+)?)\s*(ml|g|tubes?|doses?|tablets?|bolus(?:es)?)\b(.*)$/i.exec(v.dose || ""); if (total.value !== auto || (edit && total.value)) return;
    if (!m || !cowRow.ids().length) { total.value = auto = ""; return; }
    const quarters = v.reason === "Mastitis" && /quarter|teat/i.test(m[3]) ? quarterSel.size || 1 : 1; const q = Math.round(+m[1].replace(",", ".") * quarters * (+v.doses || 1) * cowRow.ids().length * 100) / 100;
    const unit = m[2].toLowerCase().replace(/(?<=tube|dose|tablet)s$|(?<=bolus)es$/, ""); total.value = auto = `${q} ${unit}${q !== 1 && !["ml", "g"].includes(unit) ? (unit === "bolus" ? "es" : "s") : ""}`;
  };
  /** A medicine that wasn't in the store goes into the farm's store. */
  const keepNew = (v) => ({ id: rememberMedicine(snap.ledger, snap.store, { name: v.newName, batch: v.batch, expiry: v.expiry, wdMilkHours: v.wdMilkHours || 0, wdMeat: v.wdMeatDays || 0 }, { kind: v.kind, dose: v.dose }), name: v.newName });
  function update() {
    const v = values(); const r = v.reason; paintTotal(v);
    const milking = cowRow.ids().some((id) => { const a = snap.ix.byId.get(id); return a && !isDry(snap.ix, a); });
    const w = mastitisWarning(r, prod(), milking); const wb = body.querySelector("[data-prodwarn]");
    wb.innerHTML = w ? `<div class="warn-card" style="margin:8px 0" role="alert">${dIcon("alert", 22)}<span>${w}</span></div>` : "";
    moreSays(body, [`${givenDay(v.date, todayStr())} ${v.time}`, v.givenBy && `given by ${v.givenBy}`, v.marks?.length ? v.marks.join(" and ").toLowerCase().replace("ams", "AMS") : "not marked"]);
    body.querySelector("[data-mast]").hidden = r !== "Mastitis";
    body.querySelector("[data-btv]").hidden = r !== "BTV-3 vaccine";
    const ids = cowRow.ids(); const dry = ids.length && ids.every((id) => isDry(snap.ix, snap.ix.byId.get(id)));
    const h = +v.wdMilkHours || 0; const panel = body.querySelector("[data-panel]");
    if (!ids.length || v.wdMilkHours === "") { panel.innerHTML = ""; es && es.refresh(); return; }
    const wd = withdrawalFor(snap.s, { date: v.date, time: v.time, doses: v.doses, intervalH: v.intervalH, wdMilkHours: h });
    const meat = +v.wdMeatDays ? `Meat ${v.wdMeatDays} days.` : "No meat withdrawal.";
    panel.innerHTML = !h ? `<div class="ok">Milk can go in the tank. ${meat}</div>`
      : dry ? `<div class="late">Milk out of the tank until calving + ${milkingsIn(snap.s, h)} (dry cow). ${meat}</div>`
      : `<div class="late">Milk out of the tank until ${wd.label}. ${meat}</div>`;
    es && es.refresh();
  }
  let es = null;
  // Photos (clots on the strip cup, a CMT paddle, the product label) go on the treatment record.
  const strip = photoStrip({ lid: snap.lid, role: snap.role, parent: { coll: "medicines", label: "Treatment" }, title: "Photos", hint: "Strip cup, CMT, label" });
  body.querySelector("[data-photos]").appendChild(strip.node);
  if (edit) { // fill in the saved values
    const setv = (n, val) => { const i = body.querySelector(`[name=${n}]`); if (i && val != null) i.value = val; };
    setv("productId", store.some((p) => p.id === edit.productId) ? edit.productId : edit.productName ? "__cur" : "");
    setv("wdMilkHours", edit.wdMilkHours); setv("wdMeatDays", edit.wdMeatDays); setv("batch", edit.batch); setv("expiry", edit.expiry); setv("dose", edit.dose);
    setv("doses", edit.doses); setv("givenBy", edit.givenBy); setv("date", edit.date); setv("time", edit.time);
    const chips = (name, vals) => body.querySelectorAll(`[data-chips=${name}] .chip`).forEach((c) => { const want = [].concat(vals ?? []).map(String); c.setAttribute("aria-checked", String(want.includes(c.dataset.value) || want.includes(c.textContent.trim()))); });
    chips("marks", edit.marks || []);
  }
  es = entrySheet({
    title: edit ? "Edit treatment" : "Treatment", body, label: edit ? "Save changes" : "Save treatment",
    checks: (v) => { const milking = cowRow.ids().some((id) => { const a = snap.ix.byId.get(id); return a && !isDry(snap.ix, a); }); return [mastitisWarning(v.reason, prod(), milking), ...checkDate(v.date, snap.today, { what: "The treatment date" })].filter(Boolean); },
    missing: (v) => !cowRow.ids().length ? "Choose the cow to save" : !v.productId ? "Choose the medicine to save" : v.productId === "__new" && !v.newName ? "Name the medicine to save" : !v.reason ? "Choose a reason to save" : v.reason === "Mastitis" && !quarterSel.size ? "Tap the quarter to save" : v.wdMilkHours === "" ? "Add the milk withdrawal to save" : prod() && prod().wdMeatDays == null && v.wdMeatDays === "" ? "Add the meat withdrawal (0 if none)" : null,
    async save(v, sh) {
      if (edit) {
        let product = prod(); if (v.productId === "__cur") product = { id: edit.productId || null, name: edit.productName };
        if (v.productId === "__new") { product = keepNew(v); }
        const r = editTreatment(snap, edit, { ...v, animalIds: cowRow.ids(), quarters: v.reason === "Mastitis" ? [...quarterSel] : [], product });
        sh.close(true, { force: true });
        toast(r.wd.okFrom ? `Treatment changed. Milk out of the tank until ${r.wd.label}` : "Treatment changed");
        return;
      }
      let product = prod(); if (product?.notSet) rememberMedicine(snap.ledger, snap.store, { id: product.id, name: product.name, wdMilkHours: v.wdMilkHours, wdMeat: v.wdMeatDays });
      if (v.productId === "__new") { product = keepNew(v); }
      const r = saveTreatment(snap, { ...v, animalIds: cowRow.ids(), quarters: v.reason === "Mastitis" ? [...quarterSel] : [], product, licence: v.reason === "BTV-3 vaccine" ? BTV_LICENCE_NOTE : null });
      strip.commit(r.medId, `${v.reason === "Mastitis" ? "Mastitis" : "Treatment"} · ${cowRow.ids().map((id) => snap.ix.byId.get(id)?.tag || "").filter(Boolean).slice(0, 3).join(", ")}`);
      sh.close(true, { force: true });
      toast(r.wd.okFrom ? `Saved. Milk out of the tank until ${r.wd.label}` : "Treatment saved");
      if (r.notes.length) setTimeout(() => toast(r.notes.join(" ")), 4200);
    },
  });
  es.rebase?.();
  es.form.onChange(() => setTimeout(update, 0));
  body.addEventListener("click", () => setTimeout(update, 0));
  update();
  return es.sheet.done;
}
