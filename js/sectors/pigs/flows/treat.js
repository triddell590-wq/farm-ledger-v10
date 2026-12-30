// Treat a pen / batch (design/13 §7.7) — or one sow. Route first [In feed][In water][Injection],
// product from the farm medicine store (withdrawal), dose / inclusion, number of pigs, days,
// Reason (required). Antibiotic with no clinical signs recorded for the batch → "Is this
// prophylaxis?" with a required vet name. In feed → MFS prescription number (required). The
// withdrawal end lands on the batch and blocks "Plan a load" until clear.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { textField, selectField, checkRow } from "../../../ui/form.js";
import { chooseField, pair, moreDetails, moreSays, medField, NOT_SET, wdLine, givenDay } from "../../../ui/med-form.js";
import { toast } from "../../../ui/toast.js";
import { addDays, daysBetween } from "../model/dates.js";
import { entrySheet, chipsField, dateField, warn, lawNote, batchPickRow, sowPickRow } from "./common.js";
import { saveTreatment, me, undoAdd } from "../actions.js";
import { batchName } from "../model/batches.js";
import { sowLabel } from "../model/sows.js";
import { dm } from "../ui.js";

import { rememberMedicine, doseRateText, bottleSort } from "../../../services/med-store.js";
const ROUTES = ["In feed", "In water", "Injection"];
const REASONS = ["Respiratory", "Scour", "Strep / meningitis", "Lame / joints", "Tail-bite wounds", "Skin", "Worms / lice", "Vaccine", "BTV-3 vaccine", "Iron", "Other"];

/** Clinical signs in the batch's room in the last 7 days (room-check issues, deaths with a disease cause). */
function clinicalSigns(snap, batchId) {
  const b = snap.ix.batches.get(batchId); if (!b) return false; const from = addDays(snap.today, -7);
  const checks = snap.data.roomChecks.filter((c) => c.roomId === b.roomId && c.date >= from && (c.pens || []).some((p) => (p.status || []).some((s) => ["Scour", "Lame", "Tail bite", "To hospital"].includes(s))));
  const deaths = snap.data.deaths.filter((d) => d.batchId === batchId && d.date >= from && ["Scour", "Respiratory", "Lame"].includes(d.cause));
  return checks.length > 0 || deaths.length > 0;
}

