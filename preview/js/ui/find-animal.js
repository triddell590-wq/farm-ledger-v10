// "Find an animal": one box for the whole farm (or one ledger). Any part of a tag, a name, a cow or
// sow number, or a mob, batch or house name.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { openSheet } from "./sheet.js";
import { loadSnap } from "../sectors/load.js";
import { tagParts } from "../sectors/beef/model/tags.js";
import { META } from "../sectors/meta.js";

const gone = (a) => a.offDate || a.dateOff || a.died || a.cull?.date || a.status === "gone";
/** Everything that can be found in a snapshot: [{ title, sub, href, words, gone, type }]. */
export function findable(snap) {
  const type = snap.ledger.type; const d = snap.data; const out = []; const L = (h) => `#/l/${snap.lid}/${h}`;
  const add = (title, sub, href, words, off) => title && out.push({ title, sub, href: L(href), words: words.filter(Boolean).join(" ").toLowerCase(), digits: words.filter(Boolean).join(" ").replace(/[^0-9]/g, ""), gone: !!off, type });
  const beast = (route) => (a) => { const t = tagParts(a.tag || ""); const no = a.cowNo || a.sowNo || a.mgmtNo || ""; add([no || t.tail, a.name].filter(Boolean).join(" ") || a.tag, [a.tag, gone(a) ? "left the farm" : ""].filter(Boolean).join(" · "), `${route}/${a.id}`, [a.tag, a.name, no], gone(a)); };
  if (type === "beef") d.animals.forEach(beast("animal"));
  if (type === "dairy") d.animals.forEach(beast("cow"));
  if (type === "sheep") { (d.sheep || []).forEach(beast("sheep")); (d.mobs || []).forEach((m) => add(m.name, "Mob", `mob/${m.id}`, [m.name], m.active === false)); }
  if (type === "pigs") { d.sows.forEach(beast("sow")); d.batches.forEach((b) => add(b.name || `Batch ${b.no}`, "Batch", `batch/${b.id}`, [b.name, b.no != null ? `batch ${b.no} b${b.no}` : ""], b.closed)); }
  return out;
}
export function search(list, q) {
  const s = String(q || "").trim().toLowerCase(); if (!s) return [];
  const dg = s.replace(/[^0-9]/g, ""); const onlyDigits = dg.length >= 2 && !/[a-z]{3,}/.test(s);
  const score = (x) => { const w = x.words; if (x.title.toLowerCase() === s) return 0; if (w.split(/\s+/).some((p) => p === s)) return 1; if (onlyDigits && x.digits.endsWith(dg)) return 2; if (w.includes(s)) return 3; if (onlyDigits && x.digits.includes(dg)) return 4; return 9; };
  return list.map((x) => [score(x) + (x.gone ? 0.5 : 0), x]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0] || a[1].title.localeCompare(b[1].title, "en", { numeric: true })).map(([, x]) => x);
}
export const canFind = (ledgers) => ledgers.filter((l) => ["beef", "dairy", "sheep", "pigs"].includes(l.type) && l.role !== "accountant");

export function findSheet(ledgers) {
  const here = canFind(ledgers); let all = null; const many = here.length > 1;
  const body = el(html`<div><div class="field search-field find-box">${raw(icon("search"))}<input type="search" data-q autofocus autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Last few digits, or a name" aria-label="Tag number or name"></div><div data-out style="margin-top:12px"></div></div>`);
  const q = body.querySelector("[data-q]"), out = body.querySelector("[data-out]");
  const paint = () => {
    const v = q.value.trim(); if (!v) { out.replaceChildren(el(html`<p class="hint">Any part of the tag works.</p>`)); return; }
    if (!all) { out.replaceChildren(el(html`<p class="hint">Looking…</p>`)); return; }
    const r = search(all, v);
    out.replaceChildren(el(r.length ? html`<div><div class="list">${r.slice(0, 20).map((x) => html`<a class="row no-lead" href="${x.href}"><span class="main"><span class="primary">${x.title}</span><span class="secondary">${[x.sub, many ? META[x.type]?.short : ""].filter(Boolean).join(" · ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`)}</div>${r.length > 20 ? html`<p class="hint">${r.length - 20} more. Type another digit.</p>` : ""}</div>`
      : html`<p class="hint">Nothing matches "${v}". Check the number, or try just the last 4 digits.</p>`));
  };
  q.oninput = paint; paint();
  Promise.all(here.map((l) => loadSnap(l).then((s) => (s ? findable(s) : []), () => []))).then((x) => { all = x.flat(); paint(); });
  const sh = openSheet({ title: "Find an animal", body, cancelText: "Close" });
  body.addEventListener("click", (e) => { if (e.target.closest("a")) sh.close(undefined, { force: true }); });
}
