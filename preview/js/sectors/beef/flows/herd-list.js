// Read a NIFAIS herd list ("Herd Animal Details"): a photo of each page, or the text pasted in.
// 1 the pages, counted against the list's own Animal Count; 2 check: anything the app couldn't
// prove is left unticked until it has been looked at; 3 save: new cattle added, and gaps filled on
// cattle already in the herd (nothing already typed in is ever overwritten).
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { openSheet } from "../../../ui/sheet.js";
import { textField, selectField } from "../../../ui/form.js";
import { toast } from "../../../ui/toast.js";
import { shortDate } from "../../../core/dates.js";
import { entrySheet, opt } from "./common.js";
import { importHerdList, softDelete } from "../actions.js";
import { onFarm } from "../model/animals.js";
import { parseTag, normTag, tagParts, breedName, colourName, sexCode, DAERA_BREEDS, DAERA_COLOURS, breedCode } from "../model/tags.js";
import { parseListText, joinPages, checkList, toAnimal, compareAnimal, headOf, FIELD_WORDS } from "../model/herd-list.js";
import { parseHerdList } from "../model/docket.js";

const cattle = (n) => (n === 1 ? "1 animal" : `${n} cattle`);
/** Lists in the older one-line layouts (v9's reader): fewer details, all to be looked at. */
const oldRows = (text) => parseHerdList(text).map((r) => ({ tag: parseTag(r.tag)?.formatted || r.tag, dob: r.dob, sexCode: sexCode(r.sex), breed: breedCode(r.breed), colour: "", damTag: "", sireText: "", inDate: "", status: "", bvd: "", fqas: "", progeny: "", residencies: null, old: true, check: parseTag(r.tag)?.valid ? [] : ["tag"] }));

