// Beef → Today. The order (Tom, 26 Dec), the same in every ledger: what is wrong, what to do today,
// the figures for the season, then money. Season modes only change which figures come first.
import { homeTop } from "../../ui/today-top.js";
import { coveredByStop } from "../../sectors/dont-sell.js";
import { noticeCard } from "../../ui/notice-card.js";
import { newsworthy } from "../../content/region-rules.js";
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
import { addDays, daysBetween } from "../../core/dates.js";
import { listDate, num, moneyText } from "../../ui/format.js";
import { largeTitle, groupLabel, emptyState } from "../../screens/common.js";
import { alertCard } from "../../screens/overview-today.js";
import { uncleared } from "../../services/cleared.js";
import { liveSnap } from "./data.js";
import { numTile, sparkBars, tagHtml, animalLabel, lightsOf, lightStrip } from "./ui.js";
import { autoMode, finishingMode, MODE_NAMES, scLimitDays } from "./model/rules.js";
import { onFarm, classOf, CLASS_NAMES, CLASS_ONE, ageMonths, lastWeight } from "./model/animals.js";
import { breedingFemales, dueInfo, scStatus, notSeenBulling, replacementHeifers, heiferWindow, birthsToRegister, lastCalving, calvingSeason, calvedInSeason } from "./model/breeding.js";
import { deadlineAnimals, finishingFacts, countLights } from "./model/finishing.js";
import { beefAlerts, todayTasks, weekTasks, tbNext } from "./model/duties.js";
import { mealToday } from "./model/feed.js";
import { costsFor, costTodayCard, beefMeals } from "./feed-cards.js";
import { tickGenerated } from "./actions.js";
import { beefBanner } from "./model/region.js";

const LS = (lid) => `fl10-beef-mode-${lid}`;
function savedMode(lid) { try { return localStorage.getItem(LS(lid)) || "auto"; } catch (e) { return "auto"; } }

const byDate = (snap) => (snap.s.breeds ? autoMode(snap.s.calvingSeason, snap.today) : finishingMode(snap.today));
const modesFor = (snap) => (snap.s.breeds ? ["calving", "breeding", "sales", "winter"] : ["sales", "winter"]);
export function modeFor(snap) {
  const m = savedMode(snap.lid);
  return m === "auto" || !modesFor(snap).includes(m) ? byDate(snap) : m;
}
export function contextLine(snap) {
  const herdNo = snap.meta.keeper?.herdNo || snap.s.herdNo;
  const n = snap.data.animals.filter(onFarm).length;
  return [snap.ledger.name, herdNo ? `Herd ${herdNo}` : null, n === 1 ? "1 animal" : `${num(n)} cattle`].filter(Boolean).join(" · ");
}

export default async function today(ctx) {
  const { ledger } = ctx;
  const body = el(html`<div class="beef-page"></div>`);
  const { first, stop } = liveSnap(ledger, (snap) => paint(body, snap));
  await first;
  return { el: body, title: "Today", destroy: stop };
}

