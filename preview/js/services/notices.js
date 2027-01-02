// Disease notices, fetched fresh (app/notices.json) so they can be put right the same day without a
// new version of the app. The last good copy is kept for no signal; a fetched line only replaces
// the built-in one when it was checked on the same day or later.
import { useRegionRules, bannerItems } from "../content/region-rules.js";
import { emit } from "../core/bus.js";

const LS = "fl10-notices"; const EVERY_MS = 6 * 3600000; let last = 0;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const good = (b) => b && ["id", "region", "topic", "title", "text", "source"].every((k) => typeof b[k] === "string" && b[k]) && Array.isArray(b.sectors) && ["info", "due", "late"].includes(b.level)
  && DAY.test(b.checkedOn || "") && (!b.from || DAY.test(b.from)) && (!b.url || /^https:\/\/(www\.)?daera-ni\.gov\.uk\//.test(b.url));
/** Use a fetched list. Returns true when it changed what is shown. Pure apart from the rules store. */
export function takeNotices(list) {
  const now = new Map(bannerItems("NI").map((b) => [b.id, b]));
  const take = (Array.isArray(list) ? list : []).filter(good).filter((b) => !now.has(b.id) || b.checkedOn >= now.get(b.id).checkedOn);
  const changed = take.filter((b) => JSON.stringify(now.get(b.id)) !== JSON.stringify(b));
  if (changed.length) useRegionRules([], changed);
  return changed.length > 0;
}
export async function refreshNotices({ force = false } = {}) {
  if (!force && Date.now() - last < EVERY_MS) return; if (!navigator.onLine) return;
  try {
    const r = await fetch("notices.json", { cache: "no-store" }); if (!r.ok) return;
    const j = await r.json(); last = Date.now();
    try { localStorage.setItem(LS, JSON.stringify(j.notices)); } catch (e) { /* blocked */ }
    if (takeNotices(j.notices)) emit("notices:changed");
  } catch (e) { /* no signal: the kept copy stands */ }
}
export function startNotices() {
  try { takeNotices(JSON.parse(localStorage.getItem(LS) || "[]")); } catch (e) { /* blocked or damaged */ }
  refreshNotices();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshNotices(); });
}
