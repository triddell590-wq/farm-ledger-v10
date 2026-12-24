// The top of every ledger's Money tab (Tom, 24 Dec): what this part of the farm took in and spent,
// what it went on, and every entry. An entry lives once, in its ledger's finance records — wherever
// it was typed in (Overview → Money, a sale, a feed delivery, here) it shows here and on the
// overview straight away. The sector's own margins follow underneath.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { canWrite } from "../core/policy.js";
import { segmented, wireForm } from "../ui/form.js";
import { moneyText } from "../ui/format.js";
import { moneyFor, periodRange, watchMoney } from "../services/money.js";
import { PERIODS, moneySum, moneyRows } from "../ui/money-list.js";
import { openMoneySheet, openMoneyEntry } from "../ui/money-sheet.js";
import { largeTitle, groupLabel, emptyState } from "../screens/common.js";

const periods = new Map(); // per ledger, while the app is open

/** Wrap a sector's money screen: the ledger's money first, then the sector's own figures. */
export async function withLedgerMoney(ledger, s) {
  const can = canWrite(ledger.role, "finance"); let shown = 40; let alive = true;
  const period = () => periods.get(ledger.id) || "month";
  const add = () => openMoneySheet(ledger);
  const body = el(html`<div class="ledger-money">${largeTitle("Money", ledger.name)}
    <div data-lm-seg>${segmented("lmPeriod", PERIODS, period())}</div><div data-lm-out></div><div class="money-extra" data-lm-extra></div></div>`);
  const out = body.querySelector("[data-lm-out]"); body.querySelector("[data-lm-extra]").append(s.el);
  const paint = async () => {
    const m = await moneyFor([ledger], periodRange(period())); if (!alive) return;
    out.replaceChildren(el(html`<div>${moneySum(m)}
      ${can ? html`<button type="button" class="btn secondary" style="margin-top:12px;width:100%" data-lm-add>${raw(icon("plus"))}Add money in or out</button>` : ""}
      ${m.byCat.length ? html`<div class="section">${groupLabel("What it went on")}<div class="list">${m.byCat.map(([c, v]) => html`<div class="row no-lead kv-row"><span class="main"><span class="primary">${c}</span></span><span class="kv-v">${moneyText(v)}</span></div>`)}</div></div>` : ""}
      ${m.rows.length ? moneyRows(m.rows, shown) : html`<div style="margin-top:12px">${emptyState({ iconName: "money", title: period() === "month" ? "No money entries this month" : "No money entries in this period", body: "Sales, bills and anything added for this ledger on the overview show here." })}</div>`}
      <p class="hint">These are also in <a href="#/farm/money">the whole farm's money</a>. Costs shared by the whole farm, like insurance, are only there.</p></div>`));
    out.querySelector("[data-lm-add]")?.addEventListener("click", add);
    out.querySelector("[data-more]")?.addEventListener("click", () => { shown = Infinity; paint(); });
    if (can) out.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => openMoneyEntry(ledger, m.rows[+b.dataset.i])));
  };
  const f = wireForm(body.querySelector("[data-lm-seg]")); f.onChange(() => { periods.set(ledger.id, f.values().lmPeriod); shown = 40; paint(); });
  await paint();
  const stop = watchMoney([ledger], () => { paint(); s.refresh && s.refresh(); });
  return { ...s, el: body, title: "Money", tab: "money", depth: 0, fab: can ? add : null, destroy() { alive = false; stop(); s.destroy && s.destroy(); } };
}
