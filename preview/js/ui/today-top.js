// The top of every Today screen (Tom's pick, Jan 2027): one red line for anything that can't be
// sold, then three big buttons. "Jobs for today" opens the jobs and warnings in place, under the
// button; what is late is said on the button itself, so nothing urgent is hidden behind it.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { openSheet } from "./sheet.js";
import { listDate } from "./format.js";
import { stopWords, stopsOf } from "../sectors/dont-sell.js";
import { canFind } from "./find-animal.js";
import { canWrite } from "../core/policy.js";
import { nowCount } from "../services/today-rules.js";
import { META } from "../sectors/meta.js";
import { nifaisJobs } from "../sectors/nifais-jobs.js";

const OPEN = new Set(); // which screens have their jobs open, so a redraw or coming back keeps it

/**
 * key: this screen. write / find: what the buttons do (left out when the person can't).
 * Returns { node, panel, set({ jobs, late, notes, stops, checking }) }.
 */
export function todayTop({ key, write, find, findLabel = "Find an animal" }) {
  const node = el(html`<div class="today-top">
    <button type="button" class="stop-line" data-stop hidden>${raw(icon("alert"))}<span><b data-stop-say></b><small>Tap to see which, and until when</small></span>${raw(icon("chevron"))}</button>
    <button type="button" class="big-btn main" data-jobs aria-expanded="false">${raw(icon("check"))}<span><b data-jobs-say>Jobs for today</b><small data-jobs-sub hidden></small></span>${raw(icon("down"))}</button>
    <div class="jobs-panel" data-jobs-panel hidden></div>
    ${write ? html`<button type="button" class="big-btn" data-write>${raw(icon("edit"))}<span><b>Write something down</b></span></button>` : ""}
    ${find ? html`<button type="button" class="big-btn" data-find>${raw(icon("search"))}<span><b>${findLabel}</b></span></button>` : ""}
  </div>`);
  const q = (s) => node.querySelector(s); const panel = q("[data-jobs-panel]"); const jb = q("[data-jobs]"); let stops = [];
  const show = (open) => { panel.hidden = !open; jb.setAttribute("aria-expanded", String(open)); if (open) OPEN.add(key); else OPEN.delete(key); };
  show(OPEN.has(key));
  jb.onclick = () => show(panel.hidden);
  if (write) q("[data-write]").onclick = write;
  if (find) q("[data-find]").onclick = find;
  q("[data-stop]").onclick = () => stopSheet(stops);
  return {
    node, panel,
    set({ jobs = 0, late = 0, notes = 0, stops: s, paper, checking = false }) {
      q("[data-jobs-say]").textContent = checking ? "Jobs for today" : jobs ? `Jobs for today: ${jobs}` : "No jobs today";
      const sub = checking ? "Checking the farm…" : [late ? `${late} late` : "", notes ? `${notes} ${notes === 1 ? "thing" : "things"} to know` : ""].filter(Boolean).join(" · ");
      const line = q("[data-jobs-sub]"); line.textContent = sub; line.hidden = !sub; jb.classList.toggle("has-late", late > 0);
      if (paper != null) { // what NIFAIS hasn't been told: with the jobs by day, in plain view from tea time
        node.querySelector("[data-paper]")?.remove();
        if (paper) { const a = el(html`<a class="paper-line" href="#/farm/tonight" data-paper>${raw(icon("edit"))}<span><b>Tonight's paperwork: ${paper}</b><small>${paper === 1 ? "One thing" : `${paper} things`} NIFAIS hasn't been told yet</small></span>${raw(icon("chevron"))}</a>`); if (new Date().getHours() >= 17) node.append(a); else panel.prepend(a); }
      }
      if (s) { stops = s; q("[data-stop]").hidden = !s.length; q("[data-stop-say]").textContent = `Don't sell: ${stopWords(s)}`; }
    },
  };
}

/** A ledger home's top, from its snapshot and what the home already worked out. Moves the jobs and
 *  warnings (els) into the panel. */
export function homeTop(snap, { tasks = [], alerts = [], els = [], stops = stopsOf(snap) } = {}) {
  const t = todayTop({
    key: snap.lid,
    write: canWrite(snap.role, "tasks") ? () => import("./write-down.js").then((m) => m.default([snap.ledger])) : null,
    find: canFind([snap.ledger]).length ? () => import("./find-animal.js").then((m) => m.findSheet([snap.ledger])) : null,
  });
  t.panel.append(...els.filter(Boolean)); t.set({ ...counts(tasks, alerts, snap.today), stops, paper: canWrite(snap.role, "tasks") ? paperCount(snap) : 0 });
  return t;
}
export const paperCount = (snap) => { try { return nifaisJobs(snap).length; } catch (e) { console.warn("paperwork", e); return 0; } };
/** What the jobs button says: a late warning is a job to do; the rest are things to know. */
export function counts(tasks, alerts, today) {
  const lateA = alerts.filter((a) => a.level === "late").length;
  return { jobs: nowCount(tasks, today) + lateA, late: lateA + tasks.filter((t) => !t.done && t.due && t.due < today).length, notes: alerts.length - lateA };
}

export function stopSheet(stops) {
  const many = new Set(stops.map((s) => s.type)).size > 1;
  const body = el(html`<div><p style="margin:0 0 12px">A medicine given to these hasn't cleared yet.</p><div class="list">${[...stops].sort((a, b) => String(a.until || "").localeCompare(String(b.until || ""))).map((s) => html`<a class="row no-lead" href="${s.href}"><span class="main"><span class="primary">${s.name}${s.kind === "milk" ? " (milk)" : s.kind === "eggs" ? " (eggs)" : ""}</span>
    <span class="secondary">${[s.say || `Don't sell until the end of ${listDate(s.until)}`, s.what, many ? META[s.type]?.short : ""].filter(Boolean).join(" · ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`)}</div></div>`);
  const sh = openSheet({ title: "Don't sell yet", body, cancelText: "Done" });
  body.addEventListener("click", (e) => { if (e.target.closest("a")) sh.close(undefined, { force: true }); });
}
