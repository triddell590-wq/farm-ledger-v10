// Treatment, one animal or a group (design/10 §6.2). Product from the farm medicine store;
// each animal's dose from its own weight (rounded up to a 10 kg band), all to the heaviest only if
// that's ticked (Tom, 25 Dec), or the same for all; course length makes Today
// jobs for later doses; withdrawal worked out and shown before saving. Writes one DAERA "use"
// line per animal. "BTV-3 vaccine" is its own reason (Research B verification pass 2026-10-15).
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { textField, selectField, chipGroup, segmented, checkRow, stepperField } from "../../../ui/form.js";
import { toast } from "../../../ui/toast.js";
import { todayStr, addDays } from "../../../core/dates.js";
import { cattleRow, entrySheet, me, opt } from "./common.js";
import { recordTreatment, doseFor, softDelete } from "../actions.js";
import { lastWeight, onFarm } from "../model/animals.js";
import { tagParts } from "../model/tags.js";
import { listDate } from "../../../ui/format.js";
import { pill } from "../ui.js";
import { rememberMedicine } from "../../../services/med-store.js";
import { checkDose, checkDate, checkLiveKg } from "../../../core/sanity.js";

export const REASONS = ["Pneumonia", "Scour", "Navel", "Lame", "Worm/fluke", "BTV-3 vaccine", "Vaccine", "Other"];
const ROUTES = ["Injection (SC)", "Injection (IM)", "Pour-on", "Oral drench", "Bolus", "Intramammary", "Topical spray", "Other"];

