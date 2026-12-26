// One group (Tom, 26 Dec): tapped from Groups. Always the same order — BCRS age, feed, money, the
// cattle, then what you can do with them. Feed and money are the same small table: each animal, the lot.
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { canWrite } from "../../core/policy.js";
import { listDateY, num } from "../../ui/format.js";
import { backLink, groupLabel } from "../../screens/common.js";
import { lightStrip } from "./ui.js";
import { liveSnap } from "./data.js";
import { feedForGroup } from "./model/feed.js";
import { groupsBook, groupFacts, kgT, p2 } from "./groups.js";

const FROM = { weighed: "Worked out from their weighings.", eye: "Worked out from weights judged by eye.", expected: "Worked out from the gain you expect.", target: "Worked out from your target gain." };

export default async function groupPage(ctx) {
  const id = ctx.match.groups.id; const body = el(html`<div class="beef-page"></div>`); let title = "Group";
  const { first, stop } = liveSnap(ctx.ledger, (snap) => {
    const g = snap.ix.groups.get(id); const y = window.scrollY;
    if (g) title = g.name;
    body.replaceChildren(g ? render(snap, g) : el(html`<div>${backLink(`#/l/${snap.lid}/groups`, "Groups")}<div class="card pad">This group isn't there any more.</div></div>`));
    if (y) window.scrollTo(0, y);
  });
  await first;
  return { el: body, title, depth: 1, tab: "herd", destroy: stop };
}

/** rows: [what, each animal, whole group, tone]. */
const twoWay = (rows) => html`<div class="card grp-table"><table><thead><tr><th><span class="sr-only">What</span></th><th>Each</th><th>Group</th></tr></thead>
  <tbody>${rows.map(([what, each, all, tone]) => html`<tr><th scope="row">${what}</th><td class="${tone || ""}"><b>${each}</b></td><td class="${tone || ""}">${all}</td></tr>`)}</tbody></table></div>`;

function render(snap, g) {
  const { lid, data } = snap; const f = groupFacts(snap, g, groupsBook(snap)); const { n, lit, feed, cost } = f; const ids = f.members.map((a) => a.id);
  const can = canWrite(snap.role, "groups"), canFeed = canWrite(snap.role, "feedGroups"), canAct = canWrite(snap.role, "animals");
  const lights = lit.green + lit.amber + lit.red;
  const feedRows = feed ? [
    feed.meal ? [feed.ration.mealName || "Meal", n ? kgT(feed.perHead) : "—", kgT(feed.meal)] : null,
    feed.blocks && !feed.silage ? ["Silage", "—", `${num(feed.blocks, 1)} block${feed.blocks === 1 ? "" : "s"}`] : feed.silage ? ["Silage", n ? kgT(feed.silageHead) : "—", kgT(feed.silage)] : null,
  ].filter(Boolean) : [];
  const moneyRows = cost ? [
    cost.headDay != null ? ["Feed cost", p2(cost.headDay), p2(cost.dayCost)] : null,
    cost.marginHeadDay != null ? ["Left after feed", p2(cost.marginHeadDay), p2(cost.marginDay), cost.marginHeadDay >= 0 ? "ok-ink" : "late-ink"] : null,
  ].filter(Boolean) : [];
  const noPrice = cost?.unpricedToday?.length ? `Add a price for ${cost.unpricedToday.join(", ")} to see the cost.` : "";
  const node = el(html`<div>${backLink(`#/l/${lid}/groups`, "Groups")}
    <div class="grp-band kind-${f.kind}"><span class="grp-t"><h1>${g.name}</h1><span>${[f.kindName, f.place, g.spaces ? `${num(n)} of ${num(g.spaces)} spaces` : ""].filter(Boolean).join(", ")}</span></span><span class="grp-head"><b>${num(n)}</b> <span>head</span></span></div>
    ${f.over ? html`<div class="grp-over">${raw(icon("alert"))}${f.over} more than the ${num(g.spaces)} spaces</div>` : ""}
    ${lights || lit.over ? html`<div class="section">${groupLabel("BCRS age")}${lightStrip(lit, { href: (key) => `#/l/${lid}/herd?f=group:${g.id}&light=${key}` })}${lit.over ? html`<p class="hint">${num(lit.over)} more ${lit.over === 1 ? "is" : "are"} over both age limits.</p>` : ""}</div>` : ""}
    <div class="section">${groupLabel("Feed a day")}
      ${feedRows.length ? twoWay(feedRows) : html`<div class="card pad ink-2">${feed ? "No meal or silage." : "Not set yet."}</div>`}
      ${canFeed ? html`<button type="button" class="text-btn" data-feed="${g.id}">${feed ? "Change feed" : "Set feed"}</button>` : ""}${feedRows.length && f.fg.rations.length > 1 ? html`<span class="grp-since">Since ${listDateY(f.ration.from).slice(4)}</span>` : ""}</div>
    ${moneyRows.length || noPrice ? html`<div class="section">${groupLabel("Money a day")}${moneyRows.length ? twoWay(moneyRows) : ""}${noPrice ? html`<p class="hint">${noPrice}</p>` : cost?.marginHeadDay != null && FROM[cost.gainSource] ? html`<p class="hint">${FROM[cost.gainSource]}</p>` : ""}</div>` : ""}
    ${n ? html`<div class="section">${groupLabel("Cattle")}<div class="list"><a class="row no-lead" href="#/l/${lid}/herd?f=group:${g.id}"><span class="main"><span class="primary">${n === 1 ? "See the animal" : `See the ${num(n)} cattle`}</span></span><span class="chev">${raw(icon("chevron"))}</span></a></div></div>` : ""}
    ${canAct && n ? html`<div class="grp-acts"><button type="button" class="btn secondary" data-act="treat">Treat</button><button type="button" class="btn secondary" data-act="weigh">Weigh</button><button type="button" class="btn secondary" data-act="move">Move</button></div>` : ""}
    ${can ? html`<button type="button" class="text-btn" data-edit>${raw(icon("edit"))}Edit group</button>` : ""}</div>`);
  const on = (sel, fn) => node.querySelector(sel)?.addEventListener("click", fn);
  on("[data-feed]", () => import("./feed.js").then((m) => m.groupFeedSheet(snap, feedForGroup(data.feedGroups, g, data), { herdGroup: g })));
  on("[data-act=treat]", () => import("./flows/treatment.js").then((m) => m.default(snap, { animalIds: ids, groupLabel: g.name })));
  on("[data-act=weigh]", () => import("./flows/weigh.js").then((m) => m.default(snap, { animalIds: ids })));
  on("[data-act=move]", () => import("./flows/move.js").then((m) => m.default(snap, { animalIds: ids })));
  on("[data-edit]", () => import("./flows/move.js").then((m) => m.groupSheet(snap, g)));
  return node;
}
