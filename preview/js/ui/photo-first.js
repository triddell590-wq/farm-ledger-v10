// "Take a photo" (Tom's pick, Jan 2027): one photo of a bill, docket, kill sheet or medicine box is
// read on the phone, shown back as "I read this. Is it right?", and saved everywhere it belongs at once.
// A figure that couldn't be read is left blank and asked for; nothing is saved until the farmer says so.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { openSheet } from "./sheet.js";
import { toast } from "./toast.js";
import { textField, selectField, wireForm } from "./form.js";
import { moneyText } from "./format.js";
import { loadSnap } from "../sectors/load.js";
import { kindOfPaper, readBill } from "../services/read-paper.js";
import { saveBill, sameBill, goesTo, ledgerFor } from "../services/bill.js";
import { listRecords, softDelete } from "../services/records.js";
import { usualRate, mostVat } from "../services/vat.js";
import { EXPENSE_CATEGORIES } from "../services/money.js";
import { todayStr, shortDate } from "../core/dates.js";

const later = (fn) => setTimeout(fn, 250);
const KINDS = [["bill", "money", "A bill or receipt", "Feed, vet, fuel, anything you paid for"], ["medicine", "syringe", "A medicine box or bottle", "Goes in the medicine store"], ["mart", "truck", "A mart docket", "Cattle bought or sold"], ["kill", "scale", "A kill sheet", "Weights, grades and prices"], ["herd", "records", "A herd list", "From NIFAIS"], ["soil", "map", "A soil report", "For your field plan"]];

