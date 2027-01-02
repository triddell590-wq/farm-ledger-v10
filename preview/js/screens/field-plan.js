// Farm → Farm payment → Field plan: each field's soil result, what it needs, what's planned for it this year,
// and DAERA's own planning sheet filled in. The sums are in services/field-plan.js.
import { html, raw, esc } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet } from "../ui/sheet.js";
import { textField, selectField, segmented, chipGroup, wireForm, guardButton } from "../ui/form.js";
import { session } from "../services/session.js";
import { updateRecord } from "../services/records.js";
import { canRead, canWrite } from "../core/policy.js";
import { todayStr, shortDate } from "../core/dates.js";
import { num, plural } from "../ui/format.js";
import { toast } from "../ui/toast.js";
import { printDoc } from "../ui/print.js";
import { makeScreen, largeTitle, backLink, emptyState, groupLabel, farmTabs } from "./common.js";
import { loadPayment, npk, haOf } from "../services/payment.js";
import { planRow, hungriest, shopping, needOf, pIndexOf, isGrass, limeNeeds, limeAcre, kgToUnits, hasCode } from "../services/field-plan.js";
import { CODE_WORDS } from "../services/soil-report.js";
import { readReport, reportDetail, takeSoilPages } from "./soil-report.js";
import { PH_TARGET, P_INDEX, K_INDEX, USES, USE_PRINT, MANURES, SAMPLE_HA, PLAN_SOURCE } from "../content/field-plan.js";
import { spreadSheet, spreadRow, wireSpreads } from "./payment.js";

const pill = (lvl, text) => html`<span class="pill ${lvl}">${raw(icon(lvl === "ok" ? "check" : lvl === "late" ? "alert" : lvl === "due" ? "clock" : "info"))}${text}</span>`;
const chev = raw(icon("chevron"));
export const NEEDS = [["p", "Phosphate"], ["k", "Potash"], ["ph", "Lime"]];
export const needWord = (what, n) => (what === "ph" ? { low: "Needs lime", right: "About right", none: "No result" } : { low: "Short", right: "About right", plenty: "Plenty", none: "No result" })[n];
const shownIndex = (v) => (v === "4" ? "4 or more" : v);
const PILL = { todo: ["neutral", "Plan it"], soil: ["late", "Soil test"], over: ["late", "Too much"], changed: ["due", "Change plan"], ok: ["ok", "Planned"], crop: ["neutral", "Not grass"] };
const rowsOf = (d) => d.fields.map((f) => planRow(f, { year: d.year, today: d.today, low: d.low, spreads: d.spreads, fields: d.fields }));
const amountWords = (r) => [r.m && +r.p.amount > 0 ? `${num(+r.p.amount, 1)} ${r.m.kind === "slurry" ? "gal" : "t"} ${r.m.kind === "slurry" ? "slurry" : /litter|hen|layer/i.test(r.m.name) ? "litter" : "manure"}` : "", ...(r.p?.ferts || []).map((x) => `${num(+x.bags, 2)} ${+x.bags === 1 ? "bag" : "bags"} ${x.product}`)].filter(Boolean);
const mayEdit = (f) => canWrite(f.ledger.role, "fields");

export default async function fieldPlan() {
  const farm = session.farm(); const space = farm?.space; const body = el(html`<div class="pay fp"></div>`); const back = backLink("#/farm/payment", "Farm payment");
  const done = () => makeScreen({ body, title: "Field plan", area: "farm", tab: "more", depth: 2, chrome: { tabs: farmTabs(), tab: "more" } });
  if (!space || !canRead(space.role, "spreads")) { body.append(el(html`<div>${back}${largeTitle("Field plan", farm?.farmName || "")}${emptyState({ iconName: "lock", title: "Only the people who run the farm see this", body: "Ask the farm's owner if you need something from it." })}</div>`)); return done(); }
  const paint = async () => { const d = await loadPayment(farm, todayStr()); const y = window.scrollY; body.replaceChildren(page(d, back, paint)); if (y) window.scrollTo(0, y); return d; };
  const d0 = await paint(); const given = takeSoilPages(); if (given && canWrite(space.role, "fields")) setTimeout(() => readReport(d0, paint, given), 300); return done();
}

