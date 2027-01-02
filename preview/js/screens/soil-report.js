// Farm → Farm payment → Field plan → Read my soil report: photos or a PDF in, every field's results out.
// 1 the pages; 2 check: anything the report doesn't prove is listed first and can't be saved until it has been
// looked at; 3 save onto the fields (new fields are made for lines that aren't on the map yet).
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet } from "../ui/sheet.js";
import { textField, selectField, chipGroup, segmented, wireForm, guardButton } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { num, plural } from "../ui/format.js";
import { shortDate } from "../core/dates.js";
import { addRecord, updateRecord, softDelete } from "../services/records.js";
import { canWrite } from "../core/policy.js";
import { joinReport, toSoil, matchField, readFieldNo, FIELD_WORDS, CODE_WORDS } from "../services/soil-report.js";
import { needOf, kgToUnits, limeAcre } from "../services/field-plan.js";
import { P_INDEX, K_INDEX } from "../content/field-plan.js";

const shortNo = (no) => String(no || "").split("/").slice(2).join("/") || no || "";
const TYPE = (crop) => (/^Silage/.test(crop) ? "Silage" : /^Hay/.test(crop) ? "Hay" : /^Rough|^SRP/.test(crop) ? "Rough grazing" : "Grazing"); // SRP = species rich pasture
const SAY = { low: "below optimum", right: "optimum", high: "above optimum" };
/** The report's own squares, in the report's own colours. */
const squares = (v, colour) => html`<span class="sr-sq">${[["ph", "pH"], ["ip", "P"], ["ik", "K"], ["is", "S"]].map(([k, t]) => html`<span class="${colour[k] || "none"}"><small>${t}</small><b>${v[k] == null || v[k] === "" ? "?" : k === "ph" ? num(v[k], 1) : v[k]}</b>${SAY[colour[k]] ? html`<i class="sr-only">${SAY[colour[k]]}</i>` : ""}</span>`)}</span>`;
export const squareKey = () => html`<p class="sr-key"><span class="low">Below optimum</span><span class="right">Optimum</span><span class="high">Above</span></p>`;

