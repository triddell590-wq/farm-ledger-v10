// What the mart or factory charged, and the VAT on it: a money-out of its own beside the sale or the
// purchase, so the VAT return claims it. The cattle themselves are zero-rated and stay as they were.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { textField } from "./form.js";
import { pair } from "./med-form.js";
import { addRecord } from "../services/records.js";
import { vatFromBill, mostVat } from "../services/vat.js";
import { readCharges } from "../services/read-paper.js";

const n = (s) => { const x = parseFloat(String(s ?? "").replace(/[£,\s]/g, "")); return Number.isFinite(x) ? x : null; };
export const chargesBox = () => html`<details class="charges" data-charges><summary class="text-btn">Commission, charges and VAT</summary><div class="form-group">${pair(textField({ name: "chargeNet", label: "Before VAT (£)", inputmode: "decimal", placeholder: "if any" }), textField({ name: "chargeVat", label: "VAT on them (£)", inputmode: "decimal", placeholder: "0 if none" }))}</div><p class="hint" data-charge-note>Saved in Money, with the VAT for your VAT return.</p></details>`;
const given = (root) => ({ net: n(root.querySelector("[name=chargeNet]")?.value), vat: n(root.querySelector("[name=chargeVat]")?.value) });
/** What still has to be put right, or null. */
export function chargesMissing(root) {
  const { net, vat } = given(root); if (net == null && vat == null) return null; if (!net && vat) return "Add the charges before VAT"; if (net && vat == null) return "Add the VAT on the charges, 0 if none";
  return net && vat > mostVat(net + vat) + 0.02 ? "That's too much VAT for those charges" : null;
}
/** From the photo's words. Anything that wasn't read is left blank and said. */
export function readInCharges(root, text) {
  const box = root.querySelector("[data-charges]"); if (box) box.open = true; const c = readCharges(text); const note = root.querySelector("[data-charge-note]"); if (!note) return null; if (!c) { note.textContent = "No commission or VAT was found on it. If there is some, put it in."; return null; }
  for (const [k, v] of [["chargeNet", c.net], ["chargeVat", c.vat]]) { const i = root.querySelector(`[name=${k}]`); if (v != null) { i.value = v.toFixed(2); i.dispatchEvent(new Event("input", { bubbles: true })); } }
  note.replaceChildren(el(c.proved ? html`<span class="ok-ink">${raw(icon("check", { size: 16 }))} Read from the docket, and the VAT adds up.</span>` : html`<span class="late-ink">${c.vat == null ? "Couldn't read the VAT. Put it in from the docket." : c.net == null ? "Couldn't read the charges. Put them in from the docket." : "Check these two against the docket."}</span>`)); return c;
}
/** Call inside the same runAction as the sale or purchase, so removing one removes both. */
export function saveCharges(root, lid, { date, supplier = "", what, link = {} }) {
  const { net, vat } = given(root); if (!(net > 0)) return null; const amount = Math.round((net + (vat || 0)) * 100) / 100;
  return addRecord(lid, "finance", { kind: "expense", category: "Miscellaneous", amount, date, supplier, note: what, vat: "inc", eu: false, ...link, ...vatFromBill("expense", "Miscellaneous", amount, vat || 0) });
}