const wired = (t, paint, d) => { const n = el(t); const b = n.querySelector("[data-report]"); if (b) b.onclick = () => readReport(d, paint); return n; };
function page(d, back, paint) {
  const rows = hungriest(rowsOf(d)); const grass = rows.filter((r) => r.grass); const n = (s) => grass.filter((r) => r.state === s).length;
  const maker = d.space && canWrite(d.space.role, "fields");
  if (!d.fields.length) return wired(html`<div>${back}${largeTitle("Field plan", d.year)}${emptyState({ iconName: "map", title: "Put your fields on the map first", body: "Draw each field on the map. The acres are worked out for you, and then it can have a soil result and a plan here." })}<div class="btn-col"><a class="btn" href="#/farm/map">Open the map</a>${maker ? html`<button type="button" class="btn secondary" data-report>${raw(icon("camera"))}Read my soil report</button>` : ""}</div>${maker ? html`<p class="hint">Or start from your soil report. Every field on it is added, and you can draw them on the map after.</p>` : ""}</div>`, paint, d);
  const bare = grass.filter((r) => r.soil !== "ok").length;
  const [lvl, big, sub] = n("soil") ? ["late", `${plural(n("soil"), "field")} without a soil result`, "Fertiliser with phosphate isn't allowed on a field until there's a result from the last 4 years."]
    : n("over") ? ["late", `Too much phosphate on ${plural(n("over"), "field")}`, "Open the field to bring it under DAERA's limit."]
    : n("changed") ? ["due", `${plural(n("changed"), "field")} got more than planned`, "Change the plan within 7 days of spreading."]
    : bare ? ["due", bare === grass.length ? "Add your soil results" : `${plural(bare, "soil result")} to add`, "They're on the report from the Soil Nutrient Health Scheme, one line for each field."]
    : n("todo") ? ["due", `${plural(n("todo"), "field")} to plan`, "Tap a field, say what it's for, and the app shows what it can get."]
    : ["ok", "Every field is planned", "Print it and keep it. An inspector can ask to see it."];
  const need = grass.filter((r) => r.soil === "ok" && needOf(r.f, "p") === "low" && !hasCode(r.f, "F")); const buy = shopping(rows); const lime = grass.filter((r) => needOf(r.f, "ph") === "low"); const spread = limeNeeds(grass.map((r) => r.f)), tonnes = spread.reduce((t, x) => t + x.all, 0), noAcres = spread.filter((x) => !x.all).length;
  const node = el(html`<div>${back}${largeTitle("Field plan", `What goes on each field in ${d.year}`)}
    <div class="num-tile hero pay-top ${lvl}"><span class="label">${lvl === "ok" ? "Right now" : "First thing to do"}</span><span class="value words ${lvl}">${big}</span><span class="sub">${sub}</span></div>
    ${maker ? html`<div class="btn-col" style="margin-top:12px"><button type="button" class="btn ${bare ? "" : "secondary"}" data-report>${raw(icon("camera"))}Read my soil report</button></div>` : ""}
    ${need.length || lime.length ? html`<div class="section">${groupLabel("Where it does most good")}<div class="list">
      ${need.length ? html`<div class="row no-lead"><span class="main"><span class="secondary">Slurry first</span><span class="primary">${need.slice(0, 4).map((r) => r.f.name).join(", ")}</span><span class="secondary">${need.length === 1 ? "It's" : "They're"} short of phosphate, and slurry has plenty</span></span></div>` : ""}
      ${lime.length ? html`<div class="row no-lead"><span class="main"><span class="secondary">Lime first</span><span class="primary">${(spread.length ? spread.slice(0, 4).map((x) => `${x.f.name} (${num(x.acre, 1)} t/ac)`) : lime.slice(0, 4).map((r) => r.f.name)).join(", ")}</span><span class="secondary">${spread.length ? `${plural(spread.length, "field")} ${spread.length === 1 ? "needs" : "need"} lime by the lab's figures, worst first.${tonnes ? ` About ${num(Math.ceil(tonnes))} tonnes in all${noAcres ? `, not counting ${plural(noAcres, "field")} with no acres yet` : ""}.` : ""}` : html`Under CAFRE's target of pH ${PH_TARGET.mineral}, or ${PH_TARGET.peat} on peat. Your soil report says how much lime.`}</span></span></div>` : ""}</div></div>` : ""}
    <div class="section">${groupLabel("Fields, hungriest first", `${num(d.fields.reduce((t, f) => t + (+f.acreage || 0), 0), 1)} acres`)}<div class="list">${rows.map((r) => html`<button type="button" class="row no-lead fp-row" data-field="${r.f.id}"><span class="main"><span class="fp-head"><span class="primary">${r.f.name}</span>${r.state === "todo" && r.soil !== "ok" ? pill("neutral", "Add soil") : pill(...PILL[r.state])}</span>
      ${r.grass && r.f.soil && !hasCode(r.f, "H") ? html`<span class="fp-needs">${NEEDS.map(([k, t]) => { const v = needOf(r.f, k); return html`<span class="fp-need ${v}"><small>${t}</small><b>${needWord(k, v)}</b></span>`; })}</span>` : ""}
      <span class="secondary">${!r.grass ? "Ploughed ground: plan it on CAFRE's calculator" : r.use ? [r.use, ...amountWords(r)].join(" · ") : hasCode(r.f, "H") ? "Extensive grazing: the lab advises no fertiliser or lime" : r.soil === "old" ? "The soil result is over 4 years old" : r.soil === "none" ? "No soil result yet" : "Nothing planned yet"}</span></span></button>`)}</div>
      <div class="btn-col" style="margin-top:12px"><a class="btn secondary" href="#/farm/map" data-map>${raw(icon("map"))}See it on the map</a></div></div>
    ${buy.length ? html`<div class="section">${groupLabel("What the plan adds up to")}<div class="list">${buy.map((b) => html`<div class="row no-lead"><span class="main"><span class="primary">${b.name}</span></span><span class="value">${num(Math.ceil(b.amount - 1e-6))}<small> ${b.unit}</small></span></div>`)}</div>
      <p class="hint">${d.low ? `The lower phosphate limits are used, because ${d.grass.byManure && !d.grass.byBag ? "your stock makes under 120 kg of nitrogen a hectare" : "your grass gets under 60 kg of bagged nitrogen a hectare on average"}.` : "The full phosphate limits are used, because your grass gets 60 kg or more of bagged nitrogen a hectare on average."}</p></div>` : ""}
    <div class="section btn-col"><button type="button" class="btn ${lvl === "ok" ? "" : "secondary"}" data-print>${raw(icon("print"))}Print or send the ${d.year} plan</button></div>
    <p class="source">${PLAN_SOURCE} If you have a derogation, you need DAERA's fuller plan instead.</p></div>`);
  node.querySelectorAll("[data-field]").forEach((b) => (b.onclick = () => openField(d, b.dataset.field, paint)));
  node.querySelector("[data-map]").onclick = () => { try { localStorage.setItem("fl-imagery", "soil"); } catch (e) { /* private mode */ } };
  const rd = node.querySelector("[data-report]"); if (rd) rd.onclick = () => readReport(d, paint);
  node.querySelector("[data-print]").onclick = () => printDoc(planDoc(d));
  return node;
}

