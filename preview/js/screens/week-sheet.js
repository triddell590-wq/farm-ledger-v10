// The sheet for the kitchen wall (Tom's pick, Jan 2027): printed once a week. One side to read (what's
// due, what can't be sold), one side to write on. On Sunday it is photographed and typed up line by
// line with the photo in view: handwriting can't be read reliably, so the app never pretends it can.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { toast } from "../ui/toast.js";
import { shortDate, todayStr } from "../core/dates.js";
import { loadSnap } from "../sectors/load.js";
import { sectorModule } from "../sectors/ui.js";
import { stopsOf } from "../sectors/dont-sell.js";
import { weekPlan } from "../sectors/week-plan.js";
import { todaysTasks } from "../services/tasks.js";
import { session } from "../services/session.js";
import { printView } from "../ui/print.js";
import { META } from "../sectors/meta.js";
import { paperLedgers } from "./tonight.js";
import { makeScreen, largeTitle, backLink, groupLabel, farmTabs, emptyState } from "./common.js";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (d) => DAY[new Date(`${d}T12:00:00`).getDay()];
const ROWS = 14;
/** The printed page: A4, on its side. */
export function sheetHtml(plan, { farm = "", many = false } = {}) {
  const tag = (t) => (many && META[t] ? ` (${META[t].short})` : "");
  return html`<div class="wk"><div class="ph"><b>${farm || "Farm"}: week of ${shortDate(plan.from)} to ${shortDate(plan.to)}</b><span>Farm Ledger</span></div>
    <div class="wk-two"><div><h3>Write here. Photo it on Sunday</h3><table class="wk-write"><colgroup><col style="width:16mm"><col style="width:34mm"><col></colgroup><thead><tr><th>Day</th><th>Tag</th><th>What happened (calved, dosed, moved, died…)</th></tr></thead><tbody>${Array.from({ length: ROWS }, () => html`<tr><td></td><td></td><td></td></tr>`)}</tbody></table></div>
    <div><h3>Due this week</h3>${plan.due.length ? html`<table><tbody>${plan.due.map((t) => html`<tr><td class="wk-day">${t.late ? "Late" : dayName(t.day)}</td><td>${t.title}${tag(t.type)}</td></tr>`)}</tbody></table>${plan.more ? html`<p>And ${plan.more} more in the app.</p>` : ""}` : html`<p>Nothing due.</p>`}
      <h3>Under withdrawal: don't sell</h3>${plan.stops.length ? html`<table><tbody>${plan.stops.slice(0, 14).map((s) => html`<tr><td><b>${s.name}${s.kind === "milk" ? " (milk)" : s.kind === "eggs" ? " (eggs)" : ""}</b></td><td>${s.say || `until the end of ${dayName(s.until)} ${shortDate(s.until)}`}</td></tr>`)}</tbody></table>${plan.stops.length > 14 ? html`<p>And ${plan.stops.length - 14} more in the app.</p>` : ""}` : html`<p>Nothing, as of ${shortDate(plan.from)}.</p>`}</div></div></div>`;
}