async function paint(body, snap) {
  if (!snap.data.animals.length) { // empty herd: one start card, no zero tiles (A #19)
    const w = canWrite(snap.role, "animals");
    body.replaceChildren(el(startHome({ type: "beef", title: "Today", context: contextLine(snap), actions: w ? [{ id: "import", label: "Read your herd list (photo or paste)" }, { id: "add", label: "Add one animal" }] : [] })));
    const b = (id) => body.querySelector(`[data-start="${id}"]`);
    if (b("import")) b("import").onclick = () => import("./flows/animal-edit.js").then((m) => m.importHerdSheet(snap));
    if (b("add")) b("add").onclick = () => import("./flows/animal-edit.js").then((m) => m.addAnimalSheet(snap));
    return;
  }
  const { lid, today } = snap; const money = canRead(snap.role, "finance");
  const mode = modeFor(snap); const auto = !modesFor(snap).includes(savedMode(lid));
  const by = { uid: auth.user?.uid, name: auth.user?.displayName || auth.user?.email };
  const gen = todayTasks(snap.c, snap.doneKeys).map((t) => ({ id: t.key, title: t.title, due: t.due, href: t.href, legal: t.legal, generated: true, done: false, ledger: snap.ledger, tick: (d) => tickGenerated(lid, snap, t, d, by) }));
  const stored = (await todaysTasks([snap.ledger])).filter((t) => !t.sourceRef || t.done);
  const dd = homeDedupe(uncleared(lid, beefAlerts(snap.c, { money })).filter((a) => !coveredByStop(a)), [...gen, ...stored]); const tasks = dd.tasks;
  const week = weekTasks(snap.c, snap.doneKeys);
  const LV = { late: 0, due: 1, info: 2 };
  const alerts = dd.alerts.map((a) => ({ ...a, level: alertLevel(a, today) })).sort((a, b) => LV[a.level] - LV[b.level]);
  const dueSoon = snap.s.breeds && breedingFemales(snap.data, snap.ix, today).some((c) => { const d = dueInfo(snap.data, snap.s, snap.ix, c); const dd = d.date || d.from; return dd && daysBetween(today, dd) <= 14 && daysBetween(today, dd) >= -21; });
  const blocks = [mode]; if (dueSoon && mode !== "calving") blocks.unshift("calving");
  const head = snap.data.animals.filter(onFarm);
  const scrollY = window.scrollY;

  const node = el(html`<div>
    ${largeTitle("Today", contextLine(snap))}
    <div data-top></div>
    ${snap.meta.settings?.suspicion ? html`<div class="alert late" style="margin-top:12px"><span class="a-icon">${raw(icon("alert"))}</span><div><div class="a-title">Holding restricted: ${snap.meta.settings.suspicion.what} suspicion</div><div class="a-body">Cattle can only go direct to slaughter until the results are back.</div><div class="a-actions"><a class="text-btn" href="#/l/${lid}/disease">Record the result</a></div></div></div>` : ""}
    ${alerts.length ? html`<div class="section" data-alerts>${alerts.slice(0, 3).map((a) => alertCard(a, false))}${alerts.length > 3 ? html`<button type="button" class="text-btn" data-more-alerts style="margin-top:4px">${alerts.length - 3} more ${alerts.length - 3 === 1 ? "thing needs" : "things need"} attention ›</button>` : ""}</div>` : ""}
    <div data-notices>${beefBanner(snap.s).filter((b) => newsworthy(b, today)).map((n) => noticeCard(n, today))}</div>
    <div class="section" data-tasks>${groupLabel("To do today", nowCount(tasks, today) || "")}</div>
    ${lightsCard(snap)}
    <div class="section" style="margin-bottom:-8px"><button type="button" class="mode-chip" data-mode>${raw(icon("clock"))}${MODE_NAMES[mode]} mode${auto ? "" : " (set by you)"} · change</button></div>
    ${blocks.map((b) => html`<div class="section">${groupLabel(MODE_NAMES[b])}<div class="season">${seasonBlock(b, snap, money)}</div></div>`)}
    ${blocks.includes("winter") ? "" : feedCard(snap)}
    ${money ? costTodayCard(snap, costsFor(snap)) : ""}
    <p class="herd-strip">${herdStrip(snap, head)}</p>
  </div>`);
  const tb = node.querySelector("[data-tasks]");
  if (tasks.length || week.length) tb.append(taskList(tasks, { max: 12, onChange: () => {}, today, coming: week.map((t) => ({ title: t.title, due: t.show, href: t.href })) }));
  else if (!alerts.length) {
    const tbn = tbNext(snap.c);
    tb.append(el(emptyState({ sector: "beef", title: head.length ? "Nothing due today" : "No cattle yet", body: head.length ? `The herd's up to date.${tbn ? ` Next thing: TB test ${daysBetween(today, tbn) >= 0 ? `in ${daysBetween(today, tbn)} days` : "overdue"}.` : ""}` : "Add your herd once and every register, reminder and list fills itself.", action: !head.length && canWrite(snap.role, "animals") ? "Add cattle" : null, href: !head.length ? `#/l/${lid}/herd` : null })));
  } else tb.append(el(html`<div class="card pad t-callout ink-2">Nothing else to do today.</div>`));
  const q = (x) => node.querySelector(x); q("[data-top]").replaceWith(homeTop(snap, { tasks, alerts, els: [q("[data-alerts]"), tb, q("[data-notices]")] }).node);
  body.replaceChildren(node);
  if (scrollY) window.scrollTo(0, scrollY);
  node.querySelector("[data-mode]").onclick = () => modeSheet(snap, () => paint(body, snap));
  const ma = node.querySelector("[data-more-alerts]"); if (ma) ma.onclick = () => openSheet({ title: "Needs attention", body: el(html`<div>${alerts.map((a) => alertCard(a, false))}</div>`), cancelText: "Done" });
}