/** A field's own pop-up: its soil at the top, then what it's for and what goes on. */
export function openField(d, id, paint) {
  const f = d.fields.find((x) => x.id === id); if (!f) return;
  if (isGrass(f) && !f.soil && mayEdit(f)) return soilSheet(d, f, paint, true); // nothing can be worked out until the soil is in
  planSheet(d, f, paint);
}
const again = async (d, f, paint) => { await new Promise((r) => setTimeout(r, 300)); const n = await loadPayment(d.farm, d.today); const g = n.fields.find((x) => x.id === f.id); if (g) planSheet(n, g, paint); };

// ---------- the soil result ----------
export function soilSheet(d, f, paint, first = false) {
  const s = f.soil || {}; const can = mayEdit(f); const big = haOf(f.acreage) > SAMPLE_HA;
  const idx = (name, label, list, v) => html`<div class="need" data-need="${label}"><h2 class="group-label">${label}</h2>${chipGroup(name, list.map((x) => ({ value: x, label: x === "4" ? "4+" : x })), v ? [v] : [], { multi: false })}</div>`;
  const b = el(html`<form novalidate><p class="sheet-lead">Copy these from your soil report</p>
    ${idx("p", "Phosphorus (P) index", P_INDEX, s.p)}${idx("k", "Potassium (K) index", K_INDEX, s.k)}
    <div class="form-group" style="margin-top:14px"><div class="pair">${textField({ name: "ph", label: "pH", value: s.ph ?? "", inputmode: "decimal", placeholder: "e.g. 5.8" })}${textField({ name: "date", label: "Date on the report", type: "date", value: s.date || "" })}</div>
    <div class="pair">${textField({ name: "pMg", label: "Phosphorus, mg/l", value: s.pMg ?? "", inputmode: "decimal", optional: true })}${textField({ name: "fieldNo", label: "Field number", value: f.fieldNo || "", optional: true })}</div></div>
    <div style="margin-top:12px">${segmented("peat", [{ value: "", label: "Ordinary ground" }, { value: "1", label: "Peaty ground" }], s.peat ? "1" : "")}</div>
    <p class="hint">${big ? "This field is over 4 hectares, so it should have more than one sample. Use the one with the highest phosphorus." : "If the report only gives phosphorus in mg/l, type it in and the index is picked for you."}</p>${reportDetail(s)}</form>`);
  if (!can) b.querySelectorAll("input,button").forEach((x) => (x.disabled = true));
  const fm = wireForm(b); const btn = el(html`<button type="button" class="btn">Save</button>`);
  const miss = () => { const v = fm.values(); return !v.p ? "Choose the phosphorus index" : !v.date ? "Add the date on the report" : v.date > d.today ? "That date hasn't come yet" : v.ph !== "" && !(+v.ph >= 3 && +v.ph <= 9) ? "Check the pH" : null; };
  fm.onChange((name) => { if (name === "pMg") { const i = pIndexOf(fm.values().pMg); if (i) b.querySelectorAll('[data-chips="p"] .chip').forEach((c) => c.setAttribute("aria-checked", String(c.dataset.value === i))); } guardButton(btn, "Save", miss); });
  guardButton(btn, "Save", miss); const start = JSON.stringify(fm.values());
  const sh = openSheet({ title: `${f.name}: soil`, body: b, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(fm.values()) !== start });
  btn.onclick = async () => {
    const v = fm.values(); const mg = v.pMg !== "" && pIndexOf(v.pMg) === v.p ? +v.pMg : null; // a figure that disagrees with the index chosen isn't kept
    updateRecord(f.ledger.id, "fields", f, { soil: { ...(v.date === s.date ? s : {}), ...(s.advice && +v.ph !== s.ph ? { advice: { ...s.advice, lime: null } } : {}), date: v.date, p: v.p, k: v.k || null, ph: v.ph === "" ? null : +v.ph, pMg: mg, peat: v.peat === "1" }, fieldNo: v.fieldNo || "" });
    sh.close(true, { force: true }); toast("Soil result saved"); paint(); again(d, f, paint);
  };
}

