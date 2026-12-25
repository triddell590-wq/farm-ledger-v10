// Shared Beef UI pieces: tag display, animal rows with the one most-urgent pill, tiles,
// pills, the animal picker sheet, print/CSV helpers. Styles: css/beef.css (loaded once).
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { openSheet } from "../../ui/sheet.js";
import { daysBetween, ddmmyy } from "../../core/dates.js";
import { tagParts, normTag } from "./model/tags.js";
import { rankMatches, cattleKeys, isExact } from "../../core/rank.js";
import { onFarm, describe, withdrawal, classOf, shortName, CLASS_NAMES } from "./model/animals.js";
import { birthsToRegister, dueInfo } from "./model/breeding.js";
import { finishingFacts, schemeLights, LIGHTS, LIGHT_WORDS } from "./model/finishing.js";
import { listDate } from "../../ui/format.js";

let cssDone = false;
export function ensureCss() {
  if (cssDone || typeof document === "undefined") return; cssDone = true;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/beef.css"; document.head.appendChild(l);
}

/** Tag with the read-aloud digits bold. */
export function tagHtml(tag) {
  const p = tagParts(tag);
  return p.head ? html`<span class="tag-num">${p.head} <b>${p.tail}</b></span>` : html`<span class="tag-num"><b>${p.tail}</b></span>`;
}
export function pill(level, text, iconName) {
  const ic = iconName || (level === "late" ? "alert" : level === "due" ? "clock" : level === "ok" ? "check" : null);
  return html`<span class="pill ${level}">${ic ? raw(icon(ic)) : ""}${text}</span>`;
}
// ---------- BCRS traffic lights (Tom, 25 Dec) ----------
const lightMemo = new WeakMap();
/** Map(animal id → light), worked out once per snapshot. */
export function lightsOf(snap) {
  if (!lightMemo.has(snap.ix)) lightMemo.set(snap.ix, schemeLights(snap.data, snap.s, snap.ix, snap.today));
  return lightMemo.get(snap.ix);
}
const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
/** Always says it in words too, so nobody has to rely on the colour. */
export const lightText = (l) => ({ green: l.left === 0 ? "BCRS · last day today" : `BCRS · ${days(l.left)} left`, amber: `BCRS · ${Math.ceil(l.left / 7)} weeks left`,
  red: `Over BCRS · processor ${l.left === 0 ? "last day" : `until ${listDate(l.date).slice(4)}`}`, over: "Over both age limits" }[l.key]);