/** BCRS traffic lights: how many cattle are on each; tap one for those cattle. */
function lightsCard(snap) {
  const n = countLights(lightsOf(snap)); if (!(n.green + n.amber + n.red)) return "";
  return html`<div class="section" data-lights>${groupLabel("BCRS traffic lights")}${lightStrip(n, { href: (k) => `#/l/${snap.lid}/finishing?light=${k}` })}</div>`;
}
function herdStrip(snap, head) {
  const by = {}; for (const a of head) { const c = classOf(snap.ix, a, snap.today); by[c] = (by[c] || 0) + 1; }
  return ["cow", "bull", "heifer", "calf", "weanling", "store", "finisher"].filter((c) => by[c]).map((c) => (by[c] === 1 ? `1 ${CLASS_ONE[c]}` : `${num(by[c])} ${CLASS_NAMES[c].toLowerCase()}`)).join(" · ") || "No cattle on the farm yet.";
}

function modeSheet(snap, after) {
  const cur = savedMode(snap.lid);
  const body = el(html`<div><p class="sheet-title-sm">Season mode</p>${radioGroup("mode", [
    { value: "auto", label: "Automatic (by date)", help: `${snap.s.breeds ? `${snap.s.calvingSeason} calving · ` : ""}now ${MODE_NAMES[byDate(snap)]}` },
    ...modesFor(snap).map((m) => ({ value: m, label: `${MODE_NAMES[m]} mode` })),
  ], modesFor(snap).includes(cur) ? cur : "auto")}<p class="hint">Modes only change the order of the Today screen. Nothing is hidden.</p></div>`);
  const f = wireForm(body);
  const sh = openSheet({ size: "small", body, label: "Season mode", auto: true });
  f.onChange(() => { try { localStorage.setItem(`fl10-beef-mode-${snap.lid}`, f.values().mode); } catch (e) { /* blocked */ } sh.close(true, { force: true }); after(); });
}

