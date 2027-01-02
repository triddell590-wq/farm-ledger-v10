// Overview → More (design/01 §7.5).
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { canEditLedger } from "../core/policy.js";
import { largeTitle } from "./common.js";
import { ADD_LEDGER } from "../sectors/meta.js";

const row = (href, ic, label, sub = "") => html`<a class="row" href="${href}"><span class="tile neutral">${raw(icon(ic))}</span><span class="main"><span class="primary">${label}</span>${sub ? html`<span class="secondary">${sub}</span>` : ""}</span><span class="chev">${raw(icon("chevron"))}</span></a>`;
export default async function more(farm) {
  const space = farm && farm.space;
  const ops = farm && [space, ...farm.ledgers].filter(Boolean).some((l) => l.role !== "accountant");
  const canAdd = space && canEditLedger(space.role);
  const body = el(html`<div>${largeTitle("More", farm?.farmName || "")}
    <div class="list">
      ${ops ? row("#/farm/tonight", "edit", "Tonight's paperwork", "What NIFAIS hasn't been told yet, one at a time") : ""}
      ${ops ? row("#/farm/week-sheet", "print", "Sheet for the kitchen wall", "Print the week, write on it, type it up on Sunday") : ""}
      ${space && ops ? row("#/farm/payment", "shield", "Farm payment", "What protects it, spreading, inspections") : ""}
      ${space && ops ? row("#/farm/medicines", "syringe", "Medicine store", "Add medicines, doses, withdrawal, expiry") : ""}
      ${space ? row("#/farm/documents", "document", "Documents", "Certificates, plans, vet letters") : ""}
      ${space ? row("#/farm/photos", "camera", "Farm photos", "Documents, medicines, money records") : ""}
      ${space ? row("#/farm/contacts", "people", "Contacts", "Vet, haulier, mart, feed rep, processor") : ""}
      ${canAdd || !space ? row("#/add-ledger", "plus", ADD_LEDGER, "Another herd, flock or poultry unit") : ""}
    </div>
    <div class="section"><div class="list">
      ${row("#/settings", "settings", "Account and settings")}
      ${row("#/help", "help", "Help and contact")}
    </div></div></div>`);
  return { el: body, title: "More" };
}
