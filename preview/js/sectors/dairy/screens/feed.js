// Dairy → More → Feed and silage (route "feed") and Slurry and nutrients (route "slurry"),
// design/12 §9, §14. Feed: fodder budget (dairy cow 1.5 t silage a month housed — DAERA, via
// Research A), feed deliveries with the FW.8 sample tick and concentrate per litre (money roles).
// Slurry: 22-week storage calculator (NAP) and the NAP / derogation dates (Research B).
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { toast } from "../../../ui/toast.js";
import { textField } from "../../../ui/form.js";
import { groupLabel } from "../../../screens/common.js";
import { canRead, canWrite, canWriteMeta } from "../../../core/policy.js";
import { addDays } from "../../../core/dates.js";
import { num, moneyText } from "../../../ui/format.js";
import { largeTitle, backLink } from "../../../screens/common.js";
import { liveSnap } from "../data.js";
import { sectionOf, kvRows, pill } from "../ui.js";
import { entrySheet } from "../flows/common.js";
import { setMeta } from "../actions.js";
import { onFarm, groupOf } from "../model/cows.js";
import { slurryWeeks } from "../model/tools.js";
import { feedSheet } from "./money.js";

import { dairyFeed, SILAGE_T_MONTH, FEED_GROUPS } from "../feed-groups.js";
import { fodderCard, pitsSection, wirePits, feedTable, pricesCard, pricesSheet, rationSheet, saveGroupFeed, stopGroupFeed, saveFeedPrices } from "../../feed-kit.js";
import { renameMeals } from "../../meal-fields.js";
import { costSection } from "../../beef/feed-cards.js";
import { fodderBudget as budgetOf } from "../../beef/model/feed.js";
import { GROUP_NAMES } from "../model/cows.js";
import { listDate } from "../../../ui/format.js";
export { SILAGE_T_MONTH };
// NAP dates (Research B, NAP section). Content, not logic.
export const NAP_DATES = [
  ["31 Jan", "Manure export records to NIEA; closed periods end"],
  ["1 Mar", "Derogation farms: fertilisation plan ready and fertilisation account submitted"],
  ["30 Jun", "Last year's NAP records prepared (keep 5 years)"],
  ["15 Sep", "Chemical fertiliser closed period starts"],
  ["15 Oct", "Slurry closed period starts"],
  ["31 Oct", "Farmyard manure closed period starts"],
];

/** Fodder budget: herd by group × t/month → months the silage in stock lasts. */
export function fodderBudget(counts, stockT, rates = SILAGE_T_MONTH) {
  const perMonth = Object.entries(rates).reduce((t, [g, r]) => t + (counts[g] || 0) * r, 0);
  return { perMonth, months: perMonth ? stockT / perMonth : null };
}

export default async function feed(ctx) {
  const page = ctx.match.groups.page; const body = el(html`<div class="dairy-page"></div>`);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => body.replaceChildren(page === "slurry" ? slurry(snap) : feedPage(snap)));
  await first;
  return { el: body, title: page === "slurry" ? "Slurry and nutrients" : "Feed and silage", tab: page === "slurry" ? "paperwork" : "milking", depth: 1, destroy: stop };
}

/** One line for the Milking screen's feed row: how long the silage lasts, and meal a day. */
export function feedLine(snap) {
  const f = dairyFeed(snap);
  if (!f.stock) return "Measure your silage pit to see how long it lasts";
  const b = budgetOf({ leftT: f.stock.leftT, heads: f.counts, rates: SILAGE_T_MONTH, today: snap.today, turnout: snap.meta.silage?.turnout || null });
  return [b.runOut ? `Silage lasts until ${listDate(b.runOut).slice(4)}` : `${num(f.stock.leftT)} t of silage left`, f.day.kg ? `${num(f.day.kg)} kg meal a day` : ""].filter(Boolean).join(" · ");
}

