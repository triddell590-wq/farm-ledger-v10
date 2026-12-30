// Feed kit (Tom, 2 Dec): beef's feed system for any ledger — silage pits drawn block by block,
// bales, "used today", the fodder budget card, silage and meal by group, the whole-group ration
// form, and feed prices. Dairy (its Milking/Dry/Heifer groups) and sheep (mobs) use it; the maths
// is beef's own (sectors/beef/model/feed.js, feed-costs.js), so every ledger works out the same way.
//
// k = { lid, today, silage (the "silage" meta doc), saveSilage(changes), canSil, canFeed, money }
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet } from "../ui/sheet.js";
import { textField, stepperField, wireForm, guardButton, segmented } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { shortDate, todayStr } from "../core/dates.js";
import { num, moneyText, listDate, listDateY } from "../ui/format.js";
import { groupLabel } from "../screens/common.js";
import { pitGeom, silageList, fodderBudget, rationOn, stopRations } from "./beef/model/feed.js";
import { mealBook, logPrices } from "./beef/model/meals.js";
import { mealFields, chosenMeal, paintMeal, mealMissing, saveMeal, mealPriceRows, wireMealRows, mealRowsMissing, readMealRows } from "./meal-fields.js";

const kg = (v) => (v >= 1000 ? `${num(v / 1000, 2)} t` : `${num(v, v < 10 ? 1 : 0)} kg`);

/** A form in a sheet with one Save button (the same behaviour as each sector's own). */
export function formSheet({ title, body, label, missing = () => null, save }) {
  const btn = el(html`<button type="button" class="btn">${label}</button>`);
  const f = wireForm(body);
  const refresh = () => guardButton(btn, label, () => missing(f.values()));
  f.onChange(refresh); body.addEventListener("click", () => setTimeout(refresh, 0)); refresh();
  const start = JSON.stringify(f.values());
  const sh = openSheet({ title, body, footer: btn, isDirty: () => JSON.stringify(f.values()) !== start, discardTitle: `Discard this ${title.toLowerCase()}?` });
  btn.onclick = async () => { const v = f.values(); if (missing(v)) return; btn.disabled = true; try { await save(v, sh); } finally { btn.disabled = false; } };
  return { sheet: sh, form: f, refresh, btn };
}

// ---------- fodder budget ----------
/** heads = { key: count }, names = { key: label }, rates = { key: t a month }. */
export function fodderCard(k, { stock, heads, names, rates, source = "" }) {
  const sil = k.silage || {}; const pits = silageList(sil);
  if (!stock || (!pits.length && !(sil.bales || []).length)) return html`<div class="card pad"><b>No silage recorded</b><p class="ink-2" style="margin:4px 0 0">Measure your pit or count your bales to see how long it'll last.</p>${k.canSil ? html`<div class="act-grid" style="margin-top:12px"><button type="button" class="btn" data-addpit>Add a pit</button><button type="button" class="btn secondary" data-bales>Add bales</button></div>` : ""}</div>`;
  const bud = fodderBudget({ leftT: stock.leftT, heads, rates, today: k.today, turnout: sil.turnout || null });
  return html`<div class="card"><div class="card-head">Fodder budget</div><div class="list">
      <div class="row no-lead kv-row"><span class="main"><span class="primary">Silage lasts until</span></span><span class="kv-v" style="font-size:22px">${bud.runOut ? listDateY(bud.runOut).slice(4) : "—"}</span></div>
      <div class="row no-lead kv-row"><span class="main"><span class="primary">Turnout planned</span></span><button type="button" class="text-btn" data-turnout>${sil.turnout ? listDate(sil.turnout).slice(4) : "Add a date"}</button></div>
      ${bud.short != null ? html`<div class="row no-lead kv-row"><span class="main"><span class="primary">${bud.short > 0 ? "Short by" : "Spare"}</span></span><span class="kv-v ${bud.short > 0 ? "late" : "ok"}">${bud.short > 0 ? `${bud.short} days · ${num(bud.shortT)} t` : `${-bud.short} days`}</span></div>` : ""}
      <div class="row no-lead kv-row"><span class="main"><span class="primary">In stock</span><span class="secondary">${num(stock.leftT)} t fresh${pits[0]?.dm ? ` · ${num((stock.leftT * pits[0].dm) / 100)} t dry matter` : ""} · eating ${num(bud.perDay, 1)} t a day</span></span></div></div>
    <p class="form-label" style="padding:0 16px">Who's eating <span class="ink-3">t/month</span></p>
    <div class="list">${Object.entries(heads).filter(([, h]) => h).map(([key, h]) => html`<div class="row no-lead kv-row"><span class="main"><span class="primary">${names[key] || key}</span></span><span class="kv-v">${h} × ${rates[key] ?? 0} = ${num(h * (rates[key] ?? 0), 1)}</span></div>`)}</div>
    ${source ? html`<p class="source" style="padding:0 16px 8px">${source}</p>` : ""}</div>`;
}

