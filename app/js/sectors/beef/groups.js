// Groups and sheds (Tom, 26 Dec: "simple list"): one row a group — its name, how many, and the one
// thing that needs attention. Everything else about a group is on its own page (group.js).
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { canWrite } from "../../core/policy.js";
import { num } from "../../ui/format.js";
import { largeTitle, emptyState } from "../../screens/common.js";
import { herdViews, toolLinks, lightsOf } from "./ui.js";
import { countLights } from "./model/finishing.js";
import { liveSnap } from "./data.js";
import { onFarm, classOf, CLASS_NAMES } from "./model/animals.js";
import { feedForGroup, rationOn, mealToday, pitGeom, silageList } from "./model/feed.js";
import { costsFor } from "./feed-cards.js";

const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
export const kgT = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);
export const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** The group's kind sets its colour: what was picked for it, or else what most of its cattle are. */
function kindOf(snap, g, members) {
  if (g.class) return g.class;
  const by = {}; for (const a of members) { const c = classOf(snap.ix, a, snap.today); by[c] = (by[c] || 0) + 1; }
  return Object.entries(by).sort((x, y) => y[1] - x[1])[0]?.[0] || "none";
}

/** What every group on the farm shares: the lights, today's feed and what it costs. */
export function groupsBook(snap) {
  const { data, meta, today } = snap; const blockKg = pitGeom(silageList(meta.silage)[0] || {})?.blockKg || 0;
  const meal = mealToday(data.feedGroups, data.feedAdjust, data, today, blockKg);
  return { lights: lightsOf(snap), meal, rowOf: new Map(meal.rows.map((r) => [r.group.id, r])), costs: costsFor(snap) };
}
/** One group's facts, for its row here and for its own page. */
export function groupFacts(snap, g, book) {
  const { data, today } = snap; const members = data.animals.filter((a) => onFarm(a) && a.groupId === g.id); const n = members.length; const kind = kindOf(snap, g, members);
  const fg = feedForGroup(data.feedGroups, g, data); const ration = fg && rationOn(fg, today); const feed = (ration && book.rowOf.get(fg.id)) || null;
  return { g, members, n, kind, kindName: CLASS_NAMES[g.class] || (n && CLASS_NAMES[kind]) || "", place: g.shed && g.shed !== g.name ? g.shed : "", over: g.spaces && n > g.spaces ? n - g.spaces : 0,
    lit: countLights(book.lights, members.map((a) => a.id)), fg, ration, feed, cost: feed && book.costs?.priced ? book.costs.byGroup.get(fg.id) || null : null };
}
/** The one thing to know about a group: [tone, words]. Feed only counts on a farm that sets feed. */
export function groupFlag(f, book) {
  const late = f.lit.red + f.lit.over;
  if (!f.n) return ["none", "No cattle in it"];
  if (late) return ["late", `${late} over BCRS age`];
  if (f.over) return ["late", `${f.over} over the spaces`];
  if (f.lit.green) return ["green", `${f.lit.green} at 8 weeks or less`];
  if (!f.feed && book.rowOf.size) return ["due", "Feed not set"];
  return ["none", "Nothing to do"];
}

export default async function groups(ctx) {
  const body = el(html`<div class="beef-page"></div>`);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { const y = window.scrollY; body.replaceChildren(render(snap)); if (y) window.scrollTo(0, y); });
  await first;
  return { el: body, title: "Groups", depth: 0, tab: "herd", destroy: stop };
}

function render(snap) {
  const { data, ix, lid } = snap; const can = canWrite(snap.role, "groups"); const book = groupsBook(snap); const k = book.costs;
  const gs = [...ix.groups.values()].sort((a, b) => a.name.localeCompare(b.name)).map((g) => groupFacts(snap, g, book));
  const loose = data.animals.filter((a) => onFarm(a) && !a.groupId).length;
  const feedDay = k && k.priced && k.rows.length ? p2(k.dayCost) : book.meal.kg ? `${kgT(book.meal.kg)} meal` : "";
  const node = el(html`<div>${largeTitle("Groups", `${plural(gs.length, "group", "groups")}${loose ? ` · ${plural(loose, "animal", "cattle")} not in a group` : ""}`)}${herdViews(lid, "groups")}
    ${gs.length ? html`<div class="grp-list">${gs.map((f) => { const [tone, words] = groupFlag(f, book);
        return html`<a class="card grp-row kind-${f.kind}" href="#/l/${lid}/groups/${f.g.id}"><span class="grp-bar" aria-hidden="true"></span>
          <span class="grp-main"><b class="grp-name">${f.g.name}</b>${f.kindName || f.place ? html` <span class="grp-sub">${[f.kindName, f.place].filter(Boolean).join(", ")}</span>` : ""} <span class="grp-flag ${tone}">${words}</span></span>
          <span class="grp-n">${num(f.n)}<span class="sr-only"> head</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`; })}</div>
        <a class="card grp-feedsum" href="#/l/${lid}/feed"><span>Feed for all groups</span><b>${feedDay ? `${feedDay} a day` : "Not set yet"}</b>${raw(icon("chevron"))}</a>`
      : emptyState({ sector: "beef", title: "No groups yet", body: "Groups are how you treat, weigh, feed and move cattle together — e.g. “Shed 2 finishers”." })}
    ${can ? html`<div class="act-grid"><button type="button" class="btn" data-new>Add a group</button><button type="button" class="btn secondary" data-move>Move cattle</button></div>` : ""}
    ${toolLinks(lid, `/l/${lid}/groups`, "Groups", [["fodder", "Fodder budget"], ["meal", "Meal calculator"], ["slurry", "Slurry storage"]])}</div>`);
  node.querySelector("[data-new]")?.addEventListener("click", () => import("./flows/move.js").then((m) => m.groupSheet(snap)));
  node.querySelector("[data-move]")?.addEventListener("click", () => import("./flows/move.js").then((m) => m.default(snap)));
  return node;
}
