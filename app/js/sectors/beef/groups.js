// Groups and sheds (design/10 §4.1, §6.6): management groups with head count, class, shed and
// spaces. Tap a group to see its cattle in the herd list; edit or add groups. Each group also shows
// what it's eating and can change it here (Tom, 5 Nov) — the same feed the Feed & silage budget uses.
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { canWrite } from "../../core/policy.js";
import { listDateY, num } from "../../ui/format.js";
import { largeTitle, emptyState } from "../../screens/common.js";
import { herdViews, toolLinks, lightsOf, lightStrip } from "./ui.js";
import { countLights } from "./model/finishing.js";
import { liveSnap } from "./data.js";
import { onFarm, classOf, CLASS_NAMES } from "./model/animals.js";
import { feedForGroup, rationOn, mealToday, pitGeom, silageList } from "./model/feed.js";
import { costsFor } from "./feed-cards.js";

const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const kgT = (v) => `${num(v, v < 10 ? 1 : 0)} kg`;
const big = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : kgT(v));
const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toFixed(2)}`;
/** One coloured figure: what it is, the number, and the small print. tint = meal | silage | cost | good | bad | plain */
const fig = (tint, label, value, sub = "") => html`<span class="fig fig-${tint}"><span class="fig-l">${label}</span> <b class="fig-v">${value}</b> ${sub ? html`<span class="fig-s">${sub}</span>` : ""}</span>`;
const EST = { eye: "est. by eye", expected: "from your expected gain", target: "from the target gain" };
/** The group's kind sets its colour: what was picked for it, or else what most of its cattle are. */
function kindOf(snap, g, members) {
  if (g.class) return g.class;
  const by = {}; for (const a of members) { const c = classOf(snap.ix, a, snap.today); by[c] = (by[c] || 0) + 1; }
  return Object.entries(by).sort((x, y) => y[1] - x[1])[0]?.[0] || "none";
}

export default async function groups(ctx) {
  const body = el(html`<div class="beef-page"></div>`);
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { const y = window.scrollY; body.replaceChildren(render(snap)); if (y) window.scrollTo(0, y); });
  await first;
  return { el: body, title: "Groups", depth: 0, tab: "herd", destroy: stop };
}

function render(snap) {
  const { data, ix, lid, today } = snap;
  const gs = [...ix.groups.values()].sort((a, b) => a.name.localeCompare(b.name)); const can = canWrite(snap.role, "groups"); const canFeed = canWrite(snap.role, "feedGroups");
  const lights = lightsOf(snap);
  const inGroup = (g) => data.animals.filter((a) => onFarm(a) && a.groupId === g.id);
  const loose = data.animals.filter((a) => onFarm(a) && !a.groupId).length;
  const blockKg = pitGeom(silageList(snap.meta.silage)[0] || {})?.blockKg || 0;
  const meal = mealToday(data.feedGroups, data.feedAdjust, data, today, blockKg); const rowOf = new Map(meal.rows.map((r) => [r.group.id, r]));
  const bud = snap.silage; const k = costsFor(snap);
  const node = el(html`<div>${largeTitle("Groups and sheds", `${plural(gs.length, "group", "groups")} · ${loose === 1 ? "1 animal" : num(loose) + " cattle"} not in a group`)}${herdViews(lid, "groups")}
    ${gs.length ? html`<a class="card pad grp-feedsum" href="#/l/${lid}/feed"><span class="grp-sum-h">All groups, a day</span>
        <span class="figs">${fig("meal", "Meal", big(meal.kg))}${meal.silage ? fig("silage", "Silage", big(meal.silage), bud?.runOut ? `lasts until ${listDateY(bud.runOut).slice(4)}` : "") : ""}
        ${k && k.priced && k.rows.length ? html`${fig("cost", "Feed cost", p2(k.dayCost))}${k.marginDay == null ? fig("plain", "Margin over feed", "—", "set an expected gain") : fig(k.marginDay >= 0 ? "good" : "bad", "Margin over feed", p2(k.marginDay), k.estimated ? "estimate" : "")}` : ""}</span>
        <span class="grp-fs-open">Fodder budget, costs and margins${raw(icon("chevron"))}</span></a>` : ""}
    ${gs.length ? html`<div class="grp-list">${gs.map((g) => groupCard(snap, g, { members: inGroup(g), lights, rowOf, k, can, canFeed }))}</div>`
      : emptyState({ sector: "beef", title: "No groups yet", body: "Groups are how you treat, weigh, feed and move cattle together — e.g. “Shed 2 finishers”." })}
    ${can ? html`<div class="act-grid"><button type="button" class="btn" data-new>Add a group</button><button type="button" class="btn secondary" data-move>Move cattle</button></div>` : ""}
    ${toolLinks(lid, `/l/${lid}/groups`, "Groups", [["fodder", "Fodder budget"], ["meal", "Meal calculator"], ["slurry", "Slurry storage"]])}</div>`);
  node.querySelector("[data-new]")?.addEventListener("click", () => import("./flows/move.js").then((m) => m.groupSheet(snap)));
  node.querySelector("[data-move]")?.addEventListener("click", () => import("./flows/move.js").then((m) => m.default(snap)));
  node.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => import("./flows/move.js").then((m) => m.groupSheet(snap, ix.groups.get(b.dataset.edit)))));
  node.querySelectorAll("[data-feed]").forEach((b) => (b.onclick = () => { if (!canFeed) return; const hg = ix.groups.get(b.dataset.feed);
    import("./feed.js").then((m) => m.groupFeedSheet(snap, feedForGroup(data.feedGroups, hg, data), { herdGroup: hg })); }));
  return node;
}

/** One group: a coloured band with its name and head count, its BCRS lights, then what it eats and what that costs. */
function groupCard(snap, g, { members, lights, rowOf, k, can, canFeed }) {
  const { data, lid, today } = snap; const n = members.length; const kind = kindOf(snap, g, members);
  const fg = feedForGroup(data.feedGroups, g, data); const r = fg && rationOn(fg, today); const row = r && rowOf.get(fg.id);
  const lit = countLights(lights, members.map((a) => a.id)); const c = row && k && k.priced ? k.byGroup.get(fg.id) : null;
  const over = g.spaces && n > g.spaces ? n - g.spaces : 0;
  const what = [CLASS_NAMES[g.class] || (n && CLASS_NAMES[kind]), g.shed && g.shed !== g.name ? g.shed : "", g.spaces ? `${g.spaces} spaces` : ""].filter(Boolean).join(" · ");
  const blocksOnly = row && row.blocks && !row.silage; const each = (v) => (row.heads ? `${kgT(v)} a head` : "no cattle in the group");
  const figs = row ? [
    row.meal ? fig("meal", row.ration.mealName || "Meal", `${kgT(row.meal)} a day`, each(row.perHead)) : "",
    blocksOnly ? fig("silage", "Silage", `${num(row.blocks, 1)} block${row.blocks === 1 ? "" : "s"} a day`) : row.silage ? fig("silage", "Silage", `${big(row.silage)} a day`, each(row.silageHead)) : "",
    c && c.unpricedToday?.length ? fig("plain", "Feed cost", "No price", `add a price for ${c.unpricedToday.join(", ")}`) : c && c.headDay != null ? fig("cost", "Feed cost", p2(c.headDay), "a head a day") : "",
    c && c.marginHeadDay != null ? fig(c.marginHeadDay >= 0 ? "good" : "bad", "Margin", p2(c.marginHeadDay), `a head a day${EST[c.gainSource] ? ` · ${EST[c.gainSource]}` : ""}`) : "",
  ].filter(Boolean) : [];
  return html`<div class="card grp-card kind-${kind}">
    <div class="grp-band"><a class="grp-name" href="#/l/${lid}/herd?f=group:${g.id}"><span class="grp-t"><b>${g.name}</b>${what ? html` <span>${what}</span>` : ""}</span> <span class="grp-n"><b>${num(n)}</b> <span>head</span></span></a>${can ? html`<button type="button" class="icon-btn" data-edit="${g.id}" aria-label="Edit ${g.name}">${raw(icon("edit"))}</button>` : ""}</div>
    ${over ? html`<div class="grp-over">${raw(icon("alert"))}Over by ${over} — ${n} cattle in ${g.spaces} spaces</div>` : ""}
    ${lit.green + lit.amber + lit.red ? html`<div class="grp-lights"><span class="grp-cap">BCRS lights</span>${lightStrip(lit, { small: true, href: (key) => `#/l/${lid}/herd?f=group:${g.id}&light=${key}` })}</div>` : ""}
    <button type="button" class="grp-feed" data-feed="${g.id}" aria-label="${figs.length ? `Change what ${g.name} eats` : `Set what ${g.name} eats`}" ${canFeed ? "" : "disabled"}>
      ${figs.length ? html`<span class="figs">${figs}</span>` : html`<span class="grp-nofeed"><b>${row ? "No meal or silage" : "Feed not set"}</b> <span>${canFeed ? "Tap to set what this group eats" : "Nobody has set this group's feed"}</span></span>`}
      ${canFeed ? html`<span class="grp-change">${figs.length ? `Change feed${fg.rations.length > 1 ? ` · on this since ${listDateY(r.from).slice(4)}` : ""}` : "Set feed"}${raw(icon("chevron"))}</span>` : ""}</button></div>`;
}
