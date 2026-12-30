// Medicine bought and medicine disposed of, from Beef's + menu. Both live on the bottle in the farm's
// medicine store, so DAERA's purchase and disposal pages fill themselves in. Someone without the store
// (or disposing of something that was never in it) gets this ledger's own disposal form.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { textField, selectField } from "../../../ui/form.js";
import { toast } from "../../../ui/toast.js";
import { todayStr } from "../../../core/dates.js";
import { entrySheet, opt } from "./common.js";
import { recordDisposal } from "../actions.js";
import { medicineSheet, disposePicker } from "../../../screens/medicine-store.js";

export const medPurchaseSheet = (snap) => medicineSheet(snap.ledger);
export const disposalSheet = (snap) => disposePicker(snap.ledger, () => otherDisposal(snap));

function otherDisposal(snap) {
  const body = el(html`<form novalidate data-sector="beef"><div class="form-group">
    ${textField({ name: "productName", label: "Medicine" })}${textField({ name: "batchNumber", label: "Batch number" })}
    ${textField({ name: "disposalDate", label: "Date disposed of", type: "date", value: todayStr() })}${textField({ name: "disposalQty", label: "How much", placeholder: "e.g. 200 ml" })}
    ${selectField({ name: "how", label: "How", value: "Returned to vet practice", options: opt([["Returned to vet practice"], ["Returned to supplier"], ["Licensed waste contractor"], ["Other"]]) })}
    ${textField({ name: "where", label: "Where", placeholder: "e.g. the practice's name" })}
  </div></form>`);
  entrySheet({ title: "Dispose of medicine", body, label: "Save disposal", missing: (v) => (!v.productName ? "Add the medicine" : !v.batchNumber ? "Add the batch number" : !v.disposalQty ? "Add how much" : !v.where ? "Say where it went" : null),
    save(v, sh) { recordDisposal(snap.lid, { productName: v.productName, batchNumber: v.batchNumber, disposalDate: v.disposalDate, disposalQty: v.disposalQty, disposalMethod: `${v.how === "Other" ? "" : `${v.how}, `}${v.where}` }); sh.close(true, { force: true }); toast("Disposal recorded"); } });
}
