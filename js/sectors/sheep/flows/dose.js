// Treat a mob (design/11 §6.1) and FEC result (§6.2). One medicines record per mob dose
// (Research B batch layout) so the register prints one line per mob dose.
import { html, raw } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { icon } from "../../../ui/icons.js";
import { toast } from "../../../ui/toast.js";
import { confirmSheet } from "../../../ui/sheet.js";
import { textField, selectField, chipGroup, segmented, checkRow } from "../../../ui/form.js";
import { chooseField, pair, moreDetails, moreSays, NOT_SET, wdLine, givenDay } from "../../../ui/med-form.js";
import { todayStr, addDays, daysBetween } from "../../../core/dates.js";
import { entrySheet, mobPickRow, chipsField, opt, groupChip, short, num } from "../ui.js";
import { REASONS, WORMER_GROUPS, groupFromProduct, flukeStage, doseEach, totalDose, groupUses, fecVerdict, fecReduction, preDoseFec, isWormer } from "../model/health.js";
import { BTV_NOTE } from "../model/content.js";
import * as A from "../actions.js";
import { rememberMedicine, bottleLabel, bottleSort } from "../../../services/med-store.js";
const n = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;

export function doseSheet(snap, { reason = "", mob = null } = {}) {
  const products = snap.store.slice().sort(bottleSort);
  const lastFor = (name) => snap.data.medicines.filter((m) => m.productName === name && m.rateMl).sort((a, b) => b.date.localeCompare(a.date))[0];
  const kg = (name, label, value = "", placeholder = "") => textField({ name, label, value, inputmode: "decimal", placeholder });
  const body = el(html`<form novalidate class="med-form">
    <div class="form-group"><div data-mob></div>
      ${checkRow("some", "Only some of the mob", false)}
      <div data-some hidden>${textField({ name: "number", label: "How many", inputmode: "numeric" })}${textField({ name: "tags", label: "Tags", optional: true, placeholder: "Last 5 digits, comma between" })}</div>
      ${chooseField("productId", "Medicine (which bottle)", [...products.map((p) => [p.id, bottleLabel(p, products)]), ["_other", "Not in the store yet: add it"]])}
      <div data-other hidden>${textField({ name: "productName", label: "Its name" })}</div>${NOT_SET("sheep")}
      ${chooseField("reason", "Reason", REASONS, reason)}
      <div data-group-box>${chooseField("wormerGroup", "Wormer group", Object.entries(WORMER_GROUPS).map(([k, g]) => [k, g.label]))}</div>
      ${pair(textField({ name: "batch", label: "Batch", placeholder: "On the bottle" }), textField({ name: "wd", label: "Meat withdrawal (days)", inputmode: "numeric", placeholder: "0 if none" }))}
    </div>
    <p class="hint late-ink" data-rot hidden></p><p class="hint" data-fluke hidden></p>
    <p class="info-card" data-btv hidden style="margin-top:10px">${raw(icon("info"))}<span>${BTV_NOTE} The record exports as a list your vet can use.</span></p>
    <div data-dip hidden><p class="form-label">Dipping</p>${chipGroup("dipType", opt(["OP", "Pyrethroid"]), [], { multi: false })}<div class="form-group" style="margin-top:8px">${textField({ name: "cert", label: "Operator's certificate of competence (no.)" })}${textField({ name: "disposal", label: "Dip disposal method" })}${textField({ name: "niea", label: "NIEA authorisation number", optional: true })}</div><div data-cert-warn></div></div>
    <p class="form-label">Dose</p>
    <div class="form-group">
      <div class="field">${segmented("method", [{ value: "heaviest", label: "Heaviest" }, { value: "bands", label: "By weight band" }, { value: "same", label: "Same for all" }], "heaviest")}</div>
      <div data-m="heaviest">${kg("heaviest", "Heaviest one (kg)")}</div>
      <div data-m="bands" hidden>${[1, 2, 3].map((i) => pair(kg(`b${i}kg`, `Band ${i}: up to (kg)`, ["30", "45", "70"][i - 1]), textField({ name: `b${i}n`, label: "How many", inputmode: "numeric" })))}</div>
      <div data-m="rate">${pair(kg("rateMl", "Dose rate (ml)", "", "from the label"), kg("perKg", "for every (kg)", "", "from the label"))}</div>
      <div data-m="same" hidden>${kg("each", "Dose each (ml)")}</div>
      <div class="med-dose" data-calc></div>
    </div>
    ${moreDetails(html`${textField({ name: "date", label: "Date", type: "date", value: todayStr() })}${textField({ name: "givenBy", label: "Given by", value: A.me() })}${textField({ name: "moveTo", label: "Move after to (field)", optional: true })}`)}
    ${wdLine()}</form>`);
  const mp = mobPickRow(snap, { mob, onChange: () => upd() }); body.querySelector("[data-mob]").append(mp.node);
  const q = (s) => body.querySelector(s);
  const prod = () => products.find((p) => p.id === q("[name=productId]").value) || null;
  const calc = (v) => {
    const all = mp.mob() ? snap.counts.get(mp.mob().id) || 0 : 0; const count = v.some ? n(v.number) || (v.tags ? v.tags.split(",").filter((x) => x.trim()).length : 0) : all;
    const rate = n(v.rateMl), per = n(v.perKg) || 1;
    if (v.method === "same") { const each = n(v.each); return { count, each, total: totalDose(count, each) }; }
    if (v.method === "bands") { const bands = [1, 2, 3].map((i) => ({ to: n(v[`b${i}kg`]), n: n(v[`b${i}n`]) })).filter((b) => b.n > 0); const out = bands.map((b) => ({ ...b, each: doseEach(b.to, rate, per) })); const c = out.reduce((s, b) => s + b.n, 0); return { count: c, bands: out, each: null, total: Math.round(out.reduce((s, b) => s + b.each * b.n, 0) * 10) / 10 }; }
    const each = doseEach(n(v.heaviest), rate, per); return { count, each, total: totalDose(count, each) };
  };
  const upd = () => {
    const v = form.values(); const p = prod(); const name = p ? p.name : v.productName;
    q("[data-other]").hidden = q("[name=productId]").value !== "_other";
    q("[data-notset]").hidden = !p?.notSet;
    q("[data-some]").hidden = !v.some;
    for (const m of ["heaviest", "bands", "same"]) q(`[data-m=${m}]`).hidden = v.method !== m;
    q("[data-m=rate]").hidden = v.method === "same";
    q("[data-btv]").hidden = v.reason !== "BTV-3 vaccine";
    q("[data-dip]").hidden = v.reason !== "Scab";
    const showGroup = v.reason === "Worms" || (!!groupFromProduct(name) && v.reason !== "Fluke");
    q("[data-group-box]").hidden = !showGroup;
    const fl = v.reason === "Fluke" ? flukeStage(name, p?.flukeStages) : ""; q("[data-fluke]").hidden = !fl; q("[data-fluke]").textContent = fl ? `Kills: ${fl}.` : "";
    const g = v.wormerGroup; const uses = g && mp.mob() ? groupUses(snap.data, mp.mob().id, g, snap.today.slice(0, 4)) : 0;
    q("[data-rot]").hidden = uses < 2; q("[data-rot]").textContent = uses >= 2 ? `You've used ${WORMER_GROUPS[g].label} ${uses} times on this mob this year.` : "";
    const c = calc(v);
    const ready = v.method === "same" ? n(v.each) > 0 : n(v.rateMl) > 0 && n(v.perKg) > 0 && (v.method === "bands" ? c.count > 0 : n(v.heaviest) > 0);
    q("[data-calc]").innerHTML = !mp.mob() || !c.count ? `<span class="ink-2">${mp.mob() ? "Add how many were treated" : "Choose the mob to work out the dose"}</span>` : !ready ? `<span class="ink-2">Add the ${v.method === "same" ? "dose" : n(v.rateMl) > 0 && n(v.perKg) > 0 ? "heaviest weight" : "dose rate"}</span>`
      : v.method === "bands" ? `<span>${(c.bands || []).map((b) => `Up to ${b.to} kg: <b>${b.each} ml</b> × ${b.n}`).join("<br>")}</span><span>${c.total} ml in all</span>` : `<span><b>${c.each} ml</b> each</span><span>${c.total} ml for ${c.count}</span>`;
    const wd = n(v.wd); q("[data-wd]").innerHTML = v.wd === "" ? "" : wd > 0 ? `<div class="due">Withdrawal: meat ${wd} days, clear ${short(addDays(v.date || snap.today, wd))}</div>` : `<div class="ok">No meat withdrawal</div>`;
    moreSays(body, [givenDay(v.date, snap.today), v.givenBy && `given by ${v.givenBy}`, v.moveTo && `then to ${v.moveTo}`]);
    const cw = q("[data-cert-warn]"); cw.innerHTML = v.reason === "Scab" && v.dipType === "OP" && !v.cert ? `<div class="field-error" role="alert">${icon("alert")}<span>OP dip needs a certificate of competence. Add one in Training.</span></div>` : "";
  };
  const missing = (v) => {
    if (!mp.mob()) return "Choose the mob to save";
    if (!(prod() || v.productName)) return q("[name=productId]").value === "_other" ? "Name the medicine to save" : "Choose the medicine to save";
    if (!v.reason) return "Choose a reason to save";
    const c = calc(v); if (!c.count) return "Add how many were treated";
    if (v.method !== "same" && !(n(v.rateMl) > 0 && n(v.perKg) > 0)) return "Add the dose rate from the label";
    if (v.wd === "") return "Add the meat withdrawal (0 if none)";
    if (v.reason === "Scab" && v.dipType === "OP" && !v.cert) return "Add the dip certificate to save";
    return null;
  };
  const { form } = entrySheet({ title: "Treat a mob", body, label: "Save dose", missing, save: async (v, sh) => {
    const c = calc(v); const m = mp.mob(); const kept = () => rememberMedicine(snap.ledger, snap.store, { id: prod()?.id, name: prod()?.name || v.productName, batch: v.batch, wdMeat: v.wd, ...(v.method === "same" ? { dosePerHead: v.each } : n(v.rateMl) && n(v.perKg) ? { rateAmount: v.rateMl, rateKg: v.perKg } : {}) }) || undefined;
    if (prod()?.notSet) kept(); // now it has a sheep dose too
    const p = prod() || (v.productName ? { id: kept(), name: v.productName } : null);
    const id = A.dose(snap.lid, { date: v.date, mobId: m.id, mobName: m.name, reason: v.reason, productId: p?.id, productName: p ? p.name : v.productName, batch: v.batch || p?.batch, source: p?.source || undefined, wormerGroup: !q("[data-group-box]").hidden ? v.wormerGroup : undefined, numberTreated: c.count, heaviest: v.method === "heaviest" ? n(v.heaviest) : undefined, doseMethod: v.method, doseEach: c.each, totalDose: c.total, bands: c.bands, rateMl: n(v.rateMl), ratePerKg: n(v.perKg), wdMeatDays: n(v.wd), givenBy: v.givenBy, tags: v.tags ? v.tags.split(",").map((x) => x.trim()).filter(Boolean) : undefined, moveTo: v.moveTo, moveFrom: m.fieldName, dipType: v.reason === "Scab" ? v.dipType : undefined, operatorCert: v.cert, disposalMethod: v.disposal, niea: v.niea, licenceNote: v.reason === "BTV-3 vaccine" ? BTV_NOTE : undefined });
    sh.close(true, { force: true }); toast(`Dose saved: ${m.name}${n(v.wd) ? ` · clear ${short(addDays(v.date, n(v.wd)))}` : ""}`);
    if (v.reason === "Scab" && await confirmSheet({ title: "Is this suspected sheep scab?", body: "Suspected sheep scab must be reported to DAERA — it's an offence not to.", confirm: "Report scab", cancel: "No, it's preventive" })) (await import("./disease.js")).reportSheet(snap, { disease: "scab" });
    return id;
  } });
  // product → wormer group, withdrawal, last-used rate
  q("[name=productId]").addEventListener("change", () => {
    const p = prod(); if (p) {
      q("[name=batch]").value = p.batch || ""; q("[name=wd]").value = p.wdMeat ?? ""; // blank when there's none for sheep: another medicine's days must not stay
      const g = groupFromProduct(p.name) || ""; q("[name=wormerGroup]").value = g;
      const last = lastFor(p.name); const [ml, per] = +p.rateAmount > 0 && +p.rateKg > 0 ? [p.rateAmount, p.rateKg] : last?.ratePerKg ? [last.rateMl, last.ratePerKg] : ["", ""];
      q("[name=rateMl]").value = ml; q("[name=perKg]").value = per; q("[name=each]").value = p.dosePerHead ?? "";
      if (!ml && +p.dosePerHead > 0) body.querySelector("[data-seg=method] [data-value=same]").click();
    }
    upd();
  });
  q("[name=productName]").addEventListener("input", () => { const g = groupFromProduct(q("[name=productName]").value); if (g) q("[name=wormerGroup]").value = g; });
  form.onChange(() => setTimeout(upd, 0)); body.addEventListener("click", () => setTimeout(upd, 0));
  upd();
}

