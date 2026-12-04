// Laying hens → Eggs (design 2026-12-03): the egg store (by lay date, with sell-by), selling eggs,
// what's owed, regular customers and the honesty box. Workers see the store only — no £.
import { html, raw } from "../../../core/html.js";
import { icon } from "../../../ui/icons.js";
import { toast } from "../../../ui/toast.js";
import { canRead, canWrite } from "../../../core/policy.js";
import { largeTitle, groupLabel } from "../../../screens/common.js";
import { moneyText } from "../../../ui/format.js";
import { liveScreen, flowArg } from "./live.js";
import { n0, n1 } from "../ui.js";
import { storeOf } from "../model/store.js";
import { owing, eggPricesOf } from "../model/sales.js";
import { markPaid } from "../save.js";

const dm = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const qty = (eggs) => (eggs % 12 ? `${n0(eggs)} eggs` : `${n0(eggs / 12)} dozen`);

export default async function eggs(ctx) {
  return liveScreen(ctx, { title: "Eggs", tab: "eggs", depth: 0, paint: (snap) => {
    const st = storeOf(snap.c); const money = canRead(snap.role, "finance"); const sell = money && canWrite(snap.role, "finance");
    const customers = (snap.data.customers || []).filter((c) => !c.deleted).sort((a, b) => a.name.localeCompare(b.name));
    const byId = new Map(customers.map((c) => [c.id, c])); const ow = money ? owing(snap.data.finance) : null; const prices = money ? eggPricesOf(snap.data.finance) : null;
    const recent = [...(snap.data.eggSales || [])].filter((s) => !s.deleted).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
    return html`<div>${largeTitle("Eggs", st.oldestLay ? `${n1(st.dozens)} dozen in the store` : "The egg store")}
      <div class="card pad grp-feedsum">
        <span class="grp-fs-line"><span>In the store</span><b>${n0(st.eggs)} eggs · ${n1(st.dozens)} dozen</b></span>
        <span class="grp-fs-line"><span>Oldest laid</span><b class="${st.over ? "due-ink" : ""}">${st.oldestLay ? dm(st.oldestLay) : "—"}</b></span>
        <span class="grp-fs-line"><span>Sell by</span><b class="${st.over ? "due-ink" : ""}">${st.sellBy ? dm(st.sellBy) : "—"}</b></span>
        <span class="mc-note" style="display:block;color:var(--ink-2);font-size:14px;padding:8px 0">${st.short ? "More eggs have been sold than counted — check the daily counts, or reset the store count in Hen settings." : "Sell eggs within 21 days of lay; best before is 28 days."}</span></div>
      ${sell ? html`<div class="act-grid" style="margin-top:12px"><button type="button" class="btn" data-flow="sell">${raw(icon("plus"))}Sell eggs</button><button type="button" class="btn secondary" data-flow="honesty">Honesty box</button></div>` : ""}
      ${money ? html`<div class="section">${groupLabel("Owed to you", ow.total ? moneyText(ow.total, true) : "")}${ow.entries.length ? html`<div class="list">${ow.entries.sort((a, b) => a.date.localeCompare(b.date)).map((e) => html`<div class="row no-lead"><span class="main"><span class="primary">${byId.get(e.customerId)?.name || "Farm gate"}</span><span class="secondary">${dm(e.date)} · ${qty(+e.eggs || 0)}</span></span><span class="value">${moneyText(e.amount, true)}</span>${sell ? html`<button type="button" class="text-btn" data-paid="${e.id}">Mark paid</button>` : ""}</div>`)}</div>` : html`<div class="card pad ink-2">Nobody owes you anything.</div>`}</div>` : ""}
      ${money ? html`<div class="section">${groupLabel("Customers", customers.length || "")}<div class="list">${customers.map((c) => html`<button type="button" class="row no-lead" data-flow="customer" data-arg='${flowArg({ id: c.id })}' ${sell ? "" : "disabled"}><span class="main"><span class="primary">${c.name}</span><span class="secondary">${[c.usualEggs ? qty(c.usualEggs) : null, c.orderDay != null ? `${DAY[c.orderDay]}s` : null, prices.byCustomer[c.id] ? `${moneyText(prices.byCustomer[c.id], true)} a dozen` : null].filter(Boolean).join(" · ") || "No usual order"}</span></span>${ow.byCustomer.get(c.id) ? html`<span class="value due-ink">${moneyText(ow.byCustomer.get(c.id), true)}</span>` : ""}</button>`)}
        ${sell ? html`<button type="button" class="row no-lead" data-flow="customer"><span class="main"><span class="primary">${raw(icon("plus"))} Add a customer</span></span></button>` : ""}</div></div>` : ""}
      ${recent.length ? html`<div class="section">${groupLabel("Eggs out")}<div class="list">${recent.map((s) => html`<div class="row no-lead"><span class="main"><span class="primary">${s.kind === "honesty" ? "Honesty box" : byId.get(s.customerId)?.name || "Farm gate"}</span><span class="secondary">${dm(s.date)}</span></span><span class="value">${qty(+s.eggs || 0)}</span></div>`)}</div></div>` : ""}
    </div>`;
  }, after: (node, snap) => {
    node.querySelectorAll("[data-paid]").forEach((b) => (b.onclick = () => { const e = (snap.data.finance || []).find((x) => x.id === b.dataset.paid); if (e) { markPaid(snap, e, snap.today); toast("Marked paid"); } }));
  } });
}
