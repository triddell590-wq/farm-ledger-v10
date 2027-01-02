// Laying hens → Today (design 2026-12-03): the day's egg count in one box a flock and a death in two
// taps; laying %, the egg store, what's owed and the month's money (money roles); warnings and jobs.
import { homeTop } from "../../../ui/today-top.js";
import { coveredByStop } from "../../../sectors/dont-sell.js";
import { homeBanners } from "../../../content/region-rules.js";
import { noticeCard } from "../../../ui/notice-card.js";
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { toast } from "../../../ui/toast.js";
import { canRead, canWrite, canWriteMeta } from "../../../core/policy.js";
import { largeTitle, groupLabel, emptyState } from "../../../screens/common.js";
import { alertCard } from "../../../screens/overview-today.js";
import { uncleared } from "../../../services/cleared.js";
import { moneyText } from "../../../ui/format.js";
import { liveScreen } from "./live.js";
import { n0, n1 } from "../ui.js";
import { liveFlocks, layTrend, hensNow } from "../model/hens.js";
import { aliveAt } from "../model/flock.js";
import { storeOf } from "../model/store.js";
import { owing } from "../model/sales.js";
import { layerAlerts, todayTasks } from "../model/flock-alerts.js";
import { saveDay, setStoreFrom } from "../save.js";
const STARTED = new Set(); // ledgers whose empty store start has been written this visit (once only)
import { layersMoneyCard } from "../today-money.js";