export function fecSheet(snap, { mob = null } = {}) {
  const body = el(html`<form novalidate><div class="form-group" data-mob></div>
    <div class="form-group">${textField({ name: "date", label: "Sample date", type: "date", value: snap.today })}${textField({ name: "lab", label: "Lab or kit", optional: true })}
      ${textField({ name: "strongyle", label: "Strongyle (epg)", inputmode: "numeric" })}${textField({ name: "nematodirus", label: "Nematodirus (epg)", inputmode: "numeric", optional: true })}
      ${textField({ name: "coccidia", label: "Coccidia", optional: true })}${textField({ name: "fluke", label: "Fluke", optional: true })}</div>
    <div data-post></div><div class="calc" data-verdict></div></form>`);
  const mp = mobPickRow(snap, { mob, onChange: () => paintPost() }); body.querySelector("[data-mob]").append(mp.node);
  const recentDoses = () => (mp.mob() ? snap.data.medicines.filter((m) => m.mobId === mp.mob().id && isWormer(m) && daysBetween(m.date, snap.today) <= 21 && daysBetween(m.date, snap.today) >= 5) : []);
  const paintPost = () => { const ds = recentDoses(); body.querySelector("[data-post]").innerHTML = ""; if (ds.length) body.querySelector("[data-post]").append(el(html`<div class="form-group">${selectField({ name: "postDoseOf", label: "Drench check after", value: ds[0].id, options: [...ds.map((d) => ({ value: d.id, label: `${d.productName} ${short(d.date)}` })), { value: "", label: "Not a drench check" }] })}</div>`)); };
  const verdict = (v) => {
    const vd = fecVerdict(v.strongyle, snap.s.fecThreshold); let txt = vd ? `<b>${vd.text}</b> <span class="ink-2">(your threshold ${snap.s.fecThreshold} epg)</span>` : `<span class="ink-2">Add the strongyle count to see the result.</span>`;
    const dose = v.postDoseOf && snap.data.medicines.find((m) => m.id === v.postDoseOf);
    if (dose && v.strongyle !== "") { const pre = preDoseFec(snap.data, dose); const r = pre && fecReduction(+pre.counts?.strongyle, +v.strongyle); txt += r ? `<br>Reduction <b>${r.pct}%</b> from ${pre.counts.strongyle} epg — ${r.ok ? "the wormer worked" : "wormer may not be working. Talk to your vet about resistance."}` : "<br><span class='ink-2'>No count before the dose to compare with.</span>"; }
    return txt;
  };
  const { form } = entrySheet({ title: "FEC result", body, label: "Save FEC", missing: (v) => (!mp.mob() ? "Choose the mob to save" : v.strongyle === "" ? "Add the strongyle count" : null),
    save: (v, sh) => { A.fecResult(snap.lid, mp.mob(), v); sh.close(true, { force: true }); const vd = fecVerdict(v.strongyle, snap.s.fecThreshold); toast(`FEC saved: ${vd.text}`); } });
  const upd = () => { body.querySelector("[data-verdict]").innerHTML = verdict(form.values()); };
  form.onChange(upd); paintPost(); upd();
}
export { num, groupChip };
