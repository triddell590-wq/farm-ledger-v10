// One group (Tom, 26 Dec): tapped from Groups. Always the same order — BCRS age, feed, money, the
// cattle, then what you can do with them. Feed and money are the same small table: each animal, the lot.
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { num } from "../../ui/format.js";
import { backLink, groupLabel } from "../../screens/common.js";
import { lightStrip } from "./ui.js";
import { liveSnap } from "./data.js";
import { feedForGroup, pitGeom, silageList } from "./model/feed.js";
import { feedTotals } from "./model/feed-costs.js";
import { beefMeals } from "./feed-cards.js";
import { canRead, canWrite } from "../../core/policy.js";
import { groupsBook, groupFacts } from "./groups.js";
import { feedAndMoney, totalSheet } from "../group-kit.js";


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

function render(snap, g) {
  const { lid, data } = snap; const f = groupFacts(snap, g, groupsBook(snap)); const { n, lit, feed, cost } = f; const ids = f.members.map((a) => a.id);
  const can = canWrite(snap.role, "groups"), canFeed = canWrite(snap.role, "feedGroups"), canAct = canWrite(snap.role, "animals");
  const total = f.fg ? feedTotals({ fg: f.fg, adjust: data.feedAdjust, data, today: snap.today, blockKg: pitGeom(silageList(snap.meta.silage)[0] || {})?.blockKg || 0, meals: beefMeals(snap), silagePrice: +snap.s.meal.silagePerTonne || 0, money: canRead(snap.role, "finance") }) : null;
  const lights = lit.green + lit.amber + lit.red;
  const node = el(html`<div>${backLink(`#/l/${lid}/groups`, "Groups")}
    <div class="grp-band kind-${f.kind}"><span class="grp-t"><h1>${g.name}</h1><span>${[f.kindName, f.place, g.spaces ? `${num(n)} of ${num(g.spaces)} spaces` : ""].filter(Boolean).join(", ")}</span></span><span class="grp-head"><b>${num(n)}</b> <span>head</span></span></div>
    ${f.over ? html`<div class="grp-over">${raw(icon("alert"))}${f.over} more than the ${num(g.spaces)} spaces</div>` : ""}
    ${lights || lit.over ? html`<div class="section">${groupLabel("BCRS age")}${lightStrip(lit, { href: (key) => `#/l/${lid}/herd?f=group:${g.id}&light=${key}` })}${lit.over ? html`<p class="hint">${num(lit.over)} more ${lit.over === 1 ? "is" : "are"} over both age limits.</p>` : ""}</div>` : ""}
    ${feedAndMoney({ id: g.id, feed, cost, fg: f.fg, n, canFeed, total })}
    ${n ? html`<div class="section">${groupLabel("Cattle")}<div class="list"><a class="row no-lead" href="#/l/${lid}/herd?f=group:${g.id}"><span class="main"><span class="primary">${n === 1 ? "See the animal" : `See the ${num(n)} cattle`}</span></span><span class="chev">${raw(icon("chevron"))}</span></a></div></div>` : ""}
    ${canAct && n ? html`<div class="grp-acts"><button type="button" class="btn secondary" data-act="treat">Treat</button><button type="button" class="btn secondary" data-act="weigh">Weigh</button><button type="button" class="btn secondary" data-act="move">Move</button></div>` : ""}
    ${can ? html`<button type="button" class="text-btn" data-edit>${raw(icon("edit"))}Edit group</button>` : ""}</div>`);
  const on = (sel, fn) => node.querySelector(sel)?.addEventListener("click", fn);
  on("[data-feed]", () => import("./feed.js").then((m) => m.groupFeedSheet(snap, feedForGroup(data.feedGroups, g, data), { herdGroup: g })));
  on("[data-total]", () => totalSheet(lid, f.fg, total, snap.today));
  on("[data-act=treat]", () => import("./flows/treatment.js").then((m) => m.default(snap, { animalIds: ids, groupLabel: g.name })));
  on("[data-act=weigh]", () => import("./flows/weigh.js").then((m) => m.default(snap, { animalIds: ids })));
  on("[data-act=move]", () => import("./flows/move.js").then((m) => m.default(snap, { animalIds: ids })));
  on("[data-edit]", () => import("./flows/move.js").then((m) => m.groupSheet(snap, g)));
  return node;
}