export default function herdListSheet(snap, { files = null } = {}) {
  const pages = []; let busy = 0, next = 1;
  const body = el(html`<div data-sector="beef"><p class="hint" style="margin-top:0">Take one photo of each page of your NIFAIS herd list, in order. Lay it flat in good light with the whole table in the picture.</p>
    <div class="btn-col"><button type="button" class="btn secondary" data-take>${raw(icon("camera"))}Take a photo of a page</button><button type="button" class="btn secondary" data-pick>Choose photos</button></div>
    <div data-pages style="margin-top:12px" aria-live="polite"></div>
    <details style="margin-top:12px"><summary class="text-btn">Or paste the list as text</summary><div class="form-group" style="margin-top:8px"><div class="field stacked"><label for="hl-text">Text copied from NIFAIS Online</label><textarea id="hl-text" rows="6" data-text></textarea></div></div></details></div>`);
  const btn = el(html`<button type="button" class="btn">Check the cattle</button>`);
  const sh = openSheet({ title: "Read a herd list", body, footer: btn, isDirty: () => pages.length > 0, discardTitle: "Discard this herd list?" });
  const good = () => pages.filter((p) => p.rows);
  const all = () => checkList(joinPages(good()), snap.today); const count = () => Math.max(0, ...good().map((p) => p.count || 0));
  const paint = () => {
    const n = all().length, of = count();
    body.querySelector("[data-pages]").replaceChildren(el(html`<div>${pages.length ? html`<div class="list">${pages.map((p, i) => html`<div class="row no-lead"><span class="main"><span class="primary">Page ${i + 1}</span><span class="secondary">${p.rows ? `${cattle(p.rows.length)} read${p.cutOff ? ". The side of the table is out of the picture. Remove this page and take it again" : ""}` : p.error || `Reading… ${Math.round((p.step || 0) * 100)}%`}</span></span>${p.rows || p.error ? html`<button type="button" class="icon-btn" data-drop="${p.no}" aria-label="Remove page ${i + 1}">${raw(icon("close"))}</button>` : ""}</div>`)}</div>` : ""}
      ${n && !busy ? html`<p class="t-callout" data-count style="margin:10px 0 0"><b>${of ? `${n} of ${of} cattle read` : `${cattle(n)} read`}</b>${of && n < of ? " · add the next page" : of && n === of ? " · that's the whole list" : ""}</p>` : ""}</div>`));
    btn.disabled = !!busy; btn.textContent = busy ? "Reading…" : "Check the cattle";
  };
  let chain = Promise.resolve();
  const read = (files) => { for (const f of files) {
    const p = { no: next++, step: 0 }; pages.push(p); busy++; paint();
    chain = chain.then(async () => { // one at a time: a phone hasn't the memory for more
      try {
        const { readHerdPage } = await import("../herd-photo.js"); const r = await readHerdPage(f, { onStep: (s) => { p.step = s; paint(); } });
        const rows = r.rows?.length ? r.rows : oldRows(r.text || ""); if (rows.length) Object.assign(p, r, { rows }); else p.error = "No cattle found. Try again, straight above the page and in good light.";
      } catch (e) { console.warn("herd list photo", e); p.error = navigator.onLine === false ? "The photo reader needs signal the first time it's used." : "Couldn't read that photo. Try again."; }
      busy--; paint();
    });
  } };
  const pick = async (camera) => { const { pickFiles } = await import("../../../services/photo-image.js"); read(await pickFiles({ camera, multiple: !camera })); };
  body.querySelector("[data-take]").onclick = () => pick(true); body.querySelector("[data-pick]").onclick = () => pick(false);
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-drop]"); if (b) { pages.splice(pages.findIndex((p) => String(p.no) === b.dataset.drop), 1); paint(); } });
  btn.onclick = () => {
    const text = body.querySelector("[data-text]").value; let rows = all(), of = count(), herdNo = good().find((p) => p.herdNo)?.herdNo || "";
    if (text.trim()) { const t = parseListText(text); rows = checkList(joinPages([...good(), { rows: t.length ? t : oldRows(text) }]), snap.today); const h = headOf(text); of = of || h.count || 0; herdNo = herdNo || h.herdNo; }
    if (!rows.length) { toast("Add a photo of the list, or paste it"); return; }
    sh.close(true, { force: true }); setTimeout(() => checkSheet(snap, rows, { of, herdNo }), 150);
  };
  paint(); if (files) read(files);
}

