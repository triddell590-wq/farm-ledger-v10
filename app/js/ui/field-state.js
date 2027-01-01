// Shows a pop-up's state at a glance: each question is blank or answered, and the one thing that's
// needed next is picked out (css/popups.css). Runs on every pop-up (ui/sheet.js), so no form does it itself.
const SKIP = ".ly-big,.search-field,.stepper-field,.row-chips,.seg-field,.chips-field,.stacked,.hl-edit .field";
const words = (s) => String(s).toLowerCase().match(/[a-z]{4,}/g) || [];
const DULL = new Set(["save", "choose", "enter", "give", "what", "which", "with", "that", "this", "from", "number", "first", "pick", "least"]);
const stem = (w) => w.replace(/(ies|es|s|ed|ing)$/, "");

const labelOf = (f) => (f.querySelector(":scope > label, :scope > .label") || f).textContent.trim();
const shown = (f) => f.offsetParent !== null && !f.closest("details:not([open])");

/** blank | optional | done for one question. */
export function stateOf(f) {
  const pick = f.matches(".pick-row") && f.querySelector(".pick-val");
  if (pick) return f.matches(".empty,.unset,.is-empty") || /^(choose|none chosen)?$/i.test(pick.textContent.trim()) ? (/optional/i.test(labelOf(f)) ? "optional" : "blank") : "done";
  const one = f.querySelector('[data-chips][data-multi="false"]');
  if (one) return one.querySelector("[aria-checked=true]") ? "done" : "blank";
  const c = f.querySelector(".dp-text") || f.querySelector("input:not([type=hidden]),select,textarea"); if (!c) return "done";
  const text = c.tagName === "SELECT" ? c.selectedOptions[0]?.textContent.trim() || "" : c.value.trim();
  if (c.tagName === "SELECT" ? c.value !== "" || (text && !/^(choose|select|pick)\b|^[—–-]$|…$/i.test(text)) : text !== "") return "done";
  return /optional|if (any|known|you)/i.test(`${labelOf(f)} ${c.placeholder || ""}`) ? "optional" : "blank";
}
/** The question the Save button is asking for, else the first blank one. */
export function nextOf(fields, ask) {
  const need = fields.find((f) => f.need && f.state === "blank"); if (need) return need;
  const blank = fields.filter((f) => f.state === "blank"); const want = new Set(words(ask).filter((w) => !DULL.has(w)).map(stem));
  return blank.find((f) => words(f.label).some((w) => want.has(stem(w)))) || blank[0] || null;
}

export function watchFields(sheet, body) {
  const foot = sheet.querySelector(".sheet-foot"); let queued = false;
  const save = () => foot && foot.querySelector(".btn:not(.secondary)");
  const paint = () => {
    queued = false; if (!body.isConnected) return;
    const list = [];
    for (const f of body.querySelectorAll(".field")) {
      const plain = !f.matches(SKIP) && !f.querySelector(".segmented,.chips,.stepper") && f.querySelector("input:not([type=checkbox]),select,.pick-val");
      f.classList.toggle("fs", !!plain); f.classList.toggle("is-list", !!plain && !!f.querySelector(":scope > select"));
      const state = stateOf(f); f.classList.toggle("is-todo", state !== "done"); if (!f.matches(".search-field")) list.push({ el: f, state, label: labelOf(f) });
      const box = plain && f.querySelector("input:not([type=hidden]):not(.dp-real)"); if (box && !box.placeholder && /^(text|number|tel|email|)$/.test(box.type)) box.placeholder = "Type here"; // never an empty gap under a question
    }
    for (const f of body.querySelectorAll("[data-need]")) { const on = f.querySelector("[aria-checked=true]"); list.unshift({ el: f, state: on ? "done" : "blank", label: f.dataset.need, need: true }); }
    const b = save(); const next = b && b.disabled ? nextOf(list.filter((x) => shown(x.el)), b.textContent) : null;
    for (const x of list) x.el.classList.toggle("is-next", !!next && x.el === next.el);
  };
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  ["input", "change", "click", "toggle"].forEach((t) => sheet.addEventListener(t, soon, true));
  // forms fill themselves in too (a choice that brings up more questions, a date box being dressed)
  const seen = new MutationObserver(soon); seen.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "aria-checked", "disabled"] });
  if (foot) {
    seen.observe(foot, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled"] });
    foot.addEventListener("click", (e) => { // the button that can't save yet: go to what it's asking for
      const b = save(); if (!b || !b.disabled || e.target.closest("button:not(:disabled),a,input,select")) return;
      paint(); const n = body.querySelector(".is-next"); if (!n) return;
      n.scrollIntoView({ block: "nearest" }); n.classList.remove("nudge"); void n.offsetWidth; n.classList.add("nudge");
      const c = n.querySelector(".dp-text,input:not([type=hidden]),textarea"); if (c) c.focus({ preventScroll: true });
    });
  }
  paint();
  return () => seen.disconnect();
}
