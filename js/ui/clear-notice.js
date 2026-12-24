// The "Clear" button on notices, wherever they show. One listener for the whole app: the card goes,
// a toast offers Undo, and the screens and bell repaint on "notices:changed" (services/cleared.js).
import { html, raw } from "../core/html.js";
import { auth } from "../core/auth.js";
import { icon } from "./icons.js";
import { toast } from "./toast.js";
import { noticeFacts, clearNotices, LEGAL_LATE_DAYS } from "../services/cleared.js";

/** Clear button for a notice that knows its ledger (cleared.js uncleared() / a bell item). */
export function clearButton(a, { small = false } = {}) {
  if (!(a.lid || a.ledgerId)) return "";
  const facts = JSON.stringify(noticeFacts(a));
  return small ? html`<button type="button" class="icon-btn nc-clear" data-clear-notice="${facts}" aria-label="Clear: ${a.title}">${raw(icon("close"))}</button>`
    : html`<button type="button" class="text-btn a-clear" data-clear-notice="${facts}" aria-label="Clear: ${a.title}">Clear</button>`;
}
export function clearWithToast(facts) {
  const uid = auth.user?.uid; if (!uid || !facts.length) return;
  const undo = clearNotices(uid, facts);
  const legalLate = facts.length === 1 && facts[0].legal && facts[0].level === "late";
  toast(facts.length > 1 ? `${facts.length} notices cleared` : legalLate ? `Cleared. It comes back in ${LEGAL_LATE_DAYS} days if it still applies` : "Notice cleared", { action: "Undo", onAction: undo });
  return undo;
}
let on = false;
export function startClearing() {
  if (on) return; on = true;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-clear-notice]"); if (!b) return;
    e.preventDefault();
    const facts = JSON.parse(b.dataset.clearNotice);
    const card = b.closest(".alert, .nc-row"); const inSheet = !!b.closest(".sheet");
    clearWithToast([facts]);
    if (inSheet && card) card.hidden = true; // the screen behind repaints itself; an open list doesn't
  });
}
