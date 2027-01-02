// "Write something down" (Tom's picks, Jan 2027): say it or type it, photograph it, or do the last
// thing again. All three end on the ledger's own form, filled in, for the farmer to check and save.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { openSheet } from "./sheet.js";
import { selectField } from "./form.js";
import { loadSnap } from "../sectors/load.js";
import { parse, answer } from "../services/say.js";
import { recentTreatments } from "../services/same-again.js";
import { session } from "../services/session.js";
import { canWrite } from "../core/policy.js";
import { shortDate } from "../core/dates.js";
import { META } from "../sectors/meta.js";

const go = (sh, fn) => { sh.close(undefined, { force: true }); setTimeout(() => Promise.resolve(fn()).catch((e) => { console.error("write down", e); import("./toast.js").then((m) => m.toast("Couldn't open that. Try the list instead.")); }), 220); };
/** Ledgers a cost can go to, the whole farm's shared costs among them. */
export const payersFor = (ledgers) => { const farm = session.farms?.().find((f) => f.farmId === ledgers[0]?.farmId); return [...ledgers, farm?.space].filter((l) => l && canWrite(l.role, "finance")); };

/** ledgers: the ones this screen covers. menu: what "pick from the list" opens (the + menu). */
export default function writeDown(ledgers, { menu = null } = {}) {
  const many = ledgers.length > 1; const payers = payersFor(ledgers); let snaps = null;
  const body = el(html`<div class="write-down">
    <label class="wd-label" for="wd-say">What happened?</label>
    <textarea id="wd-say" rows="3" data-say autocapitalize="sentences" placeholder="e.g. gave 482 5 ml of Draxxin for pneumonia"></textarea>
    <p class="wd-hint">${raw(icon("mic"))}<span>Type it, or press the microphone on your keyboard and say it.</span></p>
    <button type="button" class="btn" data-work disabled>Write it down</button>
    <p class="hint late-ink" data-err role="alert" hidden></p>
    <button type="button" class="big-btn" data-photo>${raw(icon("camera"))}<span><b>Take a photo</b><small>A bill, docket, kill sheet or medicine box</small></span></button>
    <button type="button" class="text-btn wd-lib" data-library>Choose a photo I already have</button>
    <div data-again></div>
    <button type="button" class="big-btn" data-menu>${raw(icon("grid"))}<span><b>Pick from the list</b><small>Calving, weigh, move, sale and the rest</small></span></button></div>`);
  const sh = openSheet({ title: "Write something down", body, cancelText: "Close", isDirty: () => !!box.value.trim(), discardTitle: "Leave without writing it down?" });
  const box = body.querySelector("[data-say]"), work = body.querySelector("[data-work]"), err = body.querySelector("[data-err]");
  const ready = Promise.all(ledgers.map((l) => loadSnap(l).catch(() => null))).then((s) => (snaps = s.filter(Boolean)));
  box.oninput = () => { work.disabled = !box.value.trim(); err.hidden = true; };
  work.onclick = async () => {
    const text = box.value.trim(); if (!text) return; work.disabled = true; await ready; work.disabled = false;
    const p = snaps.length ? parse(text, snaps) : null; if (!p) { err.textContent = "That couldn't be worked out. Pick from the list instead."; err.hidden = false; return; }
    go(sh, () => checkSaid(p, { ledgers, snaps, payers, text }));
  };
  const photo = async (camera) => { const { pickFiles } = await import("../services/photo-image.js"); const files = await pickFiles({ camera, multiple: !camera, accept: camera ? "image/*" : "image/*,application/pdf" }); if (files.length) go(sh, () => import("./photo-first.js").then((m) => m.photoFirst(files, { ledgers, payers }))); };
  import("../services/photo-image.js"); // ready, so the camera opens on the tap itself
  body.querySelector("[data-photo]").onclick = () => photo(true); body.querySelector("[data-library]").onclick = () => photo(false);
  body.querySelector("[data-menu]").onclick = () => go(sh, () => (menu ? menu() : import("../sectors/ui.js").then((m) => m.sectorModule(ledgers[0].type)).then((mod) => mod.fab({ ledger: ledgers[0], role: ledgers[0].role, where: mod.tabs?.[0]?.id || "" }))));
  ready.then(() => {
    const list = recentTreatments(snaps); if (!list.length || !sh.el.isConnected) return;
    body.querySelector("[data-again]").replaceChildren(el(html`<div><p class="wd-label">Same again?</p><div class="list">${list.map((r, i) => html`<button type="button" class="row no-lead wd-again" data-i="${i}"><span class="main"><span class="primary">${r.product}</span>
      <span class="secondary">${[r.reason, many ? META[r.type]?.short : "", `last on ${shortDate(r.date)}`].filter(Boolean).join(" · ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div></div>`));
    body.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { const r = list[+b.dataset.i]; go(sh, () => import("./open-record.js").then((m) => m.openTreatment(ledgers.find((l) => l.id === r.lid), r, { pick: true }))); }));
  });
  return sh;
}

/** One line said or typed somewhere else (the week sheet): checked and opened the same way. False when it made no sense. */
export async function sayLine(text, ledgers) {
  const snaps = (await Promise.all(ledgers.map((l) => loadSnap(l).catch(() => null)))).filter(Boolean); const p = snaps.length ? parse(text, snaps) : null; if (!p) return null;
  return checkSaid(p, { ledgers, snaps, payers: payersFor(ledgers), text });
}

/** "I'll write down…": what was understood, what is still needed, and any question, before the form opens. */
function checkSaid(p, { ledgers, snaps, payers, text }) {
  const body = el(html`<div class="said"></div>`); const btn = el(html`<button type="button" class="btn"></button>`);
  const places = () => (["feed", "money"].includes(p.intent) ? payers : ledgers); const needPlace = () => !p.lid && !p.ask.length && places().length > 1;
  const paint = () => {
    const rows = p.rows; body.replaceChildren(el(html`<div><p class="said-text">“${text}”</p>
      ${p.ask.map((a) => html`<div class="said-ask"><b>Which ${a.said}?</b><div class="list">${a.options.map((o) => html`<button type="button" class="row no-lead" data-opt="${o.id}" data-said="${a.said}"><span class="main"><span class="primary">${o.label}</span><span class="secondary">${[o.sub, ledgers.length > 1 ? META[o.type]?.short : ""].filter(Boolean).join(" · ")}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div></div>`)}
      <p class="wd-label">I'll write down</p><dl class="said-rows">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      ${p.heard ? html`<p class="hint">You said “${p.heard}”. I took that as ${p.product}. Check it's right.</p>` : ""}
      ${p.unknown ? html`<p class="hint late-ink">No animal on the farm has ${p.unknown.join(" or ")} in its tag.</p>` : ""}
      ${needPlace() ? html`<div class="form-group">${selectField({ name: "lid", label: "Which part of the farm?", value: "", options: [{ value: "", label: "Choose" }, ...places().map((l) => ({ value: l.id, label: l.type === "farm" ? "Whole farm" : l.name }))] })}</div>` : ""}
      ${p.needed.length ? html`<p class="said-need">${raw(icon("alert"))}<span><b>Still needed:</b> ${p.needed.join(", ")}</span></p>` : html`<p class="said-ok">${raw(icon("check"))}<span>That's everything. Check it over and save.</span></p>`}
      ${p.intent === "job" ? "" : html`<button type="button" class="text-btn" data-job>No, just keep it as a job to do</button>`}</div>`));
    btn.disabled = p.ask.length > 0 || needPlace(); btn.textContent = p.ask.length ? `Choose which ${p.ask[0].said}` : needPlace() ? "Choose which part of the farm" : p.needed.length ? "Carry on and add the rest" : "Check and save";
    body.querySelectorAll("[data-opt]").forEach((b) => (b.onclick = () => { const a = p.ask.find((x) => x.said === b.dataset.said); p = answer(p, a.said, a.options.find((o) => o.id === b.dataset.opt), snaps); paint(); }));
    const s = body.querySelector("[name=lid]"); if (s) s.onchange = () => { p = { ...p, lid: s.value, type: places().find((l) => l.id === s.value)?.type }; paint(); };
    const j = body.querySelector("[data-job]"); if (j) j.onclick = () => open({ ...p, intent: "job", who: [], text });
  };
  const open = (q) => { sh.went = true; go(sh, () => import("./open-record.js").then((m) => m.openSaid([...ledgers, ...payers].find((l) => l.id === q.lid) || ledgers[0], q, { payers }))); };
  const sh = openSheet({ title: "Is this right?", body, footer: btn, isDirty: () => false });
  btn.onclick = () => open(p); paint(); return sh;
}
