// Moving sheep off the holding (movement document builder, design/11 §9.3), selling (§6.6) and
// buying in (§6.8). Checks run before Save: flock restriction, untagged lambs, 6-day standstill,
// withdrawal, distance.
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { toast } from "../../../ui/toast.js";
import { textField, selectField, checkRow } from "../../../ui/form.js";
import { pair, moreDetails, autoMore, givenDay } from "../../../ui/med-form.js";
import { todayStr } from "../../../core/dates.js";
import { canRead } from "../../../core/policy.js";
import { go } from "../../../core/router.js";
import { entrySheet, mobPickRow, countRow, num } from "../ui.js";
import { DESTS, isCpr, nextSerial, movementChecks, cropTagging } from "../model/paperwork.js";
import { carcase } from "../model/selling.js";
import * as A from "../actions.js";

const ICON = { block: "alert", warn: "clock", info: "info" };
export const checksHtml = (list) => (list.length ? `<ul class="check-list">${list.map((c) => `<li class="${c.level}">${icon(ICON[c.level])}<span>${c.text.replace(/</g, "&lt;")}</span></li>`).join("")}</ul>` : "");

function moveForm(snap, { mob, count, sale = false, dest }) {
  const money = canRead(snap.role, "finance");
  // everything a save can stop on (mob, number, where to, date, name) is in view; the rest is folded away
  const body = el(html`<form novalidate class="med-form"><div class="form-group" data-mob>
      ${pair(selectField({ name: "dest", label: "Going to", value: dest || (sale ? "abattoir" : "farm"), options: Object.entries(DESTS).filter(([k]) => !sale || ["abattoir", "market", "farm"].includes(k)).map(([value, label]) => ({ value, label })) }), textField({ name: "date", label: "Date", type: "date", value: todayStr() }))}
      ${textField({ name: "otherName", label: "Farm, market or plant", placeholder: sale ? "e.g. Linden Foods" : "Name" })}</div>
    <div class="form-group" data-tags>${checkRow("cprList", "Tag list to follow (CPR)", false, "They read the tags; photo their list within 48 hours")}<div data-range>${pair(textField({ name: "tagFrom", label: "First tag", placeholder: "optional" }), textField({ name: "tagTo", label: "Last tag", placeholder: "optional" }))}</div></div>
    ${sale ? html`<div class="form-group">${pair(textField({ name: "deadKg", label: "Total carcase (kg)", inputmode: "decimal", placeholder: "optional" }), textField({ name: "grade", label: "Grade", placeholder: "e.g. U3L" }))}
      ${money ? textField({ name: "total", label: "Total price (£)", inputmode: "decimal", optional: true }) : ""}</div>${money ? "" : html`<p class="hint">Prices are added by the owner or manager.</p>`}` : ""}
    <div data-checks></div>
    ${moreDetails(html`${sale && money ? html`${pair(textField({ name: "levy", label: "Levy (£)", inputmode: "decimal", placeholder: "optional" }), textField({ name: "haulage", label: "Haulage (£)", inputmode: "decimal", placeholder: "optional" }))}${textField({ name: "commission", label: "Commission (£)", inputmode: "decimal", optional: true })}` : ""}
      ${textField({ name: "otherFlock", label: "Their flock or CPR no.", optional: true })}${textField({ name: "otherAddress", label: "Address", optional: true })}
      ${pair(textField({ name: "haulier", label: "Haulier", placeholder: "optional" }), textField({ name: "km", label: "Distance (km)", inputmode: "numeric", placeholder: "optional" }))}${textField({ name: "transporterNo", label: "Transporter no.", optional: true })}`)}
    <div class="calc" data-serial></div></form>`);
  const st = countRow({ value: count || 0 });
  const mp = mobPickRow(snap, { mob, onChange: (m) => { if (!st.value()) st.set(snap.counts.get(m.id) || 0); } });
  body.querySelector("[data-mob]").prepend(mp.node, st.node);
  if (mob && !count) st.set(snap.counts.get(mob.id) || 0);
  const untagged = cropTagging(snap.data, snap.cy, snap.s).untagged;
  const checks = (v) => movementChecks(snap.data, snap.cy, snap.s, { mob: mp.mob(), count: st.value(), date: v.date, dest: v.dest, km: v.km }, untagged);
  const serial = (v) => nextSerial(snap.data, snap.s.flockNo, v.date);
  return { body, st, mp, checks, serial, snap };
}
function moveMissing(f, v) {
  if (!f.mp.mob()) return "Choose the mob";
  if (!f.st.value()) return "Add how many";
  if (f.st.value() > (f.snap.counts.get(f.mp.mob().id) || 0)) return "More than are in the mob";
  const b = f.checks(v).find((c) => c.level === "block"); if (b) return b.key === "restricted" ? "Moves are stopped (flock restricted)" : b.key === "untagged" ? "Tag the lambs first" : b.key === "standstill" ? "Standstill — can't go yet" : "Can't move these yet";
  if (!v.otherName) return "Add where they're going";
  return null;
}
function wire(snap, f, form) {
  const upd = () => { const v = form.values(); f.body.querySelector("[data-range]").hidden = !!v.cprList; f.body.querySelector("[data-tags] [data-check=cprList]").hidden = !isCpr(v.dest); f.body.querySelector("[data-checks]").innerHTML = checksHtml(f.checks(v)); f.body.querySelector("[data-serial]").innerHTML = `Movement document <span class="serial">${f.serial(v)}</span><p class="hint">Notify NIFAIS within 7 days${isCpr(v.dest) ? "; the market or abattoir's tag list is your register record (keep its photo)" : ""}.</p>`; };
  autoMore(f.body, form, (v) => [+v.levy || +v.haulage || +v.commission ? "deductions added" : "levy" in v ? "levy and haulage" : "", v.otherFlock ? `flock ${v.otherFlock}` : "their flock no.", v.haulier ? `haulier ${v.haulier}` : "haulier", v.km ? `${v.km} km` : "distance"]);
  form.onChange(upd); f.st.onChange(upd); f.body.addEventListener("click", () => setTimeout(upd, 0)); upd();
}

