// "Which meal" on the ration form, and the meal prices on the Feed prices form (Tom, 24 Dec) —
// shared by beef, dairy and sheep. The maths and the meal list are in beef/model/meals.js.
import { html } from "../core/html.js";
import { el } from "../ui/dom.js";
import { textField, selectField } from "../ui/form.js";
import { mealNamed, withMeal, priceList } from "./beef/model/meals.js";
import { updateRecord } from "../services/records.js";

const NEW = "+new";
/** The picker; goes above the "Meal for the group" box. */
export function mealFields(book, ration) {
  return html`<div class="form-group" data-meal>${selectField({ name: "mealId", label: "Which meal", value: ration?.mealId || "",
    options: [{ value: "", label: book.meals.length ? "Other meal (no name)" : "Meal (no name)" }, ...book.meals.map((m) => ({ value: m.id, label: m.name })), { value: NEW, label: "Add a meal…" }] })}
    <div data-mealname>${textField({ name: "mealName", label: "Name of the meal", placeholder: "e.g. 15% protein nut", maxlength: 40 })}</div>
    <div data-mealprice>${textField({ name: "mealPrice", label: "Its price (£ a tonne)", inputmode: "decimal", optional: true })}</div></div>`;
}
/** What the form has chosen: { id, name, perTonne, isNew }. */
export function chosenMeal(book, v) {
  const typed = +v.mealPrice > 0 ? +v.mealPrice : null;
  const m = v.mealId === NEW ? mealNamed(book, v.mealName) : { id: v.mealId || "", name: v.mealId ? book.nameOf(v.mealId) : "", isNew: false };
  return { ...m, perTonne: (m.isNew ? 0 : book.priceOf(m.id)) || typed };
}
/** Show the name box for a new meal, and the price box when it has no price and this person sets prices. */
export function paintMeal(body, book, v, canPrice) {
  const adding = v.mealId === NEW; const known = adding ? (v.mealName ? mealNamed(book, v.mealName) : null) : { id: v.mealId || "" };
  body.querySelector("[data-mealname]").hidden = !adding;
  body.querySelector("[data-mealprice]").hidden = !canPrice || !!(known && !known.isNew && book.priceOf(known.id));
}
export const mealMissing = (v) => (v.mealId === NEW && !String(v.mealName || "").trim() ? "Name the meal" : null);
/** Ration fields for the choice; saves a newly typed price through save({ general } or { meals }). */
export function saveMeal(book, v, canPrice, save) {
  const m = chosenMeal(book, v);
  if (canPrice && m.perTonne && m.perTonne !== book.priceOf(m.id)) save(m.id ? { meals: withMeal(book, m) } : { general: m.perTonne });
  return m.id ? { mealId: m.id, mealName: m.name } : { mealId: null, mealName: null };
}

// ---------- Feed prices form ----------
const row = (i, m) => html`<div class="form-group meal-price" data-mealrow="${i}" data-id="${m.id || ""}">${textField({ name: `mn${i}`, label: "Meal", value: m.name || "", placeholder: "e.g. Beef meal blend", maxlength: 40 })}${textField({ name: `mp${i}`, label: "Price (£ a tonne)", value: m.perTonne || "", inputmode: "decimal", optional: true })}</div>`;
export function mealPriceRows(book) {
  return html`<div data-mealrows>${book.meals.map((m, i) => row(i, m))}</div>
    <button type="button" class="btn secondary" data-addmeal style="margin:12px 0">Add a meal</button>
    <p class="hint">${book.meals.length ? "Each group's cost uses the price of the meal it's on. Clear the name to remove a meal no group has been fed." : "Feeding different meals to different groups? Add each one with its own price, then choose it on the group's feed."}</p>`;
}
export function wireMealRows(body) {
  body.querySelector("[data-addmeal]").onclick = () => { const w = body.querySelector("[data-mealrows]"); const n = el(row(w.children.length, {})); w.append(n); n.querySelector("input").focus(); };
}
const readRows = (body, v) => [...body.querySelectorAll("[data-mealrow]")].map((r) => ({ id: r.dataset.id, name: String(v[`mn${r.dataset.mealrow}`] || "").trim(), perTonne: +v[`mp${r.dataset.mealrow}`] || null }));
export function mealRowsMissing(body, book, v) {
  const rows = readRows(body, v); const names = rows.map((r) => r.name.toLowerCase()).filter(Boolean);
  if (rows.some((r) => !r.name && (r.perTonne && !r.id || book.meals.find((m) => m.id === r.id)?.used))) return "Give the meal a name";
  return new Set(names).size !== names.length ? "Two meals have the same name" : null;
}
/** The new price list from the form. */
export function readMealRows(body, book, v) {
  const out = []; const taken = { meals: [...book.meals] };
  for (const r of readRows(body, v)) { if (!r.name) continue; const m = r.id ? r : { ...mealNamed(taken, r.name), perTonne: r.perTonne }; if (!r.id) taken.meals.push(m); out.push(m); }
  return priceList(out);
}
/** A meal renamed on the prices form is renamed on the rations too, so everyone sees the same name. */
export function renameMeals(lid, feedGroups, meals) {
  const names = new Map(meals.map((m) => [m.id, m.name]));
  for (const g of feedGroups || []) { if (g.deleted || !(g.rations || []).some((r) => names.has(r.mealId) && names.get(r.mealId) !== r.mealName)) continue;
    updateRecord(lid, "feedGroups", g, { rations: g.rations.map((r) => (names.has(r.mealId) ? { ...r, mealName: names.get(r.mealId) } : r)) }); }
}
