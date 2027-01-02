// Sheep → Flock (the home, design/11 §3): year strip → alerts (max 3) → the stage board →
// To do today → compact lamb funnel → mob strip.
import { homeTop } from "../../ui/today-top.js";
import { coveredByStop } from "../../sectors/dont-sell.js";
import { homeBanners } from "../../content/region-rules.js";
import { noticeCard } from "../../ui/notice-card.js";
import { viewPills } from "../../ui/view-pills.js";
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { startHome } from "../../ui/start-card.js";
import { icon } from "../../ui/icons.js";
import { openSheet } from "../../ui/sheet.js";
import { radioGroup, wireForm } from "../../ui/form.js";
import { taskList } from "../../ui/tasks.js";
import { nowCount, homeDedupe, alertLevel } from "../../services/today-rules.js";
import { todaysTasks } from "../../services/tasks.js";
import { auth } from "../../core/auth.js";
import { canRead, canWrite } from "../../core/policy.js";
import { plural } from "../../ui/format.js";
import { largeTitle, groupLabel, emptyState } from "../../screens/common.js";
import { alertCard } from "../../screens/overview-today.js";
import { uncleared } from "../../services/cleared.js";
import { liveSnap } from "./data.js";
import { funnelView, banner, num, short } from "./ui.js";
import { board, wireFlows } from "./boards.js";
import { STAGES, STAGE_NAMES } from "./model/year.js";
import { sheepAlerts, todayTasks, nextTask, overnight } from "./model/duties.js";
import { shownFunnel } from "./model/lambing.js";
import { cycleFor } from "./model/year.js";
import { addDays } from "../../core/dates.js";
import { activeMobs } from "./model/mobs.js";
import { tickGenerated } from "./actions.js";
import { sheepMoneyCard } from "./today-money.js";

const LS = (lid) => `fl10-sheep-stage-${lid}`;
function savedStage(lid) { try { return localStorage.getItem(LS(lid)) || "auto"; } catch (e) { return "auto"; } }
export const stageFor = (snap) => { const m = savedStage(snap.lid); return m === "auto" ? snap.stage.stage : m; };
export function contextLine(snap) {
  const t = snap.totals;
  return ["Sheep", snap.s.flockNo ? `Flock ${snap.s.flockNo}` : null, plural(t.ewes, "ewe"), t.rams ? plural(t.rams, "ram") : null].filter(Boolean).join(" · ");
}

export default async function flock(ctx) {
  const body = el(html`<div class="sheep-page"></div>`);
  let cur = null;
  wireFlows(body, () => cur);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { cur = snap; return paint(body, snap); });
  await first;
  return { el: body, title: "Flock", destroy: stop };
}

