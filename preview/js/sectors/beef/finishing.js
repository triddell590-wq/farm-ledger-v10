// Finishing planner (design/10 §7): every animal with an age deadline, sorted by days left to
// the nearest one; BCRS and processor-spec dates, estimated carcase, ready-by, flags, value.
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { textField } from "../../ui/form.js";
import { toast } from "../../ui/toast.js";
import { canRead, canWrite, canWriteMeta } from "../../core/policy.js";
import { daysBetween } from "../../core/dates.js";
import { listDate, num, moneyText } from "../../ui/format.js";
import { largeTitle, groupLabel, emptyState } from "../../screens/common.js";
import { liveSnap } from "./data.js";
import { entrySheet } from "./flows/common.js";
import { setMarketPrices } from "./actions.js";
import { openLoads, loadsByAnimal, cattleOf, checkLoad, formGaps } from "./model/booking.js";
import { pill, tagHtml, herdViews, toolLinks, lightsOf, lightPill, lightStrip } from "./ui.js";
import { deadlineAnimals, finishingFacts, countLights, LIGHTS } from "./model/finishing.js";
import { ageText, classOf, onFarm } from "./model/animals.js";
import { BCRS_PAYMENT } from "./model/rules.js";

export default async function finishing(ctx) {
  const body = el(html`<div class="beef-page"></div>`);
  const q = ctx.params?.query || {}; const st = { light: LIGHTS.includes(q.light) ? q.light : "" }; let snap = null;
  const paint = () => { const y = window.scrollY; body.replaceChildren(render(snap, st, paint)); if (y) window.scrollTo(0, y); };
  const { first, stop } = liveSnap(ctx.ledger, (s) => { snap = s; paint(); });
  await first;
  return { el: body, title: "Finishing", depth: 0, tab: "herd", destroy: stop };
}

/** Short, beside each row: the heading above already says which light it is. */
const shortLeft = (l) => (l.key === "over" ? "Passed" : l.key === "amber" ? `${Math.ceil(l.left / 7)} weeks` : l.left === 0 ? "Today" : `${l.left} day${l.left === 1 ? "" : "s"}`);
const HEADS = { green: "Green · 8 weeks or less to BCRS", amber: "Amber · 8 to 16 weeks to BCRS", red: "Red · over BCRS, processor still open", over: "Over both age limits", none: "No light · over 16 weeks to go, or not born in NI" };

