// Laying hens → Money (design 2026-12-03): eggs sold, costs, cost a dozen, price a dozen, profit and
// what's owed — this month, last month or since the hens arrived. Owner, manager and accountant only.
import { html, raw } from "../../../core/html.js";
import { icon } from "../../../ui/icons.js";
import { canRead, canWrite } from "../../../core/policy.js";
import { largeTitle, groupLabel } from "../../../screens/common.js";
import { moneyText } from "../../../ui/format.js";
import { addDays } from "../../../core/dates.js";
import { openMoneySheet, openMoneyEntry } from "../../../ui/money-sheet.js";
import { liveScreen, segBar, remember } from "./live.js";
import { moneyFor } from "../model/money.js";
import { canSell } from "../model/sales.js";
import { liveFlocks } from "../model/hens.js";

const dm = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const PERIODS = [["month", "This month"], ["last", "Last month"], ["flock", "Since they arrived"]];

function rangeOf(key, snap) {
  const m0 = `${snap.today.slice(0, 7)}-01`;
  if (key === "last") { const end = addDays(m0, -1); return [`${end.slice(0, 7)}-01`, end, "Last month"]; }
  if (key === "flock") { const first = liveFlocks(snap.c).map((f) => f.placedDate).sort()[0] || m0; return [first, snap.today, `Since ${dm(first)}`]; }
  return [m0, snap.today, "This month"];
}

export default async function money(ctx) {
  const tab = ctx.tabId === "money";
  return liveScreen(ctx, { title: "Money", tab: tab ? "money" : "more", depth: tab ? 0 : 1, paint: (snap) => {
    if (!canRead(snap.role, "finance")) return html`<div>${largeTitle("Money")}<p class="ly-note">Money is kept by the owner, manager or accountant.</p></div>`;
    const key = remember(snap.lid, "money", undefined) || "month"; const [from, to, label] = rangeOf(key, snap); const m = moneyFor(snap.c, from, to);
    const rows = (snap.data.finance || []).filter((e) => !e.deleted && (e.kind === "revenue" || e.kind === "expense") && e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date));
    const p2 = (v) => (v == null ? "—" : moneyText(v, true));
    return html`<div>${largeTitle(tab ? "Eggs and profit" : "Money", label)}<div data-seg></div>
      <div class="tiles" style="margin-top:12px">
        <div class="num-tile"><span class="label">Eggs sold</span><span class="value">${p2(m.sold)}</span><span class="delta">${m.pricePerDozen == null ? "" : `${p2(m.pricePerDozen)} a dozen`}</span></div>
        <div class="num-tile"><span class="label">Costs</span><span class="value">${p2(m.costs)}</span><span class="delta">feed, hens and the rest</span></div>
        <div class="num-tile"><span class="label">Cost a dozen</span><span class="value">${p2(m.costPerDozen)}</span><span class="delta">${Math.round(m.dozens)} dozen laid</span></div>
        <div class="num-tile"><span class="label">Price a dozen</span><span class="value">${p2(m.pricePerDozen)}</span><span class="delta">average sold</span></div>
        <div class="num-tile"><span class="label">Profit</span><span class="value ${m.profit >= 0 ? "ok-ink" : "late-ink"}">${p2(m.profit)}</span><span class="delta">${label.toLowerCase()}</span></div>
        <div class="num-tile"><span class="label">Owed to you</span><span class="value">${p2(m.owing)}</span><span class="delta">all unpaid sales</span></div></div>
      ${canWrite(snap.role, "finance") ? html`<div class="act-grid" style="margin-top:12px">${tab ? "" : html`<button type="button" class="btn secondary" data-addmoney>${raw(icon("plus"))}Add money in or out</button>`}${canSell(snap.role) ? html`<button type="button" class="btn secondary" data-flow="sell">Sell eggs</button>` : ""}</div>` : ""}
      ${m.dozens === 0 && snap.role === "accountant" ? html`<p class="hint">Cost a dozen needs the daily egg counts, which the farm keeps — ask them for the dozens laid.</p>` : ""}
      ${tab ? "" : html`<div class="section">${groupLabel("Entries", rows.length || "")}${rows.length ? html`<div class="list">${rows.slice(0, 60).map((e) => html`<button type="button" class="row no-lead" data-entry="${e.id}"><span class="main"><span class="primary">${e.category || (e.kind === "revenue" ? "Money in" : "Money out")}${e.paid === false ? html` <span class="due-ink">· owing</span>` : ""}</span><span class="secondary">${dm(e.date)}${e.note ? ` · ${e.note}` : ""}</span></span><span class="value">${e.kind === "revenue" ? "+" : "−"}${moneyText(e.amount, true)}</span></button>`)}</div>` : html`<div class="card pad ink-2">Nothing in ${label.toLowerCase()}.</div>`}</div>`}
      <p class="hint">Feed, pullets and other bills go in as money out. Egg sales come from Sell eggs, so they're never typed twice.</p></div>`;
  }, after: (node, snap, repaint) => {
    const seg = node.querySelector("[data-seg]"); if (seg) seg.replaceWith(segBar("period", PERIODS, remember(snap.lid, "money", undefined) || "month", (v) => { remember(snap.lid, "money", v); repaint(); }));
    node.querySelector("[data-addmoney]")?.addEventListener("click", () => openMoneySheet(snap.ledger));
    node.querySelectorAll("[data-entry]").forEach((b) => (b.onclick = () => { const e = snap.data.finance.find((x) => x.id === b.dataset.entry); if (e && canWrite(snap.role, "finance")) openMoneyEntry(snap.ledger, e); }));
  } });
}