// ---------- pits and bales ----------
function pitCard(p, i, stock, can) {
  const g = pitGeom(p); if (!g) return html`<div class="card pad">${p.name || "Pit"}: ${num(+p.pitTonnes || 0)} t ${can ? html`<button type="button" class="text-btn" data-pit="${i}">Measure it</button>` : ""}</div>`;
  const eatenBlocks = Math.min(g.blocks, Math.round((+p.usedBlocks || 0) + (stock ? (stock.rationT * 1000) / g.blockKg : 0)));
  const usedCols = Math.floor(eatenBlocks / (g.across * g.high)); const partial = eatenBlocks % (g.across * g.high);
  const cols = Math.min(g.deep, 40); const scale = g.deep / cols;
  const cells = []; for (let r = 0; r < g.across; r++) for (let c = 0; c < cols; c++) { const realC = Math.floor(c * scale); cells.push(realC < usedCols || (realC === usedCols && r < Math.round((partial / (g.across * g.high)) * g.across)) ? 1 : 0); }
  return html`<div class="card pad pit-card"><div class="card-head" style="padding:0">${p.name || `Pit ${i + 1}`}${can ? html`<button type="button" class="text-btn" data-pit="${i}">Edit</button>` : ""}</div>
    <p class="hint" style="margin:4px 0">${num(g.L)} × ${num(g.W)} × ${num(g.H)} ft · ${num(g.tonnes)} t fresh · ${num(g.blocks)} blocks of ${num(g.blockKg)} kg${p.openedOn ? ` · opened ${shortDate(p.openedOn)}` : ""}</p>
    <div class="pit" style="grid-template-columns:repeat(${cols},1fr)" role="img" aria-label="${eatenBlocks} of ${g.blocks} blocks used, open face on the left">${cells.map((u) => html`<i class="${u ? "used" : ""}"></i>`)}</div>
    <p class="hint" style="margin:8px 0 0">${num(eatenBlocks)} of ${num(g.blocks)} blocks used · open face on the left${p.dm ? ` · DM ${p.dm}%` : ""}${p.me ? ` · ME ${p.me}` : ""}${p.dValue ? ` · D-value ${p.dValue}` : ""}</p>
    ${can ? html`<button type="button" class="btn secondary" data-used="${i}" style="margin-top:12px">Used today</button>` : ""}</div>`;
}
/** Silage pits (drawn) and bales, with Add a pit / Add bales. */
export function pitsSection(k, stock) {
  const sil = k.silage || {}; const pits = silageList(sil);
  return html`${pits.length ? html`<div class="section">${groupLabel("Silage pits")}${pits.map((p, i) => pitCard(p, i, i === 0 ? stock : null, k.canSil))}</div>` : ""}
    ${(sil.bales || []).length ? html`<div class="section">${groupLabel("Bales")}<div class="list">${sil.bales.map((b) => html`<div class="row no-lead kv-row"><span class="main"><span class="primary">${b.name || "Bales"}</span></span><span class="kv-v">${b.count} × ${b.kg} kg = ${num((b.count * b.kg) / 1000, 1)} t</span></div>`)}</div></div>` : ""}
    ${k.canSil && (pits.length || (sil.bales || []).length) ? html`<div class="act-grid"><button type="button" class="btn secondary" data-addpit>Add a pit</button><button type="button" class="btn secondary" data-bales>${(sil.bales || []).length ? "Change bales" : "Add bales"}</button></div>` : ""}`;
}
/** Wire the pit, bale and turnout buttons inside `node`. */
export function wirePits(node, k) {
  const pits = () => [...silageList(k.silage)].map((p) => (p.name === "Silage in stock" && !pitGeom(p) ? p : p));
  node.querySelectorAll("[data-addpit]").forEach((b) => (b.onclick = () => pitSheet(k, null, pits().length)));
  node.querySelectorAll("[data-pit]").forEach((b) => (b.onclick = () => pitSheet(k, pits()[+b.dataset.pit], +b.dataset.pit)));
  node.querySelectorAll("[data-used]").forEach((b) => (b.onclick = () => usedSheet(k, +b.dataset.used)));
  node.querySelectorAll("[data-bales]").forEach((b) => (b.onclick = () => balesSheet(k)));
  node.querySelector("[data-turnout]")?.addEventListener("click", () => k.canSil && dateSheet("Turnout planned", k.silage?.turnout, (d) => k.saveSilage({ turnout: d })));
}
function savePits(k, pits) { k.saveSilage({ pits }); }
function pitSheet(k, p, i) {
  p = p || {}; const pits = [...silageList(k.silage)];
  const body = el(html`<form novalidate><div class="form-group">${textField({ name: "name", label: "Name", value: p.name && p.name !== "Silage in stock" ? p.name : `Pit ${i + 1}` })}
    ${textField({ name: "lenFt", label: "Length (ft)", value: p.lenFt ?? p.lengthFt ?? "", inputmode: "decimal" })}${textField({ name: "widFt", label: "Width (ft)", value: p.widFt ?? p.widthFt ?? "", inputmode: "decimal" })}${textField({ name: "htFt", label: "Settled height (ft)", value: p.htFt ?? p.heightFt ?? "", inputmode: "decimal" })}</div>
    <p class="form-label">Your grab's block</p><div class="form-group">${textField({ name: "grabFt", label: "Grab width (ft)", value: p.grabFt ?? 4, inputmode: "decimal" })}${textField({ name: "biteFt", label: "Bite depth (ft)", value: p.biteFt ?? 2.5, inputmode: "decimal" })}${textField({ name: "blockHtFt", label: "Block height (ft)", value: p.blockHtFt ?? 2.5, inputmode: "decimal" })}${textField({ name: "blockKg", label: "A weighed block (kg)", value: p.blockKg ?? "", inputmode: "decimal", optional: true })}${textField({ name: "density", label: "Density (kg/m³)", value: p.density ?? 700, inputmode: "decimal" })}</div>
    <p class="form-label">Analysis</p><div class="form-group">${textField({ name: "dm", label: "Dry matter %", value: p.dm ?? "", inputmode: "decimal", optional: true })}${textField({ name: "me", label: "ME (MJ/kg DM)", value: p.me ?? "", inputmode: "decimal", optional: true })}${textField({ name: "cp", label: "Crude protein %", value: p.cp ?? "", inputmode: "decimal", optional: true })}${textField({ name: "dValue", label: "D-value", value: p.dValue ?? "", inputmode: "decimal", optional: true })}</div>
    <div class="form-group" style="margin-top:12px">${textField({ name: "openedOn", label: "Pit opened", type: "date", value: p.openedOn || "" })}</div>
    <p class="hint">Silage eaten is worked out from each group's ration since the pit opened, plus any blocks you tick off with “Used today”.</p></form>`);
  formSheet({ title: p.lenFt || p.lengthFt ? `Edit ${p.name || "pit"}` : "Add a pit", body, label: "Save pit", missing: (v) => (!(+v.lenFt > 0 && +v.widFt > 0 && +v.htFt > 0) ? "Add length, width and height" : null),
    save(v, sh) { const np = { ...p, ...v }; delete np.pitTonnes; for (const key of ["lenFt", "widFt", "htFt", "grabFt", "biteFt", "blockHtFt", "blockKg", "density", "dm", "me", "cp", "dValue"]) np[key] = v[key] === "" ? null : +v[key]; pits[i] = np; savePits(k, pits); sh.close(true, { force: true }); toast("Pit saved"); } });
}
function usedSheet(k, i) {
  const pits = [...silageList(k.silage)]; const p = pits[i];
  const body = el(html`<form novalidate><div class="form-group">${stepperField("n", "Blocks used today", 2, { min: 1, max: 60 })}</div></form>`);
  formSheet({ title: "Used today", body, label: "Save", save(v, sh) { pits[i] = { ...p, usedBlocks: (+p.usedBlocks || 0) + (+v.n || 0), openedOn: p.openedOn || k.today }; savePits(k, pits); sh.close(true, { force: true }); toast(`${v.n} blocks ticked off`, { action: "Undo", onAction: () => savePits(k, silageList(k.silage).map((x, j) => (j === i ? p : x))) }); } });
}
function balesSheet(k) {
  const b = (k.silage?.bales || [])[0] || {};
  const body = el(html`<form novalidate><div class="form-group">${stepperField("count", "Bales", +b.count || 0, { min: 0, max: 5000, step: 5 })}${textField({ name: "kg", label: "Average weight (kg)", value: b.kg || 650, inputmode: "decimal" })}</div></form>`);
  formSheet({ title: "Bales", body, label: "Save bales", save(v, sh) { k.saveSilage({ bales: +v.count ? [{ name: "Bales", count: +v.count, kg: +v.kg || 650 }] : [] }); sh.close(true, { force: true }); toast("Bales saved"); } });
}
function dateSheet(label, value, done) {
  const body = el(html`<form novalidate><div class="form-group">${textField({ name: "d", label, type: "date", value: value || "" })}</div></form>`);
  formSheet({ title: label, body, label: "Save", save(v, sh) { done(v.d || null); sh.close(true, { force: true }); toast("Saved"); } });
}

