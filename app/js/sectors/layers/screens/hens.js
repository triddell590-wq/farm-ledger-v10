// Laying hens → Hens (design 2026-12-03): each flock (hens now, age, laying, a 12-week line), deaths
// by cause, medicines with egg withdrawal, and only the health dates that apply to the farm's size.
import { byLatest } from "../../../core/order.js";
import { html, raw } from "../../../core/html.js";
import { icon } from "../../../ui/icons.js";
import { canRead, canWrite } from "../../../core/policy.js";
import { largeTitle, groupLabel, emptyState } from "../../../screens/common.js";
import { moneyText } from "../../../ui/format.js";
import { addDays } from "../../../core/dates.js";
import { liveScreen, flowArg } from "./live.js";
import { n0, n1 } from "../ui.js";
import { aliveAt } from "../model/flock.js";
import { liveFlocks, layAvg, sizeBand, BANDS, ageWeeks } from "../model/hens.js";
import { salmonella, eggWithheld } from "../model/health.js";
import { flockShare } from "../model/money.js";
import { todayTasks } from "../model/flock-alerts.js";
import { RULES } from "../model/content.js";

const dm = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function layLine(c, f) {
  const pts = []; for (let w = 11; w >= 0; w--) { const to = addDays(c.today, -7 * w); const v = layAvg(c, f, addDays(to, -6), to); if (v != null) pts.push([11 - w, v]); }
  if (pts.length < 2) return "";
  const x = (i) => 4 + (i / 11) * 292, y = (v) => 52 - (Math.min(100, v) / 100) * 48;
  return html`<svg class="ly-layline" viewBox="0 0 300 56" role="img" aria-label="Laying over the last 12 weeks"><line x1="4" x2="296" y1="${y(80)}" y2="${y(80)}" class="ref"/><polyline points="${pts.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")}"/></svg>`;
}

export default async function hens(ctx) {
  return liveScreen(ctx, { title: "Hens", tab: "hens", depth: 0, paint: (snap) => {
    const c = snap.c; const flocks = liveFlocks(c); const band = sizeBand(c); const money = canRead(snap.role, "finance"); const edit = canWrite(snap.role, "flocks");
    const from30 = addDays(snap.today, -29); const month0 = `${snap.today.slice(0, 7)}-01`;
    const causes = {}; for (const d of snap.data.days || []) if (!d.deleted && d.date >= from30) for (const x of d.deaths || []) causes[x.cause] = (causes[x.cause] || 0) + (+x.n || 0);
    const meds = [...(snap.data.medicines || [])].filter((m) => !m.deleted).sort(byLatest).slice(0, 6);
    const replace = todayTasks(c).find((t) => t.key === "replace");
    const nextCount = (() => { const r = RULES.inventories[c.region || "NI"]?.birds || RULES.inventories.NI.birds; let d = `${snap.today.slice(0, 4)}-${String(r.month).padStart(2, "0")}-${String(r.day).padStart(2, "0")}`; if (d < snap.today) d = `${+snap.today.slice(0, 4) + 1}${d.slice(4)}`; return d; })();
    return html`<div class="feed-kit">${largeTitle("Hens", `${BANDS[band.key].label}${band.byHand ? " (set by you)" : ""}`)}
      ${!flocks.length ? emptyState({ sector: "layers", title: "No hens yet", body: "Add your hens — how many, and when they arrived.", action: edit ? "Add your hens" : null, actAttr: 'data-flow="flock"' }) : ""}
      ${replace ? html`<div class="info-card" style="margin-top:12px">${raw(icon("info"))}<span><b>${replace.title}</b> ${replace.sub}.</span></div>` : ""}
      ${flocks.map((f) => { const wk = ageWeeks(f, snap.today); const lay = layAvg(c, f, addDays(snap.today, -6), snap.today); const share = money && flocks.length > 1 ? flockShare(c, f, month0, snap.today) : null; const wd = eggWithheld(c, f.houseId);
        return html`<div class="card pad" style="margin-top:12px"><div class="card-head" style="padding:0">${f.name || f.breed || "Hens"}${edit ? html`<button type="button" class="text-btn" data-flow="flock" data-arg='${flowArg({ id: f.id })}'>Edit</button>` : ""}</div>
          <p class="ink-2" style="margin:2px 0 8px">${[f.breed && f.name ? f.breed : null, `${n0(aliveAt(c, f, snap.today, { end: true }))} hens`, wk != null ? `${wk} weeks old` : "age —", `arrived ${dm(f.placedDate)}`].filter(Boolean).join(" · ")}</p>
          <div class="grp-fs-line"><span>Laying this week</span><b>${lay == null ? "—" : `${n1(lay)}%`}</b></div>
          ${layLine(c, f)}
          ${wd ? html`<p class="late-ink" style="margin:8px 0 0">Don't sell eggs until ${dm(wd.until)} (${wd.product || "medicine"})</p>` : ""}
          ${share ? html`<p class="ink-2" style="margin:8px 0 0">This month: costs ${moneyText(share.costs, true)} · sales ${moneyText(share.sold, true)}</p>` : ""}</div>`; })}
      ${edit ? html`<div class="act-grid" style="margin-top:12px"><button type="button" class="btn secondary" data-flow="flock">${raw(icon("plus"))}Add hens</button><button type="button" class="btn secondary" data-flow="death">A death</button></div>` : ""}
      <div class="section">${groupLabel("Deaths", "last 30 days")}${Object.keys(causes).length ? html`<div class="list">${Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<div class="row no-lead"><span class="main"><span class="primary">${k}</span></span><span class="value">${v}</span></div>`)}</div>` : html`<div class="card pad ink-2">None in the last 30 days.</div>`}</div>
      <div class="section">${groupLabel("Medicines")}${meds.length ? html`<div class="list">${meds.map((m) => html`<div class="row no-lead"><span class="main"><span class="primary">${m.productName || "Treatment"}</span><span class="secondary">${dm(m.date)}${m.eggsOkFrom ? ` · eggs withheld until ${dm(m.eggsOkFrom)}` : ""}</span></span></div>`)}</div>` : html`<div class="card pad ink-2">No treatments recorded. Every medicine given to laying hens must be recorded, with its egg withdrawal.</div>`}
        ${canWrite(snap.role, "medicines") ? html`<button type="button" class="btn secondary" data-flow="treat" style="margin-top:12px">Record a treatment</button>` : ""}</div>
      ${band.key !== "small" ? html`<div class="section">${groupLabel("Health dates")}<div class="list">
        <div class="row no-lead"><span class="main"><span class="primary">Bird Register count</span><span class="secondary">${dm(nextCount)} — count your birds and tell DAERA</span></span></div>
        ${band.key === "large" ? flocks.map((f) => { const s = salmonella({ ...c, s: { ...c.s, smallFlock: false } }, f); return html`<button type="button" class="row no-lead" data-flow="salm" data-arg='${flowArg({ flockId: f.id })}'><span class="main"><span class="primary">Salmonella sample${flocks.length > 1 ? ` · ${f.name || ""}` : ""}</span><span class="secondary ${s.level === "late" ? "late-ink" : s.level === "due" ? "due-ink" : ""}">${s.last ? `Last ${dm(s.last.date)} · ` : ""}next by ${dm(s.due)}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`; }) : ""}
      </div></div>` : ""}
    </div>`;
  } });
}