function render(snap, st, repaint) {
  const { data, s, ix, today, lid } = snap; const money = canRead(snap.role, "finance");
  const list = deadlineAnimals(data, ix, today).map((a) => ({ a, f: finishingFacts(data, s, ix, a, today) }))
    .sort((x, y) => (x.f.nearest && x.f.nearest.left >= 0 ? x.f.nearest.left : 99999) - (y.f.nearest && y.f.nearest.left >= 0 ? y.f.nearest.left : 99999));
  const lights = lightsOf(snap); const lit = countLights(lights);
  const shown = st.light ? list.filter(({ a }) => lights.get(a.id)?.key === st.light) : list;
  const sections = ["green", "amber", "red", "none", "over"].map((k) => [k, shown.filter(({ a }) => (lights.get(a.id)?.key || "none") === k)]).filter(([, l]) => l.length);
  const total = list.reduce((t, x) => t + (x.f.estCarcase || 0), 0) * (+s.price.perKgDead || 0);
  const priceAge = s.price.enteredOn ? daysBetween(s.price.enteredOn, today) : null;
  const can = canWrite(snap.role, "animals"); const loads = openLoads(data); const on = loadsByAnimal(data);
  const picked = data.animals.filter((a) => a.loadBooked && onFarm(a) && !on.has(a.id)); // marked before loads were kept
  const node = el(html`<div>${largeTitle("Finishing", `${list.length} head · nearest deadline first`)}${herdViews(lid, "finishing")}
    ${list.length ? html`${lightStrip(lit, { on: st.light })}<p class="hint tl-key">${st.light ? "Tap the light again to show all." : "Tap a light to show just those cattle."}</p>` : ""}
    ${loads.map((l) => { const n = cattleOf(l, snap).length; const bad = checkLoad(snap, l).some((x) => x.level !== "due") || formGaps(snap, l).length; return html`<a class="card pad load-card" href="#/l/${lid}/load/${l.id}"><span class="tile">${raw(icon("truck"))}</span><span class="main"><b>${l.factory?.name || "Factory"}, ${listDate(l.date)}</b><span class="${bad ? "late-ink" : "ink-2"}">${n === 1 ? "1 animal" : `${n} cattle`} booked in · ${bad ? "something to sort out" : "see the papers"}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`; })}
    ${picked.length && can ? html`<div class="card pad"><b>${picked.length} picked for the factory</b><p class="hint" style="margin:4px 0 10px">Choose the factory and the day to get their papers ready.</p><button type="button" class="btn" data-finish>Finish booking in</button></div>` : ""}
    ${list.length ? (sections.length ? sections.map(([k, rows]) => html`<div class="tl-sec tl-sec-${k}">${groupLabel(HEADS[k], num(rows.length))}<div class="list">${rows.map(({ a, f }) => { const light = lights.get(a.id); const n = f.nearest; const lvl = n && n.left >= 0 ? (n.left <= 14 ? "late" : n.left <= 30 ? "due" : "neutral") : "neutral";
      return html`<div class="row finish-row"><a class="main" href="#/l/${lid}/animal/${a.id}"><span class="primary">${tagHtml(a.tag)}</span>
        <span class="secondary">${ageText(a, today)}${f.lw ? ` · ${num(Math.round(f.estNow))} kg est.` : " · not weighed"}${f.gain ? ` · ${f.gain.toFixed(2)}/day` : ""}${classOf(ix, a, today) !== "finisher" ? ` · ${classOf(ix, a, today)}` : ""}</span>
        <span class="secondary">${f.bcrs ? `BCRS ${listDate(f.bcrs.date).slice(4)}` : "No BCRS (not NI-born)"} · Spec ${listDate(f.spec).slice(4)}${f.estCarcase ? ` · est. ${Math.round(f.estCarcase)} kg` : ""}${f.readyBy ? ` · ready ${f.readyBy <= today ? "now" : listDate(f.readyBy).slice(4)}` : ""}</span>
        ${f.flags.filter((x) => x.level === "due").map((x) => html`<span class="secondary due-ink">${x.text}</span>`)}</a>
        ${can ? (on.has(a.id) ? html`<a class="text-btn book-in" href="#/l/${lid}/load/${on.get(a.id).id}">Booked in for ${listDate(on.get(a.id).date)}</a>` : html`<button type="button" class="text-btn book-in" data-book="${a.id}">Book in</button>`) : ""}
        ${light ? lightPill(light, shortLeft(light)) : n ? pill(lvl, n.left >= 0 ? `${n.left} d` : "Passed") : ""}</div>`; })}</div></div>`) : html`<div class="card pad ink-2">No cattle on ${st.light} just now.</div>`)
      : emptyState({ sector: "beef", title: "No finishing cattle", body: "Put cattle in a Finishing group to see their deadlines and ready dates.", action: "Choose cattle", href: `#/l/${lid}/groups` })}
    ${money && list.length ? html`<button type="button" class="card pad value-line" data-price>${s.price.perKgDead ? html`<span>Value today (at £${s.price.perKgDead}/kg dead, entered ${listDate(s.price.enteredOn).slice(4)}): <b>${moneyText(total)}</b></span>${priceAge > 14 ? html`<span class="due-ink"> Price is ${Math.round(priceAge / 7)} weeks old — update</span>` : ""}` : html`<span>Add today's price per kg dead to see what they're worth ›</span>`}</button>` : ""}
    ${money ? html`<p class="hint">BCRS pays £${BCRS_PAYMENT} for each clean NI-born animal killed within the age limit (${s.bcrsMonths || "yearly"} months) after 60 of the last 100 days with you.</p>` : ""}
    <div class="act-grid"><a class="btn secondary" href="#/l/${lid}/paperwork/finishing-list">${raw(icon("print"))}Finishing list</a><a class="btn secondary" href="#/l/${lid}/targets">Processor spec</a></div>
    ${toolLinks(lid, `/l/${lid}/finishing`, "Finishing", [["finish", "Finishing date"], ["max-bid", "Buy-in max bid"]])}
  </div>`);
  node.querySelectorAll("[data-light]").forEach((b) => (b.onclick = () => { st.light = st.light === b.dataset.light ? "" : b.dataset.light; repaint(); }));
  node.querySelector("[data-price]")?.addEventListener("click", () => priceSheet(snap));
  // Book in (Tom, 30 Dec): the factory, the day, and every paper for it (flows/book-in.js, load.js)
  const book = (animalIds) => import("./flows/book-in.js").then((m) => m.default(snap, { animalIds }));
  node.querySelectorAll("[data-book]").forEach((b) => (b.onclick = () => book([b.dataset.book])));
  node.querySelector("[data-finish]")?.addEventListener("click", () => book(picked.map((a) => a.id)));
  return node;
}
function priceSheet(snap) {
  if (!canWrite(snap.role, "finance")) { toast("Only the owner, a manager or the accountant can change the price."); return; }
  const body = el(html`<form novalidate><div class="form-group">${textField({ name: "p", label: "Price per kg dead (£)", value: snap.s.price.perKgDead || "", inputmode: "decimal" })}</div><p class="hint">Type the price your factory quoted. We don't fetch prices.</p></form>`);
  entrySheet({ title: "Today's price", body, label: "Save price", missing: (v) => (!(+v.p > 0) ? "Add the price" : null), save(v, sh) { setMarketPrices(snap.lid, snap, { perKgDead: +v.p, enteredOn: snap.today }); sh.close(true, { force: true }); toast("Price saved"); } });
}