// ---------- silage and meal by group ----------
/** Silage or meal: the day and this winter, every group's whole-group amount and a head, the total. */
export function feedTable(today, winter, kind, { blockKg = 0, meals = mealBook(), canFeed, where = "here" }) {
  const isMeal = kind === "meal"; const rows = today.rows.filter((r) => r.ration && (isMeal ? r.meal : r.silage || r.blocks));
  const total = isMeal ? today.kg : today.silage; const season = isMeal ? winter.meal : winter.silage;
  // each group's meal at its own price; a total only when every meal in it has a price
  const sum = (byMeal) => { const c = meals.cost(byMeal); return isMeal && c.total && !c.unpriced.length ? moneyText(c.total, true) : ""; };
  const dayCost = sum(today.byMeal), seasonCost = isMeal && winter.mealCost && !winter.unpriced.length ? moneyText(winter.mealCost, true) : ""; const types = isMeal ? mealTypes(today, winter, meals) : [];
  return html`<div class="section">${groupLabel(isMeal ? "Meal" : "Silage")}
    <div class="tiles"><div class="num-tile"><span class="label">${isMeal ? "Meal" : "Silage"} a day</span><span class="value">${kg(total)}</span><span class="delta">${dayCost || `${rows.length} group${rows.length === 1 ? "" : "s"}`}</span></div>
    <div class="num-tile"><span class="label">This winter so far</span><span class="value">${num(season / 1000, 1)} t</span><span class="delta">${seasonCost || "since 1 Sep"}</span></div></div>
    ${rows.length ? html`<div class="list feed-table" style="margin-top:12px">${rows.map((r) => { const v = isMeal ? r.meal : r.silage; const head = isMeal ? r.perHead : r.silageHead; const price = isMeal ? meals.priceOf(r.mealId) : 0; const cost = (x) => moneyText((x / 1000) * price, true);
        return html`<button type="button" class="row no-lead" data-fg="${r.group.id}" ${canFeed ? "" : "disabled"}><span class="main"><span class="primary">${r.group.name}</span>${isMeal && r.mealId ? html`<span class="secondary ft-meal">${meals.nameOf(r.mealId)}</span>` : ""}
          <span class="secondary">${r.heads} head · ${kg(head)} a head${!isMeal && r.blocks ? ` · ${num(r.blocks, 1)} block${r.blocks === 1 ? "" : "s"} a day` : ""}${price ? ` · ${cost(head)} a head` : ""}</span></span>
          <span class="ft-v"><b>${!isMeal && r.blocks && !blockKg ? `${num(r.blocks, 1)} blocks` : kg(v)}</b><span>${price ? `${cost(v)} a day` : "a day"}</span></span></button>`; })}
      <div class="row no-lead ft-total"><span class="main"><span class="primary">Total a day</span></span><span class="ft-v"><b>${kg(total)}</b>${dayCost ? html`<span>${dayCost}</span>` : ""}</span></div></div>
      ${types.length ? html`<p class="form-label">Each meal</p><div class="list feed-table" data-mealtypes>${types.map((t) => html`<div class="row no-lead"><span class="main"><span class="primary">${t.name}</span><span class="secondary">${[t.price ? `£${num(t.price)} a tonne` : meals.any ? "no price yet" : "", `${kg(t.season)} this winter`].filter(Boolean).join(" · ")}</span></span><span class="ft-v"><b>${kg(t.day)}</b><span>${t.price ? `${moneyText((t.day / 1000) * t.price, true)} a day` : "a day"}</span></span></div>`)}</div>` : ""}
      ${!isMeal && rows.some((r) => r.blocks) && !blockKg ? html`<p class="hint">Measure the pit to turn blocks into kg.</p>` : ""}`
    : html`<div class="card pad ink-2" style="margin-top:12px">${isMeal ? "No meal set for any group." : "No silage set for any group."} Set each group's feed ${where}.</div>`}</div>`;
}