export default async function weekSheet() {
  const ledgers = paperLedgers(); let gone = false, url = null, n = 0;
  const body = el(html`<div>${backLink("#/farm/more", "More")}${largeTitle("Sheet for the kitchen wall")}<div data-out></div></div>`); const out = body.querySelector("[data-out]");
  if (!ledgers.length) { out.append(el(emptyState({ iconName: "document", title: "Nothing to fill in", body: "Nobody has asked you to do this farm's records." }))); return makeScreen({ body, title: "Week sheet", chrome: farmTabs(), depth: 1 }); }
  const plan = (async () => {
    const mods = await Promise.all(ledgers.map((l) => sectorModule(l.type)));
    const tasks = [...await todaysTasks(ledgers), ...(await Promise.all(ledgers.map((l, i) => (mods[i].tasks ? mods[i].tasks(l).catch(() => []) : [])))).flat()];
    const stops = (await Promise.all(ledgers.map((l) => loadSnap(l).then((s) => (s ? stopsOf(s) : []))))).flat();
    return weekPlan({ tasks, stops, today: todayStr() });
  })();
  const start = () => {
    out.replaceChildren(el(html`<div><ol class="wk-how"><li><b>Print it</b> and pin it up.</li><li><b>Write on it</b> through the week: the day, the tag, what happened.</li><li><b>On Sunday, photo it</b> and type it up with the photo in front of you.</li></ol>
      <button type="button" class="btn" data-print disabled>${raw(icon("print"))}Print this week's sheet</button>
      <button type="button" class="btn secondary" data-photo>${raw(icon("camera"))}Photo a filled-in sheet</button>
      <div class="section">${groupLabel("How it looks")}<div class="wk-see"><div class="print-view" data-see><p>Working it out…</p></div></div></div></div>`));
    plan.then((p) => {
      if (gone) return; const sheet = () => el(sheetHtml(p, { farm: session.farm()?.farmName || "", many: ledgers.length > 1 }));
      const see = out.querySelector("[data-see]"); if (see) { see.replaceChildren(sheet()); see.style.width = "1032px"; see.style.zoom = String(Math.min(1, see.parentElement.clientWidth / 1064)); } const b = out.querySelector("[data-print]"); if (b) { b.disabled = false; b.onclick = () => printView(sheet(), "", `Week of ${shortDate(p.from)}`); }
    }).catch((e) => { console.error("week sheet", e); out.querySelector("[data-see]")?.replaceChildren(el(html`<p>Couldn't work out the week. Open this page again.</p>`)); });
    import("../services/photo-image.js");
    out.querySelector("[data-photo]").onclick = async () => { const { pickFiles } = await import("../services/photo-image.js"); const [f] = await pickFiles({ camera: true, multiple: false }); if (f && !gone) { url && URL.revokeObjectURL(url); url = URL.createObjectURL(f); n = 0; typeUp(); } };
  };
  const typeUp = () => {
    out.replaceChildren(el(html`<div class="wk-type"><div class="wk-photo" tabindex="0" aria-label="Your sheet. Scroll to move around it"><img alt="Your filled-in sheet" src="${url}"></div>
      <button type="button" class="text-btn" data-size>Make it bigger</button>
      <label class="wd-label" for="wk-say" data-which>What does the first line say?</label><textarea id="wk-say" rows="2" data-say autocapitalize="sentences" placeholder="e.g. Tuesday 482 calved, bull calf"></textarea>
      <p class="wd-hint">${raw(icon("mic"))}<span>Type it, or press the microphone on your keyboard and read it out. Start with the day.</span></p>
      <button type="button" class="btn" data-go disabled>Write it down</button><button type="button" class="btn secondary" data-end>That's the whole sheet</button><ol class="wk-typed" data-typed aria-label="Lines typed up" hidden></ol></div>`));
    const box = out.querySelector("[data-say]"), go = out.querySelector("[data-go]"); box.oninput = () => (go.disabled = !box.value.trim());
    out.querySelector("[data-size]").onclick = (e) => { const big = out.querySelector(".wk-photo").classList.toggle("big"); e.currentTarget.textContent = big ? "Make it smaller" : "Make it bigger"; };
    go.onclick = async () => { const text = box.value.trim(); go.disabled = true; const sh = await (await import("../ui/write-down.js")).sayLine(text, ledgers); go.disabled = false; if (!sh) return toast("That couldn't be worked out. Try saying it another way.");
      sh.done.then(() => { if (!sh.went) return; n++; out.querySelector("[data-typed]").append(el(html`<li>${text}</li>`)); out.querySelector("[data-typed]").hidden = false; box.value = ""; go.disabled = true; out.querySelector("[data-which]").textContent = "What does the next line say?"; }); };
    out.querySelector("[data-end]").onclick = () => { URL.revokeObjectURL(url); url = null; start(); toast(n ? "Sheet done. Put the paper one somewhere safe." : "Nothing typed up"); };
  };
  start();
  return makeScreen({ body, title: "Week sheet", chrome: farmTabs(), depth: 1, destroy: () => { gone = true; if (url) URL.revokeObjectURL(url); } });
}