export function moveOffSheet(snap, { mob = null, dest } = {}) {
  const f = moveForm(snap, { mob, dest });
  const { form, refresh } = entrySheet({ title: "Move off the farm", body: f.body, label: "Make movement document", missing: (v) => moveMissing(f, v),
    save: (v, sh) => { const m = f.mp.mob(); const id = A.movement(snap.lid, { kind: "off", date: v.date, mobId: m.id, mobName: m.name, count: f.st.value(), lambs: ["lambs", "ewesWithLambs"].includes(m.class), crop: snap.cy.crop, dest: v.dest, otherName: v.otherName, otherFlock: v.otherFlock, otherAddress: v.otherAddress, haulier: v.haulier, transporterNo: v.transporterNo, km: v.km, cprList: isCpr(v.dest) && v.cprList, tagFrom: v.tagFrom, tagTo: v.tagTo, docSerial: f.serial(v) }); sh.close(true, { force: true }); toast("Movement document made"); go(`/l/${snap.lid}/movement/${id}`); } });
  f.st.onChange(refresh); wire(snap, f, form);
}

export function sellSheet(snap, { mob = null, count = 0, avgKg = 0 } = {}) {
  const f = moveForm(snap, { mob, count, sale: true });
  const money = canRead(snap.role, "finance");
  const { form, refresh } = entrySheet({ title: "Draft & sell", body: f.body, label: "Save sale", missing: (v) => moveMissing(f, v),
    save: (v, sh) => {
      const m = f.mp.mob(); const n = f.st.value(); const deadKg = +v.deadKg || (avgKg ? carcase(avgKg, snap.s.koPct) * n : 0);
      const r = A.sale(snap.lid, { date: v.date, mobId: m.id, mobName: m.name, count: n, lambs: ["lambs", "ewesWithLambs", "eweLambs"].includes(m.class), crop: snap.cy.crop, dest: v.dest, outlet: v.otherName, otherName: v.otherName, otherFlock: v.otherFlock, otherAddress: v.otherAddress, haulier: v.haulier, transporterNo: v.transporterNo, km: v.km, cprList: isCpr(v.dest) && v.cprList, tagFrom: v.tagFrom, tagTo: v.tagTo, docSerial: f.serial(v),
        outletType: v.dest, lines: [{ deadKg: deadKg || undefined, grade: v.grade || undefined, liveKg: avgKg ? Math.round(avgKg * n * 10) / 10 : undefined }], total: money ? +v.total || 0 : 0, deductions: money ? { levy: +v.levy || 0, haulage: +v.haulage || 0, commission: +v.commission || 0 } : undefined }, { money });
      sh.close(true, { force: true }); toast(`Sale saved: ${n} to ${v.otherName}`); go(`/l/${snap.lid}/movement/${r.mvId}`);
    } });
  f.st.onChange(refresh); wire(snap, f, form);
}