/** Each meal's total over all the groups — what to order — once any group is on a named meal. */
function mealTypes(today, winter, meals) {
  const ids = new Set([...Object.keys(today.byMeal), ...Object.keys(winter.byMeal)]); if (![...ids].some(Boolean)) return [];
  return [...ids].map((id) => ({ id, name: meals.nameOf(id), price: meals.priceOf(id), day: today.byMeal[id] || 0, season: winter.byMeal[id] || 0 })).sort((a, b) => b.day - a.day || b.season - a.season);
}

/** One group's feed as two lines: what the whole group gets a day, then what each head gets. */
export function rationLines(row, empty = "None in the group") {
  if (!row || !row.ration) return null;
  const kgT = (v) => `${num(v, v < 10 ? 1 : 0)} kg`; const blocksOnly = row.blocks && !row.silage;
  const group = [row.meal ? `${kgT(row.meal)} meal${row.ration.mealName ? ` (${row.ration.mealName})` : ""}` : "", blocksOnly ? `${num(row.blocks, 1)} silage block${row.blocks === 1 ? "" : "s"}` : row.silage ? `${kgT(row.silage)} silage` : ""].filter(Boolean);
  const head = [row.meal ? `${kgT(row.perHead)} meal` : "", row.silage ? `${kgT(row.silageHead)} silage` : ""].filter(Boolean);
  return { group: group.length ? `${group.join(" + ")} a day` : "No meal or silage", head: row.heads ? (head.length ? `${head.join(" + ")} a head` : "") : empty };
}

