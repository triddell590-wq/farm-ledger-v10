// A farm-wide disease notice (content/region-rules.js), the same wherever it shows: what it says,
// when we last checked, and DAERA's own page. Too old to trust: it says to check with DAERA.
import { html, raw } from "../core/html.js";
import { icon } from "./icons.js";
import { todayStr, shortDate } from "../core/dates.js";
import { noticeText, noticeStale } from "../content/region-rules.js";

export function noticeCard(b, today = todayStr()) {
  const old = noticeStale(b, today); const strong = b.level !== "info" && !old;
  return html`<div class="${strong ? "warn-card" : "info-card"} notice-card" style="margin-top:12px" data-notice="${b.id}">${raw(icon(strong ? "alert" : "info"))}<span>${old ? "" : html`<b>${b.title}.</b> `}${noticeText(b, today)}
    <span class="ink-2" style="display:block;margin-top:4px">${b.source}, checked ${shortDate(b.checkedOn)}.${b.url ? html` <a class="text-btn" style="display:inline;padding:0;min-height:0" href="${b.url}" target="_blank" rel="noopener">See DAERA's page</a>` : ""}</span></span></div>`;
}
