// Calving (design/12 §6.6): Beef's calving sheet with dairy defaults — tag within 36 hours,
// herd register 7 days, colostrum litres + time + Brix, calf destination, new lactation.
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { textField, selectField } from "../../../ui/form.js";
import { pair, moreDetails, autoMore, rowChips } from "../../../ui/med-form.js";
import { toast } from "../../../ui/toast.js";
import { todayStr } from "../../../core/dates.js";
import { cowPickRow, entrySheet, opt, nowHM } from "./common.js";
import { recordCalving } from "../actions.js";
import { isFemale, onFarm } from "../model/cows.js";
import { fertilityOf } from "../model/fertility.js";
import { rulesFor } from "../model/duties.js";
import { cowLabel } from "../ui.js";
import { checkDate } from "../../../core/sanity.js";

export default function calvingSheet(snap, { animalId = null } = {}) {
  const R = rulesFor(snap.s);
  const row = cowPickRow(snap, { label: "Cow", ids: animalId ? [animalId] : [], filter: (a) => onFarm(a) && isFemale(a), title: "Which cow calved?", onChange: () => sire() });
  const calf = (i) => html`<div data-calf="${i}" style="margin-top:10px" ${i > 0 ? "hidden" : ""}><p class="form-label" data-calfhead ${i > 0 ? "" : "hidden"}>Calf ${i + 1}</p><div class="form-group">
    ${rowChips(`sex${i}`, "Sex", ["Heifer", "Bull"])}
    ${rowChips(`alive${i}`, "Born", [["yes", "Alive"], ["no", "Dead"]], "yes")}
    ${textField({ name: `tag${i}`, label: "Tag number", optional: true, placeholder: `Within ${R.tagHours} hours` })}
    ${selectField({ name: `dest${i}`, label: "Calf goes to", value: "Rear as replacement", options: opt(["Rear as replacement", "Sell", "Beef calf"]) })}</div></div>`;
  const body = el(html`<form novalidate class="med-form"><div class="form-group" data-cow>
      ${pair(textField({ name: "date", label: "Date", type: "date", value: todayStr() }), textField({ name: "time", label: "Time", type: "time", value: nowHM() }))}
      ${selectField({ name: "ease", label: "Calving", value: "Unassisted", options: opt(["Unassisted", "Easy pull", "Hard pull", "Vet / caesarean"]) })}
      ${rowChips("n", "Calves", [["1", "One"], ["2", "Twins"]], "1")}</div>
    ${calf(0)}${calf(1)}
    <p class="form-label">Colostrum: aim for 4 litres within 6 hours</p>
    <div class="form-group">${pair(textField({ name: "colL", label: "Litres", inputmode: "decimal", placeholder: "optional" }), textField({ name: "colTime", label: "Time fed", type: "time" }))}</div>
    ${moreDetails(html`${textField({ name: "sireText", label: "Sire", optional: true })}${textField({ name: "brix", label: "Colostrum Brix %", inputmode: "decimal", placeholder: "22 or more is good" })}`)}
    <p class="hint">${R.mode === "nifais" ? `Tag within ${R.tagHours} hours and record on NIFAIS within ${R.birthNifaisDays} days.` : `Tag within ${R.tagHours} hours, enter in the herd register within ${R.birthRegisterDays} days, register on NIFAIS within ${R.birthNifaisDays} days.`} These go on your To do list.</p></form>`);
  body.querySelector("[data-cow]").prepend(row.node);
  function sire() { const id = row.ids()[0]; const a = id && snap.ix.byId.get(id); const f = a && fertilityOf(snap.s, snap.ix, a, snap.today); const i = body.querySelector("[name=sireText]"); if (f?.lastServe?.sireText && !i.value) i.value = f.lastServe.sireText; }
  sire();
  const es = entrySheet({ title: "Calving", body, label: "Save calving",
    checks: (v) => [...checkDate(v.date, snap.today, { what: "The calving date" }), ...(+v.colL > 8 ? [`${v.colL} litres of colostrum in one feed is a lot (aim for 4).`] : [])],
    missing: (v) => (!row.ids().length ? "Choose the cow to save" : !v.sex0 || (v.n === "2" && !v.sex1) ? "Choose each calf's sex" : null),
    save(v, sh) {
      const n = v.n === "2" ? 2 : 1; const calves = [];
      for (let i = 0; i < n; i++) calves.push({ sex: v[`sex${i}`], alive: v[`alive${i}`] !== "no", tag: v[`tag${i}`], destination: v[`dest${i}`], breed: "" });
      recordCalving(snap, { damId: row.ids()[0], date: v.date, time: v.time, ease: v.ease, sireText: v.sireText, calves, colostrum: v.colL || v.colTime || v.brix ? { litres: v.colL, time: v.colTime, brix: v.brix } : null });
      sh.close(true, { force: true }); toast(`Calving saved for ${cowLabel(snap.ix.byId.get(row.ids()[0]))}. New lactation started — fresh cow checks for 21 days.`);
    } });
  const says = autoMore(body, es.form, (v) => [v.sireText ? `sire ${v.sireText}` : "sire", v.brix ? `Brix ${v.brix}%` : "colostrum Brix"]);
  es.form.onChange(() => { const twins = es.form.values().n === "2"; body.querySelector('[data-calf="1"]').hidden = !twins; body.querySelector("[data-calfhead]").hidden = !twins; });
  row.node.addEventListener("change", says);
  return es.sheet.done;
}