// ---------- the ration form ----------
/**
 * What a group gets — entered for the WHOLE group a day; per head and cost worked out.
 * o = { title, groupName, heads, fg (feed group or null), prices: { meals (price book), silage }, money, blockKg,
 *       silage = true, gain = { target, valueKg } | null, note, save(rec), remove() }
 */
export function rationSheet(k, o) {
  const r = o.fg ? rationOn(o.fg, "9999-12-31") || {} : {}; const n = o.heads || 0;
  const r1 = (v) => (v ? String(Math.round(v * 10) / 10) : "");
  const mealG = r.mealGroup ?? (r.meal != null && n ? r1(+r.meal * n) : ""), silG = r.silageGroup ?? (+r.silage && n ? r1(+r.silage * n) : "");
  const silageOn = o.silage !== false; const meals = o.prices.meals; let price = 0; const silPrice = o.money ? +o.prices.silage || 0 : 0;
  const body = el(html`<form novalidate class="ration-form">
    <p class="hint" style="margin-top:0">${o.note || html`Feeds everyone in <b>${o.groupName}</b> — ${n === 1 ? "1 head" : `${num(n)} head`} now.`}</p>
    <div class="form-group">${textField({ name: "from", label: "Starting", type: "date", value: k.today })}</div>
    <h3 class="ration-h">Meal <span>the whole group, each day</span></h3>
    ${mealFields(meals, r)}
    <div class="form-group">${textField({ name: "mealGroup", label: "Meal for the group (kg a day)", value: mealG, inputmode: "decimal", placeholder: "0" })}</div>
    ${silageOn ? html`<h3 class="ration-h">Silage <span>the whole group, each day</span></h3>
    <div class="seg-wrap">${segmented("how", [{ value: "kg", label: "Weighed in kg" }, { value: "blocks", label: "Grab blocks" }], +r.blocks ? "blocks" : "kg")}</div>
    <div class="form-group" data-kg>${textField({ name: "silageGroup", label: "Silage for the group (kg a day)", value: silG, inputmode: "decimal", placeholder: "0", optional: true })}</div>
    <div class="form-group" data-blocks>${textField({ name: "blocks", label: "Blocks for the group", value: r.blocks || "", inputmode: "decimal", optional: true })}${textField({ name: "every", label: "Every (days)", value: r.every ?? 1, inputmode: "numeric", optional: true })}</div>` : ""}
    ${o.gain ? html`<h3 class="ration-h">Growth <span>optional — no scales needed</span></h3>
    <div class="form-group">${textField({ name: "expectedGain", label: "Expected gain a head (kg a day)", value: o.fg?.expectedGain ?? "", inputmode: "decimal", optional: true, placeholder: o.gain.target ? String(o.gain.target) : "e.g. 0.25" })}</div>
    <p class="hint" style="margin-top:6px">Used for the margin over feed.${o.gain.target ? ` Leave it blank to use ${o.gain.target} kg a day.` : ""}</p>` : ""}
    <div class="card pad ration-sum" data-sum aria-live="polite"></div>
    <p class="hint">A change of ration starts from the date you give; earlier days keep the old ration.</p>${o.fg && rationOn(o.fg, "9999-12-31") ? html`<button type="button" class="text-btn" data-del>Stop recording feed for this group</button>` : ""}</form>`);
  const form = wireForm(body); const money = (v) => moneyText(v, true);
  function paint() {
    const v = form.values(); const blocks = silageOn && v.how === "blocks";
    paintMeal(body, meals, v, k.canPrices); price = o.money ? chosenMeal(meals, v).perTonne || 0 : 0;
    if (silageOn) { body.querySelector("[data-kg]").hidden = blocks; body.querySelector("[data-blocks]").hidden = !blocks; }
    const meal = +v.mealGroup || 0; const every = +v.every > 1 ? +v.every : 1;
    const silage = !silageOn ? 0 : blocks ? ((+v.blocks || 0) / every) * (o.blockKg || 0) : +v.silageGroup || 0;
    const lines = [html`<div class="rs-head">${n ? `${num(n)} head in the group` : "None in the group yet"}</div>`];
    if (n && meal) lines.push(html`<div class="rs-line"><span>Meal a head</span><b>${num(meal / n, 2)} kg a day</b></div>`);
    if (n && meal && price) lines.push(html`<div class="rs-line"><span>Meal cost a head</span><b>${money((meal / 1000 * price) / n)} a day</b></div>`, html`<div class="rs-line"><span>Meal cost for the group</span><b>${money(meal / 1000 * price)} a day · ${money(meal / 1000 * price * 7)} a week</b></div>`);
    else if (n && meal && o.money) lines.push(html`<div class="rs-line ink-2"><span>Add this meal's price to see the cost</span></div>`);
    if (n && silage) lines.push(html`<div class="rs-line"><span>Silage a head</span><b>${num(silage / n, 1)} kg a day</b></div>`, html`<div class="rs-line"><span>Silage for the group</span><b>${num(silage, 0)} kg a day</b></div>`);
    if (n && blocks && +v.blocks && !o.blockKg) lines.push(html`<div class="rs-line ink-2"><span>Measure the pit to turn blocks into kg</span></div>`);
    const g = o.gain && (+v.expectedGain > 0 ? +v.expectedGain : o.gain.target);
    if (n && o.gain && g && o.gain.valueKg && price) { const m = g * o.gain.valueKg - ((meal / 1000) * price + (silage / 1000) * silPrice) / n;
      lines.push(html`<div class="rs-line"><span>Margin over feed a head (est.)</span><b class="${m >= 0 ? "ok-ink" : "late-ink"}">${m < 0 ? "−" : ""}${money(Math.abs(m))} a day</b></div>`); }
    body.querySelector("[data-sum]").replaceChildren(el(html`<div>${lines}</div>`));
  }
  form.onChange(paint); paint();
  const { sheet } = formSheet({ title: o.title, body, label: "Save feed",
    missing: (v) => (!+v.mealGroup && !(silageOn && (v.how === "blocks" ? +v.blocks : +v.silageGroup)) ? "Add the meal or silage" : mealMissing(v)),
    save(v, sh) {
      const blocks = silageOn && v.how === "blocks"; const meal = +v.mealGroup || 0; const sil = !silageOn || blocks ? 0 : +v.silageGroup || 0;
      const ration = { from: v.from || k.today, mealGroup: meal, silageGroup: blocks ? null : sil, meal: n ? Math.round((meal / n) * 100) / 100 : 0, silage: n && !blocks ? Math.round((sil / n) * 100) / 100 : 0, blocks: blocks ? +v.blocks || 0 : 0, every: blocks ? +v.every || 1 : 1, ...saveMeal(meals, v, k.canPrices, k.savePrices) };
      const rations = [...(o.fg?.rations || []).filter((x) => x.from !== ration.from), ration].sort((a, b) => a.from.localeCompare(b.from));
      o.save({ rations, expectedGain: o.gain ? (+v.expectedGain > 0 ? +v.expectedGain : null) : undefined });
      sh.close(true, { force: true }); toast(`${o.groupName}: feed saved`);
    } });
  body.querySelector("[data-del]")?.addEventListener("click", () => { o.remove(); sheet.close(true, { force: true }); toast("Feed stopped"); });
}

