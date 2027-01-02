// Sheep → Mobs → Feeding (Tom, 2 Dec): what each mob eats, entered for the whole mob a day, with
// cost a head and — for lambs — margin over feed. The same as beef's Groups and Feed & silage.
import { mealStockCard } from "../feed-stock.js";
import { viewPills } from "../../ui/view-pills.js";
import { html } from "../../core/html.js";
import { num } from "../../ui/format.js";
import { largeTitle, emptyState, groupLabel, backLink } from "../../screens/common.js";
import { liveScreen } from "./screen.js";
import { sheepFeed, LAMB_GAIN } from "./feed-groups.js";
import { feedTable, pricesCard, pricesSheet, rationSheet, rationLines, saveGroupFeed, stopGroupFeed, saveFeedPrices } from "../feed-kit.js";
import { renameMeals } from "../meal-fields.js";
import { costSection } from "../beef/feed-cards.js";
import { groupRow, groupPage, totalSheet } from "../group-kit.js";

const kgT = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);
const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toFixed(2)}`;

/** One line under a mob on the Mobs list: what it's fed. */
export function mobFeedLine(snap, m) {
  const fg = (snap.data.feedGroups || []).find((f) => !f.deleted && f.groupId === `sheep:${m.id}`); if (!fg) return null;
  const r = (fg.rations || []).filter((x) => x.from <= snap.today).sort((a, b) => b.from.localeCompare(a.from))[0]; if (!r || r.stopped) return null;
  const meal = r.mealGroup ?? (+r.meal || 0) * (snap.counts.get(m.id) || 0); const sil = r.silageGroup ?? (+r.silage || 0) * (snap.counts.get(m.id) || 0);
  return `Fed ${[+meal ? `${kgT(+meal)} meal${r.mealName ? ` (${r.mealName})` : ""}` : "", +sil ? `${kgT(+sil)} silage` : ""].filter(Boolean).join(" + ") || "nothing"} a day`;
}

export function openMobFeed(snap, f, g) {
  rationSheet(f.k, { title: `${g.name}: feed`, groupName: g.name, heads: g.heads, fg: g.fg, prices: f.prices, money: f.k.money, blockKg: 0,
    gain: g.growing ? { target: LAMB_GAIN, valueKg: f.valueKg } : null,
    note: `Feeds every sheep in ${g.name} — ${g.heads === 1 ? "1 head" : `${num(g.heads)} head`} now. The count follows lambing, sales, deaths and moves.`,
    save: (rec) => saveGroupFeed(snap.lid, f.feedGroups, { groupId: g.id, name: g.name }, rec), remove: () => stopGroupFeed(snap.lid, f.feedGroups, g.id) });
}

const KIND = { ewes: "calf", ewesWithLambs: "calf", rams: "bull", lambs: "lambs", hoggets: "store", eweLambs: "heifer", goats: "cow" };

/** One mob's feed and what it costs: tapped from Feeding. */
function one(snap, f, id) {
  const { lid } = snap; const g = f.groups.find((x) => x.mob.id === id); const back = [`#/l/${lid}/feeding`, "Feeding"];
  if (!g) return html`<div>${backLink(...back)}<div class="card pad">This mob isn't there any more.</div></div>`;
  return groupPage({ back, kind: KIND[g.mob.class] || "cow", name: g.name, n: g.heads, fg: g.fg, feed: g.fg ? f.rowOf.get(g.fg.id) || null : null,
    cost: g.fg && f.costs?.priced ? f.costs.byGroup.get(g.fg.id) || null : null, canFeed: f.k.canFeed, total: f.totalOf(g.fg), animals: [`#/l/${lid}/mob/${id}`, "Open the mob"] });
}

