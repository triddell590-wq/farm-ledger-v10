// Farm → More → Farm payment: everything that can cost money off the Farm Sustainability Payment, in the
// order it matters. Worked out from records already kept (services/payment.js); nothing is asked for twice.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { textField, selectField, segmented, chipGroup, checkRow, wireForm, guardButton } from "../ui/form.js";
import { session } from "../services/session.js";
import { auth } from "../core/auth.js";
import { addRecord, updateRecord, softDelete, setMeta, getMeta } from "../services/records.js";
import { canRead, canWrite, canWriteMeta } from "../core/policy.js";
import { todayStr, shortDate, daysBetween } from "../core/dates.js";
import { num, plural } from "../ui/format.js";
import { toast } from "../ui/toast.js";
import { printDoc } from "../ui/print.js";
import { makeScreen, largeTitle, backLink, emptyState, groupLabel, farmTabs } from "./common.js";
import { loadPayment, conditionRows, spreadOn, spreadWarnings, nitrogenYear, standardRows, nextDates, npk, baseAmount, haOf } from "../services/payment.js";
import { planWarnings, planRow } from "../services/field-plan.js";
import { SOURCE, SPREAD, N_NAMES, STANDARDS } from "../content/farm-payment.js";

const pill = (lvl, text) => html`<span class="pill ${lvl}">${raw(icon(lvl === "ok" ? "check" : lvl === "late" ? "alert" : lvl === "due" ? "clock" : "info"))}${text}</span>`;
const chev = raw(icon("chevron")); const dm = (iso) => shortDate(iso).replace(/ \d{4}$/, "");
const KIND = { slurry: "Slurry", fym: "Farmyard manure", fertiliser: "Fertiliser", spray: "Spray" };
const UNITS = { slurry: [["gal", "gallons"], ["m3", "m³"]], fym: [["t", "tonnes"]], fertiliser: [["bags", "bags (50 kg)"], ["t", "tonnes"], ["kg", "kg"]], spray: [["l/ha", "litres a hectare"], ["ml/ha", "ml a hectare"], ["kg/ha", "kg a hectare"]] };
const unitWord = (r) => Object.values(UNITS).flat().find(([k]) => k === r.unit)?.[1] || r.unit || "";
const amountText = (r) => (+r.amount > 0 ? `${num(+r.amount, 2)} ${unitWord(r)}` : "");
const whereText = (d, r) => (r.fieldIds || []).map((id) => d.fields.find((f) => f.id === id)?.name).filter(Boolean).concat(r.place || []).join(", ") || "No field given";

export default async function payment({ params }) {
  const farm = session.farm(); const space = farm?.space; const view = params.view || "";
  const body = el(html`<div class="pay"></div>`); const back = view ? backLink("#/farm/payment", "Farm payment") : backLink("#/farm/more", "More");
  const done = (title) => makeScreen({ body, title, area: "farm", tab: "more", depth: view ? 2 : 1, chrome: { tabs: farmTabs(), tab: "more" } });
  if (!space || !canRead(space.role, "spreads")) { body.append(el(html`<div>${back}${largeTitle("Farm payment", farm?.farmName || "")}${emptyState({ iconName: "lock", title: "Only the people who run the farm see this", body: "Ask the farm's owner if you need something from it." })}</div>`)); return done("Farm payment"); }
  let d; const paint = async () => { d = await loadPayment(farm, todayStr()); const y = window.scrollY; const node = view === "record" ? record(d, back, paint) : view ? standard(d, view.slice(-1), back, paint) : home(d, back, paint); body.replaceChildren(node); if (y) window.scrollTo(0, y); };
  await paint();
  return done(view === "record" ? "Nutrient record" : view ? "Standard" : "Farm payment");
}

