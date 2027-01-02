// Boot: appearance prefs -> backends -> splash -> auth -> router.
// Backend choice (safety first — see config.js): ?backend=memory forces the in-memory demo
// backend; ?backend=firestore forces Firebase; otherwise Firebase only on the live host.
import { FIREBASE_CONFIG, LIVE_HOSTS, WARM_START_MS, BUILD } from "./config.js";
import { startBoardFeed } from "../board-feed.js";
import { useBackend, store } from "./core/store.js";
import { useAuthBackend, auth } from "./core/auth.js";
import { createMemoryBackend } from "./core/store-memory.js";
import { createMemoryAuth } from "./core/auth-memory.js";
import { on } from "./core/bus.js";
import * as router from "./core/router.js";
import { mountShell, updateShell } from "./shell.js";
import { session } from "./services/session.js";
import { applyAppearance } from "./services/appearance.js";
import { startUnsaved } from "./services/unsaved.js";
import { startNotices } from "./services/notices.js";
import { useSyncBackend, openSyncSheet } from "./screens/sync-sheet.js";
import { defineRoutes, guard } from "./routes.js";
import { playSplash, endSplash } from "./ui/splash.js";
import { toast } from "./ui/toast.js";
import { startKeyboardWatch } from "./ui/keyboard.js";
import { startDatePicker } from "./ui/date-picker.js";
import { PREVIEW, mountPreviewBanner } from "./core/channel.js";

const qs = new URLSearchParams(location.search);
applyAppearance();

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = false; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
}

const DEMO = qs.get("demo") === "1"; // "Look around a demo farm": memory only, nothing saved, never Firebase

async function pickBackends() {
  const forced = qs.get("backend");
  const live = !DEMO && (forced === "firestore" || (!forced && LIVE_HOSTS.includes(location.hostname)));
  if (live) {
    const [{ createFirestoreBackend }, { createFirebaseAuth }] = await Promise.all([import("./core/store-firestore.js"), import("./core/auth-firebase.js"),
      ...["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"].map((f) => loadScript("vendor/" + f))]); // fetched together, run in this order
    const b = createFirestoreBackend(FIREBASE_CONFIG);
    useBackend(b); useAuthBackend(createFirebaseAuth()); useSyncBackend(b);
    return b;
  }
  if (DEMO) {
    const b = createMemoryBackend(); // no persistKey: the demo farm lives only in this page
    const a = createMemoryAuth(b);
    useBackend(b); useAuthBackend(a); useSyncBackend(b);
    window.__fl = { store: b, auth: a, router, session, appStore: store, demo: true };
    const { startDemo, mountDemoBanner } = await import("./demo/index.js");
    mountDemoBanner();
    await startDemo(a);
    return b;
  }
  if (qs.get("fresh") === "1") { try { localStorage.removeItem("fl10-demo-db"); localStorage.removeItem("fl10-demo-auth"); } catch (e) { /* blocked */ } }
  const b = createMemoryBackend({ persistKey: "fl10-demo-db" });
  const a = createMemoryAuth(b, { persistKey: "fl10-demo-auth", autoVerify: qs.get("verified") === "1" });
  useBackend(b); useAuthBackend(a); useSyncBackend(b);
  window.__fl = { store: b, auth: a, router, session, appStore: store }; // test hooks (memory/demo only)
  addEventListener("online", () => b.setOnline(true)); addEventListener("offline", () => b.setOnline(false));
  if (!navigator.onLine) b.setOnline(false);
  return b;
}

async function boot() {
  let warm = false;
  try { warm = Date.now() - (+sessionStorage.getItem("fl10-active") || 0) < WARM_START_MS; } catch (e) { /* blocked */ }
  const splashDone = warm ? Promise.resolve() : playSplash();
  await pickBackends();
  if (PREVIEW) mountPreviewBanner();
  startDatePicker(); // every date box opens the big calendar (Tom, 10 Nov)
  const appEl = document.getElementById("app");
  mountShell(appEl); startKeyboardWatch();
  defineRoutes();
  router.setGuard(guard);
  router.onScreenChange((s) => { updateShell(s); if (s.area !== "auth" && s.remember !== false) session.rememberPlace(router.currentPath()); });
  on("store:error", (d) => {
    const code = d && d.error && d.error.code;
    if (code === "permission-denied" && !d.writes) toast("That couldn't be opened. You don't have permission for it here.");
  });
  startUnsaved((e) => toast(`Not saved: ${e.title}`, { action: "See it", duration: 6000, onAction: openSyncSheet }));
  on("router:error", () => toast("That screen didn't open. Try again."));
  // Tom's Morning Board: feed it from any Beef ledger he owns that carries a board token.
  const feeds = new Map();
  on("session:ledgers", (ls) => { if (DEMO) return; for (const l of ls || []) if (l.type === "beef" && l.role === "owner" && !feeds.has(l.id)) feeds.set(l.id, startBoardFeed(store, l.id, BUILD)); });
  on("auth:change", (u) => { if (!u) { feeds.forEach((f) => f.stop()); feeds.clear(); } });
  // First auth answer (from the phone's saved session — works offline).
  await new Promise((res) => { let first = true; auth.onChange(async (u) => { if (u) await session.load(); else { session.reset(); if (!first) guard(router.currentPath()).then((to) => to && router.go(to, { replace: true })); } if (first) { first = false; res(); } }); });
  setInterval(() => { try { sessionStorage.setItem("fl10-active", String(Date.now())); } catch (e) { /* blocked */ } }, 15000);
  const stage = document.getElementById("stage");
  const ready = router.start(stage);
  await Promise.all([splashDone, ready]);
  endSplash();
  import("./screens/verify.js").then((v) => { v.watchConfirmed(); return v.checkSignIn(); }).catch((e) => console.warn("verify", e));
  // Bell count, app badge, "became late" notice, push token refresh (services/notify.js).
  startNotices();
  import("./ui/clear-notice.js").then((c) => c.startClearing()).catch((e) => console.warn("clear", e));
  import("./services/notify.js").then((n) => n.startNotify()).catch((e) => console.warn("notify", e));
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost") && qs.get("sw") !== "0") {
    // updateViaCache "none" + a check each time the app comes back to the front, so phones pick up
    // a new version the same day instead of whenever iOS feels like it.
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("service-worker.js", { updateViaCache: "none" }).then((reg) => {
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch((e) => console.warn("SW", e));
    // A new version took over while the app was open: reload into it (or offer to, mid-form).
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      if (!had || reloaded) return; reloaded = true;
      const { sheetDepth } = await import("./ui/sheet.js");
      if (!sheetDepth()) location.reload();
      else toast("Farm Ledger has updated", { action: "Reload", duration: 12000, onAction: () => location.reload() });
    });
  }
}
boot().catch((e) => { console.error(e); const s = document.getElementById("boot-error"); if (s) { s.hidden = false; s.querySelector("code").textContent = String(e && e.message || e); } endSplash(); });