export const lightPill = (l, text) => html`<span class="pill tl tl-${l.key}"><i class="tl-dot" aria-hidden="true"></i>${text || lightText(l)}</span>`;
/** The three lights with how many cattle are on each. href(key) → link; else buttons with data-light. */
export function lightStrip(n, { href = null, on = "", small = false } = {}) {
  return html`<div class="tl-strip${small ? " small" : ""}" role="group" aria-label="BCRS traffic lights">${LIGHTS.map((k) => {
    const inner = html`<b>${n[k]}</b> <span>${LIGHT_WORDS[k]}</span>`; const cls = `tl-box tl-${k}${n[k] ? "" : " none"}`;
    return href ? html`<a class="${cls}" href="${href(k)}">${inner}</a>` : html`<button type="button" class="${cls}" data-light="${k}" aria-pressed="${on === k}">${inner}</button>`; })}</div>`;
}
/** One most-urgent thing per animal (design/10 §4.1). */
export function urgentPill(snap, a) {
  const { ix, today } = snap;
  const w = withdrawal(ix, a, today); if (w) return ["late", `Withdrawal · ${listDate(w.until).slice(4)}`];
  const reg = a.reg && birthsToRegister({ animals: [a] }, snap.s, today)[0];
  if (reg) { const st = reg.steps.find((x) => !x.done && x.left < 0); if (st) return ["late", st.key === "tagged" ? "Tag overdue" : st.key === "nifais" ? "NIFAIS overdue" : `${st.label} overdue`]; }
  if (a.retagPending) return ["due", "Retag"];
  const cls = classOf(ix, a, today);
  if (!["cow", "bull"].includes(cls) && a.dob && daysBetween(a.dob, today) > 300) {
    const f = finishingFacts(snap.data, snap.s, ix, a, today); const n = f.nearest;
    if (n && n.left >= 0 && n.left <= 30 && !lightsOf(snap).has(a.id)) return ["due", `${n.kind === "bcrs" ? "BCRS" : "Spec"} · ${n.left} d`];
  }
  if (cls === "cow" && snap.s.breeds) { const d = dueInfo(snap.data, snap.s, ix, a); const dd = d.date || d.from; if (dd && daysBetween(today, dd) <= 7 && daysBetween(today, dd) >= -14) return ["due", daysBetween(today, dd) < 0 ? `${-daysBetween(today, dd)} d over` : `Due ${listDate(dd).slice(0, 3)}`]; }
  return null;
}
export function animalRow(snap, a, { selectable = false, selected = false, href = true, extra = "", best = false } = {}) {
  const p = urgentPill(snap, a); const light = onFarm(a) ? lightsOf(snap).get(a.id) : null; const name = shortName(a);
  const inner = html`${selectable ? html`<span class="checkbox" aria-hidden="true">${raw(icon("check"))}</span>` : ""}
    <span class="tile">${raw(icon("beef"))}${classOf(snap.ix, a, snap.today) === "bull" ? html`<span class="tile-word">Bull</span>` : ""}</span>
    <span class="main"><span class="primary">${name ? html`<b>${name}</b> <span class="ink-2 nowrap">${tagParts(a.tag).tail}</span>` : tagHtml(a.tag)}</span>
      <span class="secondary">${describe(snap.ix, a, snap.today)}${onFarm(a) ? "" : ` · ${a.offTo === "Dead" ? "died" : "left"} ${ddmmyy(a.offDate || a.dateOff)}`}</span>
      ${a.temperament ? html`<span class="secondary late-ink">⚠ Handle with care</span>` : ""}${p || light ? html`<span class="row-pill">${light ? lightPill(light) : ""}${p ? pill(p[0], p[1]) : ""}</span>` : ""}${best ? html`<span class="row-pill"><span class="pill ok best-match">Exact match</span></span>` : ""}${extra}</span>
    ${selectable ? "" : html`<span class="chev">${raw(icon("chevron"))}</span>`}`;
  if (selectable) return html`<button type="button" class="row animal-row" role="checkbox" aria-checked="${!!selected}" data-aid="${a.id}">${inner}</button>`;
  return html`<a class="row animal-row" ${raw(href ? `href="#/l/${snap.lid}/animal/${a.id}"` : "")} data-aid="${a.id}">${inner}</a>`;
}
export function numTile({ label, value, delta = "", href = "", hero = false, tone = "" }) {
  const t = html`<span class="label">${label}</span><span class="value ${tone}">${value}</span>${delta ? html`<span class="delta">${delta}</span>` : ""}`;
  return href ? html`<a class="num-tile${hero ? " hero" : ""}" href="${href}">${t}</a>` : html`<div class="num-tile${hero ? " hero" : ""}">${t}</div>`;
}
export function kvRows(rows) {
  return html`<div class="list">${rows.filter(Boolean).map(([k, v, tone]) => html`<div class="row no-lead kv-row"><span class="main"><span class="primary">${k}</span></span><span class="kv-v ${tone || ""}">${v}</span></div>`)}</div>`;
}
export function sparkBars(values, { max } = {}) {
  const m = max || Math.max(1, ...values);
  return html`<div class="spark" aria-hidden="true">${values.map((v) => html`<i style="height:${Math.max(6, (v / m) * 100)}%"></i>`)}</div>`;
}

/**
 * Pick animals. opts: { title, multi, filter(a), preselect[], confirm(n) -> label }
 * Resolves with an array of ids (or null when cancelled).
 */
