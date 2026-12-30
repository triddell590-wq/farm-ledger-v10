// The shared look of the entry pop-ups (Tom, 26 Dec): what must be entered first, short boxes side by
// side, the rest under More details. For medicines, the same order and words in every ledger —
// who, medicine, reason, batch and withdrawal, dose, More details — and the withdrawal always in view.
import { html, raw } from "../core/html.js";
import { icon } from "./icons.js";
import { selectField, chipGroup } from "./form.js";
import { bottleLabel } from "../services/med-store.js";

/** A dropdown that starts on "Choose": nothing medical is ever chosen for the person. */
export const chooseField = (name, label, list, value = "", blank = "Choose") => selectField({ name, label, value: value ?? "", options: [{ value: "", label: blank }, ...list.map((x) => (Array.isArray(x) ? { value: x[0], label: x[1] ?? x[0] } : { value: x, label: x }))] });
/** Two short boxes side by side, each with its label on top. */
export const pair = (a, b) => html`<div class="pair">${a}${b}</div>`;
/** Optional or already filled-in fields, folded away. Never put a field here that a save can stop on. */
export const moreDetails = (inner, { open = false, title = "More details" } = {}) => html`<details class="more-box" data-details ${raw(open ? "open" : "")}><summary><span class="main"><b>${title}</b><span data-detsum></span></span>${raw(icon("chevron"))}</summary><div class="more-in">${inner}</div></details>`;
/** A label with two or three short choices on the same line. */
export const rowChips = (name, label, list, value = [], { multi = false } = {}) => html`<div class="field row-chips"><span class="label">${label}</span>${chipGroup(name, list.map((x) => (Array.isArray(x) ? { value: x[0], label: x[1] ?? x[0] } : { value: x, label: x })), value ?? [], { multi })}</div>`;
/** Keep the closed More details saying what's in it. says(values) -> words. */
export function autoMore(body, form, says) { const run = () => moreSays(body, says(form.values())); form.onChange(run); run(); return run; }
/** Say what's inside while it's closed: "Today, given by Tom". */
export function moreSays(body, parts) {
  const t = parts.filter(Boolean).join(", "); const n = body.querySelector("[data-detsum]"); const s = t ? t[0].toUpperCase() + t.slice(1) : "";
  if (n && n.textContent !== s) n.textContent = s;
}
/** The withdrawal line kept in view above Save. */
export const wdLine = (attr = "data-wd") => html`<div class="wd-keep" ${raw(attr)} role="status"></div>`;
/** The bottles for the dropdown, each on its own line when there are several of a medicine. The order is the caller's. */
export const NEW_MED = "__new";
export const medField = (name, products, value = "") => chooseField(name, "Medicine (which bottle)", [...products.map((p) => [p.id, bottleLabel(p, products)]), [NEW_MED, "Not in the store yet: add it"]], value);
export const NOT_SET = (kind) => html`<p class="hint med-hint" data-notset hidden>No ${kind} dose or withdrawal saved for this yet. Add them from the label and they're kept for next time.</p>`;
export const givenDay = (date, today) => (!date || date === today ? "today" : date.split("-").reverse().slice(0, 2).map(Number).join("/"));
