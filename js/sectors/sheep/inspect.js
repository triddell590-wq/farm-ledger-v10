// Inspector is here (design/11 §9): big tiles that open each register, and "Share as PDF" which
// prints every sheep register (last 3 years; medicines 5 years) behind a cover page.
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { addDays, shortDate } from "../../core/dates.js";
import { backLink, largeTitle } from "../../screens/common.js";
import { loadSheep } from "./data.js";
import { toHtmlTable } from "./ui.js";
import { registerDoc } from "./registers.js";
import { fqaStatus, FQA_STANDARD } from "./model/fqa.js";
import { restriction, inventoryWindow } from "./model/paperwork.js";
import { within } from "../../content/daera-forms.js";
import { printView } from "../../ui/print.js";

const TILES = [["register", "Flock register", "records"], ["movements", "Movements", "truck"], ["medicine", "Medicines used", "syringe"], ["medpurchases", "Medicines bought", "syringe"], ["inventory", "Annual inventory", "check"], ["deaths", "Deaths", "alert"], ["vetops", "Castration and docking", "syringe"], ["feedrecords", "Feed record sheet", "feed"], ["tagging", "Tagging", "tag"]];

export default async function inspect(ctx) {
  const snap = await loadSheep(ctx.ledger); const lid = snap.lid;
  const body = el(html`<div class="sheep-page">${backLink(`#/l/${lid}/paperwork`, "Paperwork")}${largeTitle("Inspector is here", "Tap what they ask for")}
    <div class="inspect-grid">${TILES.map(([k, l, ic]) => html`<a class="inspect-tile" href="#/l/${lid}/paperwork/${k}">${raw(icon(ic, { size: 32 }))}<span>${l}</span></a>`)}</div>
    <button type="button" class="btn" data-pdf style="margin-top:16px">${raw(icon("share"))}Share as PDF</button>
    <p class="hint">Builds one document on this phone — works with no signal. Print it, or send it from the same screen.</p></div>`);
  body.querySelector("[data-pdf]").onclick = () => pack(snap);
  return { el: body, title: "Inspector is here", depth: 2, tab: "paperwork" };
}

export function packHtml(snap) {
  const k = snap.keeper || {}; const e = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const three = addDays(snap.today, -365 * 3), five = addDays(snap.today, -365 * 5);
  const docs = [registerDoc(snap, "register"), within(registerDoc(snap, "movements"), three), ...["medicine", "medpurchases", "disposal", "diseases"].map((k) => within(registerDoc(snap, k), five)), within(registerDoc(snap, "deaths"), three), within(registerDoc(snap, "vetops"), three), within(registerDoc(snap, "feedrecords"), three)];
  const r = restriction(snap.data); const fq = fqaStatus(snap.c, snap.meta.fqa?.items || {}); const inv = inventoryWindow(snap.today, snap.s);
  const invRec = (snap.data.inventories || []).find((i) => +i.year === inv.year) || (snap.data.inventories || []).find((i) => +i.year === inv.year - 1);
  const cover = `<div class="pack-cover"><h1>Inspection pack — sheep</h1><p><b>${e(k.name || snap.ledger.farmName)}</b><br>${e(k.address || "")}<br>Flock no. ${e(snap.s.flockNo || k.flockNo || "")}</p>
    <p>Prepared ${e(shortDate(snap.today))} from Farm Ledger.<br>Flock status: ${e(r ? `restricted (${r.disease}) since ${r.date}` : "not restricted")}<br>Last inventory: ${e(invRec?.countDate ? `${invRec.total} sheep on ${invRec.countDate}${invRec.submittedOn ? ", sent " + invRec.submittedOn : ""}` : "not recorded")}<br>Self-check score: ${fq.pct}%</p>
    <p class="small">${e(FQA_STANDARD.header)}</p></div>`;
  return cover + docs.map((d) => `<section class="pack-doc">${toHtmlTable(d)}</section>`).join("");
}
function pack(snap) {
  printView(packHtml(snap), "pack", "Inspection pack");
}
