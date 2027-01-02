// Fills in the form that has just opened, as if the farmer had typed it, so the form's own working
// out (withdrawals, doses, warnings) runs as usual. Nothing is saved: the farmer still presses Save.
const top = () => [...document.querySelectorAll(".sheet:not(.closing)")].pop() || null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The pop-up that opens next (not the one that is there now). */
export async function nextSheet(before = null, ms = 4000) { for (let t = 0; t < ms; t += 40) { const s = top(); if (s && s !== before && s.querySelector("form,.weigh,.picker")) return s; await wait(40); } return null; }
export const topSheet = top;
const tell = (n) => { n.dispatchEvent(new Event("input", { bubbles: true })); n.dispatchEvent(new Event("change", { bubbles: true })); };

/** Set one field by its name. Returns whether the form had it. Blank values are left alone. */
export function setField(root, name, value) {
  if (value == null || value === "") return false;
  const list = Array.isArray(value) ? value.map(String) : [String(value)];
  const grp = root.querySelector(`[data-seg="${name}"],[data-chips="${name}"],[data-radio="${name}"]`);
  if (grp) { let ok = false; for (const v of list) { const b = [...grp.querySelectorAll("[data-value]")].find((x) => x.dataset.value === v); if (b) { if (b.getAttribute("aria-checked") !== "true") b.click(); ok = true; } } return ok; }
  const box = root.querySelector(`[data-check="${name}"]`); if (box) { if ((box.getAttribute("aria-checked") === "true") !== (list[0] === "true")) box.click(); return true; }
  const i = root.querySelector(`[name="${name}"]`); if (!i) return false;
  if (i.tagName === "SELECT") { const o = [...i.options].find((x) => x.value === list[0]) || [...i.options].find((x) => x.textContent.trim().toLowerCase() === list[0].toLowerCase()); if (!o) return false; i.value = o.value; }
  else i.value = list[0];
  tell(i); return true;
}
/** values: [[name, value], …] in the order the form needs them. Folded details open when something inside is filled. */
export function fillForm(root, values) {
  const done = []; for (const [k, v] of values) if (setField(root, k, v)) done.push(k);
  return done;
}