let waiting = null;
/** Pages photographed from Today: the field plan opens the reader with them. */
export const giveSoilPages = (files) => { waiting = files; };
export const takeSoilPages = () => { const f = waiting; waiting = null; return f; };
export function readReport(d, paint, files = null) {
  const pages = []; let busy = 0, left = 0, shut = false;
  const body = el(html`<div><p class="sheet-lead">Your Soil Nutrient Health Scheme report</p>
    <p class="t-body" style="margin:0 0 14px">Add the pages with the <b>coloured squares</b>: the Summary Results and Section 1.1. Lay each page flat, in good light, with the whole table in the picture. If you have the report as a PDF, choose that and it does every page.</p>
    <div class="btn-col"><button type="button" class="btn secondary" data-take>${raw(icon("camera"))}Take a photo of a page</button><button type="button" class="btn secondary" data-pick>${raw(icon("document"))}Choose photos or a PDF</button></div>
    <div data-pages style="margin-top:14px" aria-live="polite"></div></div>`);
  const btn = el(html`<button type="button" class="btn">Check the results</button>`);
  const sh = openSheet({ title: "Read my soil report", body, footer: btn, isDirty: () => pages.length > 0, discardTitle: "Discard this report?", onClose: () => { shut = true; } });
  const good = () => pages.filter((p) => p.rows); const joined = () => joinReport(good());
  const show = () => {
    const r = joined(), n = r.rows.length, notes = pages.filter((p) => p.none).length, bad = pages.filter((p) => p.error); const now = pages.find((p) => p.step != null && !p.rows && !p.none && !p.error);
    body.querySelector("[data-pages]").replaceChildren(el(html`<div>
      ${busy ? html`<div class="sr-go" role="status"><b>Reading page ${pages.length - left + 1} of ${pages.length}</b><span class="sr-bar"><i style="width:${Math.round(((pages.length - left + (now?.step || 0)) / Math.max(1, pages.length)) * 100)}%"></i></span><span>Keep the app open. It takes a few seconds a page.</span></div>` : ""}
      ${n ? html`<div class="fp-ans"><b>${raw(icon("check"))}${plural(n, "field")} read</b><span>${[r.missing.det ? `Section 1.1 is missing for ${r.missing.det === n ? "them" : plural(r.missing.det, "field")}. Add it for the lime and fertiliser advice.` : "", r.missing.sum ? `The Summary Results are missing for ${r.missing.sum === n ? "them" : plural(r.missing.sum, "field")}. Add them and the two can be checked against each other.` : ""].filter(Boolean).join(" ") || "Both sets of results are in, and have been checked against each other."}</span></div>` : ""}
      ${bad.length || (notes && !busy && !n) ? html`<div class="warn-card" style="margin-top:10px">${raw(icon("alert"))}<span>${bad.length ? bad[0].error : "No results table was found. Take it again straight above the page, with the whole table in the picture."}</span></div>` : ""}
      ${good().length ? html`<div class="list" style="margin-top:12px">${good().map((p) => html`<div class="row no-lead"><span class="main"><span class="primary">${p.layout === "sum" ? "Summary Results" : "Section 1.1"}</span><span class="secondary">${plural(p.rows.length, "field")}</span></span><button type="button" class="text-btn" data-drop="${pages.indexOf(p)}" aria-label="Remove this page">Remove</button></div>`)}</div>` : ""}
      ${notes && (n || busy) ? html`<p class="hint">${plural(notes, "page")} with no results table ${notes === 1 ? "was" : "were"} passed over. That's right for the letter and the notes. If one was a results page, take it again.</p>` : ""}</div>`));
    btn.disabled = !!busy || !n; btn.textContent = busy ? "Reading…" : n ? "Check the results" : "Add a page first";
  };
  const read = async (files) => {
    if (!files.length) return; busy++; show();
    try {
      const { pagesOf, readSoilPage } = await import("../services/soil-photo.js");
      for (const f of files) {
        let got = []; try { got = await pagesOf(f); } catch (e) { console.warn("soil report file", e); }
        if (!got.length) { pages.push({ error: "That PDF has no photographed pages in it, so it can't be read. Print it or open it on another screen, and take photos of the pages." }); show(); continue; }
        const mine = got.map(() => ({ step: 0 })); pages.push(...mine); left += mine.length; show();
        for (const [i, p] of mine.entries()) { // one at a time: a phone hasn't the memory for more
          if (shut) return;
          try { Object.assign(p, await readSoilPage(got[i], { onStep: (s) => { p.step = s; show(); } })); }
          catch (e) { console.warn("soil report page", e); p.error = navigator.onLine === false ? "The reader needs signal the first time it's used." : "One page couldn't be opened. Try it again."; }
          got[i] = null; left--; show();
        }
      }
    } finally { busy--; show(); }
  };
  const pick = async (camera) => { const { pickFiles } = await import("../services/photo-image.js"); read(await pickFiles({ camera, multiple: !camera, accept: camera ? "image/*" : "image/*,application/pdf" })); };
  body.querySelector("[data-take]").onclick = () => pick(true); body.querySelector("[data-pick]").onclick = () => pick(false);
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-drop]"); if (b && !busy) { pages.splice(+b.dataset.drop, 1); show(); } });
  btn.onclick = () => { const r = joined(); sh.close(true, { force: true }); setTimeout(() => checkReport(d, r, paint), 300); };
  show(); if (files) read(files);
}

/** Everything that was read, before any of it is saved. */
export function checkReport(d, { rows, header }, paint) {
  const mine = d.fields.filter((f) => canWrite(f.ledger.role, "fields")); const H = { ...header };
  const state = rows.map((r) => ({ r, v: { ...r.v }, check: [...r.check], to: matchField(r.v.field, mine)?.id || "new" }));
  const used = (x) => state.some((y) => y !== x && y.to === x.to && y.to !== "new" && y.to !== "out");
  const open = (x) => x.to !== "out" && (x.check.length > 0 || used(x) || (x.to === "new" && !x.v.field));
  const nameOf = (x) => (x.v.field ? shortNo(x.v.field) : "Number not read"); const put = (x) => (x.to === "out" ? "Left out" : x.to === "new" ? "New field" : `Goes on ${mine.find((f) => f.id === x.to)?.name}`);
  const body = el(html`<div></div>`); const btn = el(html`<button type="button" class="btn">Save</button>`);
  const advice = (v) => [v.lime > 0 ? `Lime ${num(limeAcre(v.lime), 1)} t an acre` : "", v.env ? `Code ${v.env.replace(/,/g, ", ")}` : ""].filter(Boolean).join(" · ");
  const line = (x) => html`<button type="button" class="row no-lead sr-row" data-line="${state.indexOf(x)}"><span class="main"><span class="fp-head"><span class="primary">${nameOf(x)}</span><span class="sr-to">${put(x)}</span></span>${squares(x.v, x.r.colour)}
    <span class="secondary ${open(x) ? "due-ink" : ""}">${x.check.length ? `Tap to check: ${x.check.map((k) => FIELD_WORDS[k]).join(", ")}` : used(x) ? "Two lines are going on this field. Tap to choose" : advice(x.v)}</span></span></button>`;
  const show = () => {
    const look = state.filter(open), ok = state.filter((x) => !open(x)); const go = state.filter((x) => x.to !== "out"); const loose = mine.filter((f) => !state.some((x) => x.to === f.id) && !f.fieldNo); const fresh = go.filter((x) => x.to === "new").length;
    body.replaceChildren(el(html`<div><div class="fp-ans ${look.length ? "due" : ""}"><b>${raw(icon(look.length ? "alert" : "check"))}${look.length ? `${plural(look.length, "field")} to check` : `All ${plural(state.length, "field")} read`}</b><span>${look.length ? `The other ${state.length - look.length} agree with themselves everywhere they're printed.` : "Every figure agrees with its index and the colour of its square."}</span></div>
      <div class="form-group" style="margin-top:12px">${textField({ name: "date", label: "Samples reached the lab", type: "date", value: H.received || H.reported || "" })}</div>
      ${loose.length && fresh ? html`<p class="hint">You already have ${loose.slice(0, 4).map((f) => f.name).join(", ")}${loose.length > 4 ? ` and ${loose.length - 4} more` : ""} in the app with no field number. Tap a line to put it on one of them, so it isn't added twice.</p>` : ""}
      ${squareKey()}
      ${look.length ? html`<h2 class="group-label">Check these against the paper</h2><div class="list">${look.map(line)}</div>` : ""}
      ${ok.length ? html`<h2 class="group-label" style="margin-top:${look.length ? 18 : 0}px">${look.length ? "Read and checked" : "Your fields"}</h2><div class="list">${ok.map(line)}</div>` : ""}
      ${fresh ? html`<p class="hint">New fields have no acres yet. Draw them on the map and the app works the acres out.</p>` : ""}</div>`));
    const fm = wireForm(body.firstElementChild); const miss = () => (look.length ? `${plural(look.length, "field")} still to check` : !go.length ? "Nothing to save" : !fm.values().date ? "Add the date" : fm.values().date > d.today ? "That date hasn't come yet" : null);
    fm.onChange(() => { H.received = fm.values().date; guardButton(btn, `Save ${plural(go.length, "field")}`, miss); }); guardButton(btn, `Save ${plural(go.length, "field")}`, miss);
  };
  const sh = openSheet({ title: "Check the results", body, footer: btn, isDirty: () => true, discardTitle: "Discard this report?" });
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-line]"); if (b) lineSheet(state[+b.dataset.line], mine, show); });
  btn.onclick = () => {
    const go = state.filter((x) => x.to !== "out"); if (state.some(open) || !go.length || !H.received) return; btn.disabled = true; const made = []; let kept = 0;
    for (const x of go) {
      const soil = toSoil({ v: x.v }, H); const f = mine.find((y) => y.id === x.to);
      if (!f) { made.push(addRecord(d.farm.space.id, "fields", { name: shortNo(x.v.field), fieldNo: x.v.field, acreage: 0, type: TYPE(x.v.crop || ""), description: "", soil })); continue; }
      if (f.soil?.date > soil.date) { kept++; continue; } // a newer result is never written over
      updateRecord(f.ledger.id, "fields", f, { soil, fieldNo: x.v.field || f.fieldNo || "" });
    }
    sh.close(true, { force: true }); setTimeout(paint, 200);
    toast(`${plural(go.length - kept, "soil result")} saved${kept ? `. ${plural(kept, "field")} already had a newer one` : ""}`, made.length ? { action: "Undo new fields", duration: 7000, onAction: () => { made.forEach((id) => softDelete(d.farm.space.id, "fields", id)); setTimeout(paint, 200); } } : undefined);
  };
  show();
}

/** One field off the report, to put right against the paper. What needs looking at comes first. */
function lineSheet(x, mine, done) {
  const v = x.v, bad = new Set(x.check); const V = (k) => (v[k] == null ? "" : v[k]);
  const idx = (k, label, list) => html`<div class="need" data-need="${k}"><h2 class="group-label">${label}</h2>${chipGroup(k, list.map((i) => ({ value: i, label: i })), v[k] ? [String(v[k])] : [], { multi: false })}</div>`;
  const text = (k, label, o = {}) => textField({ name: k, label, value: V(k), inputmode: "decimal", ...o });
  const PARTS = { field: () => html`<div class="form-group">${textField({ name: "field", label: "Field number", value: V("field"), placeholder: "e.g. 5/021/134/3" })}</div>`, ip: () => idx("ip", "P index", P_INDEX), ik: () => idx("ik", "K index", K_INDEX), is: () => idx("is", "S index", ["0", "1", "2", "3", "4", "5"]) };
  const NUMS = { ph: "pH", p: "P, mg/l", k: "K, mg/l", s: "S, mg/l", mg: "Mg, mg/l", ca: "Ca, mg/l", som: "SOM, %", lime: "Lime, t/ha", p2o5: "P2O5, kg/ha", k2o: "K2O, kg/ha", so3: "SO3, kg/ha" };
  const nums = (keys) => { const out = []; for (let i = 0; i < keys.length; i += 2) out.push(html`<div class="pair">${keys.slice(i, i + 2).map((k) => text(k, NUMS[k], { optional: ["lime", "p2o5", "k2o", "so3"].includes(k) }))}</div>`); return out.length ? html`<div class="form-group">${out}</div>` : ""; };
  const ground = () => html`<div style="margin:10px 0">${segmented("ground", [{ value: "MED", label: "Ordinary ground" }, { value: "PEATY", label: "Peaty ground" }], /PEAT|ORGANIC/.test(v.ground || "") ? "PEATY" : "MED")}</div>`;
  const other = () => html`<div class="form-group">${bad.has("crop") ? textField({ name: "crop", label: "Crop it's going into", value: V("crop") }) : ""}${bad.has("env") ? textField({ name: "env", label: "Environment codes", value: V("env"), optional: true }) : ""}</div>`;
  const first = ["field", "ip", "ik", "is"].filter((k) => bad.has(k)), nFirst = Object.keys(NUMS).filter((k) => bad.has(k)); const rest = ["field", "ip", "ik"].filter((k) => !bad.has(k)), nRest = Object.keys(NUMS).filter((k) => !bad.has(k) && (v[k] != null || k === "ph"));
  const b = el(html`<form novalidate>${squares(v, x.r.colour)}
    ${bad.size ? html`<p class="hint" style="margin:10px 4px">These weren't clear, or didn't agree. Copy them from the paper.</p>${first.map((k) => PARTS[k]())}${nums(nFirst)}${bad.has("ground") ? ground() : ""}${bad.has("crop") || bad.has("env") ? other() : ""}` : ""}
    <div class="form-group" style="margin-top:14px">${selectField({ name: "to", label: "Put it on", value: x.to, options: [{ value: "new", label: "A new field" }, ...mine.map((f) => ({ value: f.id, label: f.name })), { value: "out", label: "Leave it out" }] })}</div>
    ${v.env ? html`<div class="info-card" style="margin-top:12px">${raw(icon("info"))}<span>${CODE_WORDS(v.env)}</span></div>` : ""}
    <details style="margin-top:12px" ${raw(bad.size ? "" : "open")}><summary class="text-btn">Everything else on this line</summary>${rest.map((k) => PARTS[k]())}${nums(nRest)}${bad.has("ground") ? "" : ground()}</details></form>`);
  const fm = wireForm(b); const btn = el(html`<button type="button" class="btn">This is right</button>`);
  const miss = () => { const n = fm.values(); return n.to === "out" ? null : !readFieldNo(n.field) ? "Add the field number, like 5/021/134/3" : !n.ip ? "Choose the P index" : !n.ik ? "Choose the K index" : !(+n.ph >= 3.5 && +n.ph < 9) ? "Check the pH" : Object.keys(NUMS).some((k) => n[k] !== undefined && n[k] !== "" && !(+n[k] >= 0)) ? "One of the figures isn't a number" : null; };
  fm.onChange(() => guardButton(btn, "This is right", miss)); guardButton(btn, "This is right", miss);
  const start = JSON.stringify(fm.values()); const sh = openSheet({ title: x.v.field ? shortNo(x.v.field) : "Check this field", body: b, footer: btn, isDirty: () => JSON.stringify(fm.values()) !== start });
  btn.onclick = () => {
    const n = fm.values(); for (const k of Object.keys(NUMS)) if (n[k] !== undefined) v[k] = n[k] === "" ? "" : +n[k];
    for (const k of ["ip", "ik", "is"]) if (n[k]) v[k] = n[k]; if (n.to !== "out") v.field = readFieldNo(n.field); v.ground = n.ground === "PEATY" ? "PEATY" : /PEAT|ORGANIC/.test(v.ground || "") || !v.ground ? "MED" : v.ground; if (n.crop !== undefined) v.crop = n.crop; if (n.env !== undefined) v.env = String(n.env).toUpperCase().match(/[A-H]\d?/g)?.join(",") || "";
    const was = x.to; x.to = n.to; if (was === "new" && n.to === "new") x.to = matchField(v.field, mine)?.id || "new"; x.check = [];
    x.r.colour = Object.fromEntries(Object.entries(x.r.colour).map(([k, c]) => [k, c ? (k === "ph" ? c : (needOf({ soil: { p: v.ip, k: v.ik } }, k === "ip" ? "p" : "k") || c).replace("plenty", "high")) : c]).map(([k, c]) => (k === "is" ? [k, +v.is < 3 ? "low" : v.is === "3" ? "right" : x.r.colour.is && "high"] : [k, c])));
    sh.close(true, { force: true }); done();
  };
}

/** What the report says about one field, in full, for its soil pop-up. */
export function reportDetail(s) {
  if (!s?.lab && !s?.advice) return ""; const a = s.advice || {}; const un = (kg) => (kg == null ? null : kg === 0 ? "none" : `${num(kgToUnits(kg))} units an acre (${num(kg)} kg/ha)`);
  const list = [["Advised lime", a.lime == null ? null : a.lime === 0 ? "none" : `${num(limeAcre(a.lime), 1)} t an acre (${num(a.lime, 1)} t/ha)`], ["Advised phosphate (P2O5)", un(a.p2o5)], ["Advised potash (K2O)", un(a.k2o)], ["Advised sulphur (SO3)", un(a.so3)], ["Advice is for", a.crop || null], ["Phosphorus (P)", s.pMg != null ? `${num(s.pMg, 1)} mg/l` : null], ["Potassium (K)", s.kMg != null ? `${num(s.kMg, 1)} mg/l` : null], ["Sulphur (S)", s.sMg != null ? `${num(s.sMg, 1)} mg/l${s.s ? `, index ${s.s}` : ""}` : null], ["Magnesium (Mg)", s.mgMg != null ? `${num(s.mgMg)} mg/l` : null], ["Calcium (Ca)", s.caMg != null ? `${num(s.caMg)} mg/l` : null], ["Organic matter", s.som != null ? `${num(s.som, 1)}%` : null], ["Lab number", s.lab || null]].filter(([, x]) => x != null);
  return html`<details class="sr-all"><summary class="text-btn">Everything on the report</summary><div class="list">${list.map(([k, x]) => html`<div class="row no-lead"><span class="main"><span class="secondary">${k}</span><span class="primary">${x}</span></span></div>`)}</div>
    <p class="hint">The phosphate figure is the full one for that crop. Slurry has to come off it, and the app holds the plan to DAERA's lower limit where that applies to your farm.${s.reportNo ? ` Report ${s.reportNo}, samples in ${shortDate(s.date)}.` : ""}</p></details>`;
}