export default function treatmentSheet(snap, { animalIds = [], reason = "", groupLabel = "" } = {}) {
  const products = [...snap.store].filter((p) => p.name).sort((a, b) => String(b.lastUsed || "").localeCompare(String(a.lastUsed || "")) || a.name.localeCompare(b.name));
  const prodOpts = [{ value: "", label: "Choose" }, ...products.map((p) => ({ value: p.id, label: p.name })), { value: "__new", label: "Not in the store yet — add it" }];
  const vets = snap.contacts.filter((c) => c.kind === "Vet");
  const body = el(html`<form novalidate data-sector="beef">
    <div class="form-group" data-who></div>
    <div class="form-group" style="margin-top:16px">
      <div class="field chips-field"><span class="label">Reason</span>${chipGroup("reason", opt(REASONS.map((r) => [r])), reason ? [reason] : [], { multi: false })}</div>
      ${selectField({ name: "product", label: "Product", value: "", options: prodOpts })}
      <div data-newprod hidden>${textField({ name: "productName", label: "Product name", placeholder: "e.g. Draxxin" })}<p class="hint" style="margin:0 16px 10px">It goes in the medicine store when you save, with the dose, batch and withdrawal you add below.</p></div>
      <p class="hint" data-notset hidden style="margin:0 16px 10px">In the store, but with no cattle dose or withdrawal yet. Add them from the label and they're kept for next time.</p>
      ${textField({ name: "batch", label: "Batch", placeholder: "On the bottle" })}
      ${textField({ name: "source", label: "Bought from", placeholder: "Vet or supplier" })}
      ${textField({ name: "date", label: "Date", type: "date", value: todayStr() })}
    </div>
    <p class="form-label">Dose</p>
    <div class="form-group">
      <div class="field"><span class="label">Dose</span><span style="flex:1"></span>${segmented("mode", opt([["weight", "By weight"], ["fixed", "Same for all"]]), "fixed")}</div>
      <div data-fixed>${textField({ name: "dose", label: "Dose per head", inputmode: "decimal", placeholder: "ml" })}</div>
      <div data-rate hidden>${textField({ name: "rate", label: "ml per 100 kg", inputmode: "decimal", placeholder: "from the label" })}${textField({ name: "band", label: "Round weight up to (kg)", value: "10", inputmode: "numeric" })}${checkRow("heaviest", "Dose them all to the heaviest", false, "Leave this off to dose each animal to its own weight")}</div>
      ${selectField({ name: "unit", label: "Unit", value: "ml", options: opt([["ml"], ["g"], ["dose"], ["bolus"]]) })}
      ${selectField({ name: "route", label: "Route", value: ROUTES[0], options: opt(ROUTES.map((r) => [r])) })}
      ${stepperField("course", "Course (days)", 1, { min: 1, max: 14 })}
    </div>
    <div data-table></div>
    <p class="form-label">Who and withdrawal</p>
    <div class="form-group">
      ${textField({ name: "givenBy", label: "Given by", value: me() })}
      ${vets.length ? selectField({ name: "vet", label: "Vet", value: vets[0].name, options: [{ value: "", label: "None" }, ...vets.map((v) => ({ value: v.name, label: v.name }))] }) : textField({ name: "vet", label: "Vet", optional: true })}
      ${textField({ name: "wdMeat", label: "Meat withdrawal (days)", inputmode: "numeric" })}
      ${checkRow("broken", "Broken needle")}
      <div data-site hidden>${textField({ name: "site", label: "Where is it?", placeholder: "e.g. left neck" })}</div>
    </div>
    <div class="wd-line" data-wd></div>
  </form>`);
  const who = cattleRow(snap, { label: "Cattle", ids: animalIds, onChange: () => { paintTable(); refresh(); } });
  body.querySelector("[data-who]").append(who.node);
  const prodOf = (v) => products.find((p) => p.id === v.product);
  const n = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;
  const ratePerKg = (v) => (n(v.rate) > 0 ? n(v.rate) / 100 : null);
  const weights = {};
  const cattle = () => who.ids().map((id) => snap.ix.byId.get(id)).filter(Boolean);
  const isTyped = (a) => weights[a.id] != null && String(weights[a.id]).trim() !== "";
  /** The weight used for an animal: what's typed now, else its last weighing; null = none. */
  const weightOf = (a) => (weights[a.id] != null ? n(weights[a.id]) : +lastWeight(snap.ix, a)?.kg || 0) || null;
  /** Every animal's own weight and dose. The table and what is saved both come from here. */
  const dosesFor = (v) => {
    const rows = cattle().map((a) => ({ a, weightKg: weightOf(a) })); const heaviest = Math.max(0, ...rows.map((x) => x.weightKg || 0));
    return rows.map((x) => { const at = v.heaviest ? heaviest : x.weightKg; return { ...x, at, dose: at ? doseFor(at, { ratePerKg: ratePerKg(v), band: n(v.band) || 10 }) : null }; });
  };
  /** Fill in the doses without redrawing the boxes, so typing down the list isn't interrupted. */
  const paintDoses = () => {
    const box = body.querySelector("[data-table]"); if (!F || !box.firstChild) return; const v = F.values(); const list = dosesFor(v);
    for (const { a, weightKg, at, dose } of list) {
      const lw = lastWeight(snap.ix, a); // say which weight the dose came from (review A #35): typed now, last weighing (date) or an estimate
      box.querySelector(`[data-wsrc="${a.id}"]`).textContent = isTyped(a) ? "typed now" : lw && weights[a.id] == null ? `${lw.est ? "est. " : "weighed "}${listDate(lw.date)}` : "no weight yet";
      box.querySelector(`[data-dose="${a.id}"]`).replaceChildren(el(html`<span>${dose != null ? html`<b>${dose} ${v.unit}</b>` : html`<span class="ink-2">${ratePerKg(v) ? "Add weight" : "Add the rate"}</span>`}${v.heaviest && dose != null && at !== weightKg ? html`<br><span class="ink-2" style="font-size:12px">at ${at} kg</span>` : ""}</span>`));
    }
    const known = list.filter((x) => x.dose != null); const total = Math.round(known.reduce((t, x) => t + x.dose, 0) * 10) / 10;
    box.querySelector("[data-total]").textContent = known.length ? `${total} ${v.unit} for ${known.length === 1 ? "1 animal" : `${known.length} cattle`}` : "—";
  };
  const paintTable = () => {
    const v = F ? F.values() : {}; const box = body.querySelector("[data-table]");
    if (v.mode !== "weight" || !who.ids().length) { box.replaceChildren(); return; }
    box.replaceChildren(el(html`<div class="card pad" style="margin-top:12px"><table class="dose-table"><thead><tr><th>Animal</th><th>Weight kg</th><th>Dose</th></tr></thead><tbody>
      ${cattle().map((a) => html`<tr><td>${tagParts(a.tag).tail}</td><td><input inputmode="decimal" data-w="${a.id}" value="${weights[a.id] ?? lastWeight(snap.ix, a)?.kg ?? ""}" aria-label="Weight of ${tagParts(a.tag).tail}" placeholder="enter" autocomplete="off"><br><span class="ink-2" style="font-size:12px" data-wsrc="${a.id}"></span></td><td data-dose="${a.id}"></td></tr>`)}
    </tbody></table><p class="dose-total"><span>Total a day</span> <b data-total></b></p><p class="hint" style="margin:8px 0 0">${v.heaviest ? "Everyone gets the heaviest animal's dose." : "Each animal's weight is rounded up to the band, then its own dose worked out."} Always check the product label.</p></div>`));
    box.querySelectorAll("[data-w]").forEach((i) => i.addEventListener("input", () => { weights[i.dataset.w] = i.value; paintDoses(); refresh(); }));
    paintDoses();
  };
  const paintWd = () => {
    const v = form.values(); const days = v.wdMeat === "" ? null : +v.wdMeat; const box = body.querySelector("[data-wd]");
    if (days == null || isNaN(days)) { box.replaceChildren(); return; }
    const end = addDays(addDays(v.date, Math.max(1, +v.course || 1) - 1), days);
    box.replaceChildren(el(html`<div>${days ? pill("due", `Withdrawal: meat ${days} days → clear ${listDate(end)}`) : pill("ok", "No meat withdrawal")}</div>`));
  };
  const missing = (v) => {
    if (!who.ids().length) return "Choose the cattle to save";
    if (!v.reason) return "Choose a reason to save";
    if (!(prodOf(v) || v.productName)) return "Choose the product to save";
    if (v.mode === "fixed" && !(+v.dose > 0)) return "Add the dose to save";
    if (v.mode === "weight" && !ratePerKg(v)) return "Add the dose rate to save";
    if (v.mode === "weight") {
      const none = v.heaviest ? [] : cattle().filter((a) => !weightOf(a));
      if (none.length) return none.length === 1 ? `Add a weight for ${tagParts(none[0].tag).tail}` : `Add a weight for ${none.length} cattle`;
      if (!cattle().some(weightOf)) return "Add the heaviest one's weight";
    }
    if (v.wdMeat === "") return "Add the meat withdrawal (0 if none)";
    if (v.broken && !v.site) return "Say where the broken needle is";
    return null;
  };
  let F = null; const filled = {};
  const { form, refresh } = entrySheet({
    title: "Treatment", body, label: "Save treatment", missing, dirty: () => !!who.ids().length,
    checks: (v) => {
      // dose against the product's label dose in the store (review A #2): more than 3x or under a third
      const p = prodOf(v); const out = checkDate(v.date, snap.today, { what: "The treatment date" });
      if (p && v.mode === "fixed" && +p.dosePerHead > 0) out.push(...checkDose(v.dose, p.dosePerHead, { unit: v.unit || "ml", product: p.name }));
      if (p && v.mode === "weight" && +p.rateAmount > 0 && +p.rateKg > 0) out.push(...checkDose(v.rate, Math.round((+p.rateAmount / +p.rateKg) * 10000) / 100, { unit: `${v.unit || "ml"} per 100 kg`, product: p.name }));
      if (v.mode === "weight") for (const id of who.ids()) { const a = snap.ix.byId.get(id); if (a && isTyped(a)) out.push(...checkLiveKg(n(weights[id]), tagParts(a.tag).tail)); }
      return out;
    },
    async save(v, sh) {
      let p = prodOf(v);
      if (!p || p.notSet) { // new, or not used on cattle before: kept in the store for next time
        const id = rememberMedicine(snap.ledger, snap.store, { name: p ? p.name : v.productName, unit: v.unit, batch: v.batch, source: v.source, wdMeat: v.wdMeat, ...(v.mode === "weight" ? { rateAmount: n(v.rate), rateKg: 100 } : { dosePerHead: v.dose }) });
        p = p || { id, name: v.productName.trim() };
      }
      const doses = v.mode === "weight" ? dosesFor(v).map((x) => ({ animalId: x.a.id, weightKg: x.weightKg, dose: x.dose })) : cattle().map((a) => ({ animalId: a.id, weightKg: weightOf(a), dose: n(v.dose) }));
      const r = recordTreatment(snap.lid, snap, { date: v.date, reason: v.reason, productName: p.name, productId: p.id, batch: v.batch, source: v.source, unit: v.unit, route: v.route, givenBy: v.givenBy, vet: v.vet, courseDays: +v.course || 1, wdMeatDays: v.wdMeat, wdMilkDays: p?.wdMilk ?? null, brokenNeedle: v.broken, injectionSite: v.site, doses, groupLabel });
      sh.close(true, { force: true });
      toast(`Treatment saved${r.withdrawalEnd && r.withdrawalEnd > todayStr() ? ` · withdrawal to ${listDate(r.withdrawalEnd)}` : ""}`, { action: "Undo", onAction: () => r.ids.forEach((id) => softDelete(snap.lid, "medicines", id)) });
    },
  });
  F = form;
  form.onChange((name) => {
    const v = form.values();
    if (name === "product") {
      const p = prodOf(v); body.querySelector("[data-newprod]").hidden = v.product !== "__new"; body.querySelector("[data-notset]").hidden = !p?.notSet;
      // fill in from the store, and clear what the last product filled in: its rate or withdrawal must not stay on this one
      const set = (k, val) => { const i = body.querySelector(`[name=${k}]`); if (!i) return; if (val != null && val !== "") { i.value = val; filled[k] = String(val); } else if (filled[k] != null && i.value === filled[k]) { i.value = ""; delete filled[k]; } };
      const rate = p && +p.rateAmount > 0 && +p.rateKg > 0 ? Math.round((+p.rateAmount / +p.rateKg) * 10000) / 100 : null;
      set("wdMeat", p?.wdMeat); set("batch", p?.batch || p?.batchNumber); set("source", p?.source); set("rate", rate); set("dose", p?.dosePerHead);
      if (p?.unit) { const u = body.querySelector("[name=unit]"); if (![...u.options].some((o) => o.value === p.unit)) u.add(new Option(p.unit, p.unit)); u.value = p.unit; }
      if (rate || +p?.dosePerHead > 0) body.querySelector(`[data-seg=mode] [data-value=${rate ? "weight" : "fixed"}]`).click();
    }
    if (name === "mode") { body.querySelector("[data-fixed]").hidden = v.mode !== "fixed"; body.querySelector("[data-rate]").hidden = v.mode !== "weight"; }
    if (name === "broken") body.querySelector("[data-site]").hidden = !v.broken;
    if (["mode", "rate", "band", "heaviest", "unit", "product"].includes(name)) paintTable();
    paintWd(); refresh();
  });
  if (!who.ids().length && animalIds.length === 0 && snap.data.animals.filter(onFarm).length === 1) who.set([snap.data.animals.find(onFarm).id]);
  paintWd();
}
