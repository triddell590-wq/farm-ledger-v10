// Laying hens → Hen settings (design 2026-12-03): the size of flock (worked out from the hen count,
// or set by hand), when to think about new hens, egg box size, grading eggs by size, the usual
// price a dozen (money roles) and the egg store count.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { toast } from "../../../ui/toast.js";
import { radioGroup, wireForm, checkRow } from "../../../ui/form.js";
import { setMeta } from "../../../services/records.js";
import { canRead, canWrite, canWriteMeta } from "../../../core/policy.js";
import { backLink, largeTitle, groupLabel } from "../../../screens/common.js";
import { liveScreen } from "./live.js";
import { numField } from "../flows/common.js";
import { sizeBand, BANDS } from "../model/hens.js";
import { storeOf } from "../model/store.js";
import { eggPricesOf } from "../model/sales.js";
import { saveEggPrices, setStoreFrom } from "../save.js";

export default async function settings(ctx) {
  return liveScreen(ctx, { title: "Hen settings", tab: "more", depth: 1, paint: (snap) => {
    const s = snap.s; const band = sizeBand({ ...snap.c, s: { ...s, sizeBand: null } }); const can = canWriteMeta(snap.role, "settings"); const money = canRead(snap.role, "finance");
    const prices = money ? eggPricesOf(snap.data.finance) : null; const st = storeOf(snap.c);
    return html`<div>${backLink(`#/l/${snap.lid}/more`, "More")}${largeTitle("Hen settings")}
      <form novalidate data-form>
        ${groupLabel("Size of flock")}
        ${radioGroup("sizeBand", [{ value: "", label: `Work it out (${BANDS[band.key].label.toLowerCase()} — most in the last year: ${band.most})` }, ...Object.entries(BANDS).map(([k, b]) => ({ value: k, label: b.label }))], s.sizeBand || "")}
        <p class="hint">This decides which rules show: the bird register count from 50 hens, and egg marketing registration, stamping and Salmonella testing from 350.</p>
        ${groupLabel("Flock")}
        <div class="form-group">${numField("replaceBelow", "Think about new hens when laying is under (%) for 4 weeks", s.replaceBelow ?? 65, { step: 1 })}${numField("boxEggs", "Eggs in your egg box", s.boxEggs ?? 12, { step: 1 })}</div>
        <div class="form-group">${checkRow("gradeSizes", "I grade eggs by size when I sell them", !!s.gradeSizes)}</div>
        ${money ? html`${groupLabel("Egg price")}<div class="form-group">${numField("perDozen", "Usual price a dozen (£)", prices.perDozen ?? "")}</div><p class="hint">Customers with their own price keep it — set it on the customer in Eggs.</p>` : ""}
        ${groupLabel("Egg store")}
        <p class="hint">The store shows ${st.eggs} eggs. If that's wrong, count the eggs in the store and put the number here — it counts from today.</p>
        <div class="form-group">${numField("storeNow", "Eggs in the store now", "", { step: 1 })}</div>
      </form>
      ${can ? html`<button type="button" class="btn" data-save style="margin-top:16px">Save</button>` : ""}</div>`;
  }, after: (node, snap) => {
    const form = node.querySelector("[data-form]"); const f = wireForm(form);
    node.querySelector("[data-save]")?.addEventListener("click", () => {
      const v = f.values(); const n = (x, d) => (x === "" || x == null || !isFinite(+x) ? d : +x);
      setMeta(snap.lid, "settings", { sizeBand: v.sizeBand || null, replaceBelow: n(v.replaceBelow, 65), boxEggs: n(v.boxEggs, 12), gradeSizes: !!v.gradeSizes });
      if (canWrite(snap.role, "finance") && v.perDozen !== undefined) { const p = eggPricesOf(snap.data.finance); if ((v.perDozen === "" ? null : +v.perDozen) !== p.perDozen) saveEggPrices(snap, { perDozen: v.perDozen, byCustomer: p.byCustomer }); }
      if (v.storeNow !== "" && v.storeNow != null) setStoreFrom(snap, { date: snap.today, eggs: +v.storeNow || 0 });
      toast("Saved");
    });
  } });
}
