// More → Tools for small flocks (design 2026-12-03): the space check and the pop-hole dusk time.
// Each works offline, fills itself from today's figures where it can and shows the formula.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { wireForm } from "../../../ui/form.js";
import { largeTitle, backLink } from "../../../screens/common.js";
import { liveSnap } from "../data.js";
import { n1, linkRow, kvRows } from "../ui.js";
import { dateField, chipsField, numField } from "../flows/common.js";
import { sortedHouses, flockIn, aliveAt } from "../model/flock.js";
import { spaceCheck, sunset } from "../model/house.js";

const TOOLS = [ // small flocks (design 2026-12-03): the two that still apply
  ["space", "Space check", "Hens, nests, perch, litter, range", "house", false],
  ["dusk", "Pop-hole dusk time", "Sunset at the farm, any date", "sun", false],
];

export default async function tools(ctx) {
  const tool = ctx.match?.groups?.tool || null;
  const body = el(html`<div class="ly-page push"></div>`); let cur = null; let drawn = false;
  const { first, stop } = liveSnap(ctx.ledger, (snap) => { cur = snap; if (!drawn) { drawn = true; body.replaceChildren(tool ? one(snap, tool) : list(snap)); } });
  await first;
  return { el: body, title: tool ? (TOOLS.find((t) => t[0] === tool) || [])[1] || "Tool" : "Tools", destroy: stop, tab: "more", depth: 1, snap: () => cur };
}

function list(snap) {
  const L = (h) => `#/l/${snap.lid}/${h}`;
  return el(html`<div>${backLink(L("more"), "More")}${largeTitle("Tools", "Work offline · formulas shown")}
    <div class="list">${TOOLS.map(([id, title, sub, ic]) => linkRow(L(`tools/${id}`), title, sub, "", ic))}</div></div>`);
}

/** A calculator: form fields + a result card that re-works on every change. */
function calc(snap, title, sub, fieldsHtml, compute, formula) {
  const node = el(html`<div>${backLink(`#/l/${snap.lid}/tools`, "Tools")}${largeTitle(title, sub)}<form novalidate>${fieldsHtml}</form><div class="section" data-out></div><p class="ly-cap">${formula}</p></div>`);
  const f = wireForm(node.querySelector("form")); const out = node.querySelector("[data-out]");
  const run = () => { let r; try { r = compute(f.values()); } catch (e) { console.error(e); r = null; } out.replaceChildren(el(r || html`<div class="card pad t-callout ink-2">Fill in the numbers above.</div>`)); };
  f.onChange(run); node.addEventListener("click", () => setTimeout(run, 0)); run();
  return node;
}
const N = (v) => (v === "" || v == null ? null : +String(v).replace(/,/g, ""));
const tiles = (rows) => html`<div class="ly-tiles">${rows.map(([k, v, d, tone]) => html`<div class="num-tile"><span class="label">${k}</span><span class="value ${tone ? "ly-ink-" + tone : ""}">${v}</span>${d ? html`<span class="delta">${d}</span>` : ""}</div>`)}</div>`;

function firstLive(snap) { return sortedHouses(snap.c).map((h) => ({ h, f: flockIn(snap.c, h.id) })).filter((x) => x.f); }

function one(snap, tool) {
  const c = snap.c; const s = snap.s; const x = firstLive(snap)[0];
  if (tool === "space") { const hs = sortedHouses(c);
    return calc(snap, "Space check", "Welfare of Farmed Animals Regs (NI) 2012, Sch. 2/3", html`${hs.length > 1 ? chipsField("house", "House", hs.map((h) => [h.id, h.name]), hs[0]?.id) : html`<input type="hidden" name="house" value="${hs[0]?.id || ""}">`}<div class="form-group" style="margin-top:12px">${numField("hens", "Hens", x ? aliveAt(c, x.f, snap.today) : "")}</div>`,
      (v) => { const h = hs.find((y) => y.id === v.house); if (!h || !N(v.hens)) return null; const sc = spaceCheck(h, N(v.hens)); if (!sc.rows.length) return html`<div class="card pad t-callout ink-2">Add the house's area, nests and perch in Houses and flocks first.</div>`;
        return kvRows(sc.rows.map((r) => [r.label, r.ok ? "✓" : "Short", r.ok ? "ok" : "due", null, r.text])); },
      "Up to 9 hens per m² usable area · 1 nest per 7 hens (or 1 m² per 120) · 15 cm perch · 250 cm² litter a hen · colony 750 cm² · range 2,500 hens per ha within 150 m of a pop-hole (350 m with 4+ shelters per ha).");
  }
  if (tool === "dusk") return calc(snap, "Pop-hole dusk time", `At ${n1(s.lat, 2)}°N, ${n1(Math.abs(s.lng), 2)}°W (change in settings)`, html`<div class="form-group">${dateField("date", "Date", snap.today)}</div>`,
    (v) => (v.date ? tiles([["Sunset", sunset(v.date, +s.lat, +s.lng), "UK clock time"]]) : null), "Worked out on the phone from the date and the farm's position (NOAA sunrise/sunset approximation) — no signal needed.");
  return el(html`<div>${backLink(`#/l/${snap.lid}/tools`, "Tools")}${largeTitle("Tool not found")}</div>`);
}
