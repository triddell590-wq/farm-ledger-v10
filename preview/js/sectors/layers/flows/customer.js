// A regular egg customer (design 2026-12-03): name, phone, usual order and the day they take it.
// Their price is money, so it's kept in the egg-prices money record, not on the customer.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { toast } from "../../../ui/toast.js";
import { textField } from "../../../ui/form.js";
import { confirmSheet } from "../../../ui/sheet.js";
import { canRead } from "../../../core/policy.js";
import { entrySheet, numField, chipsField } from "./common.js";
import { eggPricesOf } from "../model/sales.js";
import { saveCustomer, removeCustomer } from "../save.js";

const DAYS = [["", "No set day"], ["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]];
export function customerSheet(snap, old = null) {
  const money = canRead(snap.role, "finance"); const price = old ? eggPricesOf(snap.data.finance).byCustomer[old.id] ?? "" : "";
  const body = el(html`<form novalidate><div class="form-group">${textField({ name: "name", label: "Name", value: old?.name || "", placeholder: "e.g. Corner Café" })}${textField({ name: "phone", label: "Phone", value: old?.phone || "", optional: true, inputmode: "tel" })}</div>
    <p class="form-label">Usual order</p><div class="form-group">${numField("usualEggs", "Eggs (12 = a dozen)", old?.usualEggs ?? "", { step: 1, optional: true })}</div>
    ${chipsField("orderDay", "Takes it on", DAYS, old?.orderDay == null ? "" : String(old.orderDay))}
    ${money ? html`<div class="form-group">${numField("price", "Their price a dozen (£)", price, { optional: true })}</div>` : ""}
    ${old ? html`<button type="button" class="text-btn" data-del>Remove this customer</button>` : ""}</form>`);
  const { sheet } = entrySheet({ title: old ? old.name : "Add a customer", body, label: "Save", missing: (v) => (!v.name ? "Add their name" : null),
    save(v, sh) { saveCustomer(snap, { ...v, price: money ? v.price : undefined }, old); sh.close(true, { force: true }); toast("Customer saved"); } });
  body.querySelector("[data-del]")?.addEventListener("click", async () => { if (await confirmSheet({ title: `Remove ${old.name}?`, body: "Their past sales stay in your records.", confirm: "Remove", danger: true })) { removeCustomer(snap, old); sheet.close(true, { force: true }); toast("Customer removed"); } });
}
