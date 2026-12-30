// What goes with DAERA's official pages on screen, the same in every ledger: the list of pages for a
// Paperwork screen, the button that adds to a page, and which bottles still need something for the purchase page.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { textField, segmented, wireForm, guardButton } from "./form.js";
import { openSheet } from "./sheet.js";
import { toast } from "./toast.js";
import { canWrite } from "../core/policy.js";
import { todayStr } from "../core/dates.js";
import { addRecord } from "../services/records.js";
import { storePlace, bottleGaps, batchOf } from "../services/med-store.js";
import { officialKeys } from "../content/daera-ledgers.js";

/** "DAERA's official books" for a Paperwork screen. href(key) gives each page's address. */
export const officialList = (type, href, title = "") => html`<div class="section"><p class="group-label">DAERA's official books</p><div class="list" data-official>${officialKeys(type).map(([k, t]) => html`<a class="row" href="${href(k)}"><span class="tile">${raw(icon("records"))}</span><span class="main"><span class="primary">${t}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`)}</div>
  <p class="hint">Laid out exactly as DAERA has them, on the screen and printed.${title ? ` ${title}` : ""}</p></div>`;

const ADD = {
  medpurchases: ["Add a medicine you bought", "plus", (l) => storePlace(l).can, (l) => import("../screens/medicine-store.js").then((m) => m.medicineSheet(l))],
  disposal: ["Record a disposal", "trash", (l) => storePlace(l).can, (l) => import("../screens/medicine-store.js").then((m) => m.disposePicker(l))],
  diseases: ["Record a disease", "plus", (l) => canWrite(l.role, "diseaseReports"), (l) => diseaseSheet(l)],
};
/** Buttons and gaps above an official page. */
export function officialTools(key, ledger, bottles = []) {
  const a = ADD[key]; const gaps = key === "medpurchases" ? bottles.filter((p) => !p.deleted && bottleGaps(p).length) : [];
  return html`${a && a[2](ledger) ? html`<button type="button" class="btn" data-official-add="${key}" style="margin:0 0 12px">${raw(icon(a[1]))}${a[0]}</button>` : ""}
    ${gaps.length ? html`<div class="section" data-bottle-gaps style="margin-top:0"><p class="group-label">Bottles with something missing</p><div class="list">${gaps.map((p) => html`<button type="button" class="row no-lead" data-bottle="${p.id}"><span class="main"><span class="primary">${p.name}${batchOf(p) ? ` · batch ${batchOf(p)}` : ""}</span><span class="secondary due-ink">Add the ${bottleGaps(p).join(", ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div>${gaps.some((p) => !p.boughtOn) ? html`<p class="hint">A bottle goes on the page once it has the date it was bought.</p>` : ""}</div>` : ""}`;
}
export function wireOfficial(root, getLedger) {
  root.addEventListener("click", (e) => { const b = e.target.closest("[data-official-add]"); if (b && root.contains(b)) { e.preventDefault(); ADD[b.dataset.officialAdd][3](getLedger()); } });
}

/** A line for DAERA's Record of Disease Occurrences. */
export function diseaseSheet(ledger) {
  const id = `dis-${Math.random().toString(36).slice(2, 8)}`;
  const body = el(html`<form novalidate class="med-form"><div class="form-group">
    ${textField({ name: "date", label: "Date", type: "date", value: todayStr() })}
    ${textField({ name: "what", label: "Infection or disease", placeholder: "e.g. Salmonella" })}<datalist id="${id}">${["Tuberculosis", "Brucellosis", "Salmonella", "Bluetongue", "BVD", "Pneumonia"].map((x) => html`<option value="${x}"></option>`)}</datalist>
    ${textField({ name: "animals", label: "Animal ID", placeholder: "Tag numbers, or the group" })}</div>
    <div class="form-group">${textField({ name: "treatment", label: "Treatment", optional: true })}
      <div class="field seg-field"><span class="label">Animal isolated</span>${segmented("isolated", [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }], "no")}</div>
      <div data-on hidden>${textField({ name: "isolatedOn", label: "Isolated on", type: "date", value: todayStr() })}</div>
      ${textField({ name: "note", label: "Follow-up notes", optional: true })}</div></form>`);
  body.querySelector("[name=what]").setAttribute("list", id);
  const btn = el(html`<button type="button" class="btn">Save</button>`); const f = wireForm(body);
  const missing = () => { const v = f.values(); return !v.date ? "Add the date" : !v.what.trim() ? "Add the disease" : !v.animals.trim() ? "Add the animal or group" : null; };
  const paint = () => { body.querySelector("[data-on]").hidden = f.values().isolated !== "yes"; guardButton(btn, "Save", missing); }; f.onChange(paint); paint();
  const sh = openSheet({ title: "Record a disease", body, footer: btn, cancelText: "Cancel", isDirty: () => !!f.values().what, discardTitle: "Discard this entry?" });
  btn.onclick = () => { if (missing()) return; const v = f.values(); const yes = v.isolated === "yes";
    addRecord(ledger.id, "diseaseReports", { date: v.date, what: v.what.trim(), animals: v.animals.trim(), treatment: v.treatment.trim(), isolated: yes, isolatedOn: yes ? v.isolatedOn : "", note: v.note.trim() });
    sh.close(true, { force: true }); toast("Saved in the disease record. If it's one you must report, ring DAERA too"); };
  return sh.done;
}
