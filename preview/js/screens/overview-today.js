// Overview → Today (design/01 §7.1): merged alerts and tasks from every ledger the person can
// see (sector tag on each), one card per ledger with that sector's own headline, money this month.
import { todayTop, counts, paperCount } from "../ui/today-top.js";
import { canFind, findSheet } from "../ui/find-animal.js";
import { stopsOf, coveredByStop } from "../sectors/dont-sell.js";
import { loadSnap } from "../sectors/load.js";
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { auth } from "../core/auth.js";
import { session } from "../services/session.js";
import { sectorModule } from "../sectors/ui.js";
import { sectorName } from "../sectors/registry.js";
import { META, ADD_LEDGER } from "../sectors/meta.js";
import { todaysTasks } from "../services/tasks.js";
import { moneyFor, periodRange } from "../services/money.js";
import { canRead, canWrite, canWriteMeta } from "../core/policy.js";
import { getMeta } from "../services/records.js";
import { paymentAlerts } from "../services/payment.js";
import { taskList } from "../ui/tasks.js";
import { sortNow, isNow, nowCount, alertsNotTasks, alertLevel } from "../services/today-rules.js";
import { todayStr } from "../core/dates.js";
import { money, longDate } from "../ui/format.js";
import { storePlace } from "../services/med-store.js";
import { openSheet } from "../ui/sheet.js";
import { largeTitle, groupLabel, sectorTile, emptyState } from "./common.js";
import { offlineHours } from "./sync-sheet.js";
import { resendVerification } from "./verify.js";
import { toast } from "../ui/toast.js";
import { clearButton } from "../ui/clear-notice.js";
import { backupDue, lastBackup } from "../services/backup.js";
import { uncleared } from "../services/cleared.js";
import { on } from "../core/bus.js";

const ORDER = { late: 0, due: 1, info: 2 };

export function alertCard(a, showTag = true) {
  return html`<div class="alert ${a.level}" role="${a.level === "late" ? "alert" : "status"}">
    <span class="a-icon">${raw(icon(a.level === "info" ? "info" : a.level === "due" ? "clock" : "alert"))}</span>
    <div style="flex:1;min-width:0"><div class="a-title">${a.title}</div>
      <div class="a-body">${showTag && a.ledger ? html`${META[a.ledger.type]?.short} · ` : ""}${a.body || ""}</div>
      ${a.href || a.lid ? html`<div class="a-actions">${a.href ? html`<a class="text-btn" href="${a.href}">${a.action || "Open"}</a>` : ""}${clearButton(a)}</div>` : ""}</div></div>`;
}

/** "Save a backup", once a month, for whoever runs the farm. */
function backupNotice(farm) {
  const sp = farm?.space; if (!sp || !canWriteMeta(sp.role, "payment") || !backupDue()) return [];
  const last = lastBackup();
  return uncleared(sp.id, [{ key: `backup:${todayStr().slice(0, 7)}`, level: "due", title: "Save a backup of your records", body: last ? "It's over a month since the last one." : "You haven't saved one yet. It takes a minute.", href: "#/settings/backup", action: "Save one" }]);
}
/** The farm payment's own dates (services/payment.js): for whoever runs the farm, in Northern Ireland. */
async function farmNotices(farm, ledgers, today) {
  const sp = farm?.space; if (!sp || !canWriteMeta(sp.role, "payment") || !ledgers.length || (sp.region && sp.region !== "NI")) return [];
  const saved = await getMeta(sp.id, "payment").catch(() => null); const has = (...t) => ledgers.some((l) => t.includes(l.type));
  return uncleared(sp.id, paymentAlerts(saved || {}, { today, cattle: has("beef", "dairy"), slurrySaid: has("beef") }));
}

