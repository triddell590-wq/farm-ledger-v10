// Selling eggs (design 2026-12-03): who (a customer or the farm gate), how many (eggs, half dozens,
// dozens or trays of 30), the price filled from their usual price, paid now or owing. The honesty
// box: £ counted and eggs taken from the stand. Owners and managers only — workers never see £.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { toast } from "../../../ui/toast.js";
import { segmented, textField } from "../../../ui/form.js";
import { moneyText } from "../../../ui/format.js";
import { entrySheet, numField, chipsField, dateField, warn, liveHouses } from "./common.js";
import { EGG_UNITS, UNIT_NAMES, priceFor, eggPricesOf } from "../model/sales.js";
import { storeOf } from "../model/store.js";
import { saveSale } from "../save.js";
import { eggsStopped } from "../model/health.js";
import { shortDate } from "../../../core/dates.js";

const SIZES = [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["xl", "Very large"]];

/** Egg withdrawal (Tom's full check, Jan 2027): no sale when every house is stopped; when only some
 *  are, the farmer says the eggs came from one that isn't. */
function eggCheck(snap, date) {
  const { stopped, clear } = eggsStopped(snap.c, liveHouses(snap, date).filter((x) => x.f).map((x) => x.h), date);
  const say = stopped.map((x) => `${x.house.name || "Your hens"}: no egg sales until ${shortDate(x.until)} (${x.product}).`).join(" ");
  return { any: stopped.length > 0, all: stopped.length > 0 && !clear.length, say, clear };
}
const stopNote = (k) => (k.any ? warn(`${k.say} ${k.all ? "These eggs can't be sold." : "Keep those eggs separate."}`) : "");

export function saleSheet(snap, { customerId = "" } = {}) {
  const customers = (snap.data.customers || []).filter((c) => !c.deleted); const prices = eggPricesOf(snap.data.finance);
  const store = storeOf(snap.c); const grade = !!snap.s.gradeSizes;
  const body = el(html`<form novalidate>
    ${chipsField("customerId", "Who to", [["", "Farm gate"], ...customers.map((c) => [c.id, c.name])], customerId)}
    <div class="form-group">${numField("qty", "How many", "", { step: 1 })}</div>
    <div class="seg-wrap" style="margin:8px 0">${segmented("unit", Object.keys(EGG_UNITS).map((k) => ({ value: k, label: { egg: "Eggs", half: "½ dozen", dozen: "Dozen", tray: "Tray of 30" }[k] })), "dozen")}</div>
    ${grade ? html`<p class="form-label">Sizes (optional)</p><div class="form-group">${SIZES.map(([k, l]) => numField(`size-${k}`, l, "", { step: 1, optional: true }))}</div>` : ""}
    <div class="form-group">${numField("amount", "Price (£)", "", { optional: false })}${dateField("date", "Day", snap.today)}</div>
    <div data-from></div>
    <div class="seg-wrap" style="margin-top:8px">${segmented("paid", [{ value: "yes", label: "Paid now" }, { value: "no", label: "Owing" }], "yes")}</div>
    <div data-note></div></form>`);
  const { form, refresh } = entrySheet({ title: "Sell eggs", body, label: "Save sale", missing: (v) => (eggCheck(snap, v.date || snap.today).all ? "Eggs are under withdrawal" : !(+v.qty > 0) ? "How many?" : eggCheck(snap, v.date || snap.today).any && !v.fromHouse ? "Which house are they from?" : v.amount === "" ? "Add the price" : null),
    save(v, sh) {
      const eggs = (+v.qty || 0) * EGG_UNITS[v.unit || "dozen"];
      const sizes = grade ? Object.fromEntries(SIZES.map(([k]) => [k, +v[`size-${k}`] || 0])) : undefined;
      saveSale(snap, { date: v.date || snap.today, customerId: v.customerId || undefined, eggs, amount: +v.amount, paid: v.paid !== "no", sizes, houseId: v.fromHouse || undefined });
      sh.close(true, { force: true }); toast(`${eggs % 12 ? `${eggs} eggs` : `${eggs / 12} dozen`} sold${v.paid === "no" ? " — owing" : ""}`);
    } });
  // the price follows the customer and the quantity until the farmer types their own
  let typed = false; let shown = null;
  const paintFrom = (v) => { // asked only while some houses are under withdrawal
    const k = eggCheck(snap, v.date || snap.today); const key = k.say; if (key === shown) return; shown = key;
    body.querySelector("[data-from]").replaceChildren(...(k.any ? [el(html`<div>${stopNote(k)}${k.all ? "" : chipsField("fromHouse", "Which house are these eggs from?", k.clear.map((h) => [h.id, h.name]), "")}</div>`)] : []));
    setTimeout(refresh, 0);
  }; const amt = body.querySelector("input[name=amount]"); amt.addEventListener("input", () => (typed = true));
  const paint = () => {
    const v = form.values(); paintFrom(v); const eggs = (+v.qty || 0) * EGG_UNITS[v.unit || "dozen"]; const per = priceFor(prices, v.customerId);
    if (!typed && per != null && eggs) { amt.value = ((per * eggs) / 12).toFixed(2); setTimeout(refresh, 0); } // a filled-in price lets Save go
    const out = []; if (per != null) out.push(html`<p class="hint">${moneyText(per, true)} a dozen${v.customerId ? " (their price)" : ""}</p>`);
    if (eggs > store.eggs) out.push(warn(`That's more than the ${store.eggs} eggs the store shows — check today's eggs are counted.`));
    body.querySelector("[data-note]").replaceChildren(...out.map((x) => el(html`<div>${x}</div>`)));
  };
  form.onChange(paint); paint();
}

export function honestySheet(snap) {
  const body = el(html`<form novalidate><p class="hint" style="margin-top:0">Empty the box and count what's gone from the stand.</p>
    <div class="form-group">${numField("amount", "Money in the box (£)", "")}${numField("eggs", "Eggs taken from the stand", "", { step: 1 })}${dateField("date", "Day", snap.today)}</div>${stopNote(eggCheck(snap, snap.today))}</form>`);
  entrySheet({ title: "Honesty box", body, label: "Save", missing: (v) => (v.amount === "" ? "How much was in the box?" : null),
    save(v, sh) { saveSale(snap, { date: v.date || snap.today, eggs: +v.eggs || 0, amount: +v.amount, paid: true, kind: "honesty" }); sh.close(true, { force: true }); toast("Honesty box saved"); } });
  void textField; void UNIT_NAMES;
}