// ---------- feed prices ----------
/** The meal prices as lines: one a named meal, and the general price. */
export const mealPriceLines = (meals) => html`${meals.meals.map((m) => html`<span class="mc-line"><span>${m.name}</span><b>${m.perTonne ? `£${num(m.perTonne)} a tonne` : "not set"}</b></span>`)}
    ${meals.meals.length && !meals.general ? "" : html`<span class="mc-line"><span>${meals.meals.length ? "Any other meal" : "Meal price"}</span><b>${meals.general ? `£${num(meals.general)} a tonne` : "not set"}</b></span>`}`;
/** prices = { meals (price book), silage, value? } ; valueLabel shown only when the sector values output by weight. */
export function pricesCard(k, prices, { valueLabel = "", valueText = "" } = {}) {
  if (!k.money) return "";
  return html`<button type="button" class="card pad fc-prices" id="prices" data-prices ${k.canPrices ? "" : "disabled"}>
    ${mealPriceLines(prices.meals)}
    <span class="mc-line"><span>Silage value</span><b>${+prices.silage ? `£${num(+prices.silage)} a tonne` : "not set"}</b></span>
    ${valueLabel ? html`<span class="mc-line"><span>${valueLabel}</span><b>${valueText || "not set"}</b></span>` : ""}
    ${k.canPrices ? html`<span class="mc-open">Change prices${raw(icon("chevron"))}</span>` : ""}</button>`;
}
/** The day new prices start; days already fed keep the price they had. Only asked once there's a price to change. */
export const priceFrom = (today, any) => (any ? html`<div class="form-group">${textField({ name: "pfrom", label: "New prices start", type: "date", value: today })}</div>
    <p class="hint">Feed eaten before this date stays at the old price. Fixing a mistake? Put the date back to when you started feeding.</p>` : "");
