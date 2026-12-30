// DAERA's MC2 (Notification of Cattle Movement) and the Food Chain Information page on its back, laid
// out exactly as they are in the book (Tom, 30 Dec: official records in DAERA's EXACT format). Only DAERA's
// own numbered MC2 is valid, so what we draw is a filled-in copy to write from, and it says so.
// Copied from DMS 19.20.239 (MC2A and the reverse of MC2C), checked 30 Dec 2026. Pure: no DOM, no storage.
import { dmy } from "./daera-forms.js";

export const PER_FORM = 8; // cattle on one MC2
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const caps = (s) => esc(String(s ?? "").trim().toUpperCase());
const tick = (on) => `<span class="mb">${on ? "✓" : ""}</span>`;
const dots = (label, v = "", cls = "") => `<p class="dl ${cls}"><span>${label}</span><i>${v}</i></p>`;
const MARK = '<div class="mc-mark" aria-hidden="true">COPY TO WRITE FROM</div>';
const FOOT = "Filled in by Farm Ledger to copy onto your own numbered MC2. This page is not a valid MC2.";

/** An address over at most three lines, as full as they'll go; whatever's left goes on the last. */
export function addressLines(address, n = 3, max = 32) {
  const out = [];
  for (const p of String(address || "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean)) {
    const last = out.length - 1;
    if (last >= 0 && (`${out[last]}, ${p}`.length <= max || out.length === n)) out[last] += `, ${p}`; else out.push(p);
  }
  return [...out, ...Array(n).fill("")].slice(0, n);
}

/** One MC2. f: { serial, lines: [{ id, colour, breed, sex, dob }], from, to: { herdNo, name, address, tel },
 *  date, by: "seller" | "buyer" | "haulier", haulier, far, depart, duration } */
export function mc2Html(f) {
  const boxes = (id) => Array.from({ length: 15 }, (_, i) => `<td>${esc((id || "")[i] || "")}</td>`).join("");
  const rows = Array.from({ length: PER_FORM }, (_, i) => { const l = f.lines[i] || {}; const [d, m, y] = /^\d{4}-/.test(l.dob || "") ? dmy(l.dob).split("/") : ["", "", ""];
    return `<tr>${boxes(l.id)}<td class="sp"></td><td>${caps(l.colour)}</td><td>${caps(l.breed)}</td><td>${caps(l.sex)}</td><td class="dd">${d}</td><td class="dd">${m}</td><td class="dd">${y}</td></tr><tr class="gp"><td colspan="22"></td></tr>`; }).join("");
  const side = (p, box) => { const a = addressLines(p?.address); return `${box ? `<p class="hn">Herd No. <b class="hb">${caps(p?.herdNo)}</b></p>` : `<p class="hn">Herd No. <b>${caps(p?.herdNo)}</b></p>`}${dots("Name", caps(p?.name), "in")}${dots("Address", caps(a[0]), "in")}${dots("", caps(a[1]), "in")}${dots("", caps(a[2]), "in")}${dots("Tel", caps(p?.tel), "in")}`; };
  return `<section class="dbk tall mc2"><div class="mc-band">Department of Agriculture, Environment and Rural Affairs</div>
  <div class="mc-top"><span class="mc-tab">MC2A</span><div><h3>NOTIFICATION OF CATTLE MOVEMENT<br>CONSIGNOR’S (SELLER’S) FORM</h3></div><div class="mc-ser">Serial No. <b>V ${esc(String(f.serial || "").replace(/^\s*V\s*/i, ""))}</b></div></div>
  <div class="mc-in"><p><b><i>All parts of this form to be completed in</i> BLOCK CAPITALS</b></p><p>This copy to be sent to DAERA by the Seller on the day the animal leaves the herd.</p><p><b>Cattle Identification (Notification of Births, Deaths and Movements) Regulations (NI) 1999.</b></p>
  <div class="mc-bar"><i>Please read the notes on the reverse of this page before completing this form.</i></div>
  <div class="mc-bar short">Part 1 - Details of Cattle</div>
  <table class="mc-ids"><colgroup>${'<col style="width:3.95%">'.repeat(15)}<col style="width:.75%"><col style="width:7%"><col style="width:6.5%"><col style="width:5.5%"><col style="width:6%"><col style="width:6%"><col style="width:9%"></colgroup>
    <thead><tr><th colspan="15">Identification Number</th><th class="sp"></th><th class="c">Colour</th><th class="c">Breed</th><th class="c">Sex</th><th class="c" colspan="3">Date of Birth<br>Day/Month/Year</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="mc-two"><div><div class="mc-bar">Part 2 - Movement Details</div><div class="mc-box"><p>(i) From Premises of:</p>${side(f.from, true)}</div><div class="mc-box dm-on"><p>(iii) Date of Movement off: <b>${dmy(f.date)}</b></p></div></div>
    <div><div class="mc-bar none"></div><div class="mc-box"><p>(ii) To Premises of:</p>${side(f.to, false)}</div><div class="mc-box dm-on"><p>(iv) Date of Movement on: <i>(If different from Date of Movement off)</i></p></div></div></div>
  <div class="mc-two"><div><div class="mc-bar">Part 3 - Transport Details</div><div class="mc-box"><p>(a) Tick (✓) Transported by:</p><p class="tk">Seller ${tick(f.by === "seller")} Buyer ${tick(f.by === "buyer")} Haulier ${tick(f.by === "haulier")}</p>
      ${dots("(b) Date of Departure", dmy(f.date))}${dots("(c) Haulier Signature")}${dots("(d) Print Haulier Name", caps(f.haulier))}
      <p>Complete questions e, f and g if the journey is more than 65km (40 miles).</p>${dots("(e). Name of owner (if different from seller)", "")}${dots("(f).Time of Departure", f.far ? caps(f.depart) : "")}${dots("(g). Expected duration of journey", f.far ? caps(f.duration) : "")}</div>
      <p class="mc-fci"><b>Food chain Information may be provided by completing the back of Form MC2C</b></p></div>
    <div><div class="mc-bar">Part 4 - Notification Details</div><div class="mc-box"><p><i>Notification of</i> <b>Movement off</b> - (number of animals)</p><p>I/We hereby notify DAERA that the <u class="cnt">${f.lines.length}</u></p><p>animal(s) listed in Part 1 were moved from my/our herd.</p>
      <p><b>All of the above animals which were born on or after 1/3/2016 had a negative result at their most recent Bovine Viral Diarrhoea (BVD) test. None of the above animals have a BVD DAMPI status.</b></p>${dots("Signed:")}${dots("Date:")}</div>
      <div class="mc-bar gap">Part 5 - Lost/Stolen or Reappeared Cattle</div><div class="mc-box p5"><p>In case of lost/stolen cattle; PSNI Number (if applicable). Any further relevant information.</p><p class="end">See advice at Part 4 overleaf.</p></div><p class="mc-dms">DMS 19.20.239</p></div></div></div>
  ${MARK}<p class="mc-foot">${FOOT}</p></section>`;
}

/** The back of MC2C. fci: { ids: [full numbers it's about], observed, med, medWhy, medPeriod, sick, sickText, restricted,
 *  restrictedText, samples, samplesText }; part: 1 (all four true) or 2. Never signed or dated here. */
export function fciHtml({ part = 1, ids = [], ...q }) {
  const two = part === 2; const cell = (i) => `<td>${two ? caps(ids[i]) : ""}</td>`;
  const yn = (v) => `Yes ${tick(two && v === true)} No ${tick(two && v === false)}`; const say = (on, t) => (two && on ? ` <b>${esc(t)}</b>` : "");
  const line = (label, v) => `<p class="ul"><span>${label}</span><i>${two && q.observed === false ? esc(v) : ""}</i></p>`;
  return `<section class="dbk tall mc2 fci"><p><b>Food Chain Information (FCI) for moves to slaughter only (direct or via market).</b></p><p><b>SELLER:</b> Please complete <u>either</u> <b>Part I</b> <u>or</u> <b>Part II</b> as appropriate.</p>
  <div class="fc-box${two ? "" : " use"}"><p class="fc-h"><b class="fc-tab">Part I</b><span>All animals in the consignment satisfy the FCI statements detailed below</span></p>
    <ul><li>Withdrawal periods have been observed for all Veterinary medicines and other treatments administered while on the holding and previous holdings.</li><li>To the best of my knowledge the animals are not showing any signs of disease or condition that may affect the safety of the meat derived from them.</li><li>The herd is not under restriction for animal health or other reasons.</li><li>No analysis of samples taken from the animals on the holding or other samples has shown that the animals in this consignment may have been exposed to any disease or condition that may affect the safety of meat or to substances likely to result in residues in meat.</li></ul>
    <p>I confirm that to the best of my knowledge the information I provided on this Food Chain Information declaration is correct.</p><p class="sg"><span>Keepers signature:</span><i></i><span>Date:</span><i class="d">/ &nbsp; &nbsp; &nbsp; /</i></p></div>
  <div class="fc-box${two ? " use" : ""}"><p class="fc-h"><b class="fc-tab">Part II</b><span>The FCI statements at part I are not satisfied for all the animals in the consignment and additional information is provided below or on attached document.</span></p>
    <table class="fc-ids"><tr><th>Identification numbers of animals</th><th>Identification numbers of animals</th></tr>${[0, 1, 2, 3].map((r) => `<tr>${cell(r)}${cell(r + 4)}</tr>`).join("")}</table>
    <p class="fc-r"><b>ADDITIONAL FOOD CHAIN INFORMATION</b></p>
    <div class="fc-q"><p>1. Have withdrawal periods been observed for all veterinary medicinal products and other treatments administered?</p><p class="yn">${yn(q.observed)} If no, provide details:</p>${line("Name of medicine or product:", q.med)}${line("Date of, and reason for, administration:", q.medWhy)}${line("Withdrawal period:", q.medPeriod)}</div>
    <div class="fc-q"><p>2. Are any cattle showing signs of a disease or condition that may affect the safety of meat?</p><p class="yn">${yn(q.sick)} If yes, describe the signs of disease or condition the animal has exhibited or, if a veterinary surgeon has seen the animal, their diagnosis:${say(q.sick, q.sickText)}</p></div>
    <div class="fc-q"><p>3. Is the holding or area restricted for animal health or other reasons?*</p><p class="yn">${yn(q.restricted)} If yes, provide details:${say(q.restricted, q.restrictedText)}</p></div>
    <div class="fc-q"><p>4. Has analysis of samples shown that any animal may have been exposed to a disease or condition that may affect meat safety, or to substances likely to result in residues in meat?*:</p><p class="yn">${yn(q.samples)} If yes, provide details:${say(q.samples, q.samplesText)}</p></div>
    <p class="fc-r">*Inform the slaughterhouse operator and Official Veterinarian before transporting cattle to the slaughterhouse.</p>
    <div class="fc-sig"><p>Keepers signature:</p><p>Date:</p></div></div>
  <div class="fc-w"><p>Warnings</p><p>1.&ensp;The information provided on this form or any related inspection report may be made available to other Departments/Agencies for the purpose of preventing and detecting fraud.</p><p>2.&ensp;To knowingly give false information may result in prosecution.</p></div>
  ${MARK}<p class="mc-foot">${FOOT.replace("onto your own numbered MC2", "onto the back of your MC2C (pink)")} ${part ? `${two ? "Part II" : "Part I"} is the one to sign.` : ""}</p></section>`;
}