// ---------- the page ----------
function home(d, back, paint) {
  const { today, saved } = d; const y = today.slice(0, 4); const cond = conditionRows(saved.conditions, { today, cattle: d.cattle });
  const std = standardRows({ items: d.items, extra: d.extra, ticks: saved.ticks, today }); const gaps = std.reduce((t, s) => t + s.gaps, 0);
  const next = cond.find((c) => c.state === "late") || cond.find((c) => c.state === "todo"); const can = canWrite(d.space.role, "spreads");
  const [lvl, big, sub] = next?.state === "late" ? ["late", `${next.lost}% at risk`, `${next.name} should have been finished by ${shortDate(next.by)}.`]
    : gaps ? ["late", plural(gaps, "thing") + " to fix", "An inspector could pick these up. They're under the standards below."]
    : next && next.days <= 150 ? ["due", `${next.name}`, `Finish by ${shortDate(next.by)}, or ${next.first}% comes off the ${next.by.slice(0, 4)} payment.`]
    : ["ok", "Nothing pressing", "Nothing in your records puts the payment at risk today."];
  const why = { soil: "soil", genetics: "genetics", carbon: "carbon" };
  const yr = +y - 1; const n = nitrogenYear({ ...d, year: yr, derogation: saved.derogation }); const recLeft = daysBetween(today, `${y}-06-30`);
  const node = el(html`<div>${back}${largeTitle("Farm payment", "Farm Sustainability Payment")}
    <div class="num-tile hero pay-top ${lvl}"><span class="label">${lvl === "ok" ? "Right now" : "First thing to do"}</span><span class="value words ${lvl === "ok" ? "ok" : lvl}">${big}</span><span class="sub">${sub}</span></div>

    <div class="section">${groupLabel("Can I spread today?")}<div class="list">${["slurry", "fym", "fertiliser"].map((k) => { const o = spreadOn(k, today); return html`<div class="row no-lead"><span class="main"><span class="primary">${SPREAD[k].name}</span><span class="secondary">${o.open ? `Stay ${o.water} m from water${o.lake ? `, ${o.lake} m from a lake` : ""}${o.max ? ` · at most ${o.max} ${k === "fym" ? "tonnes" : "m³"} a hectare` : ""}` : `Opens ${dm(o.until)}`}</span></span>${pill(o.open ? "ok" : "late", o.open ? "Allowed" : "Not yet")}</div>`; })}</div>
      <p class="hint">Never on wet, frozen or snowy ground, or with heavy rain forecast in the next 48 hours.</p>
      ${can ? html`<button type="button" class="btn secondary" data-spread>${raw(icon("plus"))}Write down a spread or spray</button>` : ""}
      ${d.spreads.length ? html`<div class="list" style="margin-top:12px">${d.spreads.slice(0, 3).map((r) => spreadRow(d, r))}</div>` : ""}</div>

    <div class="section">${groupLabel("Scheme training")}<div class="list">${cond.map((c) => html`<button type="button" class="row no-lead" data-cond="${c.id}"><span class="main"><span class="primary">${c.name}</span><span class="secondary">${c.state === "done" ? "Registered and trained" : c.state === "wait" ? "Nothing to do until DAERA opens it" : `${c.first}% off the payment if it's missed`}</span></span>${c.state === "done" ? pill("ok", "Done") : c.state === "wait" ? pill("neutral", "Not open") : pill(c.state === "late" ? "late" : c.days <= 150 ? "due" : "neutral", c.state === "late" ? "Late" : `By ${c.days > 300 ? shortDate(c.by) : dm(c.by)}`)}</button>`)}</div></div>

    <div class="section">${groupLabel("The seven standards")}<p class="hint" style="margin-top:0">What an inspector checks. The app looks through your records and shows what's missing.</p><div class="list">${std.map((s) => html`<a class="row" href="#/farm/payment/standard-${s.id}"><span class="tile neutral pay-n">${s.id}</span><span class="main"><span class="primary">${s.name}</span></span>${s.gaps ? pill("late", `${s.gaps} to fix`) : s.fix.length ? pill("due", `${s.fix.length} due`) : s.look ? pill("neutral", `${s.look} to check`) : pill("ok", "In order")}<span class="chev">${chev}</span></a>`)}</div></div>

    ${planLink(d)}
    <div class="section">${groupLabel("Nutrient record")}<a class="list row pay-rec" href="#/farm/payment/record"><span class="main"><span class="primary">${yr} record</span><span class="secondary">${saved.recordDone?.[yr] ? `Finished ${shortDate(saved.recordDone[yr])}` : recLeft >= 0 ? `Has to be ready by 30 June · mostly filled in for you` : "Should have been ready by 30 June"}</span></span>${saved.recordDone?.[yr] ? pill("ok", "Done") : n.perHa != null && d.landSure ? html`<span class="value">${num(n.perHa)}<small> kg N/ha</small></span>` : ""}<span class="chev">${chev}</span></a></div>

    <div class="section">${groupLabel("Dates coming up")}<div class="list">${nextDates(today, 5).map((x) => html`<div class="row pay-date"><span class="d ${x.kind}"><b>${+x.date.slice(8)}</b>${dm(x.date).split(" ")[1]}</span><span class="main"><span class="primary">${x.text}</span></span></div>`)}</div>
      ${canWriteMeta(d.space.role, "payment") ? html`<div class="form-group" style="margin-top:12px">${checkRow("applied", `${y} payment application sent`, !!saved.applied?.[y], "Apply on DAERA's website by 15 May")}</div>` : ""}</div>
    <p class="source">${SOURCE}</p></div>`);
  node.querySelectorAll("[data-cond]").forEach((b) => (b.onclick = () => conditionSheet(d, cond.find((c) => c.id === b.dataset.cond), paint)));
  const sp = node.querySelector("[data-spread]"); if (sp) sp.onclick = () => spreadSheet(d, null, paint); wireSpreads(node, d, paint);
  const ap = node.querySelector("[data-check=applied]"); if (ap) ap.onclick = async () => { await save(d, { applied: { ...saved.applied, [y]: saved.applied?.[y] ? null : today } }); paint(); };
  return node;
}
function planLink(d) {
  const rows = d.fields.map((f) => planRow(f, { year: d.year, today: d.today, low: d.low, spreads: d.spreads, fields: d.fields })).filter((r) => r.grass);
  const bad = rows.filter((r) => ["soil", "over", "changed"].includes(r.state)).length; const set = rows.filter((r) => r.use).length; const soil = rows.filter((r) => r.soil === "ok").length;
  return html`<div class="section">${groupLabel("Soil and spreading plan")}<a class="list row pay-rec" href="#/farm/payment/fields"><span class="main"><span class="primary">Field plan ${d.year}</span><span class="secondary">${rows.length ? `${soil} of ${plural(rows.length, "field")} with a soil result · ${set} planned` : "What each field needs, and what goes on it"}</span></span>${bad ? pill("late", `${bad} to fix`) : rows.length && set === rows.length ? pill("ok", "Planned") : ""}<span class="chev">${chev}</span></a></div>`;
}
const save = async (d, ch) => { await setMeta(d.space.id, "payment", ch); d.saved = { ...d.saved, ...ch }; };
export const spreadRow = (d, r) => html`<button type="button" class="row no-lead" data-sp="${r.id}"><span class="main"><span class="primary">${KIND[r.kind] || "Spread"}${r.product ? ` · ${r.product}` : ""}</span><span class="secondary">${whereText(d, r)}${amountText(r) ? ` · ${amountText(r)}` : ""}</span></span><span class="value">${dm(r.date)}</span></button>`;
export const wireSpreads = (node, d, paint) => node.querySelectorAll("[data-sp]").forEach((b) => (b.onclick = () => spreadSheet(d, d.spreads.find((r) => r.id === b.dataset.sp), paint)));