/** save({ meal, silage, mealPrices, ...extra }). fields: extra [{ name, label, value, hint }] beyond meal and silage. */
export function pricesSheet(prices, save, { extra = [], silageHint = true } = {}) {
  const book = prices.meals;
  const body = el(html`<form novalidate>${mealPriceRows(book)}<div class="form-group">${textField({ name: "meal", label: book.meals.length ? "Any other meal (£ a tonne)" : "Meal price (£ a tonne)", value: prices.meal || "", inputmode: "decimal", optional: !!book.meals.length })}${textField({ name: "silage", label: "Silage value (£ a tonne)", value: prices.silage || "", inputmode: "decimal", optional: true })}${extra.map((x) => textField({ name: x.name, label: x.label, value: x.value ?? "", inputmode: "decimal", optional: true }))}</div>
    ${priceFrom(todayStr(), book.any || +prices.silage)}
    ${silageHint ? html`<p class="hint">The silage value is what a tonne of your silage cost to make (contractor, fertiliser, plastic) or would sell for — about £30–45 a tonne fresh. It's only used for each group's feed cost and margin, never added to Money.</p>` : ""}
    ${extra.filter((x) => x.hint).map((x) => html`<p class="hint">${x.hint}</p>`)}</form>`);
  wireMealRows(body);
  formSheet({ title: "Feed prices", body, label: "Save", missing: (v) => mealRowsMissing(body, book, v), save(v, sh) { const out = { mealPrices: readMealRows(body, book, v) }; for (const [key, val] of Object.entries(v)) if (key === "pfrom") out.from = val || undefined; else if (!/^m[np]\d+$/.test(key)) out[key] = val === "" ? null : +val; save(out); sh.close(true, { force: true }); toast("Saved"); } });
}