export function pickAnimals(snap, { title = "Choose cattle", multi = true, filter = onFarm, preselect = [], confirm } = {}) {
  const sel = new Set(preselect);
  const all = snap.data.animals.filter(filter).sort((a, b) => String(a.tag).localeCompare(String(b.tag)));
  const groups = [...snap.ix.groups.values()];
  const body = el(html`<div class="picker">
    <div class="field search-field">${raw(icon("search"))}<input type="search" placeholder="Search tag, last 5 digits or name" aria-label="Search cattle" data-q autocomplete="off"></div>
    ${multi && groups.length ? html`<div class="chips scroll-chips" data-groups>${groups.map((g) => html`<button type="button" class="chip" data-g="${g.id}">${g.name}</button>`)}</div>` : ""}
    <div class="list" data-list></div></div>`);
  const btn = el(html`<button type="button" class="btn">Choose</button>`);
  let shown = 0, ambiguous = false;
  const paint = () => {
    const q = body.querySelector("[data-q]").value;
    const ranked = rankMatches(all, q, cattleKeys).slice(0, 200); shown = q.trim() ? ranked.length : 0;
    body.querySelector("[data-list]").replaceChildren(el(html`<div style="display:contents">${ranked.length ? ranked.map(({ item: a, score }, i) => animalRow(snap, a, { selectable: true, selected: sel.has(a.id), best: q.trim() && i === 0 && isExact(score) && !(ranked[1] && ranked[1].score === score) })) : html`<p class="hint" style="padding:16px">No cattle match “${q}”.</p>`}</div>`));
    btn.disabled = !sel.size; btn.textContent = sel.size ? (confirm ? confirm(sel.size) : multi ? `Choose ${sel.size}` : "Choose") : "Pick at least one";
  };
  body.querySelector("[data-q]").addEventListener("input", paint);
  body.addEventListener("click", (e) => {
    const g = e.target.closest("[data-g]");
    if (g) { const ids = all.filter((a) => a.groupId === g.dataset.g).map((a) => a.id); const on = ids.every((i) => sel.has(i)); ids.forEach((i) => (on ? sel.delete(i) : sel.add(i))); g.setAttribute("aria-pressed", String(!on)); paint(); return; }
    const r = e.target.closest("[data-aid]"); if (!r) return;
    const id = r.dataset.aid; if (shown > 1) ambiguous = true;
    if (!multi) { sel.clear(); sel.add(id); sh.close(Object.assign([id], { ambiguous }), { force: true }); return; }
    sel.has(id) ? sel.delete(id) : sel.add(id); r.setAttribute("aria-checked", String(sel.has(id)));
    btn.disabled = !sel.size; btn.textContent = sel.size ? (confirm ? confirm(sel.size) : `Choose ${sel.size}`) : "Pick at least one";
  });
  const sh = openSheet({ title, body, footer: multi ? btn : null });
  btn.onclick = () => sh.close(Object.assign([...sel], { ambiguous }), { force: true });
  paint();
  return sh.done.then((r) => (Array.isArray(r) ? r : null));
}
export const animalLabel = (a) => (shortName(a) ? `${shortName(a)} (${tagParts(a.tag).tail})` : tagParts(a.tag).tail || a.tag);
export function namesOf(snap, ids, max = 3) { const l = ids.map((id) => snap.ix.byId.get(id)).filter(Boolean).map(animalLabel); return l.length > max ? `${l.slice(0, max).join(", ")} +${l.length - max}` : l.join(", "); }

export { printDoc, toHtmlTable } from "../../ui/print.js";
export { CLASS_NAMES, normTag };

import { viewPills } from "../../ui/view-pills.js";
/** The More → Tools that belong to this screen, one tap away (Tom, 5 Nov). `from` is where the
 *  tool's back link returns to. items = [[tool, label]]; tool "fodder" is the Feed & silage page. */
export function toolLinks(lid, from, back, items) {
  const q = `?from=${encodeURIComponent(from)}&back=${encodeURIComponent(back)}`;
  return html`<div class="tool-links"><h2 class="group-label"><span>Tools for this</span></h2><div class="chips">${items.map(([k, label]) => html`<a class="chip" href="${k === "medicines" ? `#/l/${lid}/medicines${q}` : k === "fodder" ? `#/l/${lid}/feed${q}` : `#/l/${lid}/tools/${k}${q}`}">${raw(icon(k === "dose" || k === "medicines" ? "syringe" : k === "fodder" || k === "meal" ? "feed" : k === "max-bid" ? "money" : "grid", { size: 18 }))}${label}</a>`)}</div></div>`;
}
export const herdViews = (lid, current) => viewPills(lid, [["herd", "All cattle"], ["groups", "Groups"], ["finishing", "Finishing"]], current, "Herd views");