function seasonBlock(mode, snap, money) {
  const { data, s, ix, today, lid } = snap; const L = (h) => `#/l/${lid}/${h}`;
  if (mode === "calving") {
    const cows = breedingFemales(data, ix, today).concat(replacementHeifers(data, ix, today, s));
    const dues = cows.map((c) => ({ c, d: dueInfo(data, s, ix, c) })).map((x) => ({ ...x, dd: x.d.date || x.d.from })).filter((x) => x.dd && daysBetween(today, x.dd) >= -21 && !(lastCalving(ix, x.c) && lastCalving(ix, x.c).date > addDays(x.dd, -200)));
    const week = dues.filter((x) => daysBetween(today, x.dd) <= 7).sort((a, b) => a.dd.localeCompare(b.dd));
    const bars = Array.from({ length: 14 }, (_, i) => dues.filter((x) => x.dd === addDays(today, i)).length);
    // one season definition with Breeding, named on the tile (review A #12)
    const season = calvingSeason(s, today); const calvedIds = new Set(calvedInSeason(ix, season));
    const calvedN = calvedIds.size;
    const total = calvedN + dues.filter((x) => !calvedIds.has(x.c.id) && x.dd >= season.from && x.dd <= season.to).length;
    const reg = birthsToRegister(data, s, today); const late = reg.filter((r) => r.late).length;
    const next = dues.filter((x) => x.dd >= today).sort((a, b) => a.dd.localeCompare(b.dd));
    return html`${numTile({ hero: true, label: "Due this week", value: num(week.length), delta: next[0] ? `Next: ${animalLabel(next[0].c)} · ${listDate(next[0].dd)}` : "None due in the next 14 days", href: L("breeding/calving") })}
      ${bars.some(Boolean) ? html`<div class="num-tile hero" style="min-height:0;padding-top:8px"><span class="label">Due by day, next 14 days</span>${sparkBars(bars)}</div>` : ""}
      ${numTile({ label: "Calved", value: `${num(calvedN)}${total ? ` of ${num(total)}` : ""}`, delta: season.name, href: L("breeding/fertility") })}
      ${numTile({ label: "To register", value: num(reg.length), delta: reg.length ? `${late} late · ${reg.length - late} due` : "All done", href: L("breeding/register"), tone: late ? "late" : "" })}`;
  }
  if (mode === "breeding" || mode === "grazing") {
    const bull = data.services.filter((x) => x.kind !== "AI" && x.bullIn && x.bullIn <= today && (!x.bullOut || x.bullOut >= today)).sort((a, b) => b.bullIn.localeCompare(a.bullIn))[0];
    const ai = data.services.filter((x) => x.kind === "AI" && daysBetween(x.date, today) <= 7);
    const cows = breedingFemales(data, ix, today);
    const sc = cows.map((c) => scStatus(data, s, ix, c, today)).filter(Boolean);
    const okN = sc.filter((x) => x.status === "ok" || x.status === "open").length;
    const nsb = cows.filter((c) => notSeenBulling(data, ix, c, today)).length;
    const heif = replacementHeifers(data, ix, today, s).filter((h) => heiferWindow(data, s, ix, h, today)?.status === "open").length;
    let hero;
    if (bull) {
      const outD = bull.bullOut || bull.plannedOut || addDays(bull.bullIn, 63); const len = daysBetween(bull.bullIn, outD); const day = daysBetween(bull.bullIn, today) + 1;
      hero = html`<a class="num-tile hero" href="${L("breeding/board")}"><span class="label">Bull in</span><span class="value" style="font-size:24px;line-height:30px">${bull.sireText || "Bull"} in with ${(bull.femaleIds || []).length} since ${listDate(bull.bullIn)}</span><span class="sub">Day ${day} of ${len} · scan from ${listDate(addDays(outD, 30)).slice(4)}</span><span class="progress-line"><i style="width:${Math.min(100, (day / len) * 100)}%"></i></span></a>`;
    } else hero = numTile({ hero: true, label: ai.length ? "AI this week" : "Breeding", value: ai.length ? num(ai.reduce((n, x) => n + (x.femaleIds || []).length, 0)) : "—", delta: ai.length ? "served · watch for repeats day 18–24" : "Record bull in or AI to start the season", href: L("breeding/board") });
    return html`${hero}
      ${numTile({ label: "Not seen bulling", value: num(nsb), delta: "calved 6 weeks+, no heat", href: L("breeding/board?f=nsb"), tone: nsb ? "due" : "" })}
      ${numTile({ label: "Heifers to serve", value: num(heif), delta: "window open", href: L("breeding/heifers") })}
      ${numTile({ hero: true, label: "SC Scheme on track", value: `${num(okN)} of ${num(cows.length)}`, delta: `can still calve within ${scLimitDays(today)} days${money ? " · £100 each" : ""}`, href: L("breeding/board?f=risk") })}`;
  }
  if (mode === "sales") {
    const fin = deadlineAnimals(data, ix, today).map((a) => ({ a, f: finishingFacts(data, s, ix, a, today) })).filter((x) => x.f.nearest && x.f.nearest.left >= 0).sort((x, y) => x.f.nearest.left - y.f.nearest.left);
    const finishers = data.animals.filter((a) => onFarm(a) && classOf(ix, a, today) === "finisher");
    const month = fin.filter((x) => x.f.nearest.left <= 31).length;
    const unweighed = data.animals.filter((a) => onFarm(a) && ["finisher", "store", "weanling"].includes(classOf(ix, a, today)) && (!lastWeight(ix, a) || daysBetween(lastWeight(ix, a).date, today) > s.weighEveryDays)).length;
    const weanlings = data.animals.filter((a) => onFarm(a) && classOf(ix, a, today) === "calf" && (ageMonths(a, today) ?? 0) >= 6 && !a.weanedOn).length;
    const n = fin[0];
    const spaces = +snap.meta.settings?.shedSpaces || 0; const housing = snap.meta.settings?.housingDate;
    return html`<a class="num-tile hero" href="${L("finishing")}"><span class="label">Finishing</span><span class="value">${num(finishers.length || fin.length)}</span>
        <span class="sub">${month} at a deadline this month</span>${n ? html`<span class="sub">Next: ${tagHtml(n.a.tag)} — ${n.f.nearest.kind === "bcrs" ? `BCRS ${n.f.bcrs.months} months` : "processor spec"} on ${listDate(n.f.nearest.date)} (${n.f.nearest.left} d)</span>` : ""}</a>
      ${numTile({ label: "Weigh due", value: num(unweighed), delta: `not weighed in ${s.weighEveryDays} days`, href: L("herd?f=unweighed"), tone: unweighed ? "due" : "" })}
      ${s.breeds && numTile({ label: "Weanlings", value: num(weanlings), delta: "calves 6 months+ on cows", href: L("herd?f=calf") })}
      ${numTile({ hero: true, label: "Housing", value: housing ? listDate(housing) : "Not planned", delta: spaces ? `shed spaces ${spaces} for ${snap.data.animals.filter(onFarm).length} head` : "Set housing date and shed spaces in Targets", href: L("targets"), tone: spaces && spaces < snap.data.animals.filter(onFarm).length ? "late" : "" })}`;
  }
  // winter feeding
  const sil = snap.silage; const meal = mealToday(data.feedGroups, data.feedAdjust, data, today);
  const mealCost = beefMeals(snap).cost(meal.byMeal); const tb = tbNext(snap.c);
  const fort = data.medicines.filter((m) => !m.notUsed && m.date >= addDays(today, -14));
  const reasons = {}; fort.forEach((m) => { if (m.reason) reasons[m.reason] = (reasons[m.reason] || 0) + 1; });
  const topR = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0];
  return html`<a class="num-tile hero" href="${L("feed")}"><span class="label">Silage</span>
      ${sil && sil.runOut ? html`<span class="value" style="font-size:24px;line-height:30px">Lasts until ${listDate(sil.runOut).slice(4)}</span>${sil.short != null ? html`<span class="sub ${sil.short > 0 ? "late" : "ok"}">${sil.short > 0 ? `${sil.short} days short of turnout` : `${-sil.short} days spare before turnout`}</span>` : html`<span class="sub">Add a turnout date to see if it'll last</span>`}` : html`<span class="value" style="font-size:24px">No silage recorded</span><span class="sub">Measure your pit to see how long it'll last</span>`}</a>
    ${numTile({ label: "Meal today", value: `${num(meal.kg)} kg`, delta: money && mealCost.total && !mealCost.unpriced.length ? moneyText(mealCost.total) : `${meal.rows.length} feed group${meal.rows.length === 1 ? "" : "s"}`, href: L("feed") })}
    ${numTile({ label: "TB test", value: tb ? (daysBetween(today, tb) >= 0 ? `in ${daysBetween(today, tb)} d` : "Overdue") : "—", delta: tb ? listDate(tb) : "Add your last test", href: L("paperwork/tb"), tone: tb && daysBetween(today, tb) < 0 ? "late" : "" })}
    ${numTile({ hero: true, label: "Treatments this fortnight", value: num(fort.length), delta: topR ? `${topR[1]} ${topR[0].toLowerCase()}` : "None recorded", href: L("paperwork/medicine") })}`;
}

/** Feed & silage as one tap-through card on Today (the full page is #/l/<lid>/feed). Winter mode
 *  shows the bigger silage and meal tiles instead, so this only appears the rest of the year. */
function feedCard(snap) {
  const sil = snap.silage; const meal = mealToday(snap.data.feedGroups, snap.data.feedAdjust, snap.data, snap.today);
  const parts = [];
  if (sil && sil.runOut) parts.push(`silage lasts until ${listDate(sil.runOut).slice(4)}`);
  if (meal.kg) parts.push(`${num(meal.kg)} kg meal a day`);
  return html`<div class="section"><div class="list"><a class="row" href="#/l/${snap.lid}/feed" data-feed-card><span class="tile">${raw(icon("feed"))}</span><span class="main"><span class="primary">Feed & silage</span><span class="secondary">${parts.length ? parts.join(" · ") : "Silage pits, bales, meal and rations"}</span></span><span class="chev">${raw(icon("chevron"))}</span></a></div></div>`;
}
