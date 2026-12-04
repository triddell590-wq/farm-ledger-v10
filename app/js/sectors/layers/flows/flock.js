// A flock of hens (design 2026-12-03): name, breed, hens placed, the day they arrived and their age
// then (so the age in weeks is known). Edit it later, or mark the hens gone. A house is made for the
// first flock if the ledger has none.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { toast } from "../../../ui/toast.js";
import { textField } from "../../../ui/form.js";
import { addRecord, updateRecord, asAction } from "../../../services/records.js";
import { entrySheet, numField, dateField } from "./common.js";

function saveFlock_(snap, v, old) {
  let houseId = old?.houseId || (snap.data.houses || []).find((h) => !h.deleted)?.id;
  if (!houseId) houseId = addRecord(snap.lid, "houses", { name: "Hen house", order: 1 });
  const num = (x) => (x === "" || x == null ? undefined : +x);
  const data = { houseId, name: v.name || undefined, breed: v.breed || undefined, placed: num(v.placed), placedDate: v.placedDate, ageAtPlacement: num(v.ageAtPlacement), depopDate: v.goneDate || undefined };
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
  if (old) { updateRecord(snap.lid, "flocks", old, { ...data, depopDate: v.goneDate || null }); return old.id; }
  return addRecord(snap.lid, "flocks", data);
}
const saveFlock = asAction(saveFlock_);

export function flockSheet(snap, { id = null } = {}) {
  const old = id ? (snap.data.flocks || []).find((f) => f.id === id) : null;
  const body = el(html`<form novalidate><div class="form-group">${textField({ name: "name", label: "Name", value: old?.name || "", placeholder: "e.g. Brown hens", optional: true })}${textField({ name: "breed", label: "Breed", value: old?.breed || "", placeholder: "e.g. Lohmann Brown", optional: true })}</div>
    <div class="form-group">${numField("placed", "How many hens", old?.placed ?? "", { step: 1 })}${dateField("placedDate", "Arrived on", old?.placedDate || snap.today)}${numField("ageAtPlacement", "Age when they arrived (weeks)", old?.ageAtPlacement ?? "", { step: 1, optional: true })}</div>
    ${old ? html`<p class="form-label">If these hens have gone</p><div class="form-group">${dateField("goneDate", "Gone on", old.depopDate || "", { optional: true })}</div>` : ""}</form>`);
  return entrySheet({ title: old ? "Edit hens" : "Add your hens", body, label: "Save", missing: (v) => (!(+v.placed > 0) ? "How many hens?" : !v.placedDate ? "When did they arrive?" : null),
    save(v, sh) { saveFlock(snap, v, old); sh.close(true, { force: true }); toast(old ? "Saved" : `${v.placed} hens added`); } }).sheet?.done;
}
