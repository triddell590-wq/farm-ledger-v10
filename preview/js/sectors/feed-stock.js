// Meal in stock: what the saved bills say was bought, less what the groups have been fed since the
// first of them. Shown only when there's a bill with a weight on it, and it says so when the sums
// can't be right (more fed than bought), rather than showing a figure that isn't true.
import { html } from "../core/html.js";
import { num } from "../ui/format.js";
import { shortDate } from "../core/dates.js";
import { groupLabel } from "../screens/common.js";
import { feedEaten } from "./beef/model/feed.js";

const NOT_MEAL = /\b(silage|haylage|hay|straw|bales?|licks?|minerals?|milk (?:powder|replacer)|wrap|additive)\b/i;
/** Tonnes on a feed bill: saved as a figure, or written in the quantity ("2.5 t", "500 kg"). */
export function tonnesOf(x) {
  if (+x.tonnes > 0) return +x.tonnes; const m = String(x.qty || "").match(/(\d+(?:\.\d+)?)\s*(t|tonnes?|kg)\b/i); return m ? (/kg/i.test(m[2]) ? +m[1] / 1000 : +m[1]) : 0;
}
/** → { bought, fed, left, from, days } in tonnes, or null when no feed bill has a weight. */
export function mealStock({ finance, feedGroups, adjust, data, today, blockKg = 0, opts = {}, dayKg = 0 }) {
  const bills = (finance || []).filter((x) => !x.deleted && x.kind === "expense" && x.category === "Feed" && x.date && x.date <= today && tonnesOf(x) > 0 && !NOT_MEAL.test(`${x.product || ""} ${x.note || ""}`));
  if (!bills.length) return null; const from = bills.reduce((a, x) => (x.date < a ? x.date : a), today); const bought = bills.reduce((t, x) => t + tonnesOf(x), 0);
  const fed = feedEaten(feedGroups, adjust, data, from, today, blockKg, opts).meal / 1000; const left = bought - fed;
  return { bought, fed, left, from, days: left > 0 && dayKg > 0 ? Math.floor((left * 1000) / dayKg) : null };
}
export function mealStockCard(s) {
  if (!s) return ""; const short = s.left < 0;
  return html`<div class="section" data-meal-stock>${groupLabel("Meal in stock")}<div class="num-tile hero ${short ? "due" : ""}"><span class="label">${short ? "A bill is missing" : "Left in the shed"}</span><span class="value ${short ? "words" : ""}">${short ? "More fed than bought" : `${num(s.left, 1)} t`}</span>
    <span class="sub">${short ? "Photograph the feed bill that isn't in yet." : s.days != null ? `About ${num(s.days)} days at today's feeding` : "No group is set to be fed meal yet"}</span></div>
    <p class="hint">${num(s.bought, 1)} t bought since ${shortDate(s.from)}, ${num(s.fed, 1)} t fed since then. Anything already in the shed before that isn't counted.</p></div>`;
}
