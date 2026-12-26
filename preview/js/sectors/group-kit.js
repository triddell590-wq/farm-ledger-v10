// The Groups pattern every ledger shares (Tom, 26 Dec: "simple list"): one row a group with its
// name, how many and the one thing to know; tapping it opens the group's own page, always in the
// same order: feed, money, then its animals.
import { html, raw } from "../core/html.js";
import { icon } from "../ui/icons.js";
import { num, listDateY } from "../ui/format.js";
import { backLink, groupLabel } from "../screens/common.js";

export const kgT = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);
export const p2 = (v) => `${v < 0 ? "−" : ""}£${Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const FROM = { weighed: "Worked out from their weighings.", eye: "Worked out from weights judged by eye.", expected: "Worked out from the gain you expect.", target: "Worked out from the target gain." };

/** rows: [what, each animal, whole group, tone]. */
export const twoWay = (rows) => html`<div class="card grp-table"><table><thead><tr><th><span class="sr-only">What</span></th><th>Each</th><th>Group</th></tr></thead>
  <tbody>${rows.map(([what, each, all, tone]) => html`<tr><th scope="row">${what}</th><td class="${tone || ""}"><b>${each}</b></td><td class="${tone || ""}">${all}</td></tr>`)}</tbody></table></div>`;

/** One group in a list. flag = [tone, words] or null; attr = its data attribute. */
export function groupRow({ href, kind = "none", name, sub = "", flag = null, n, attr = "" }) {
  return html`<a class="card grp-row kind-${kind}" href="${href}" ${raw(attr)}><span class="grp-bar" aria-hidden="true"></span>
    <span class="grp-main"><b class="grp-name">${name}</b>${sub ? html` <span class="grp-sub">${sub}</span>` : ""}${flag ? html` <span class="grp-flag ${flag[0]}">${flag[1]}</span>` : ""}</span>
    <span class="grp-n">${num(n)}<span class="sr-only"> head</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`;
}

/** Feed a day and Money a day. feed = the group's row in today's feed, or null when it isn't set. */
export function feedAndMoney({ feed, cost, fg, n, canFeed, id = "" }) {
  const feedRows = feed ? [
    feed.meal ? [feed.ration.mealName || "Meal", n ? kgT(feed.perHead) : "—", kgT(feed.meal)] : null,
    feed.blocks && !feed.silage ? ["Silage", "—", `${num(feed.blocks, 1)} block${feed.blocks === 1 ? "" : "s"}`] : feed.silage ? ["Silage", n ? kgT(feed.silageHead) : "—", kgT(feed.silage)] : null,
  ].filter(Boolean) : [];
  const moneyRows = cost ? [
    cost.headDay != null ? ["Feed cost", p2(cost.headDay), p2(cost.dayCost)] : null,
    cost.marginHeadDay != null ? ["Left after feed", p2(cost.marginHeadDay), p2(cost.marginDay), cost.marginHeadDay >= 0 ? "ok-ink" : "late-ink"] : null,
  ].filter(Boolean) : [];
  const noPrice = cost?.unpricedToday?.length ? `Add a price for ${cost.unpricedToday.join(", ")} to see the cost.` : "";
  return html`<div class="section">${groupLabel("Feed a day")}
      ${feedRows.length ? twoWay(feedRows) : html`<div class="card pad ink-2">${feed ? "No meal or silage." : "Not set yet."}</div>`}
      ${canFeed ? html`<button type="button" class="text-btn" data-feed="${id}">${feed ? "Change feed" : "Set feed"}</button>` : ""}${feedRows.length && fg?.rations?.length > 1 ? html`<span class="grp-since">Since ${listDateY(feed.ration.from).slice(4)}</span>` : ""}</div>
    ${moneyRows.length || noPrice ? html`<div class="section">${groupLabel("Money a day")}${moneyRows.length ? twoWay(moneyRows) : ""}${noPrice ? html`<p class="hint">${noPrice}</p>` : cost?.marginHeadDay != null && FROM[cost.gainSource] ? html`<p class="hint">${FROM[cost.gainSource]}</p>` : ""}</div>` : ""}`;
}

/** A dairy group's or a mob's feed page. */
export function groupPage({ back, kind = "none", name, sub = "", n, animals, ...rest }) {
  return html`<div>${backLink(back[0], back[1])}
    <div class="grp-band kind-${kind}"><span class="grp-t"><h1>${name}</h1>${sub ? html`<span>${sub}</span>` : ""}</span><span class="grp-head"><b>${num(n)}</b> <span>head</span></span></div>
    ${feedAndMoney({ n, ...rest })}
    ${animals ? html`<div class="section"><div class="list"><a class="row no-lead" href="${animals[0]}"><span class="main"><span class="primary">${animals[1]}</span></span><span class="chev">${raw(icon("chevron"))}</span></a></div></div>` : ""}</div>`;
}