function checkSheet(snap, rows, { of, herdNo }) {
  const state = rows.map((r) => ({ r, on: null }));
  const look = (x) => {
    const p = parseTag(x.r.tag); const had = p ? snap.ix.byTag.get(normTag(p.formatted)) : null; const a = x.r.old ? { ...toAnimal(x.r, snap.today), bornInHerd: null, onDate: null, nifais: undefined, bvd: { status: "" } } : toAnimal(x.r, snap.today);
    x.had = had; x.a = a; x.blocked = !p || !p.valid; x.cmp = had ? compareAnimal(had, a) : null; x.gone = had && !onFarm(had);
    if (x.on == null) x.on = !x.r.check.length && !x.gone; if (x.blocked) x.on = false;
  };
  state.forEach(look);
  const body = el(html`<div data-sector="beef"></div>`); const btn = el(html`<button type="button" class="btn">Save</button>`);
  const line = (x) => { const r = x.r, a = x.a; return [[breedName(r.breed), (a.sex || "sex?").toLowerCase()].filter(Boolean).join(" "), r.colour ? colourName(r.colour).toLowerCase() : "", r.dob ? `born ${shortDate(r.dob)}` : "", a.onDate ? `in ${shortDate(a.onDate)}` : a.bornInHerd ? "born here" : "", r.damTag ? `dam ${tagParts(r.damTag).tail}` : ""].filter(Boolean).join(" · "); };
  const FILLS = { ...FIELD_WORDS, onDate: "date moved on", sireText: "sire" };
  const note = (x) => {
    if (x.r.check.length) return ["due-ink", x.r.part && !x.r.tag && x.r.cut ? "The rest of this tag is on the next page. Add that page, or tap to type it" : `Tap to check: ${[...new Set(x.r.check)].map((k) => FIELD_WORDS[k]).join(", ")}`];
    if (x.gone) return ["due-ink", "Marked as sold or died in the app, but on this list"];
    if (!x.had) return ["", "New"];
    if (x.cmp.differ.length) return ["due-ink", `Already in your herd. The app has a different ${x.cmp.differ.map((k) => FILLS[k]).join(", ")}. The app's is kept`];
    const f = Object.keys(x.cmp.fill).filter((k) => FILLS[k]); return ["", `Already in your herd${f.length ? ` · adds ${f.map((k) => FILLS[k]).join(", ")}` : ""}`];
  };
  const row = (x) => { const [tone, t] = note(x); return html`<div class="row no-lead hl-row"><button type="button" class="check-row hl-tick" role="checkbox" data-tick="${state.indexOf(x)}" aria-checked="${!!x.on}" aria-label="Save ${x.r.tag || "this animal"}" ${raw(x.blocked ? "disabled" : "")}><span class="checkbox">${raw(icon("check"))}</span></button><button type="button" class="main hl-main" data-edit="${state.indexOf(x)}"><span class="primary">${x.r.tag || `${x.r.part || "Tag not read"} …`}</span><span class="secondary">${line(x)}</span><span class="secondary ${tone}">${t}</span></button></div>`; };
  const paint = () => {
    const need = state.filter((x) => x.r.check.length || x.gone), ok = state.filter((x) => !need.includes(x)); const n = rows.length;
    const onList = new Set(state.map((x) => normTag(parseTag(x.r.tag)?.formatted || ""))); const missing = of && n >= of && state.every((x) => !x.blocked) ? snap.data.animals.filter((a) => onFarm(a) && !onList.has(normTag(parseTag(a.tag)?.formatted || a.tag))) : [];
    const wrong = herdNo && snap.meta.keeper?.herdNo && !String(snap.meta.keeper.herdNo).replace(/\D/g, "").includes(herdNo);
    body.replaceChildren(el(html`<div><p class="t-callout" style="margin-top:0" data-summary><b>${of ? `${n} of ${of} cattle` : cattle(n)}</b>${of && n < of ? ` · ${of - n} not read yet` : ""}</p>
      ${wrong ? html`<div class="warn-card">${raw(icon("alert"))}<span>This list is for herd ${herdNo}. Your herd number in the app is ${snap.meta.keeper.herdNo}.</span></div>` : ""}
      ${need.length ? html`<p class="form-label">Look at these (${need.length})</p><div class="list">${need.map(row)}</div>` : ""}
      ${ok.length ? html`<p class="form-label">Read and checked (${ok.length})</p><div class="list">${ok.map(row)}</div>` : ""}
      ${missing.length ? html`<p class="form-label">In the app but not on this list (${missing.length})</p><p class="hint" style="margin-top:0">${missing.map((a) => a.tag).join(", ")}. Nothing is changed. Record a sale or death if they've left.</p>` : ""}
      <p class="hint">Males are saved as steers. Tap a stock bull to change it to a bull.</p></div>`));
    const on = state.filter((x) => x.on); btn.disabled = !on.length; btn.textContent = on.length ? `Save ${cattle(on.length)}` : "Tick at least one";
  };
  const sh = openSheet({ title: "Check the cattle", body, footer: btn, isDirty: () => true, discardTitle: "Discard this herd list?" });
  body.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tick]"), d = e.target.closest("[data-edit]");
    if (t) { const x = state[+t.dataset.tick]; x.on = !x.on; paint(); } else if (d) { const x = state[+d.dataset.edit]; editRow(x, () => { look(x); x.on = !x.blocked && !x.gone; paint(); }); }
  });
  btn.onclick = () => {
    const pick = state.filter((x) => x.on); btn.disabled = true;
    const fresh = pick.filter((x) => !x.had), filled = pick.filter((x) => x.had);
    const ids = importHerdList(snap.lid, { add: fresh.map((x) => x.a), fill: filled.map((x) => ({ animal: x.had, changes: x.cmp.fill })) });
    sh.close(true, { force: true });
    toast([fresh.length && `${cattle(fresh.length)} added`, filled.length && `${filled.length} brought up to date`].filter(Boolean).join(" · "), fresh.length ? { action: "Undo", onAction: () => ids.forEach((id) => softDelete(snap.lid, "animals", id)) } : undefined);
  };
  paint();
}

/** One animal off the list, to put right against the paper. Saving it counts as checked. */
function editRow(x, done) {
  const r = x.r; const bad = new Set(r.check); const L = (k, t) => (bad.has(k) ? `${t} (check)` : t);
  const body = el(html`<form novalidate data-sector="beef" class="hl-edit"><p class="hint" style="margin-top:0">Check these against the printout.</p><div class="form-group">
    ${textField({ name: "tag", label: L("tag", "Tag number"), value: r.tag || (r.part ? `${r.part} ` : ""), autocomplete: "off" })}
    ${selectField({ name: "sex", label: L("sex", "Sex"), value: r.sexWord || x.a.sex, options: opt([["", "Choose"], ["Cow"], ["Heifer"], ["Steer"], ["Bull"]]) })}
    ${selectField({ name: "breed", label: L("breed", "Breed"), value: r.breed, options: [{ value: "", label: "Choose" }, ...DAERA_BREEDS.map(([c, n]) => ({ value: c, label: `${n} (${c})` }))] })}
    ${selectField({ name: "colour", label: L("colour", "Colour"), value: r.colour, options: [{ value: "", label: "Choose" }, ...DAERA_COLOURS.map(([c, n]) => ({ value: c, label: `${n} (${c})` }))] })}
    ${textField({ name: "dob", label: L("dob", "Born"), type: "date", value: r.dob })}${textField({ name: "inDate", label: L("inDate", "In date"), type: "date", value: r.inDate })}
    ${textField({ name: "damTag", label: L("damTag", "Dam number"), value: r.damTag || (r.damPart ? `${r.damPart} ` : ""), optional: true })}${textField({ name: "sireText", label: L("sireText", "Sire number"), value: r.sireText, optional: true })}
    ${textField({ name: "progeny", label: L("progeny", "Last progeny"), type: "date", value: r.progeny, optional: true })}
    ${textField({ name: "status", label: L("status", "Status code"), value: r.status, optional: true })}${textField({ name: "fqas", label: L("fqas", "FQAS"), value: r.fqas, optional: true })}${textField({ name: "residencies", label: L("residencies", "Residencies"), value: r.residencies ?? "", inputmode: "numeric", optional: true })}
    </div></form>`);
  entrySheet({ title: "Check this animal", body, label: "This is right", missing: (v) => { const p = parseTag(v.tag); return !p ? "Add the whole tag number" : !p.valid ? "Check digit doesn't match. Look at the tag again" : !v.sex ? "Choose the sex" : !v.dob ? "Add the date of birth" : null; },
    save(v, sh) {
      const st = String(v.status || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
      Object.assign(r, { tag: parseTag(v.tag).formatted, part: "", sexWord: v.sex, sexCode: sexCode(v.sex), breed: v.breed, colour: v.colour, dob: v.dob, inDate: v.inDate, damTag: parseTag(v.damTag)?.formatted || String(v.damTag || "").trim(), sireText: v.sireText, progeny: v.progeny, status: st, bvd: (st.match(/BVD[NIUP]|INDNEG/) || [""])[0], fqas: String(v.fqas || "").toUpperCase(), residencies: v.residencies === "" ? null : +v.residencies, check: [], ...(v.inDate ? { old: false } : {}) });
      sh.close(true, { force: true }); done();
    } });
}
