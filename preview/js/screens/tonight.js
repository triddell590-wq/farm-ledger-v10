// Tonight's paperwork (Tom's pick, Jan 2027): what NIFAIS hasn't been told yet, one at a time, every
// detail with its own Copy button; then the medicine page to print. The app can't send to NIFAIS
// itself (DAERA has to allow that), so this makes the typing as short as it can be.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { toast } from "../ui/toast.js";
import { listDate, plural } from "../ui/format.js";
import { session } from "../services/session.js";
import { canWrite, canRead } from "../core/policy.js";
import { todayStr } from "../core/dates.js";
import { loadSnap } from "../sectors/load.js";
import { nifaisJobs, markTold } from "../sectors/nifais-jobs.js";
import { officialDoc } from "../content/daera-ledgers.js";
import { printDoc } from "../ui/print.js";
import { META } from "../sectors/meta.js";
import { makeScreen, largeTitle, backLink, groupLabel, farmTabs, emptyState } from "./common.js";

export const NIFAIS_LOGIN = "https://www2.dardni.gov.uk/AuthWeb/auth/login/NifaisOnline/2"; // from DAERA's Online Services page, 2 Jan 2027
const KIND = { birth: "Birth", on: "Move on", off: "Move off", death: "Death" };
/** Ledgers of this farm the person fills records in for. */
export const paperLedgers = () => (session.farm()?.ledgers || []).filter((l) => canWrite(l.role, "tasks"));

