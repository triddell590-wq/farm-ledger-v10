// The money list, drawn the same way everywhere (Tom, 24 Dec): Overview → Money and the Money tab
// in every ledger read the same records, for the same periods, so their figures always agree.
import { html, raw } from "../core/html.js";
import { icon } from "./icons.js";
import { money, moneyText } from "./format.js";
import { shortDate } from "../core/dates.js";
import { vatOf } from "../services/vat.js";
import { groupLabel } from "../screens/common.js";

export const PERIODS = [{ value: "month", label: "This month" }, { value: "ytd", label: "Year to date" }, { value: "last", label: "Last year" }];
/** Money in, out and left over. */
export function moneySum(m) {
  const left = m.totalIn - m.totalOut; const margin = m.totalIn ? Math.round((left / m.totalIn) * 100) : null;
  return html`<div class="card pad" style="margin-top:16px"><div class="money-sum">
    <span class="ink-2">Money in</span><span class="v">${money(m.totalIn)}</span>
    <span class="ink-2">Money out</span><span class="v">${money(m.totalOut)}</span>
    <span class="ink-2">Left over</span><span class="v">${money(left)}${margin != null ? html` <span class="t-callout ink-2">${margin}%</span>` : ""}</span></div></div>`;
}
/** Every entry, newest first; data-i is its place in `rows`. where(r) names its ledger, on the overview. */
export function moneyRows(rows, shown, where = null) {
  if (!rows.length) return "";
  return html`<div class="section" data-entries>${groupLabel("Entries", rows.length)}<div class="list">${rows.slice(0, shown).map((r, i) => html`<button type="button" class="row no-lead" data-i="${i}">
      <span class="main"><span class="primary">${r.category || (r.kind === "revenue" ? "Money in" : "Money out")}${r.note ? html` <span class="ink-2">· ${r.note}</span>` : ""}${r.paid === false ? html` <span class="due-ink">· owing</span>` : ""}</span>
      <span class="secondary">${[shortDate(r.date), where ? where(r) : r.supplier, vatOf(r).vat ? `VAT ${moneyText(vatOf(r).vat, true)}` : ""].filter(Boolean).join(" · ")}</span></span>
      <span class="value">${r.kind === "revenue" ? "+" : "−"}${moneyText(r.amount, true)}</span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div>
    ${rows.length > shown ? html`<button type="button" class="text-btn" data-more>Show all ${rows.length}</button>` : ""}</div>`;
}