async function paint(body, snap) {
  if (!activeMobs(snap.data).length && !snap.data.sheep?.length) { // empty flock: one start card (A #19)
    const w = canWrite(snap.role, "mobs");
    body.replaceChildren(el(startHome({ type: "sheep", title: "Flock", context: contextLine(snap), actions: w ? [{ id: "mob", label: "Add a mob of ewes", attr: 'data-flow="newMob"' }] : [] })));
    return;
  }
  const { lid, stage } = snap; const money = canRead(snap.role, "finance");
  const shown = stageFor(snap); const auto = savedStage(lid) === "auto";
  const all = sheepAlerts(snap.c, { money });
  const bannerA = homeBanners(snap.ledger.region || "NI", ["sheep"], snap.today); const restricted = all.find((a) => a.key === "restricted");
  const LV = { late: 0, due: 1, info: 2 };
  const by = { uid: auth.user?.uid, name: auth.user?.displayName || auth.user?.email };
  const gen = todayTasks(snap.c, snap.doneKeys).map((t) => ({ id: t.key, title: t.title, due: t.due, href: t.href, legal: t.legal, generated: true, done: false, ledger: snap.ledger, tick: (d) => tickGenerated(lid, snap, t, d, by) }));
  const stored = (await todaysTasks([snap.ledger])).filter((t) => !t.sourceRef || t.done);
  const dd = homeDedupe(uncleared(lid, all).filter((a) => !a.banner && a.key !== "restricted" && !coveredByStop(a)), [...gen, ...stored]); const tasks = dd.tasks;
  const alerts = dd.alerts.map((a) => ({ ...a, level: alertLevel(a, snap.today) })).sort((a, b) => LV[a.level] - LV[b.level]);
  const f = shownFunnel(snap.data, snap.cy, cycleFor(snap.s, addDays(snap.cy.ramsIn, -1), snap.data.events), snap.today).main; const t = snap.totals; const mobs = activeMobs(snap.data);
  const morning = overnight(snap.c);
  const scrollY = window.scrollY;
  // no "day N of tupping" before the rams are in (review B #27)
  const notIn = stage.stage === "tupping" && !snap.cy.actual && !snap.data.events.some((e) => !e.deleted && e.kind === "raddle" && e.date >= snap.cy.ramsIn && e.date < snap.cy.nextRamsIn);
  const node = el(html`<div>
    ${largeTitle("Flock", contextLine(snap))}${viewPills(snap.lid, [["flock", "Flock"], ["rams", "Rams"]], "flock", "Flock views")}
    <div data-top></div>
    ${restricted ? banner("late", restricted.title, restricted.body) : ""}
    <div data-notices>${bannerA.map((b) => noticeCard(b, snap.today))}</div>
    ${alerts.length ? html`<div class="section" data-alerts>${alerts.slice(0, 3).map((a) => alertCard(a, false))}${alerts.length > 3 ? html`<button type="button" class="text-btn" data-more-alerts style="margin-top:4px">${alerts.length - 3} more ${alerts.length - 3 === 1 ? "thing needs" : "things need"} attention ›</button>` : ""}</div>` : ""}
    <div class="section" data-tasks>${groupLabel("To do today", nowCount(tasks, snap.today) || "")}${morning ? html`<div class="info-card" style="margin-bottom:8px">${raw(icon("info"))}<span>${morning}</span></div>` : ""}</div>
    <div class="section">${groupLabel(STAGE_NAMES[shown])}
    ${/* one stage control (review B #25): the Sheep year tab has the stages; Flock keeps the chip */ ""}
    ${notIn ? html`<p class="ynote">Rams not in yet · planned ${short(snap.cy.ramsIn)}${auto ? "" : ` · showing ${STAGE_NAMES[shown].toLowerCase()} (set by you)`}</p>` : html`<p class="ynote">Today: day ${stage.day} of ${STAGE_NAMES[stage.stage].toLowerCase()}${auto ? "" : ` · showing ${STAGE_NAMES[shown].toLowerCase()} (set by you)`}</p>`}
    <button type="button" class="stage-chip" style="margin-bottom:12px" data-stage>${raw(icon("clock"))}Stage: ${STAGE_NAMES[shown]} · change</button>
      ${board(shown, snap)}</div>
    <div class="section">${groupLabel(`Lamb funnel · ${f.crop}`, html`<a class="text-btn" href="#/l/${lid}/funnel">Full funnel</a>`)}${f.enough ? funnelView(f, { compact: true }) : html`<div class="card pad t-callout ink-2">The funnel fills as you record rams in, scanning, lambing and weaning.</div>`}</div>
    ${sheepMoneyCard(snap)}
    <p class="mob-strip"><a href="#/l/${lid}/mobs">${plural(mobs.length, "mob")} · ${plural(t.ewes, "ewe")} · ${plural(t.rams, "ram")} · ${t.eweLambs ? `${plural(t.eweLambs, "ewe lamb")} · ` : ""}${plural(t.lambs, "lamb")}${t.goats ? " · " + plural(t.goats, "goat") : ""}</a></p>
  </div>`);
  const tb = node.querySelector("[data-tasks]");
  if (tasks.length) tb.append(taskList(tasks, { max: 12, onChange: () => {}, today: snap.today }));
  else if (!mobs.length) tb.append(el(emptyState({ sector: "sheep", title: "No sheep yet", body: "Start with your mobs — how many ewes, rams and lambs and where they are. Add tags later if you use EID.", action: canWrite(snap.role, "mobs") ? "Add a mob" : null, actAttr: 'data-flow="newMob"' })));
  else { const n = nextTask(snap.c, snap.doneKeys); tb.append(el(html`<div class="card pad t-callout ink-2">Nothing due today.${n ? ` Next: ${n.title.charAt(0).toLowerCase() + n.title.slice(1)} on ${short(n.show)}.` : ""}</div>`)); }
  const q = (x) => node.querySelector(x); q("[data-top]").replaceWith(homeTop(snap, { tasks, alerts, els: [q("[data-alerts]"), tb, q("[data-notices]")] }).node);
  body.replaceChildren(node);
  if (scrollY) window.scrollTo(0, scrollY);
  node.querySelector("[data-stage]").onclick = () => stageSheet(snap, () => paint(body, snap));
  const ma = node.querySelector("[data-more-alerts]"); if (ma) ma.onclick = () => openSheet({ title: "Needs attention", body: el(html`<div>${alerts.map((a) => alertCard(a, false))}</div>`), cancelText: "Done" });
}

function stageSheet(snap, after) {
  const cur = savedStage(snap.lid);
  const body = el(html`<div><p class="sheet-title-sm">Show on the Flock screen</p>${radioGroup("stage", [
    { value: "auto", label: "Automatic (by date)", help: `Rams in ${short(snap.cy.ramsIn)} · now ${STAGE_NAMES[snap.stage.stage]}` },
    ...STAGES.map((m) => ({ value: m, label: STAGE_NAMES[m] })),
  ], cur)}<p class="hint">The year strip and dates don't change. Change the rams-in date in Targets.</p></div>`);
  const f = wireForm(body);
  const sh = openSheet({ size: "small", body, label: "Stage", auto: true });
  f.onChange(() => { try { localStorage.setItem(LS(snap.lid), f.values().stage); } catch (e) { /* blocked */ } sh.close(true, { force: true }); after(); });
}
export { num };
