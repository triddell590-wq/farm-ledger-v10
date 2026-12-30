// Dairy → Cows → Groups (Tom, 2 Dec): the herd's groups with what each one eats, its cost a head
// and the milking group's margin over feed — the same as beef's Herd → Groups. The groups are
// Milking, Dry, Heifers, Calves and Bulls, kept up to date by the calving and dry-off records.
import { viewPills } from "../../../ui/view-pills.js";
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { num } from "../../../ui/format.js";
import { largeTitle, emptyState, backLink } from "../../../screens/common.js";
import { liveSnap } from "../data.js";
import { dairyFeed } from "../feed-groups.js";
import { rationLines } from "../../feed-kit.js";
import { groupRow, groupPage, totalSheet } from "../../group-kit.js";
import { openGroupFeed } from "./feed.js";

const kgT = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);
const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toFixed(2)}`;

const KIND = { milking: "milking", dry: "dry", heifer: "heifer", calf: "calf", bull: "bull" };

/** One group: tapped from Groups. */
function one(snap, key) {
  const f = dairyFeed(snap); const g = f.groups.find((x) => x.key === key); const { lid } = snap;
  if (!g) return el(html`<div>${backLink(`#/l/${lid}/groups`, "Groups")}<div class="card pad">No cows in this group now.</div></div>`);
  const node = el(groupPage({ back: [`#/l/${lid}/groups`, "Groups"], kind: KIND[key], name: g.name, n: g.heads, fg: g.fg, feed: g.fg ? f.rowOf.get(g.fg.id) || null : null,
    cost: g.fg && f.costs?.priced ? f.costs.byGroup.get(g.fg.id) || null : null, canFeed: f.k.canFeed, total: f.totalOf(g.fg), animals: g.heads ? [`#/l/${lid}/cows?g=${key === "bull" ? "all" : key}`, key === "bull" ? "See the herd" : `See the ${num(g.heads)} ${key === "calf" ? "calves" : key === "heifer" ? "heifers" : "cows"}`] : null }));
  node.querySelector("[data-feed]")?.addEventListener("click", () => openGroupFeed(snap, f, key));
  node.querySelector("[data-total]")?.addEventListener("click", () => totalSheet(lid, g.fg, f.totalOf(g.fg), snap.today));
  return node;
}

export default async function groups(ctx) {
  const key = ctx.match?.groups?.key || null;
  const body = el(html`<div class="dairy-page feed-kit"></div>`);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { const y = window.scrollY; body.replaceChildren(key ? one(snap, key) : render(snap)); if (y) window.scrollTo(0, y); });
  await first;
  return { el: body, title: "Groups", tab: "cows", depth: key ? 1 : 0, destroy: stop };
}

function render(snap) {
  const { lid } = snap; const f = dairyFeed(snap); const k = f.costs;
  const node = el(html`<div>${largeTitle("Groups", `${f.groups.length} group${f.groups.length === 1 ? "" : "s"} · they update themselves from calvings and dry-offs`)}
    ${viewPills(lid, [["cows", "All cows"], ["groups", "Groups"], ["calves", "Calves"], ["scores", "Mobility & BCS"]], "groups", "Cow views")}
    ${f.groups.length ? html`<a class="card pad grp-feedsum" href="#/l/${lid}/feed">
        <span class="grp-fs-line"><span>Meal a day</span><b>${kgT(f.day.kg)}</b></span>
        ${f.day.silage ? html`<span class="grp-fs-line"><span>Silage a day</span><b>${kgT(f.day.silage)}</b></span>` : ""}
        ${k && k.priced && k.rows.length ? html`<span class="grp-fs-line"><span>Feed cost</span><b>${p2(k.dayCost)} a day</b></span>
          ${k.marginDay != null ? html`<span class="grp-fs-line"><span>Margin over feed (milking)</span><b class="${k.marginDay >= 0 ? "ok-ink" : "late-ink"}">${p2(k.marginDay)} a day</b></span>` : ""}` : ""}
        <span class="grp-fs-open">Feed, silage, costs and margins${raw(icon("chevron"))}</span></a>
      <div class="grp-list">${f.groups.map((g) => { const L = g.fg ? rationLines(f.rowOf.get(g.fg.id)) : null; const c = g.fg && k ? k.byGroup.get(g.fg.id) : null;
        return groupRow({ href: `#/l/${lid}/groups/${g.key}`, kind: KIND[g.key], name: g.name, sub: L ? L.group : "", n: g.heads, attr: `data-group="${g.key}"`,
          flag: !L ? ["due", "Feed not set"] : c?.unpricedToday?.length ? ["due", "Feed price needed"] : null }); })}</div>`
      : emptyState({ sector: "dairy", title: "No cows yet", body: "Add your herd and the groups — milking, dry, heifers, calves — fill themselves in." })}</div>`);
  return node;
}