export function buyInSheet(snap) {
  const money = canRead(snap.role, "finance");
  const body = el(html`<form novalidate class="med-form"><div class="form-group">${textField({ name: "otherName", label: "Seller or market" })}${textField({ name: "otherFlock", label: "Their flock number" })}</div>
    <div class="form-group" data-mob>${textField({ name: "newMob", label: "Or a new mob", placeholder: "e.g. Texel shearlings" })}</div>
    <div class="form-group">${money ? textField({ name: "price", label: "Total price (£)", inputmode: "decimal", optional: true }) : ""}${checkRow("fromMarket", "Came through a market", false, "Starts the 6-day standstill for moves off")}${checkRow("fromGB", "Came from GB", false, "Re-tag with NI tags within 20 days")}</div>
    ${moreDetails(html`${textField({ name: "date", label: "Date", type: "date", value: todayStr() })}${textField({ name: "qdays", label: "Quarantine (days)", inputmode: "numeric", value: String(snap.s.quarantineDays) })}
      ${pair(textField({ name: "tagFrom", label: "First tag", placeholder: "optional" }), textField({ name: "tagTo", label: "Last tag", placeholder: "optional" }))}${textField({ name: "docSerial", label: "Their document no.", optional: true })}${textField({ name: "otherAddress", label: "Address", optional: true })}`)}</form>`);
  const st = countRow(); const mp = mobPickRow(snap, { label: "Into mob" }); body.querySelector("[data-mob]").prepend(st.node, mp.node);
  const { form, refresh } = entrySheet({ title: "Buy in", body, label: "Save purchase", missing: (v) => (!v.otherFlock && !v.otherName ? "Add where they came from" : !st.value() ? "Add how many" : !mp.mob() && !v.newMob ? "Choose a mob or name a new one" : null),
    save: (v, sh) => {
      const mobId = v.newMob ? A.createMob(snap.lid, { name: v.newMob, cls: "ewes", count: 0, date: v.date }) : mp.mob().id;
      A.movement(snap.lid, { kind: "on", date: v.date, mobId, mobName: v.newMob || mp.mob().name, count: st.value(), otherFlock: v.otherFlock, otherName: v.otherName, otherAddress: v.otherAddress, tagFrom: v.tagFrom, tagTo: v.tagTo, docSerial: v.docSerial, fromMarket: v.fromMarket, fromGB: v.fromGB, quarantine: true, quarantineDays: +v.qdays || snap.s.quarantineDays, description: `${st.value()} from ${v.otherName || v.otherFlock}` });
      if (money && +v.price > 0) A.purchaseFinance(snap.lid, { amount: +v.price, date: v.date, note: `${st.value()} sheep from ${v.otherName || v.otherFlock}` });
      sh.close(true, { force: true }); toast(`${st.value()} bought in · quarantine ${+v.qdays || snap.s.quarantineDays} days`);
    } });
  st.onChange(refresh); autoMore(body, form, (v) => [givenDay(v.date, snap.today), `${v.qdays || snap.s.quarantineDays} days quarantine`, "tags"]);
}
export { num, raw };