async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`); return true; } catch (e) { toast("Couldn't copy. Press and hold it to copy it yourself."); return false; }
}

export default async function tonight() {
  const ledgers = paperLedgers(); const many = ledgers.length > 1;
  const body = el(html`<div>${backLink("#/farm/today", "Today")}${largeTitle("Tonight's paperwork")}<div data-out><p class="t-callout ink-3">Looking through your records…</p></div></div>`);
  const out = body.querySelector("[data-out]"); let snaps = [], jobs = [], at = 0, done = 0; const skipped = new Set(); let gone = false;
  const left = () => jobs.filter((j) => !skipped.has(j.key));

  const paint = () => {
    const list = left(); const total = jobs.length + done; const j = list[0];
    if (!j) return finish();
    at = done + skipped.size + 1;
    const missing = j.fields.filter(([, v]) => !v).map(([k]) => k.toLowerCase());
    out.replaceChildren(el(html`<div class="tn">
      <p class="tn-count">Job ${at} of ${total}</p>
      <div class="card pad tn-card"><p class="tn-kind">${KIND[j.kind]}${many ? ` · ${META[j.type].short}` : ""}</p><h2>${j.title}</h2>${j.sub ? html`<p class="ink-2 tn-sub">${j.sub}</p>` : ""}
        <p class="${j.late ? "late-ink" : "ink-2"} tn-due">${j.late ? raw(icon("alert", { size: 18 })) : ""}${j.late ? "Late. It was due" : "Due"} by ${listDate(j.due)}</p>
        <dl class="tn-fields">${j.fields.map(([k, v], i) => html`<div><dt>${k}</dt><dd>${v ? html`<span>${v}</span><button type="button" class="tn-copy" data-copy="${i}" aria-label="Copy ${k.toLowerCase()}">${raw(icon("copy", { size: 20 }))}Copy</button>` : html`<span class="late-ink">Not written down</span>`}</dd></div>`)}</dl>
        ${missing.length ? html`<a class="text-btn" href="${j.href}">Add it to the record ›</a>` : ""}</div>
      <a class="btn" href="${NIFAIS_LOGIN}" target="_blank" rel="noopener" data-nifais>Open NIFAIS</a>
      <button type="button" class="btn secondary" data-done>${raw(icon("check"))}It's on NIFAIS${list.length > 1 ? ", next one" : ""}</button>
      <button type="button" class="text-btn tn-skip" data-skip>Leave this one for now</button></div>`));
    out.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = async () => { const [k, v] = j.fields[+b.dataset.copy]; if (await copy(v, k)) b.classList.add("copied"); }));
    out.querySelector("[data-skip]").onclick = () => { skipped.add(j.key); paint(); };
    out.querySelector("[data-done]").onclick = async (e) => {
      e.currentTarget.disabled = true; const snap = snaps.find((s) => s.lid === j.lid); await markTold(snap, j, true); done++; jobs = jobs.filter((x) => x !== j); if (gone) return; paint(); scrollTo(0, 0);
      toast(`${j.title}: marked as on NIFAIS`, { action: "Undo", onAction: async () => { snaps = await load(); await markTold(snaps.find((s) => s.lid === j.lid), j, false); done--; jobs = [j, ...jobs]; if (!gone) paint(); } });
    };
  };

  const finish = () => {
    const docs = snaps.filter((s) => canRead(s.role, "medicines")).map((s) => ({ s, n: (s.data.medicines || []).filter((m) => !m.deleted && !m.notUsed && String(m.date || "") >= `${todayStr().slice(0, 4)}-01-01`).length }));
    out.replaceChildren(el(html`<div class="tn">${skipped.size ? html`<div class="warn-card">${raw(icon("clock"))}<span><b>${plural(skipped.size, "job")} left for later.</b> ${skipped.size === 1 ? "It's" : "They're"} still on your jobs list.</span></div>` : html`<div class="info-card">${raw(icon("check"))}<span><b>${done ? "That's all of it done." : "Nothing waiting for NIFAIS."}</b> ${done ? `${plural(done, "job")} marked as on NIFAIS.` : "Every birth, move and death written down here has been marked as told."}</span></div>`}
      ${skipped.size ? html`<button type="button" class="btn" data-again>Go back to ${skipped.size === 1 ? "it" : "them"}</button>` : ""}
      ${docs.length ? html`<div class="section">${groupLabel("Medicine book")}<div class="list">${docs.map(({ s, n }, i) => html`<button type="button" class="row no-lead" data-med="${i}"><span class="main"><span class="primary">Print ${many ? `the ${META[s.ledger.type].short.toLowerCase()} medicine page` : "the medicine page"}</span><span class="secondary">${n ? `${plural(n, "line")} so far in ${todayStr().slice(0, 4)}` : `Nothing yet in ${todayStr().slice(0, 4)}`}</span></span><span class="chev">${raw(icon("print"))}</span></button>`)}</div></div>` : ""}
      <div class="section">${groupLabel("For the week ahead")}<div class="list"><a class="row no-lead" href="#/farm/week-sheet"><span class="main"><span class="primary">Sheet for the kitchen wall</span><span class="secondary">What's due, what can't be sold, and room to write</span></span><span class="chev">${raw(icon("chevron"))}</span></a></div></div></div>`));
    out.querySelector("[data-again]")?.addEventListener("click", () => { skipped.clear(); paint(); });
    out.querySelectorAll("[data-med]").forEach((b) => (b.onclick = () => { const s = docs[+b.dataset.med].s; printDoc(medPage(s)); }));
  };
  const load = async () => (await Promise.all(ledgers.map((l) => loadSnap(l).catch((e) => { console.error("tonight", e); return null; })))).filter(Boolean);
  if (!ledgers.length) out.replaceChildren(el(emptyState({ iconName: "document", title: "Nothing to fill in", body: "Nobody has asked you to do this farm's records." })));
  else load().then((s) => { if (gone) return; snaps = s; jobs = s.flatMap(nifaisJobs).sort((a, b) => String(a.due).localeCompare(String(b.due))); paint(); });
  return makeScreen({ body, title: "Tonight's paperwork", chrome: farmTabs(), depth: 1, destroy: () => { gone = true; } });
}
/** This year's medicine pages, as DAERA's book has them. */
export const medPage = (s) => officialDoc(s.ledger.type, "medicine", s.data && s.ix !== undefined ? s : s.c || s, { from: `${todayStr().slice(0, 4)}-01-01` });