// ---------- the plan for one field ----------
function planSheet(d, f, paint) {
  const can = mayEdit(f); const p = f.plan?.[d.year] || {}; const grass = isGrass(f); const s = f.soil;
  const tiles = html`<button type="button" class="fp-soil" data-soil ${raw(can ? "" : "disabled")} aria-label="Soil result for ${f.name}"><span class="fp-needs">${NEEDS.map(([k, t]) => { const v = needOf(f, k); return html`<span class="fp-need ${v}"><small>${t}</small><b>${hasCode(f, "H") ? "No advice" : needWord(k, v)}</b><i>${k === "ph" ? (s?.ph ? `pH ${num(s.ph, 1)}` : "") : s?.[k] ? `index ${shownIndex(s[k])}` : ""}</i></span>`; })}</span><span class="fp-when">${s?.date ? `Soil report ${shortDate(s.date)}` : "No soil result yet"}${can ? html`<b>${s ? "Change" : "Add"}</b>` : ""}</span></button>`;
  if (!grass) { const b = el(html`<div><p class="t-body">${f.name} is marked as tillage. The limits for crops depend on the crop, so plan it on CAFRE's own calculator.</p><div class="btn-col" style="margin-top:16px"><a class="btn secondary" href="https://www.daera-ni.gov.uk/onlineservices" target="_blank" rel="noopener">${raw(icon("link"))}Open DAERA online services</a></div><p class="hint">If it's back in grass, change its use on the map.</p></div>`); openSheet({ title: f.name, body: b }); return; }
  const fert = (i, x = {}) => html`<div class="pair" data-fert>${textField({ name: `prod${i}`, label: "Fertiliser", value: x.product || "", placeholder: "e.g. 27-0-0" })}${textField({ name: `bags${i}`, label: "Bags an acre", value: x.bags ?? "", inputmode: "decimal" })}</div>`;
  const ferts = p.ferts?.length ? p.ferts : [{}]; const mk = p.manure || "cattle"; const uses = Object.entries(USES).map(([value, label]) => ({ value, label }));
  const was = d.spreads.filter((r) => (r.fieldIds || []).includes(f.id) && r.kind !== "spray" && String(r.date).startsWith(d.year));
  const a = s?.advice; const says = [a?.lime > 0 ? ["Lime", `${num(limeAcre(a.lime), 1)} t an acre${s.mgMg > 100 ? ". Ask for calcium lime: this ground has plenty of magnesium" : ""}`] : null, a?.k2o > 0 ? ["Potash", `${num(kgToUnits(a.k2o))} units an acre for ${String(a.crop || "the crop").toLowerCase()}, less what slurry gives`] : null].filter(Boolean);
  const b = el(html`<form novalidate class="fp-form">${tiles}${says.length ? html`<div class="sr-says">${says.map(([k, t]) => html`<p><b>${k}</b><span>${t}</span></p>`)}</div>` : ""}${s?.env ? html`<div class="info-card sr-code">${raw(icon("info"))}<span>${CODE_WORDS(s.env)}</span></div>` : ""}
    <div class="need" data-need="use"><h2 class="group-label">What's it for in ${d.year}?</h2>${chipGroup("use", uses, p.use ? [p.use] : /silage/i.test(f.type) ? ["silage"] : /hay/i.test(f.type) ? ["hay"] : /graz/i.test(f.type) ? ["graze"] : [], { multi: false })}</div>
    <div data-cuts style="margin-top:10px">${segmented("cuts", [1, 2, 3, 4].map((n) => ({ value: n, label: n === 1 ? "1 cut" : String(n) })), p.cuts || 1)}</div>
    <div class="fp-answer" data-answer role="status"></div>
    <h2 class="group-label" style="margin-top:16px">For the whole year, an acre</h2>
    <div class="form-group" data-ferts><div class="pair">${selectField({ name: "manure", label: "Slurry or manure", value: mk, options: Object.entries(MANURES).map(([value, m]) => ({ value, label: m.name })) })}${textField({ name: "amount", label: "Gallons an acre", value: p.amount || "", inputmode: "decimal" })}</div>${ferts.map((x, i) => fert(i, x))}</div>
    ${can ? html`<button type="button" class="text-btn" data-more>${raw(icon("plus"))}Another fertiliser</button>` : ""}
    ${was.length ? html`<div class="section">${groupLabel("Spread so far")}<div class="list">${was.map((r) => spreadRow(d, r))}</div></div>` : ""}</form>`);
  const fm = wireForm(b); const btn = el(html`<button type="button" class="btn">Save the plan</button>`); let count = ferts.length;
  const read = () => { const v = fm.values(); const list = []; for (let i = 0; i < count; i++) if (v[`prod${i}`] || v[`bags${i}`]) { const n = npk(v[`prod${i}`]); list.push({ product: v[`prod${i}`], bags: +v[`bags${i}`] || 0, n: n?.[0] ?? null, p: n?.[1] ?? null, k: n?.[2] ?? null }); } return { use: v.use, cuts: v.use === "silage" ? +v.cuts : null, manure: +v.amount > 0 ? v.manure : null, amount: +v.amount > 0 ? +v.amount : null, ferts: list }; };
  const miss = () => { const x = read(); const v = fm.values(); return !x.use ? "Choose what it's for" : v.amount !== "" && !(+v.amount >= 0) ? "Check the slurry amount" : x.ferts.some((z) => !z.product) ? "Add the name of the fertiliser" : x.ferts.some((z) => !(z.bags > 0)) ? "Add the bags an acre" : x.ferts.some((z) => z.n == null) ? "Add the numbers on the bag, like 27-0-0" : null; };
  const answer = () => {
    const x = read(); const g = { ...f, plan: { ...f.plan, [d.year]: x } }; const r = planRow(g, { year: d.year, today: d.today, low: d.grassWith(g), spreads: d.spreads, fields: d.fields });
    const unit = MANURES[fm.values().manure].kind === "slurry"; b.querySelector('[name="amount"]').closest(".field").querySelector("label").textContent = unit ? "Gallons an acre" : "Tonnes an acre";
    b.querySelector("[data-cuts]").hidden = x.use !== "silage";
    const gave = r.fromManure > 0 && r.limit ? ` The ${r.m.kind === "slurry" ? "slurry" : "manure"} gives ${num(r.fromManure)} of the ${num(r.limit)} kg a hectare it can have.` : "";
    const [lvl, big, sub] = !x.use ? ["", "", ""] : r.soil !== "ok" ? ["late", "No phosphate from the bag", r.soil === "old" ? "The soil result is over 4 years old. Use fertiliser with a 0 in the middle, like 27-0-0, until it's tested again." : "There's no soil result. Use fertiliser with a 0 in the middle, like 27-0-0."]
      : r.state === "over" ? ["late", r.limit ? "Too much phosphate" : "No phosphate from the bag", r.limit ? `This plan gives ${num(r.total)} kg a hectare. The most allowed is ${num(r.limit)}.` : `The soil has plenty${d.low ? " for how this farm is run" : ""}, so ${r.fromBag > 0 ? "use fertiliser with a 0 in the middle, like 27-0-0" : "hen manure isn't allowed here"}.`]
      : !(r.limit > 0) ? ["ok", "No phosphate needed", "Use fertiliser with a 0 in the middle, like 27-0-0. Slurry does more good on a hungrier field."]
      : r.room < 1 ? ["ok", "Slurry covers the phosphate", "Use fertiliser with a 0 in the middle, like 27-0-0."]
      : r.fromBag > 0 ? ["ok", "Inside the phosphate limit", `This plan gives ${num(r.total)} of the ${num(r.limit)} kg a hectare allowed.`]
      : ["ok", `Room for ${num(r.room)} kg of phosphate a hectare`, `Each bag an acre of 25-5-5 uses 6 kg of it.${gave}`];
    b.querySelector("[data-answer]").replaceChildren(...(big ? [el(html`<div class="fp-ans ${lvl}"><b>${raw(icon(lvl === "late" ? "alert" : "check"))}${big}</b><span>${sub}</span></div>`)] : []));
    guardButton(btn, "Save the plan", miss);
  };
  fm.onChange(answer); answer();
  const more = b.querySelector("[data-more]"); if (more) more.onclick = () => { b.querySelector("[data-ferts]").append(el(fert(count))); count += 1; if (count >= 4) more.hidden = true; answer(); };
  if (!can) b.querySelectorAll("input,select,button").forEach((x) => (x.disabled = true));
  wireSpreads(b, d, paint); const start = JSON.stringify(read());
  const sh = openSheet({ title: f.name, body: b, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => can && JSON.stringify(read()) !== start });
  const so = b.querySelector("[data-soil]"); if (can) so.onclick = () => { sh.close(true, { force: true }); setTimeout(() => soilSheet(d, f, paint), 300); };
  btn.onclick = () => { updateRecord(f.ledger.id, "fields", f, { plan: { ...f.plan, [d.year]: { ...read(), on: d.today } } }); sh.close(true, { force: true }); toast(`${f.name} planned`); paint(); };
}
// ---------- DAERA's planning sheet ----------
const sub5 = "P<sub>2</sub>O<sub>5</sub>";
const HEAD = [["Field No."], ["Crop"], ["Area of crop (ha)"], ["Soil P index (from analysis)"], [`${sub5} requirement for crop according to soil P index (kg per ha)`, "Annex J*", 1], ["Type of organic manure to be applied", "Annex G*"], ["Total amount of organic manure to be applied (m<sup>3</sup> or t)"], [`Available ${sub5} content of organic manure to be applied (kg per m<sup>3</sup> or t)`, "Annex G*"], [`Total amount of available ${sub5} supplied to crop in organic manure (kg)`, "(F) x (G)"], ["Type of fertiliser product to be applied"], ["Total amount of fertiliser product to be applied (kg)"], [`Total amount of ${sub5} from fertiliser to be applied (kg)`, "(I) x (J)"]];
/** Annex T, as DAERA prints it: one line a field, with a second line for a second fertiliser. */
export function planDoc(d) {
  const rows = rowsOf(d).filter((r) => r.use).sort((a, b) => String(a.f.fieldNo || a.f.name).localeCompare(String(b.f.fieldNo || b.f.name), "en", { numeric: true })); const kg = (x) => num(x, 1);
  const lines = rows.flatMap((r) => { const f = r.f; const list = r.p.ferts?.length ? r.p.ferts : [null]; const crop = r.p.use === "silage" ? USE_PRINT.silage.slice(0, r.p.cuts || 1).join(", ") : USE_PRINT[r.p.use]; const on = r.m && r.mHa > 0;
    return list.map((x, i) => { const prod = x ? (x.bags / 0.404686) * 50 * r.area : 0;
      const a = i ? Array(9).fill("") : [[f.fieldNo, f.name].filter(Boolean).join(" "), crop, num(r.area, 2), r.index ? `${r.index === "4" ? "4 or more" : r.index}${f.soil.pMg != null ? ` (${num(f.soil.pMg, 1)} mg/l)` : ""}` : "", r.limit ?? "", on ? r.m.print || r.m.name : "", on ? kg(r.mHa * r.area) : "", on && r.each != null ? r.each : "", on && r.each != null ? kg(r.fromManure * r.area) : ""];
      return [...a, x ? x.product : "", x ? num(prod) : "", x ? kg((prod * (x.p || 0)) / 100) : "", i ? "" : kg(r.total)]; }); });
  while (lines.length < 7) lines.push(Array(13).fill(""));
  const dates = [...new Set(rows.map((r) => r.f.soil?.date).filter(Boolean))].sort().map((x) => x.split("-").reverse().join("/"));
  const th = ([t, foot, shade]) => `<th class="${shade ? "sh" : ""}"><div>${t}</div>${foot ? `<div class="ft">${foot}</div>` : ""}</th>`;
  const __html = `<div class="fpt"><p class="fpt-t">Fertilisation plan ${esc(d.year)}</p><p class="fpt-s">${esc([d.farm.farmName, d.saved.businessId && `Farm business no: ${d.saved.businessId}`, dates.length && `Soil analysis dated ${dates.join(", ")}`].filter(Boolean).join("   ·   "))}</p>
    <table><colgroup>${[9, 9, 6, 7, 8, 9, 8, 8.5, 8.5, 8, 7.5, 7.5, 9].map((w) => `<col style="width:${w}%">`).join("")}</colgroup><thead><tr><th colspan="13" class="sh c">Phosphate (${sub5}) planning sheet</th></tr>
    <tr><th colspan="5" class="c">Grass/crop details</th><th colspan="4" class="sh c">Organic manure<br>(including livestock manures)</th><th colspan="3" class="c">Chemical (${sub5}) fertiliser</th><th rowspan="2" class="sh"><div>Total ${sub5} to be applied per ha (kg)</div><div class="ft">((H) + (K)) ÷ (B)</div></th></tr>
    <tr>${HEAD.map(th).join("")}</tr><tr class="lt">${["", ..."ABCDEFGHIJKL"].map((x) => `<th class="sh c">${x ? `(${x})` : ""}</th>`).join("")}</tr></thead>
    <tbody>${lines.map((l) => `<tr>${l.map((c, i) => `<td class="${i === 4 ? "sh" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="fpt-n">* Annexes G and J of DAERA's Nutrients Action Programme guidance.${d.low ? " Limits for extensively managed grassland (Annex J, Table 20) are used where they apply." : ""} Layout as Annex T, filled in by Farm Ledger on ${esc(d.today.split("-").reverse().join("/"))}.</p></div>`;
  return { title: `Fertilisation plan ${d.year}`, __html };
}