// ---------- where feed prices and feed groups are kept ----------
// Prices are money, so they live in the ledger's finance records (kind "prices": never a money
// entry, never in any total), like beef's. Feed groups are ordinary records in "feedGroups".
import { addRecord, updateRecord } from "../services/records.js";
export const FEED_PRICES_ID = "feed-prices";
export function feedPricesOf(finance, feedGroups = []) {
  const r = (finance || []).find((e) => e.id === FEED_PRICES_ID && !e.deleted) || {};
  return { meals: mealBook({ general: r.mealPerTonne, list: r.mealPrices, feedGroups, log: r.priceLog }), meal: r.mealPerTonne ?? null, silage: r.silagePerTonne ?? null, lambPpk: r.lambPpk ?? null, rec: r.id ? r : null };
}
export function saveFeedPrices(lid, finance, { meal, silage, from, ...extra }) {
  const was = feedPricesOf(finance).rec || {}; const today = todayStr();
  const priceLog = logPrices(was.priceLog, { general: was.mealPerTonne, list: was.mealPrices, silage: was.silagePerTonne }, { general: meal ?? null, silage: silage ?? null, list: extra.mealPrices }, from && from < today ? from : today);
  const changes = { priceLog, mealPerTonne: meal ?? null, silagePerTonne: silage ?? null, ...extra };
  const old = feedPricesOf(finance).rec;
  return old ? updateRecord(lid, "finance", old, changes, { history: false }) : addRecord(lid, "finance", { kind: "prices", category: "Feed prices", note: "Feed prices (not a money entry)", ...changes }, FEED_PRICES_ID);
}
/** Change some of the prices, keeping the rest: { general } or { meals } from the ration form. */
export function patchFeedPrices(lid, finance, { general, meals }) {
  const { rec, meal, silage } = feedPricesOf(finance);
  return saveFeedPrices(lid, finance, { meal: general ?? meal, silage, ...(meals ? { mealPrices: meals } : rec ? {} : { mealPrices: [] }) });
}
/** The feed group tied to one of the ledger's groups (a mob, a dairy group), if any. */
export const feedFor = (feedGroups, groupId) => (feedGroups || []).find((f) => !f.deleted && f.groupId === groupId) || null;
/** Save a group's feed: rec = { rations, expectedGain? } from the ration form. */
export function saveGroupFeed(lid, feedGroups, { groupId, name }, rec) {
  const old = feedFor(feedGroups, groupId); const data = { name, groupId, animalIds: [], rations: rec.rations };
  if (rec.expectedGain !== undefined) data.expectedGain = rec.expectedGain;
  return old ? updateRecord(lid, "feedGroups", old, data) : addRecord(lid, "feedGroups", data);
}
export const stopGroupFeed = (lid, feedGroups, groupId) => { const old = feedFor(feedGroups, groupId); if (old) updateRecord(lid, "feedGroups", old, { rations: stopRations(old.rations, todayStr()) }); };