export default function treatSheet(snap, { batchId = null, roomId = null, sowId = null, sow = false } = {}) {
  const forSow = sow || !!sowId || !snap.data.batches.some((b) => !b.closed && (b.numberIn != null || b.inDate));
  let bid = batchId || (roomId && snap.ix.rooms.get(roomId)?.batchId) || null;
  const products = [...snap.store].filter((p) => p.name).sort(bottleSort);
  const vets = snap.contacts.filter((c) => c.kind === "Vet");
  const room = bid && snap.ix.rooms.get(snap.ix.batches.get(bid)?.roomId);
  const num = (name, label, value = "", placeholder = "") => textField({ name, label, value, inputmode: "decimal", placeholder });
  const body = el(html`<form novalidate class="med-form">
    <div class="form-group"><div data-who></div>
      ${!forSow && room?.pens?.length ? chipsField("pens", "Pens (leave blank for the whole room)", room.pens.map((p) => [String(p.no), String(p.no)]), [], { multi: true }) : ""}
      ${medField("product", products)}
      <div data-np hidden>${textField({ name: "productName", label: "Its name" })}</div>${NOT_SET("pig")}
      ${chooseField("reason", "Reason", REASONS)}
      ${pair(textField({ name: "medBatch", label: "Medicine batch", placeholder: "On the bottle" }), num("wdNew", "Meat withdrawal (days)", "", "0 if none"))}
      ${checkRow("antibiotic", "This is an antibiotic")}
    </div>
    <div class="form-group" data-pro hidden><p class="pg-note" style="margin:10px 16px 0">No clinical signs are recorded for this batch this week. Is this prophylaxis? Red Tractor allows it only in exceptional circumstances, reviewed at the next quarterly vet visit.</p>${checkRow("prophylaxis", "Yes, prophylaxis, prescribed by the vet", false)}
      ${textField({ name: "vet", label: "Vet's name", value: vets[0]?.name || "" })}</div>
    <p class="form-label">Dose</p>
    <div class="form-group">${chooseField("route", "How it's given", ROUTES)}
      <div data-mfs hidden>${textField({ name: "mfsNo", label: "MFS prescription number" })}</div>
      ${textField({ name: "dose", label: "Dose or rate", placeholder: "e.g. 1 ml per 10 kg" })}
      ${pair(num("quantity", "Quantity used"), selectField({ name: "quantityUnit", label: "Unit", value: "ml", options: ["ml", "g", "kg", "doses"].map((x) => ({ value: x, label: x })) }))}
      ${forSow ? num("days", "Days given", "1") : pair(num("pigs", "Number of pigs"), num("days", "Days given", "1"))}</div>
    <div data-w></div>
    ${moreDetails(html`${dateField("date", "Start", snap.today)}${textField({ name: "givenBy", label: "Given by", value: me() })}${textField({ name: "activeIngredient", label: "Active ingredient", optional: true })}
      ${lawNote("Medicine records are kept 5 years. Antibiotic use is uploaded to eMB-Pigs each quarter.")}`)}
    ${wdLine()}</form>`);
  const who = forSow ? sowPickRow(snap, { label: "Sow", id: sowId, title: "Which sow?", onChange: () => es.refresh() }) : batchPickRow(snap, { label: "Batch", id: bid, title: "Which batch?", onChange: (v) => { bid = v; paint(); es.refresh(); } });
  body.querySelector("[data-who]").append(who.node);
  const prodOf = (v) => products.find((p) => p.id === v.product);
  const wd = (v) => (v.wdNew !== "" && !isNaN(+v.wdNew) ? +v.wdNew : null);
  const isAb = (v) => v.antibiotic || /cillin|mycin|cycline|sulfa|trimeth|florfenicol|tiamulin|enrofloxacin|ceftiofur|colistin/i.test(prodOf(v)?.name || v.productName || "");
  let lastProd = null; const filled = {};
  const paint = () => {
    const v = es.form.values();
    const pd = prodOf(v); body.querySelector("[data-np]").hidden = v.product !== "__new"; body.querySelector("[data-notset]").hidden = !pd?.notSet;
    if (v.product !== lastProd) { // filled in from the store; what the last medicine filled in is cleared
      lastProd = v.product; const fill = (k, val) => { const i = body.querySelector(`[name=${k}]`); if (i.value && i.value !== filled[k]) { if (val == null || val === "") return; } i.value = filled[k] = val == null ? "" : String(val); };
      fill("dose", pd ? doseRateText(pd, pd.unit) : ""); fill("wdNew", pd?.wdMeat); fill("medBatch", pd?.batch); v.wdNew = body.querySelector("[name=wdNew]").value; es.refresh();
    }
    body.querySelector("[data-mfs]").hidden = v.route !== "In feed";
    body.querySelector("[data-pro]").hidden = forSow || !isAb(v) || !bid || clinicalSigns(snap, bid);
    const d = wd(v); const end = d ? addDays(v.date || snap.today, Math.max(0, (+v.days || 1) - 1) + d) : null;
    body.querySelector("[data-wd]").replaceChildren(...(d == null ? [] : [el(d ? html`<div class="due">Withdrawal: meat ${d} days, not for slaughter before ${dm(end)}</div>` : html`<div class="ok">No meat withdrawal</div>`)]));
    moreSays(body, [givenDay(v.date, snap.today), v.givenBy && `given by ${v.givenBy}`, v.activeIngredient]);
    const ship = bid && snap.data.tasks.find((t) => t.pig?.kind === "ship" && !t.done && t.pig.batchId === bid);
    body.querySelector("[data-w]").replaceChildren(...(ship && end && ship.due < end ? [el(warn(`${batchName(snap.ix.batches.get(bid))} has a load planned ${dm(ship.due)} — inside this withdrawal.`))] : []));
    if (isAb(v) && !v.antibiotic) { const c = body.querySelector("[data-check=antibiotic]"); c.setAttribute("aria-checked", "true"); }
  };
  const es = entrySheet({ title: forSow ? "Treat a sow" : "Treat a pen", body, label: "Save treatment",
    missing: (v) => {
      if (forSow ? !who.id() : !bid) return forSow ? "Choose the sow to save" : "Choose the batch to save";
      if (!v.product) return "Choose the medicine to save"; if (v.product === "__new" && !v.productName) return "Name the medicine to save";
      if (!v.reason) return "Choose a reason to save";
      if (wd(v) == null) return "Add the meat withdrawal (0 if none)";
      if (!v.route) return "Say how it's given"; if (v.route === "In feed" && !v.mfsNo) return "Add the MFS prescription number";
      if (!forSow && isAb(v) && !clinicalSigns(snap, bid) && (!v.prophylaxis || !v.vet)) return "Prophylaxis: tick and add the vet";
      return null;
    },
    save(v, sh) {
      let p = prodOf(v);
      if (p?.wdMeat == null && p) rememberMedicine(snap.ledger, snap.store, { id: p.id, name: p.name, wdMeat: v.wdNew });
      if (!p && v.productName) { const kept = rememberMedicine(snap.ledger, snap.store, { name: v.productName, wdMeat: v.wdNew, batch: v.medBatch }); if (kept) p = { id: kept, name: v.productName }; }
      const id = saveTreatment(snap, { ...v, source: p?.source, expiry: p?.expiry, product: p ? { id: p.id, name: p.name, active: v.activeIngredient } : null, productName: p ? p.name : v.productName, antibiotic: isAb(v), wdMeatDays: wd(v), batchId: forSow ? undefined : bid, sowId: forSow ? who.id() : undefined, pens: (v.pens || []).map(Number), days: Math.max(1, Math.round(+v.days) || 1), pigs: forSow ? 1 : Math.round(+v.pigs) || undefined, prophylaxis: v.prophylaxis || undefined });
      sh.close(true, { force: true });
      toast(`${p?.name || v.productName} saved · ${forSow ? "sow " + sowLabel(snap.ix.byId.get(who.id())) : batchName(snap.ix.batches.get(bid))}`, { action: "Undo", onAction: () => undoAdd(snap.lid, "medicines", id) });
    } });
  es.form.onChange(paint); paint();
  return es.sheet.done;
}
export { daysBetween };
