// Sync pill states and the sheet that explains them (design/00 §6.1, design/01 §13).
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { openSheet } from "../ui/sheet.js";
import { icon } from "../ui/icons.js";
import { on } from "../core/bus.js";
import { backendName } from "../core/store.js";
import { timeHM, listDate } from "../ui/format.js";
import { unsaved, tryAgain, giveUp, whyText } from "../services/unsaved.js";
import { toast } from "../ui/toast.js";

let backend = null; let lastSynced = null; let offlineSince = null;
const LS = "fl10-offline-since";
try { offlineSince = +localStorage.getItem(LS) || null; } catch (e) { /* blocked */ }

export function useSyncBackend(b) { backend = b; }
on("sync:state", () => {
  const s = state();
  if (s.online && !s.pending) lastSynced = new Date();
  try {
    if (!s.online && !offlineSince) { offlineSince = Date.now(); localStorage.setItem(LS, String(offlineSince)); }
    if (s.online && offlineSince) { offlineSince = null; localStorage.removeItem(LS); }
  } catch (e) { /* blocked */ }
});
function state() { return backend && backend.syncState ? backend.syncState() : { online: navigator.onLine, pending: 0 }; }
export function offlineHours() { return offlineSince ? (Date.now() - offlineSince) / 3600000 : 0; }

export function syncLabel() {
  const s = state();
  const lost = unsaved().length; if (lost) return { state: "error", label: lost === 1 ? "1 not saved" : `${lost} not saved` };
  if (!s.online && s.pending && offlineHours() > 24) return { state: "waiting", label: `${s.pending} changes waiting` };
  if (!s.online) return { state: "offline", label: "Saved on phone" };
  if (s.pending) return { state: "syncing", label: "Syncing…" };
  return { state: "ok", label: "Synced" };
}

export function openSyncSheet() {
  const s = syncLabel();
  const text = {
    ok: "Everything you've entered is saved on this phone and on the farm's online copy.",
    offline: "No signal. Your entries are saved on this phone and will sync by themselves when you're back online.",
    waiting: "You've been offline for over a day. Your work is safe on this phone and will sync when you get a signal.",
    syncing: "Sending your latest entries now.",
    error: "These were turned down by the farm's online copy, so nobody else can see them. They are kept on this phone until you send them again.",
  }[s.state];
  const body = el(html`<div>
    <p class="sheet-title-sm">${s.label}</p>
    <div class="info-card" style="margin-bottom:16px">${raw(icon(s.state === "error" ? "alert" : s.state === "ok" ? "cloud" : "cloudOff"))}<span>${text}</span></div>
    <div data-unsaved></div>
    <div class="list">
      <div class="row no-lead"><div class="main"><div class="primary">Last synced</div></div><div class="ink-2">${lastSynced ? `${listDate(lastSynced.toISOString())} ${timeHM(lastSynced)}` : "Not yet this session"}</div></div>
    </div>
    ${backendName() === "memory" ? html`<p class="hint">Demo mode: entries are kept in this browser only.</p>` : ""}
  </div>`);
  const box = body.querySelector("[data-unsaved]");
  const paint = () => {
    const l = unsaved();
    box.replaceChildren(...(l.length ? [el(html`<div style="margin-bottom:16px">${l.map((x) => html`<div class="card pad not-saved" data-lost="${x.id}" style="margin-bottom:12px"><b>${x.title}</b>
      <p class="t-callout ink-2" style="margin:4px 0 0">${[x.place, x.day ? listDate(x.day) : "", `turned down ${timeHM(new Date(x.at))}`].filter(Boolean).join(" · ")}</p><p class="t-callout" style="margin:4px 0 12px">${whyText(x.code)}</p>
      <button type="button" class="btn" data-again>Try again</button><button type="button" class="text-btn destructive" data-drop>Don't keep it</button></div>`)}</div>`)] : []));
  };
  paint();
  box.onclick = async (e) => {
    const card = e.target.closest("[data-lost]"); if (!card) return; const id = card.dataset.lost;
    if (e.target.closest("[data-again]")) {
      const b = e.target.closest("[data-again]"); if (!navigator.onLine) { toast("No signal. Try again when you have one."); return; }
      b.disabled = true; b.textContent = "Sending…"; const ok = await tryAgain(id); toast(ok ? "Saved" : "Still not saved. It's kept here."); paint(); if (ok && !unsaved().length) sh.close();
    }
    if (e.target.closest("[data-drop]")) { const b = e.target.closest("[data-drop]"); if (b.dataset.sure) { giveUp(id); paint(); if (!unsaved().length) sh.close(); } else { b.dataset.sure = "1"; b.textContent = "Tap again to lose it for good"; } }
  };
  const sh = openSheet({ size: unsaved().length ? undefined : "small", title: unsaved().length ? "Not saved yet" : undefined, body, label: "Sync", auto: true });
}