// Feed and silage (Tom, 2 Dec): beef's whole system — fodder budget, the pit drawn block by block,
// bales, silage and meal by group, each group's ration, feed prices, cost a head and margin.
function feedPage(snap) {
  const { lid } = snap; const f = dairyFeed(snap); const { k } = f;
  const money = k.money;
  const del = money ? snap.data.finance.filter((r) => !r.deleted && r.kind === "expense" && r.category === "Feed").sort((a, b) => b.date.localeCompare(a.date)) : [];
  const unset = f.groups.filter((g) => !g.fg && g.heads);
  const node = el(html`<div class="feed-kit">${backLink(`#/l/${lid}/milking`, "Milking")}${largeTitle("Feed and silage", `${num(f.counts.milking || 0)} milking · ${num(f.counts.dry || 0)} dry · ${num((f.counts.heifer || 0) + (f.counts.calf || 0))} youngstock`)}
    ${fodderCard(k, { stock: f.stock, heads: Object.fromEntries(FEED_GROUPS.map((g) => [g, f.counts[g] || 0])), names: GROUP_NAMES, rates: SILAGE_T_MONTH, source: "Housed silage need a month: DAERA guide figures." })}
    ${pitsSection(k, f.stock)}
    ${feedTable(f.day, f.winter, "silage", { blockKg: f.blockKg, canFeed: k.canFeed, where: "in Cows → Groups" })}
    ${feedTable(f.day, f.winter, "meal", { meals: f.prices.meals, canFeed: k.canFeed, where: "in Cows → Groups" })}
    ${k.canFeed && unset.length ? html`<div class="section">${groupLabel("Not fed yet")}<div class="list">${unset.map((g) => html`<button type="button" class="row no-lead" data-group="${g.key}"><span class="main"><span class="primary">${g.name}</span><span class="secondary">${g.heads} head · tap to set what they eat</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div></div>` : ""}
    ${pricesCard(k, f.prices)}
    ${money ? costSection(snap, f.costs, { lid, groupsHref: `#/l/${lid}/groups`, setWhere: "Cows → Groups" }) : ""}
    ${money ? sectionOf("Feed deliveries", html`${del.length ? html`<div class="list">${del.slice(0, 30).map((r) => html`<div class="row no-lead"><span class="main"><span class="primary">${r.product || r.note || "Feed"}${r.kg ? ` · ${num(r.kg)} kg` : ""}</span><span class="secondary">${r.date}${r.supplier ? ` · ${r.supplier}` : ""}</span></span><span class="value">${moneyText(r.amount, true)}</span></div>`)}</div>` : html`<div class="card pad t-callout ink-2">No feed deliveries yet.</div>`}
      ${canWrite(snap.role, "finance") ? html`<div class="act-grid"><button type="button" class="btn" data-feed>Add a delivery</button><a class="btn secondary" href="#/l/${lid}/money">MOPF and conc/L</a></div>` : ""}`, del.length || "") : ""}
    <div class="section"><div class="info-card">${raw(icon("info"))}<span>Keep a sample of each feed for 4 weeks after you finish it (Red Tractor FW.8). BCS twice a year goes in Mobility and BCS (FW.1).</span></div></div></div>`);
  wirePits(node, k);
  const open = (key) => openGroupFeed(snap, f, key);
  node.querySelectorAll("[data-fg]").forEach((b) => (b.onclick = () => k.canFeed && open(String(f.feedGroups.find((x) => x.id === b.dataset.fg)?.groupId || "").replace(/^dairy:/, ""))));
  node.querySelectorAll("[data-group]").forEach((b) => (b.onclick = () => open(b.dataset.group)));
  node.querySelector("[data-prices]")?.addEventListener("click", () => k.canPrices && pricesSheet(f.prices, (v) => { saveFeedPrices(lid, snap.data.finance, v); if (k.canFeed) renameMeals(lid, f.feedGroups, v.mealPrices); }));
  const fd = node.querySelector("[data-feed]"); if (fd) fd.onclick = () => feedSheet(snap);
  return node;
}

/** The ration form for one of the herd's groups. */
export function openGroupFeed(snap, f, key) {
  if (!key) return;
  const g = { key, id: `dairy:${key}`, name: GROUP_NAMES[key] || key, heads: f.counts[key] || 0 };
  const fg = f.feedGroups.find((x) => x.groupId === g.id);
  rationSheet(f.k, { title: `${g.name}: feed`, groupName: g.name, heads: g.heads, fg, prices: f.prices, money: f.k.money, blockKg: f.blockKg,
    note: `Feeds every cow in ${g.name} — ${g.heads === 1 ? "1 head" : `${num(g.heads)} head`} now. Cows move between groups by themselves when they calve or are dried off.`,
    save: (rec) => saveGroupFeed(snap.lid, f.feedGroups, { groupId: g.id, name: g.name }, rec), remove: () => stopGroupFeed(snap.lid, f.feedGroups, g.id) });
}

function slurry(snap) {
  const { lid, today } = snap; const p = { ...snap.s.slurry };
  const counts = {}; for (const a of snap.data.animals.filter(onFarm)) { const g = groupOf(snap.ix, a, today); counts[g] = (counts[g] || 0) + 1; }
  if (p.cows == null) p.cows = (counts.milking || 0) + (counts.dry || 0);
  if (p.youngstock == null) p.youngstock = counts.heifer || 0;
  if (p.calves == null) p.calves = counts.calf || 0;
  const r = slurryWeeks(p); const can = canWriteMeta(snap.role, "settings");
  const node = el(html`<div>${backLink(`#/l/${lid}/paperwork`, "Paperwork")}${largeTitle("Slurry and nutrients", "Nitrates Action Programme (NI)")}
    <div class="num-tile hero"><span class="label">Slurry storage</span><span class="value ${r.weeks == null ? "" : r.ok ? "ok" : "late"}">${r.weeks == null ? "—" : `${r.weeks.toFixed(1)} weeks`}</span><span class="sub">${r.weeks == null ? (r.weekly ? "Add your store capacity below." : "Add your store capacity and stock numbers below.") : r.ok ? `Meets the ${r.target}-week rule for cattle.` : `Short of ${r.target} weeks by about ${num(r.shortM3)} m³.`}</span><span class="source">NAP: 22 weeks for cattle; new above-ground stores since 2020 must be covered.</span></div>
    ${sectionOf("Calculator", html`<form novalidate data-form><div class="form-group">${textField({ name: "capacityM3", label: "Store capacity (m³)", value: p.capacityM3 || "", inputmode: "numeric" })}${textField({ name: "cows", label: "Cows (milking + dry)", value: p.cows, inputmode: "numeric" })}${textField({ name: "youngstock", label: "Youngstock housed", value: p.youngstock, inputmode: "numeric" })}${textField({ name: "calves", label: "Calves housed", value: p.calves, inputmode: "numeric" })}${textField({ name: "extraWk", label: "Washings and rain (m³ a week)", value: p.extraWk || 0, inputmode: "decimal" })}</div>
      <p class="formula">Weeks = capacity ÷ (cows × ${p.perCowWk} + youngstock × ${p.perYoungWk} + calves × ${p.perCalfWk} m³ a week + washings/rain). Output per head is a guide figure — check against the NAP tables for your stock and diet.</p>
      ${can ? html`<button type="button" class="btn" data-save style="margin-top:8px">Save</button>` : ""}</form>`)}
    ${sectionOf("Dates", html`<div class="card pad">${kvRows(NAP_DATES.map(([d, t]) => [t, d]))}<p class="formula">Derogation (up to 250 kg N/ha, 80%+ grassland) is usually driven by the dairy herd — plan and account by 1 March. Keep NAP records 5 years. Source: DAERA Nitrates Action Programme.</p></div>`)}
  </div>`);
  const b = node.querySelector("[data-save]");
  if (b) b.onclick = () => { const f = new FormData(node.querySelector("[data-form]")); const v = Object.fromEntries([...f].map(([k, x]) => [k, x === "" ? null : +x])); setMeta(lid, "settings", { slurry: { ...snap.s.slurry, ...v } }); toast("Slurry figures saved"); };
  return node;
}