const dm = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function today(ctx) {
  return liveScreen(ctx, { title: "Today", tab: "today", depth: 0, paint: (snap) => {
    const c = snap.c; const flocks = liveFlocks(c); const money = canRead(snap.role, "finance"); const canLog = canWrite(snap.role, "days");
    const head = largeTitle("Laying hens", `${DOW[new Date(snap.today + "T12:00:00Z").getUTCDay()]} ${dm(snap.today)}${flocks.length ? ` · ${n0(hensNow(c))} hens` : ""}`);
    if (!flocks.length) return html`<div>${head}${emptyState({ sector: "layers", title: "Add your hens", body: "Tell us how many hens you have and when they arrived. Then it's one number a day.", action: canWrite(snap.role, "flocks") ? "Add your hens" : null, href: `#/l/${snap.lid}/hens` })}</div>`;
    const many = flocks.length > 1; const dayOf = (f) => (snap.data.days || []).find((d) => !d.deleted && d.flockId === f.id && d.date === snap.today);
    // lay: today's if logged, else the last day logged
    const lastDay = [...(snap.data.days || [])].filter((d) => !d.deleted && d.eggsTotal > 0).sort((a, b) => b.date.localeCompare(a.date))[0];
    const layDay = lastDay?.date;
    const layNow = layDay ? (() => { let e = 0, h = 0; for (const f of liveFlocks(c, layDay)) { const d = (snap.data.days || []).find((x) => !x.deleted && x.flockId === f.id && x.date === layDay); const a = aliveAt(c, f, layDay); if (d && a > 0) { e += +d.eggsTotal || 0; h += a; } } return h ? (e / h) * 100 : null; })() : null;
    const t = layTrend(c); const st = storeOf(c); const ow = money ? owing(snap.data.finance) : null;
    const needCount = !c.s.storeFrom && (snap.data.days || []).length && canWriteMeta(snap.role, "settings");
    const alerts = uncleared(snap.lid, layerAlerts(c)).filter((a) => !coveredByStop(a)); const jobs = todayTasks(c);
    return html`<div>${head}
      ${canLog ? html`<div class="card pad ly-daybox">${flocks.map((f) => { const d = dayOf(f); return html`<div class="ly-dayrow">
          <label for="eggs-${f.id}">${many ? f.name || f.breed || "Flock" : "Eggs today"}</label>
          <input id="eggs-${f.id}" name="eggs-${f.id}" inputmode="numeric" pattern="[0-9]*" value="${d && !(d.partial && !d.eggsTotal) ? d.eggsTotal : ""}" placeholder="0" aria-label="Eggs today${many ? `, ${f.name || ""}` : ""}">
          <button type="button" class="btn" data-save-day="${f.id}">${d && !(d.partial && !d.eggsTotal) ? "Update" : "Save"}</button></div>`; })}
        <div class="ly-dayacts"><button type="button" class="text-btn" data-flow="death">${raw(icon("plus"))} a death</button><button type="button" class="text-btn" data-flow="eggsToday">Cracked, used or a note</button></div></div>` : ""}
      <div class="section" data-top></div>
      ${homeBanners(snap.ledger.region || "NI", ["layers"], snap.today).map((b) => noticeCard(b, snap.today))}
      ${alerts.length ? html`<div class="section" data-alerts>${alerts.map((a) => alertCard(a, false))}</div>` : ""}
      ${jobs.length ? html`<div class="section" data-tasks>${groupLabel("To do")}<div class="list">${jobs.map((j) => html`<a class="row no-lead" href="${j.href || "#"}"><span class="main"><span class="primary">${j.title}</span>${j.sub ? html`<span class="secondary">${j.sub}</span>` : ""}</span><span class="chev">${raw(icon("chevron"))}</span></a>`)}</div></div>` : ""}
      ${needCount ? html`<div class="section"><div class="card pad"><b>How many eggs are in the store now?</b><p class="ink-2" style="margin:4px 0 8px">The store counts from here, so sales and sell-by dates are right.</p><div class="ly-dayrow"><input name="storeNow" inputmode="numeric" placeholder="0" aria-label="Eggs in the store now"><button type="button" class="btn" data-store-now>Save</button></div></div></div>` : ""}
      <div class="section"><div class="list">
        <div class="row no-lead"><span class="main"><span class="primary">Laying ${layNow == null ? "—" : `${n1(layNow)}%`}</span><span class="secondary">${t.drop != null && t.drop >= 5 ? html`<span class="due-ink">Down from ${n1(t.before)}% last week</span>` : layDay ? (layDay === snap.today ? "Today" : `Last counted ${dm(layDay)}`) : "Count today's eggs to start"}</span></span></div>
        <a class="row no-lead" href="#/l/${snap.lid}/eggs"><span class="main"><span class="primary">In the store: ${n1(st.dozens)} dozen</span><span class="secondary ${st.over ? "due-ink" : ""}">${st.oldestLay ? `Oldest laid ${dm(st.oldestLay)} · sell by ${dm(st.sellBy)}` : st.short ? "Store count may be out — check it in Eggs" : "Empty"}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>
        ${ow ? html`<a class="row no-lead" href="#/l/${snap.lid}/eggs"><span class="main"><span class="primary">Owed to you: ${moneyText(ow.total, true)}</span><span class="secondary">${ow.byCustomer.size ? `${ow.byCustomer.size} customer${ow.byCustomer.size === 1 ? "" : "s"}` : "Nothing owed"}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>` : ""}
      </div></div>
      ${money ? layersMoneyCard(snap) : ""}
    </div>`;
  }, after: (node, snap) => {
    const q = (x) => node.querySelector(x);
    if (q("[data-top]")) { const jobs = todayTasks(snap.c); const t = homeTop(snap, { tasks: jobs, alerts: uncleared(snap.lid, layerAlerts(snap.c)).filter((a) => !coveredByStop(a)), els: [q("[data-alerts]"), q("[data-tasks]")] }); if (!t.panel.children.length) t.panel.append(el(html`<div class="card pad t-callout ink-2">Nothing else to do today.</div>`)); q("[data-top]").append(t.node); }
    node.querySelectorAll("[data-save-day]").forEach((b) => (b.onclick = () => {
      const id = b.dataset.saveDay; const i = node.querySelector(`input[name="eggs-${id}"]`); const v = String(i.value).replace(/[^0-9]/g, "");
      if (v === "") { i.focus(); toast("Type the eggs collected"); return; }
      saveDay(snap, { flockId: id, date: snap.today, eggs: +v }); toast(`${v} eggs saved`);
    }));
    node.querySelectorAll("input[name^=eggs-]").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); node.querySelector(`[data-save-day="${i.name.slice(5)}"]`)?.click(); } }));
    node.querySelector("[data-store-now]")?.addEventListener("click", () => { const v = node.querySelector("input[name=storeNow]").value.replace(/[^0-9]/g, ""); setStoreFrom(snap, { date: snap.today, eggs: +v || 0 }); toast("Store count saved"); });
    // a new ledger: the store starts today, empty
    if (!snap.c.s.storeFrom && !(snap.data.days || []).length && canWriteMeta(snap.role, "settings") && !STARTED.has(snap.lid)) { STARTED.add(snap.lid); setStoreFrom(snap, { date: snap.today, eggs: 0 }); }
  } });
}