export default async function feeding(ctx) {
  let f = null; const id = ctx.match?.groups?.id || null;
  return liveScreen(ctx, { title: "Feeding", tab: "mobs", depth: id ? 1 : 0, paint: (snap) => {
    f = sheepFeed(snap); if (id) return one(snap, f, id); const k = f.costs; const lid = snap.lid;
    return html`<div class="feed-kit">${largeTitle("Feeding", "What each mob eats, its cost a head and the margin")}${viewPills(lid, [["mobs", "Mobs"], ["feeding", "Feeding"], ["worms", "Worm & fluke"]], "feeding", "Mob views")}
      ${f.groups.length ? html`<div class="card pad grp-feedsum">
          <span class="grp-fs-line"><span>Meal a day</span><b>${kgT(f.day.kg)}</b></span>
          ${f.day.silage ? html`<span class="grp-fs-line"><span>Silage a day</span><b>${kgT(f.day.silage)}</b></span>` : ""}
          ${k && k.priced && k.rows.length ? html`<span class="grp-fs-line"><span>Feed cost</span><b>${p2(k.dayCost)} a day</b></span>
            ${k.marginDay != null ? html`<span class="grp-fs-line"><span>Margin over feed (lambs, est.)</span><b class="${k.marginDay >= 0 ? "ok-ink" : "late-ink"}">${p2(k.marginDay)} a day</b></span>` : ""}` : ""}</div>
        <div class="grp-list">${f.groups.map((g) => { const L = g.fg ? rationLines(f.rowOf.get(g.fg.id)) : null; const c = g.fg && k ? k.byGroup.get(g.fg.id) : null;
          return groupRow({ href: `#/l/${lid}/feeding/${g.mob.id}`, kind: KIND[g.mob.class] || "cow", name: g.name, sub: L ? L.group : "", n: g.heads, attr: `data-mobfeed="${g.mob.id}"`,
            flag: !L ? ["none", "Feed not set"] : c?.unpricedToday?.length ? ["due", "Feed price needed"] : null }); })}</div>
        ${mealStockCard(f.mealLeft)}
        ${feedTable(f.day, f.winter, "silage", { canFeed: f.k.canFeed, where: "above" })}
        ${feedTable(f.day, f.winter, "meal", { meals: f.prices.meals, canFeed: f.k.canFeed, where: "above" })}
        ${f.k.money ? html`<div class="section">${groupLabel("Prices")}${pricesCard(f.k, f.prices, { valueLabel: "Lamb price", valueText: +f.prices.lambPpk ? `${num(+f.prices.lambPpk)}p a kg dead` : "" })}</div>` : ""}
        ${f.k.money ? costSection(snap, k, { lid, groupsHref: `#/l/${lid}/feeding`, setWhere: "Mobs → Feeding", pricesAt: "feeding" }) : ""}`
        : emptyState({ sector: "sheep", title: "No mobs yet", body: "Add your mobs first, then set what each one eats." })}</div>`;
  }, after: (node, snap) => {
    node.querySelector("[data-feed]")?.addEventListener("click", () => { const g = f.groups.find((x) => x.mob.id === id); if (g && f.k.canFeed) openMobFeed(snap, f, g); });
    node.querySelector("[data-total]")?.addEventListener("click", () => { const g = f.groups.find((x) => x.mob.id === id); if (g?.fg) totalSheet(snap.lid, g.fg, f.totalOf(g.fg), snap.today); });
    node.querySelectorAll("[data-fg]").forEach((b) => (b.onclick = () => { const fg = f.feedGroups.find((x) => x.id === b.dataset.fg); const g = fg && f.groups.find((x) => x.id === fg.groupId); if (g && f.k.canFeed) openMobFeed(snap, f, g); }));
    node.querySelector("[data-prices]")?.addEventListener("click", () => f.k.canPrices && pricesSheet(f.prices, (v) => { saveFeedPrices(snap.lid, snap.data.finance, v); if (f.k.canFeed) renameMeals(snap.lid, f.feedGroups, v.mealPrices); }, {
      extra: [{ name: "lambPpk", label: "Lamb price (pence a kg dead)", value: f.prices.lambPpk ?? "", hint: "The lamb price is only used for the lambs' margin over feed: their gain × the price × 46% kill-out." }] }));
  } });
}