export default async function today(farm, params) {
  const ledgers = farm ? farm.ledgers : [];
  const all = farm ? [farm.space, ...farm.ledgers].filter(Boolean) : [];
  const moneyRoles = all.filter((l) => canRead(l.role, "finance"));
  const u = auth.user;
  const body = el(html`<div>
    ${largeTitle(farm?.farmName || "Your farm", longDate())}
    <div data-notes class="stack"></div>
    <div data-top></div>
    <div class="section"><div data-ledgers></div></div>
    <div class="section" data-money></div>
  </div>`);
  // notes: welcome tips, unconfirmed email, long offline
  const notes = body.querySelector("[data-notes]");
  if (params.query.welcome === "1" || !ledgers.some((l) => l.settings && l.settings.seenTips)) {
    if (params.query.welcome === "1") notes.append(el(html`<div class="info-card">${raw(icon("info"))}<span><b>Your farm is set up.</b> Tip: tap <b>Farm ▾</b> at the top to jump straight to your cattle, sheep, pigs or poultry.</span></div>`));
  }
  if (u && !u.emailVerified) {
    const n = el(html`<div class="info-card">${raw(icon("mail"))}<span>Confirm your email so you can invite people and get your records back if you lose your phone. <button type="button" class="text-btn" data-resend>Send the link again</button></span></div>`);
    n.querySelector("[data-resend]").onclick = async () => { try { await resendVerification(); toast("Sent. Check your spam folder too."); } catch (e) { toast(e.friendly || "Couldn't send"); } };
    notes.append(n);
  }
  if (offlineHours() > 24) notes.append(el(html`<div class="info-card">${raw(icon("cloudOff"))}<span>You've been offline since yesterday. Your work is safe on this phone.</span></div>`));
  if (!notes.children.length) notes.remove();

  const writable = ledgers.filter((l) => canWrite(l.role, "tasks"));
  const top = todayTop({ key: `farm:${farm?.farmId || ""}`, write: writable.length ? () => import("../ui/write-down.js").then((m) => m.default(writable, { menu: () => fab() })) : null, find: canFind(ledgers).length ? () => findSheet(ledgers) : null });
  const panel = top.panel; panel.append(el(html`<div><div class="section" data-alerts></div><div class="section" data-tasks></div></div>`));
  if (ledgers.length) { body.querySelector("[data-top]").append(top.node); top.set({ checking: true }); }
  // The screen shows at once; jobs, alerts, herd cards and money fill in as they arrive (Tom, 3 Nov:
  // waiting for every ledger before showing anything read as "Today won't load" on a farm signal).
  const tb = panel.querySelector("[data-tasks]");
  tb.append(el(html`<div>${groupLabel("To do today")}<p class="t-callout ink-3" data-checking>Checking the farm…</p></div>`));
  let mods = [];
  const paintTasks = async () => {
    const tasks = await todaysTasks(ledgers);
    // jobs a ledger works out from its records (e.g. Beef: tag a calf, notify NIFAIS)
    const gen = await Promise.all(ledgers.map((l, i) => (mods[i].tasks ? mods[i].tasks(l).catch(() => []) : [])));
    gen.flat().forEach((t) => tasks.push(t));
    // To do today = due today or late; at most 8 per ledger then "See all N in Beef". The rest
    // waits in the folded "Coming up" with its date.
    const today = todayStr(); const per = new Map(); const shown = [];
    for (const t of sortNow(tasks.filter((x) => !x.done && isNow(x, today)), today)) { const k = t.ledger.id; per.set(k, (per.get(k) || 0) + 1); if (per.get(k) <= 8) shown.push(t); }
    shown.push(...tasks.filter((t) => t.done || !isNow(t, today)));
    tb.replaceChildren(el(html`<div>${groupLabel("To do today", nowCount(tasks, today) || "")}</div>`));
    if (shown.length) tb.append(taskList(shown, { showTag: true, max: 99, onChange: async () => { await paintAlerts(await paintTasks()); }, today }));
    else tb.append(el(html`<div class="card pad t-callout ink-2">Nothing due today. Jobs you add anywhere on the farm show here.</div>`));
    for (const [lid, n] of per) if (n > 8) { const l = ledgers.find((x) => x.id === lid); tb.append(el(html`<a class="text-btn" href="#/l/${lid}">See all ${n} in ${META[l.type].short} ›</a>`)); }
    return tasks;
  };

  let known = null; let stops = [], paper = 0; // the jobs last painted, and what is under a withdrawal
  async function paintAlerts(allTasks) {
    known = allTasks;
    // alerts from each ledger's own module (an alert that is also a job shows once, as the job;
    // anything due more than 3 days away is only for information)
    const today = todayStr();
    const alerts = (await Promise.all(ledgers.map((l, i) => mods[i].alerts(l, l.role).catch(() => []).then((as) => alertsNotTasks(uncleared(l.id, as).filter((a) => !coveredByStop(a)), allTasks.filter((t) => t.ledger.id === l.id)).map((a) => ({ ...a, level: alertLevel(a, today), ledger: l })))))).flat()
      .filter((a) => !(ledgers.find((l) => l === a.ledger)?.role === "accountant") || a.money)
      .concat(await farmNotices(farm, ledgers, today), backupNotice(farm))
      .sort((a, b) => ORDER[a.level] - ORDER[b.level] || String(a.date || "").localeCompare(String(b.date || "")));
    const ab = panel.querySelector("[data-alerts]"); top.set({ ...counts(allTasks, alerts, today), stops, paper });
    ab.replaceChildren();
    const first = alerts.filter((a) => a.level !== "info").slice(0, 3);
    if (alerts.length) {
      if (first.length) ab.append(el(html`<div>${first.map((a) => alertCard(a))}</div>`));
      const rest = alerts.length - first.length;
      if (rest > 0) { const more = el(html`<button type="button" class="text-btn" style="margin-top:4px">${rest} more ${rest === 1 ? "thing" : "things"} to know ›</button>`); more.onclick = () => openSheet({ title: "Needs attention", body: el(html`<div>${alerts.map((a) => alertCard(a))}</div>`), cancelText: "Done" }); ab.append(more); }
    }
    ab.hidden = !alerts.length;
  }

  async function fill() {
    mods = await Promise.all(ledgers.map((l) => sectorModule(l.type)));
    const allTasks = await paintTasks();
    const snaps = (await Promise.all(ledgers.filter((l) => l.role !== "accountant").map(loadSnap))).filter(Boolean);
    stops = snaps.flatMap(stopsOf); paper = snaps.filter((s) => canWrite(s.role, "tasks")).reduce((n, s) => n + paperCount(s), 0);
    await paintAlerts(allTasks);

    // ledger cards
    const lb = body.querySelector("[data-ledgers]");
    if (ledgers.length) {
      const heads = await Promise.all(ledgers.map((l, i) => mods[i].headline(l).catch(() => ({}))));
      lb.append(el(html`<div>${groupLabel("On this farm")}<div class="list">${ledgers.map((l, i) => html`<a class="row" href="#/l/${l.id}" data-sector="${l.type}" data-ledger-card="${l.id}">
        ${sectorTile(l.type)}<span class="main"><span class="primary" style="font-weight:700">${l.name || sectorName(l.type)}</span><span class="secondary">${l.role === "accountant" ? "Money only" : heads[i].line || ""}</span></span>
        ${heads[i].value && l.role !== "accountant" ? html`<span class="value">${heads[i].value} <span class="t-callout ink-2" style="font-weight:500">${heads[i].unit}</span></span>` : ""}<span class="chev">${raw(icon("chevron"))}</span></a>`)}</div></div>`));
    } else lb.append(el(emptyState({ iconName: "farm", title: "Nothing on this farm yet", body: "Add each kind of stock you keep.", action: ADD_LEDGER, href: "#/add-ledger" })));

    // money this month
    const mb = body.querySelector("[data-money]");
    if (moneyRoles.length) {
      const m = await moneyFor(moneyRoles, periodRange("month"));
      const max = Math.max(1, m.totalIn, m.totalOut);
      const bar = (kind) => m.byLedger.map((x) => html`<span data-sector="${x.ledger.type === "farm" ? "" : x.ledger.type}" style="width:${((kind === "in" ? x.in : x.out) / max) * 100}%;${x.ledger.type === "farm" ? "background:var(--ink-3)" : ""}"></span>`);
      mb.append(el(html`<div>${groupLabel("Money this month")}<a class="card pad" href="#/farm/money" style="display:block;color:inherit">
        <div class="money-sum"><span class="ink-2">In</span><span class="v">${money(m.totalIn)}</span></div><div class="bar-track" style="margin:6px 0 12px">${bar("in")}</div>
        <div class="money-sum"><span class="ink-2">Out</span><span class="v">${money(m.totalOut)}</span></div><div class="bar-track" style="margin-top:6px">${bar("out")}</div>
        <p class="text-btn" style="padding:0;margin-top:8px">See money ›</p></a></div>`));
    } else mb.remove();
  }
  const stop = on("notices:changed", () => { if (known) paintAlerts(known).catch((e) => console.warn("alerts", e)); });
  fill().catch((e) => { console.error("today", e); tb.querySelector("[data-checking]")?.replaceWith(el(html`<p class="t-callout ink-2">Couldn't work out today's jobs. Open Today again to retry.</p>`)); });

  const stores = farm?.space && storePlace(farm.space).can ? farm.space : null;
  const payers = [...ledgers, farm?.space].filter((l) => l && canWrite(l.role, "finance"));
  const fab = writable.length ? async () => {
    let target = writable[0];
    if (writable.length > 1) {
      const b = el(html`<div><p class="sheet-title-sm">Add to which?</p><div class="list">${writable.map((l) => html`<button type="button" class="row" data-l="${l.id}" data-sector="${l.type}">${sectorTile(l.type)}<span class="main"><span class="primary">${l.name}</span></span></button>`)}</div>
        ${payers.length || stores ? html`<div class="list" style="margin-top:12px">${stores ? html`<button type="button" class="row" data-l="medicine"><span class="tile neutral">${raw(icon("syringe"))}</span><span class="main"><span class="primary">Medicine for the store</span><span class="secondary">A new bottle, ready for when you treat</span></span></button>` : ""}${payers.length ? html`<button type="button" class="row" data-l="money"><span class="tile neutral">${raw(icon("money"))}</span><span class="main"><span class="primary">Money in or out</span><span class="secondary">A bill or a sale, for any part of the farm</span></span></button>` : ""}</div>` : ""}</div>`);
      const sh = openSheet({ size: "small", body: b, label: "Add to which?", auto: true });
      target = await new Promise((r) => { b.addEventListener("click", (e) => { const x = e.target.closest("[data-l]"); if (x) { sh.close(undefined, { force: true }); r(["money", "medicine"].includes(x.dataset.l) ? x.dataset.l : writable.find((l) => l.id === x.dataset.l)); } }); sh.done.then(() => r(null)); });
      if (!target) return;
      await new Promise((r) => setTimeout(r, 200));
      if (target === "medicine") return (await import("./medicine-store.js")).medicineSheet(stores);
      if (target === "money") return (await import("../ui/money-sheet.js")).openMoneySheet(payers[0], null, { choose: payers });
    }
    const mod = await sectorModule(target.type);
    return mod.fab && mod.fab({ ledger: target, role: target.role, where: (mod.tabs && mod.tabs[0] && mod.tabs[0].id) || "" });
  } : null;
  return { el: body, title: farm?.farmName || "Your farm", fab, destroy: stop };
}
