// The day's eggs and deaths for a small flock (design 2026-12-03): one number a flock, a death in
// two taps; cracked and used-at-home eggs optional. Saving updates that day's record, never a second.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { toast } from "../../../ui/toast.js";
import { entrySheet, numField, chipsField, dateField } from "./common.js";
import { textField } from "../../../ui/form.js";
import { liveFlocks } from "../model/hens.js";
import { DEATH_CAUSES } from "../model/content.js";
import { saveDay, addDeath } from "../save.js";

const dayOf = (snap, f, date) => (snap.data.days || []).find((d) => !d.deleted && d.flockId === f.id && d.date === date) || null;
const nameOf = (f, many) => (many ? f.name || f.breed || "Flock" : "");

/** Eggs today (and the optional extras) for every flock laying. */
export function dayLog(snap, { flockId = null, date = snap.today } = {}) {
  const flocks = liveFlocks(snap.c, date).filter((f) => !flockId || f.id === flockId); const many = flocks.length > 1;
  if (!flocks.length) { toast("Add your hens first"); return null; }
  const body = el(html`<form novalidate>${dateField("date", "Day", date)}${flocks.map((f) => { const d = dayOf(snap, f, date); return html`
    ${many ? html`<p class="form-label">${nameOf(f, true)}</p>` : ""}<div class="form-group">${numField(`eggs-${f.id}`, "Eggs collected", d && !(d.partial && !d.eggsTotal) ? d.eggsTotal : "", { step: 1 })}
    ${numField(`cracked-${f.id}`, "Cracked or dirty", d?.cracked ?? "", { step: 1, optional: true })}${numField(`used-${f.id}`, "Used at home or given away", d?.usedHome ?? "", { step: 1, optional: true })}</div>`; })}
    <div class="form-group">${textField({ name: "note", label: "Note", value: "", optional: true })}</div></form>`);
  // a different day picked: show that day's figures (or blanks), not the first day's
  const shown = (d) => ({ eggs: d && !(d.partial && !d.eggsTotal) ? d.eggsTotal : "", cracked: d?.cracked ?? "", used: d?.usedHome ?? "" });
  body.querySelector("input[name=date]")?.addEventListener("change", (e) => { const day = e.target.value; if (!day) return;
    for (const f of flocks) { const v = shown(dayOf(snap, f, day)); for (const k of ["eggs", "cracked", "used"]) { const i = body.querySelector(`input[name="${k}-${f.id}"]`); if (i) { i.value = v[k]; i.dispatchEvent(new Event("input", { bubbles: true })); } } } });
  return entrySheet({ title: "Eggs today", body, label: "Save", missing: (v) => (flocks.some((f) => v[`eggs-${f.id}`] !== "" && v[`eggs-${f.id}`] != null) ? null : "Add the eggs collected"),
    save(v, sh) { let total = 0; for (const f of flocks) { if (v[`eggs-${f.id}`] === "" || v[`eggs-${f.id}`] == null) continue; total += +v[`eggs-${f.id}`] || 0;
      saveDay(snap, { flockId: f.id, date: v.date || date, eggs: v[`eggs-${f.id}`], cracked: v[`cracked-${f.id}`], usedHome: v[`used-${f.id}`], note: v.note || undefined }); }
      sh.close(true, { force: true }); toast(`${total} eggs saved`); } });
}
/** A death or a cull: how many and why. */
export function deathSheet(snap, { flockId = null, date = snap.today } = {}) {
  const flocks = liveFlocks(snap.c, date); if (!flocks.length) { toast("Add your hens first"); return null; }
  const f0 = flocks.find((f) => f.id === flockId) || flocks[0];
  const body = el(html`<form novalidate>${flocks.length > 1 ? chipsField("flockId", "Which hens", flocks.map((f) => [f.id, f.name || f.breed || "Flock"]), f0.id) : ""}
    <div class="form-group">${numField("n", "How many", 1, { step: 1 })}${dateField("date", "Day", date)}</div>${chipsField("cause", "Cause", DEATH_CAUSES, DEATH_CAUSES[0])}</form>`);
  return entrySheet({ title: "A death", body, label: "Save", missing: (v) => (+v.n > 0 ? null : "How many?"),
    save(v, sh) { addDeath(snap, { flockId: v.flockId || f0.id, date: v.date || date, n: +v.n, cause: v.cause }); sh.close(true, { force: true }); toast(+v.n === 1 ? "Death recorded" : `${v.n} deaths recorded`); } });
}