// ---------- scheme training ----------
function conditionSheet(d, c, paint) {
  const can = canWriteMeta(d.space.role, "payment");
  const b = el(html`<div><p class="sheet-lead">${c.state === "done" ? "Done. Nothing more to do." : c.open ? `Finish by ${shortDate(c.by)}` : "Not open yet"}</p>
    ${c.state === "todo" || c.state === "late" ? html`<p class="t-body" style="margin:0 0 12px">If it isn't done, <b>${c.first}%</b> comes off the ${c.by.slice(0, 4)} payment, then <b>${c.then}%</b> every year until it is.</p>` : ""}
    <p class="t-callout ink-2" style="margin:0 0 16px">${c.why}</p>
    ${c.open ? html`<div class="form-group">${c.steps.map(([k, t]) => checkRow(k, t, !!c.s[k], c.s[k] ? `Ticked ${shortDate(c.s[k])}` : ""))}</div>` : ""}
    ${c.closed && !c.s.reg ? html`<p class="hint">${c.closed}</p>` : ""}
    ${c.link ? html`<div class="btn-col" style="margin-top:16px">${[c.link, c.link2].filter(Boolean).map(([t, u]) => html`<a class="btn secondary" href="${u}" target="_blank" rel="noopener">${raw(icon("link"))}${t}</a>`)}${c.tel ? html`<a class="btn secondary" href="tel:${c.tel[1]}">${raw(icon("phone"))}${c.tel[0]}</a>` : ""}</div>` : ""}</div>`);
  if (!can) b.querySelectorAll("[data-check]").forEach((x) => (x.disabled = true));
  const f = wireForm(b); const btn = el(html`<button type="button" class="btn">Save</button>`);
  const sh = openSheet({ title: c.full, body: b, footer: can && c.open ? btn : null, cancelText: can && c.open ? "Cancel" : "Done" });
  btn.onclick = async () => { const v = f.values(); await save(d, { conditions: { ...d.saved.conditions, [c.id]: Object.fromEntries(c.steps.map(([k]) => [k, v[k] ? c.s[k] || d.today : null])) } }); sh.close(true, { force: true }); toast("Saved"); paint(); };
}

// ---------- one standard ----------
function standard(d, id, back, paint) {
  const s = standardRows({ items: d.items, extra: d.extra, ticks: d.saved.ticks, today: d.today }).find((x) => x.id === id); const can = canWriteMeta(d.space.role, "payment");
  const auto = !!(STANDARDS.find((x) => x.id === id).auto);
  const node = el(html`<div>${back}${largeTitle(s.name, `Standard ${s.id} · ${s.full}`)}
    ${auto ? html`<div class="section">${groupLabel("From your records", s.fix.length || "")}${s.fix.length ? html`<div class="list">${s.fix.map((x) => html`<${raw(x.href ? `a href="${x.href}"` : "div")} class="row no-lead"><span class="main"><span class="primary">${x.text}</span>${x.note ? html`<span class="secondary">${x.note}</span>` : ""}</span>${pill(x.state === "gap" ? "late" : "due", x.state === "gap" ? "Fix" : "Check")}</${raw(x.href ? "a" : "div")}>`)}</div>` : html`<div class="info-card ok">${raw(icon("check"))}<span>Nothing missing in the records the app can check.</span></div>`}</div>` : ""}
    <div class="section">${groupLabel("Only you can see these", `${s.own.length - s.look} of ${s.own.length}`)}<p class="hint" style="margin-top:0">Tick each one when you've looked. The tick lasts a year.</p><div class="form-group">${s.own.map((o) => checkRow(o.id, o.text, o.done, o.on ? (o.done ? `Checked ${shortDate(o.on)}` : `Last checked ${shortDate(o.on)}: look again`) : ""))}</div></div>
    ${id === "1" ? html`<div class="section"><div class="list"><a class="row no-lead" href="#/farm/payment/fields"><span class="main"><span class="primary">Field plan</span><span class="secondary">Soil results, and what goes on each field</span></span><span class="chev">${chev}</span></a><a class="row no-lead" href="#/farm/payment/record"><span class="main"><span class="primary">Nutrient record</span><span class="secondary">Land, stock, nitrogen and spreading</span></span><span class="chev">${chev}</span></a></div></div>` : ""}
    ${id === "2" ? html`<div class="section">${groupLabel("Sprays written down")}${d.spreads.some((r) => r.kind === "spray") ? html`<div class="list">${d.spreads.filter((r) => r.kind === "spray").map((r) => spreadRow(d, r))}</div>` : html`<p class="hint" style="margin-top:0">None yet. Keep each one for 3 years.</p>`}</div>` : ""}
    <p class="source">${SOURCE} An inspector can look at more than is listed here.</p></div>`);
  wireSpreads(node, d, paint);
  node.querySelectorAll("[data-check]").forEach((b) => { if (!can) { b.disabled = true; return; } b.onclick = async () => { const k = b.dataset.check; const o = s.own.find((x) => x.id === k); await save(d, { ticks: { ...d.saved.ticks, [k]: o.done ? null : d.today } }); paint(); }; });
  return node;
}

// ---------- writing down a spread ----------
export function spreadSheet(d, r, paint, first = {}) {
  const can = canWrite(d.space.role, "spreads"); const o = r || { kind: "slurry", date: d.today, by: auth.user?.displayName || "", ...first };
  const b = el(html`<form novalidate>${segmented("kind", [["slurry", "Slurry"], ["fym", "Manure"], ["fertiliser", "Fertiliser"], ["spray", "Spray"]].map(([value, label]) => ({ value, label })), o.kind)}
    <div data-part style="margin-top:12px"></div></form>`);
  const btn = el(html`<button type="button" class="btn">Save</button>`); const f = wireForm(b); const part = b.querySelector("[data-part]"); let kind = null;
  const fieldsBlock = d.fields.length ? html`<div class="need" data-need="fields"><h2 class="group-label">Which fields?</h2>${chipGroup("fieldIds", d.fields.map((x) => ({ value: x.id, label: x.name })), o.fieldIds || [])}</div>` : "";
  const draw = (k) => { const keep = kind ? f.values() : o; kind = k; const u = UNITS[k]; const spray = k === "spray"; const named = spray || k === "fertiliser";
    part.replaceChildren(el(html`<div>${fieldsBlock}<div class="form-group">${d.fields.length ? "" : textField({ name: "place", label: "Which field", value: keep.place || "" })}
      ${named ? textField({ name: "product", label: spray ? "Name of the spray" : "Fertiliser", value: keep.product || "", placeholder: spray ? "As on the label" : "e.g. 27-0-0" }) : ""}
      <div class="pair">${textField({ name: "amount", label: spray ? "Dose" : "How much", value: keep.amount ?? "", inputmode: "decimal" })}${selectField({ name: "unit", label: "Measured in", value: u.some(([x]) => x === keep.unit) ? keep.unit : u[0][0], options: u.map(([value, label]) => ({ value, label })) })}</div>
      <div class="pair">${textField({ name: "date", label: "Date", type: "date", value: keep.date || d.today })}${spray ? textField({ name: "time", label: "Time", type: "time", value: keep.time || "" }) : ""}</div>
      ${spray ? textField({ name: "crop", label: "Crop", value: keep.crop || "Grass" }) : ""}${textField({ name: "by", label: "Done by", value: keep.by || "", placeholder: "You or the contractor", optional: true })}</div><div data-warn></div></div>`));
    const sel = new Set(keep.fieldIds || []); part.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-checked", String(sel.has(c.dataset.value))));
  };
  draw(o.kind);
  const miss = () => { const v = f.values(); const spray = v.kind === "spray"; return d.fields.length && !(v.fieldIds || []).length ? "Choose the fields to save" : !d.fields.length && !v.place ? "Add the field to save" : (spray || v.kind === "fertiliser") && !v.product ? `Name the ${spray ? "spray" : "fertiliser"} to save` : !(+v.amount > 0) ? (spray ? "Add the dose to save" : "Add how much to save") : !v.date ? "Add the date to save" : spray && !v.time ? "Add the time to save" : null; };
  const check = () => { const v = f.values(); if (v.kind !== kind) draw(v.kind); guardButton(btn, "Save", miss);
    b.querySelector("[data-warn]").replaceChildren(...[...spreadWarnings({ ...v, id: r?.id }, d), ...planWarnings({ ...v, id: r?.id, p: v.kind === "fertiliser" ? npk(v.product)?.[1] : null }, d)].map((w) => el(html`<div class="info-card ${w.level === "late" ? "warn" : ""}" style="margin-top:12px" role="status">${raw(icon("alert"))}<span>${w.text}</span></div>`))); };
  f.onChange(check); check(); const start = JSON.stringify(f.values());
  if (!can) b.querySelectorAll("input,select,button").forEach((x) => (x.disabled = true));
  if (r && can) { const del = el(html`<button type="button" class="text-btn danger" style="margin-top:12px">Remove this record</button>`); b.append(del); del.onclick = async () => { if (await confirmSheet({ title: "Remove this record?", confirm: "Remove", danger: true })) { softDelete(d.space.id, "spreads", r.id); sh.close(true, { force: true }); toast("Removed"); paint(); } }; }
  const sh = openSheet({ title: r ? "Spreading record" : "Write down a spread", body: b, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(f.values()) !== start });
  btn.onclick = async () => { const v = f.values(); const n = v.kind === "fertiliser" ? npk(v.product) : null; const rec = { kind: v.kind, fieldIds: v.fieldIds || [], place: v.place || "", product: v.product || "", amount: +v.amount, unit: v.unit, date: v.date, time: v.time || "", crop: v.crop || "", by: v.by || "", n: n?.[0] ?? null, p: n?.[1] ?? null, k: n?.[2] ?? null };
    if (r) await updateRecord(d.space.id, "spreads", r, rec); else await addRecord(d.space.id, "spreads", rec); sh.close(true, { force: true }); toast(`${KIND[v.kind]} saved`); paint(); };
}

// ---------- the nutrient record ----------
let shownYear = null;
function record(d, back, paint) {
  const thisY = +d.today.slice(0, 4); const y = shownYear || thisY - 1; const s = d.saved; const n = nitrogenYear({ ...d, year: y, derogation: s.derogation }); const can = canWriteMeta(d.space.role, "payment");
  const spreads = d.spreads.filter((r) => String(r.date).startsWith(`${y}`)); const late = d.since && d.since > `${y}-02-01`; const fin = s.recordDone?.[y];
  const sheets = [["dairy", "Dairy cattle"], ["beef", "Beef cattle"], ["sheep", "Sheep"]].filter(([k]) => n.lines.some((l) => l.sheet === k));
  const node = el(html`<div>${back}${largeTitle("Nutrient record", `Ready by 30 June ${y + 1}, kept for 5 years`)}
    ${segmented("year", [thisY - 1, thisY].map((v) => ({ value: v, label: String(v) })), y)}
    <div class="num-tile hero" style="margin-top:12px"><span class="label">Nitrogen from livestock manure</span><span class="value ${n.level === "none" ? "" : n.level}">${n.perHa == null ? "—" : num(n.perHa)}<small> kg a hectare</small></span><span class="sub">${n.perHa == null ? (n.days.length ? "Add the land you farm below and the app works this out." : `Starts on 1 February ${y}, the first of DAERA's count days.`) : !d.landSure ? `The limit is ${n.limit}. This only counts the land on your map, so add all the land you farm below to see where you stand.` : n.level === "late" ? `Over the limit of ${n.limit}. Talk to CAFRE or your adviser.` : n.level === "due" ? `Close to the limit of ${n.limit}.` : `The limit is ${n.limit}.`}</span></div>
    ${late && n.lines.length ? html`<div class="info-card" style="margin-top:12px">${raw(icon("info"))}<span>This farm's records started in the app on ${shortDate(d.since)}. Stock that left before then isn't counted, so check the numbers against NIFAIS.</span></div>` : ""}
    ${d.other ? html`<div class="info-card" style="margin-top:12px">${raw(icon("info"))}<span>Pigs and poultry aren't in this figure. Add them with DAERA's own calculator.</span></div>` : ""}

    <div class="section">${groupLabel("Land and stores")}<div class="list"><button type="button" class="row no-lead" data-land><span class="main"><span class="primary">Land you farm</span><span class="secondary">${+s.ha > 0 ? "As you entered it" : d.ha ? `From ${plural(d.fields.length, "field")} on your map` : "Not added yet"}</span></span><span class="value">${d.ha ? `${num(d.ha, 1)} ha` : "Add"}</span><span class="chev">${chev}</span></button>
      <button type="button" class="row no-lead" data-land><span class="main"><span class="primary">Slurry and manure storage</span><span class="secondary">${s.store ? s.store : "Tank sizes, and any you rent"}</span></span>${s.store ? "" : html`<span class="value">Add</span>`}<span class="chev">${chev}</span></button></div></div>
    ${sheets.map(([k, t]) => html`<div class="section">${groupLabel(t, "kg N a year")}<div class="list">${n.lines.filter((l) => l.sheet === k).map((l) => html`<div class="row no-lead"><span class="main"><span class="primary">${N_NAMES[l.line]}</span><span class="secondary">${num(l.avg, 1)} on average × ${l.rate} kg</span></span><span class="value">${num(l.kg)}</span></div>`)}</div></div>`)}
    ${n.lines.length ? html`<p class="hint">Counted on ${n.days.map(dm).join(", ")}, the way DAERA's workbook does it.</p>` : ""}
    <div class="section">${groupLabel(`Spread in ${y}`, spreads.length || "")}${spreads.length ? html`<div class="list">${spreads.map((r) => spreadRow(d, r))}</div>` : html`<p class="hint" style="margin-top:0">Nothing written down for ${y}.</p>`}</div>
    <div class="section">${groupLabel("Keep these with it")}<div class="list"><a class="row no-lead" href="#/farm/documents"><span class="main"><span class="primary">Receipts, soil results and import or export notes</span><span class="secondary">Photograph them into Documents</span></span><span class="chev">${chev}</span></a></div></div>
    <div class="section btn-col"><button type="button" class="btn" data-print>${raw(icon("print"))}Print or send the ${y} record</button>${can && y < thisY ? html`<button type="button" class="btn secondary" data-fin>${fin ? "Not finished after all" : `Mark ${y} as finished`}</button>` : ""}</div>
    <p class="source">Figures follow DAERA's Nutrients Action Programme workbook (section 1). ${SOURCE}</p></div>`);
  wireForm(node).onChange((k) => { if (k === "year") { shownYear = +node.querySelector("[data-seg=year] [aria-checked=true]").dataset.value; paint(); } });
  wireSpreads(node, d, paint); node.querySelectorAll("[data-land]").forEach((b) => (b.onclick = () => can ? landSheet(d, paint) : toast("Only the owner or a manager can change this.")));
  node.querySelector("[data-print]").onclick = async () => printDoc(await recordDoc(d, n, spreads, y));
  const fb = node.querySelector("[data-fin]"); if (fb) fb.onclick = async () => { await save(d, { recordDone: { ...s.recordDone, [y]: fin ? null : d.today } }); toast(fin ? "Marked as not finished" : `${y} record finished`); paint(); };
  return node;
}
function landSheet(d, paint) {
  const s = d.saved; const b = el(html`<form novalidate><div class="form-group">${textField({ name: "ha", label: "Land you farm (hectares)", value: s.ha || (d.mapHa ? num(d.mapHa, 2).replace(/,/g, "") : ""), inputmode: "decimal", placeholder: "From your DAERA maps" })}${textField({ name: "store", label: "Slurry and manure stores", value: s.store || "", placeholder: "e.g. 2 tanks, 25 x 4 x 1.8 m", optional: true })}</div>
    <div class="form-group" style="margin-top:12px">${checkRow("derogation", "We have a nitrates derogation", !!s.derogation, "Agreed with NIEA each year. It raises the limit to 250 kg.")}</div><p class="hint">Count the land you rent in too. 1 hectare is 2.47 acres.</p></form>`);
  const f = wireForm(b); const btn = el(html`<button type="button" class="btn">Save</button>`); const miss = () => (+f.values().ha > 0 ? null : "Add the land to save"); f.onChange(() => guardButton(btn, "Save", miss)); guardButton(btn, "Save", miss);
  const sh = openSheet({ title: "Land and stores", body: b, footer: btn });
  btn.onclick = async () => { const v = f.values(); await save(d, { ha: +v.ha, store: v.store, derogation: v.derogation }); sh.close(true, { force: true }); toast("Saved"); paint(); };
}
/** The record on paper: DAERA's own worksheet headings (NAP Workbook, sections 1.1 and 1.2), then land and spreading. */
export async function recordDoc(d, n, spreads, y) {
  const keeper = (await Promise.all([d.space, ...d.ledgers].map((l) => getMeta(l.id, "keeper").catch(() => null)))).find((k) => k?.name) || {}; const dmy = (x) => String(x).slice(0, 10).split("-").reverse().join("/");
  const ws = [["dairy", "Worksheet A - Livestock manure nitrogen (N) produced by dairy cattle", "A"], ["beef", "Worksheet B - Livestock manure nitrogen (N) produced by beef livestock", "B"], ["sheep", "Worksheet C - Livestock manure nitrogen (N) produced by sheep", "C"]].map(([k, sub, box]) => [k, sub, box, n.lines.filter((l) => l.sheet === k)]).filter((x) => x[3].length);
  const tables = [...ws.map(([, sub, box, ls]) => ({ sub, headers: ["Livestock type", "Average number per year", "N produced per head per year", "N produced (kg N per year)"], rows: [...ls.map((l) => [N_NAMES[l.line], l.avg, l.rate, l.kg]), [`Total (${box})`, "", "", ls.reduce((t, l) => t + l.kg, 0)]] })),
    { sub: "Section 1.2 - Livestock manure nitrogen loading calculation", headers: ["", "", ""], rows: [["Total livestock manure N (kg)", "K", n.total], ["Eligible agricultural area (ha)", "L", d.ha ? num(d.ha, 2) : ""], ["Livestock manure N loading (kg per ha per year) (K÷L)", "M", n.perHa ?? ""], ["Imported slurry/manure (not included above)", "I", ""], ["Exported slurry/manure (not included above)", "J", ""]] },
    { sub: "Agricultural area, field size and location", headers: ["Field", "Use", "Hectares"], rows: d.fields.map((f) => [f.name, f.type || "", num(haOf(f.acreage), 2)]) },
    { sub: "Livestock manure storage capacity", headers: ["Stores"], rows: [[d.saved.store || ""]] },
    { sub: "Fertiliser and organic manure applied", headers: ["Date", "Field", "Type", "Amount", "N content", "N applied (kg)", "P2O5 %", "Done by"], rows: spreads.filter((r) => r.kind !== "spray").reverse().map((r) => [dmy(r.date), whereText(d, r), r.product || KIND[r.kind], amountText(r), r.n != null ? `${r.n}%` : "", r.n != null ? num((baseAmount(r) * r.n) / 100) : "", r.p ?? "", r.by || ""]) },
    { sub: "Plant protection products (sprays)", headers: ["Date", "Time", "Product", "Dose", "Field", "Hectares", "Crop", "Done by"], rows: spreads.filter((r) => r.kind === "spray").reverse().map((r) => [dmy(r.date), r.time || "", r.product, amountText(r), whereText(d, r), num(d.fields.filter((f) => r.fieldIds?.includes(f.id)).reduce((t, f) => t + haOf(f.acreage), 0), 2), r.crop || "", r.by || ""]) }];
  return { title: `Nutrients Action Programme record ${y}`, top: [["Recording year", y], ["Name", keeper.name || d.farm.farmName || ""], ["Herd", keeper.herdNo || ""], ["Farm business no", d.saved.businessId || ""]].filter(([, v]) => v !== ""), tables, note: `Stock counted on ${n.days.map(dmy).join(", ") || "no dates yet"}${d.since && d.since > `${y}-02-01` ? `; records in this app start ${dmy(d.since)}` : ""}.${d.other ? " Pigs and poultry not included." : ""}${d.landSure ? "" : " The area is only the fields on the farm map."}` };
}
