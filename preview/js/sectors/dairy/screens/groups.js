// Dairy → Cows → Groups (Tom, 2 Dec): the herd's groups with what each one eats, its cost a head
// and the milking group's margin over feed — the same as beef's Herd → Groups. The groups are
// Milking, Dry, Heifers, Calves and Bulls, kept up to date by the calving and dry-off records.
import { viewPills } from "../../../ui/view-pills.js";
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { num } from "../../../ui/format.js";
import { largeTitle, emptyState } from "../../../screens/common.js";
import { liveSnap } from "../data.js";
import { dairyFeed } from "../feed-groups.js";
import { rationLines } from "../../feed-kit.js";
import { groupCostLine } from "../../beef/feed-cards.js";
import { openGroupFeed } from "./feed.js";

const kgT = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);
const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toFixed(2)}`;

export default async function groups(ctx) {
  const body = el(html`<div class="dairy-page feed-kit"></div>`);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { const y = window.scrollY; body.replaceChildren(render(snap)); if (y) window.scrollTo(0, y); });
  await first;
  return { el: body, title: "Groups", tab: "cows", depth: 0, destroy: stop };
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
        return html`<div class="card grp-card">
          <div class="row"><a class="main" href="#/l/${lid}/cows?g=${g.key}"><span class="primary">${g.name}</span><span class="secondary">${g.heads} head</span></a></div>
          <button type="button" class="row grp-feed" data-group="${g.key}" ${f.k.canFeed ? "" : "disabled"}><span class="tile neutral">${raw(icon("feed"))}</span><span class="main">
            <span class="primary">${L ? L.group : "Feed not set"}</span>
            <span class="secondary">${L ? L.head : f.k.canFeed ? "Tap to set what this group eats" : "Nobody has set this group's feed"}</span>
            ${c && k.priced ? html`<span class="secondary grp-cost">${groupCostLine(c)}</span>` : ""}</span>${f.k.canFeed ? html`<span class="chev">${raw(icon("chevron"))}</span>` : ""}</button></div>`; })}</div>`
      : emptyState({ sector: "dairy", title: "No cows yet", body: "Add your herd and the groups — milking, dry, heifers, calves — fill themselves in." })}</div>`);
  node.querySelectorAll("[data-group]").forEach((b) => (b.onclick = () => f.k.canFeed && openGroupFeed(snap, f, b.dataset.group)));
  return node;
}