/** as: what it is, when that's known already. more: { text, code, files } from another side of the same box. keep: what was typed. */
export async function photoFirst(files, { ledgers, payers = [], as = null, more = null, keep = {} }) {
  const cattle = ledgers.filter((l) => l.type === "beef"); let shut = false;
  const body = el(html`<div class="photo-read"><div class="pf-pic" data-pic></div><div role="status" aria-live="polite" data-say><b>Reading it…</b><span class="sr-bar"><i data-bar style="width:5%"></i></span><p class="hint">This takes a few seconds, and works with no signal.</p></div></div>`);
  const sh = openSheet({ title: "Reading your photo", body, cancelText: "Stop", onClose: () => { shut = true; } });
  const url = files[0].type !== "application/pdf" ? URL.createObjectURL(files[0]) : null; if (url) { const im = new Image(); im.src = url; im.alt = "Your photo"; body.querySelector("[data-pic]").append(im); sh.done.then(() => URL.revokeObjectURL(url)); }
  const bar = (s) => { const b = body.querySelector("[data-bar]"); if (b) b.style.width = `${Math.max(5, Math.round(s * 100))}%`; };
  let text = "", all = "", code = null, sure = 0, pages = files;
  try {
    const [{ readPaper, pagesOf }, { readCode }] = await Promise.all([import("../services/paper-photo.js"), import("../services/barcode.js")]);
    pages = (await Promise.all(files.map((f) => (f.type === "application/pdf" ? pagesOf(f) : [f])))).flat(); if (!pages.length) throw Object.assign(new Error("no pages"), { pdf: true });
    code = await readCode(pages[0]).catch(() => null);
    for (const [i, f] of pages.slice(0, 4).entries()) { if (shut) return; const r = await readPaper(f, { sparse: as === "medicine", onStep: (s) => bar((i + s) / Math.min(4, pages.length)) }); text += `${r.text}\n`; all += `${r.all}\n`; sure = i ? Math.min(sure, r.sure) : r.sure; }
  } catch (e) {
    console.warn("photo", e); if (shut) return; const say = e.pdf ? "That PDF has no photographed pages in it, so it can't be read here. Take a photo of it instead." : navigator.onLine === false ? "The reader needs signal the first time it's used. Your photo hasn't been lost: try again when you have signal." : "That photo couldn't be read. Try again in better light.";
    body.querySelector("[data-say]").replaceChildren(el(html`<div class="warn-card">${raw(icon("alert"))}<span>${say}</span></div>`)); return;
  }
  if (shut) return;
  if (more) { all = `${more.text}\n${all}`; code = more.code || code ? { ...more.code, ...code } : null; pages = [...more.files, ...pages]; }
  const kind = as || kindOfPaper(all) || (code ? "medicine" : null); const ctx = { files: pages, text, all, code, sure, ledgers, payers, cattle, keep };
  sh.close(true, { force: true }); later(() => (kind ? handle(kind, ctx) : ask(ctx)));
}
/** It isn't plain what the paper is: the farmer says, and it's read as that. */
function ask(ctx) {
  const body = el(html`<div><p style="margin:0 0 12px">${ctx.sure < 45 ? "The words in that photo weren't clear enough. What is it? Or take it again: lay it flat, fill the picture, no shadow." : "What is this a photo of?"}</p>
    <div class="list">${KINDS.map(([k, ic, t, s]) => html`<button type="button" class="row" data-k="${k}"><span class="tile neutral">${raw(icon(ic))}</span><span class="main"><span class="primary">${t}</span><span class="secondary">${s}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div>
    <button type="button" class="btn secondary" data-again style="margin-top:12px">${raw(icon("camera"))}Take it again</button></div>`);
  const sh = openSheet({ title: "What is it?", body });
  body.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { sh.close(true, { force: true }); later(() => handle(b.dataset.k, ctx)); }));
  body.querySelector("[data-again]").onclick = async () => { const { pickFiles } = await import("../services/photo-image.js"); const f = await pickFiles({ camera: true, multiple: false }); if (f.length) { sh.close(true, { force: true }); later(() => photoFirst(f, ctx)); } };
}
const no = (why) => toast(why);

async function handle(kind, ctx) {
  const { files, text, all, code, ledgers, payers, cattle } = ctx;
  if (kind === "feed" || kind === "bill") return payers.length ? checkBill(ctx) : no("Only the owner, a manager or the accountant can save bills");
  if (kind === "medicine") {
    const { storePlace } = await import("../services/med-store.js"); const l = ledgers.find((x) => storePlace(x).can); if (!l) return no("You can't add to this farm's medicine store");
    return (await import("../screens/medicine-store.js")).medicineFromScan(l, { text: all, code, files }, ctx.keep);
  }
  if (kind === "soil") { const { giveSoilPages } = await import("../screens/soil-report.js"); giveSoilPages(files); return void (location.hash = "#/farm/payment/fields"); }
  if (!cattle.length) return no("That's for cattle, and there's no beef ledger here");
  const snaps = await Promise.all(cattle.map(loadSnap)); const { tagsIn } = await import("../sectors/beef/model/docket.js"); const tags = tagsIn(all);
  const mine = (s) => s.data.animals.filter((a) => !a.deleted && tags.has(String(a.tag || "").replace(/\D/g, "").slice(-11, -1))); // herd and animal number
  const best = snaps.map((s) => [s, mine(s)]).sort((a, b) => b[1].length - a[1].length)[0]; const [snap, known] = best; const paper = { text, files };
  if (kind === "herd") return (await import("../sectors/beef/flows/herd-list.js")).default(snap, { files });
  if (kind === "kill") {
    const { parseKillSheet } = await import("../sectors/beef/model/docket.js"); const at = (x) => x.data.sales.filter((s) => !s.deleted && s.awaitingKillSheet).map((s) => [x, s, Object.keys(parseKillSheet(text, (s.lines || []).map((l) => x.ix.byId.get(l.animalId)).filter(Boolean))).length]);
    const hit = snaps.flatMap(at).filter(([, , n]) => n).sort((a, b) => b[2] - a[2])[0];
    if (hit) return (await import("../sectors/beef/kill-sheet.js")).killSheetSheet(hit[0], hit[1], { paper });
    return (await import("../sectors/beef/flows/sale.js")).default(snap, { kind: "factory", animalIds: known.filter((a) => !a.offDate).map((a) => a.id), paper });
  }
  // a mart docket: cattle already in the herd were sold, others were bought
  const on = known.filter((a) => !a.offDate); if (on.length) return (await import("../sectors/beef/flows/sale.js")).default(snap, { kind: "mart", animalIds: on.map((a) => a.id), paper });
  return (await import("../sectors/beef/flows/purchase.js")).default(snap, { paper });
}

/** "I read this. Is it right?" for a bill. */
async function checkBill(ctx) {
  const { text, all, files, payers } = ctx; const today = todayStr();
  const money = (await Promise.all(payers.map((l) => listRecords(l.id, "finance").then((r) => r.map((x) => ({ ...x, lid: l.id })), () => [])))).flat();
  const known = [...new Set(money.filter((x) => x.kind === "expense").map((x) => x.supplier).filter(Boolean))]; let b = readBill(text, { known, today }); if (!b.total) { const b2 = readBill(all, { known, today }); if (b2.total) b = b2; }
  const start = ledgerFor(b, text, payers); let edit = !b.total || !b.date || !start || b.euro || (b.vat == null && (b.vatSeen || usualRate("expense", b.category || "") === 20));
  const form = el(html`<form novalidate class="med-form" data-edit><div class="form-group">
      ${textField({ name: "total", label: "Total to pay (£)", value: b.euro ? "" : b.total ?? "", inputmode: "decimal", placeholder: "Couldn't read it" })}<div data-vat>${textField({ name: "vat", label: "VAT in that (£)", value: b.vat ?? "", inputmode: "decimal", placeholder: b.vatSeen ? "Couldn't read it" : "0 if none" })}</div>${textField({ name: "date", label: "Date on it", type: "date", value: b.date || "" })}
      ${textField({ name: "supplier", label: "From", value: b.supplier || "", placeholder: "Couldn't read it" })}
      ${selectField({ name: "category", label: "What for", value: b.category || "", options: [{ value: "", label: "Choose" }, ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))] })}
      ${payers.length > 1 ? selectField({ name: "lid", label: "Which part of the farm", value: start?.id || "", options: [{ value: "", label: "Choose" }, ...payers.map((l) => ({ value: l.id, label: l.type === "farm" ? "Whole farm (shared cost)" : l.name }))] }) : ""}
      ${textField({ name: "what", label: "What it was", value: b.what || "", placeholder: "e.g. Beef nuts" })}
      <div data-feed>${textField({ name: "tonnes", label: "Weight (tonnes)", value: b.tonnes ?? "", inputmode: "decimal", placeholder: "Couldn't read it" })}${textField({ name: "batch", label: "Batch number", value: b.batch || "", placeholder: "If it's on it" })}</div>
      ${textField({ name: "no", label: "Invoice or docket number", value: b.no || "", placeholder: "Couldn't read it" })}</div></form>`);
  const f = wireForm(form); const num = (s) => { const n = parseFloat(String(s || "").replace(/[£,\s]/g, "")); return Number.isFinite(n) ? n : null; };
  const val = () => { const v = f.values(); const l = payers.length > 1 ? payers.find((x) => x.id === v.lid) : payers[0]; const typed = num(v.vat); const none = typed == null && !b.vatSeen && v.category && usualRate("expense", v.category) !== 20; return { ...v, total: num(v.total), tonnes: num(v.tonnes), ledger: l, vat: none ? 0 : typed, eu: b.euro, vatNo: b.vatNo }; };
  const body = el(html`<div class="bill-check"><div class="pf-pic small" data-pic></div><div data-view></div></div>`); body.append(form);
  const url = URL.createObjectURL(files[0]); { const im = new Image(); im.src = url; im.alt = "The bill you photographed"; body.querySelector("[data-pic]").append(im); body.querySelector("[data-pic]").onclick = (e) => e.currentTarget.classList.toggle("big"); }
  const foot = el(html`<div class="btn-col"><button type="button" class="btn" data-save></button><button type="button" class="btn secondary" data-change>Change something</button></div>`); const save = foot.querySelector("[data-save]"), change = foot.querySelector("[data-change]");
  const miss = (v) => (!(v.total > 0) ? "Add the total" : !v.eu && v.category && v.vat == null ? "Add the VAT, 0 if none" : !v.eu && v.vat > mostVat(v.total) + 0.02 ? "That's too much VAT for that total" : !v.date ? "Add the date" : v.date > today ? "That date hasn't come yet" : !v.category ? "Say what it was for" : !v.ledger ? "Choose which part of the farm" : v.category === "Feed" && !v.what ? "Say what feed it was" : null);
  const paint = () => {
    const v = val(); const feed = v.category === "Feed"; form.querySelector("[data-feed]").hidden = !feed; form.querySelector("[data-vat]").hidden = v.eu; form.hidden = !edit; change.hidden = edit;
    const ok = (k) => b.proved.has(k) && !b.euro; const line = (label, text, k, same = true) => html`<div><dt>${label}</dt><dd>${text || html`<span class="late-ink">Couldn't read it</span>`}${text && same && ok(k) ? html`<small class="ok-ink">${raw(icon("check"))}${k === "supplier" ? "You've used them before" : "Adds up"}</small>` : ""}</dd></div>`;
    const to = goesTo(v); const dup = sameBill(money, v);
    body.querySelector("[data-view]").replaceChildren(el(html`<div>${edit ? html`<p class="bill-lead">${miss(val()) && !b.total ? "I couldn't read all of it. Fill in what's missing." : "Put it right, then save."}</p>` : html`<dl class="said-rows">
        ${line("From", v.supplier, "supplier", v.supplier === b.supplier)}${line("Date", v.date ? shortDate(v.date) : "", "date")}${v.what || feed ? line(feed ? "Feed" : "What", v.what, "what") : ""}${feed ? line("Weight", v.tonnes ? `${v.tonnes} t` : "", "tonnes", v.tonnes === b.tonnes) : ""}
        ${line("Total", v.total ? moneyText(v.total, true) : "", "total", v.total === b.total)}${v.eu ? line("VAT", "EU goods: on your VAT return as that") : line("VAT in that", v.vat == null ? "" : v.vat ? moneyText(v.vat, true) : "None", v.vat ? "vat" : "", v.vat === b.vat)}${v.no ? line("Number", v.no, "no") : ""}${payers.length > 1 ? line("For", v.ledger ? (v.ledger.type === "farm" ? "Whole farm" : v.ledger.name) : "", "lid") : ""}</dl>`}
      ${b.euro ? html`<div class="warn-card">${raw(icon("alert"))}<span>This bill is in euro. Put in what you paid in pounds.</span></div>` : ""}
      ${dup ? html`<div class="warn-card">${raw(icon("alert"))}<span>This looks like one you've already saved: ${moneyText(dup.amount, true)} on ${shortDate(dup.date)}${dup.supplier ? `, ${dup.supplier}` : ""}.</span></div>` : ""}
      ${v.ledger && v.category ? html`<p class="wd-label">It goes in</p><ul class="goes-to">${to.map((t) => html`<li>${raw(icon("check"))}<span><b>${t.name}</b>${t.sub ? html`<small>${t.sub}</small>` : ""}</span></li>`)}</ul>` : ""}</div>`));
    const m = miss(v); save.disabled = !!m; save.textContent = m || (dup ? "Save it anyway" : to.length > 1 ? `Yes, save ${to.length === 2 ? "both" : `all ${["", "", "", "three", "four"][to.length]}`}` : "Yes, save it");
  };
  f.onChange(paint); paint(); change.onclick = () => { edit = true; paint(); };
  const sh = openSheet({ title: edit ? "Check this bill" : "I read this. Is it right?", body, footer: foot, isDirty: () => true, discardTitle: "Throw this bill away?" }); sh.done.then(() => URL.revokeObjectURL(url));
  save.onclick = async () => {
    const v = val(); if (miss(v)) return; save.disabled = true;
    try { const snap = v.ledger.type === "farm" ? null : await loadSnap(v.ledger); const made = await saveBill(v, { snap, files }); sh.close(true, { force: true });
      toast(`Saved in ${goesTo(v).map((t) => t.name).join(", ")}`, { action: "Undo", onAction: () => made.forEach(([lid, coll, id]) => softDelete(lid, coll, id)) }); } catch (e) { console.error("bill", e); save.disabled = false; toast("Couldn't save that. Nothing was written; try again."); }
  };
}
