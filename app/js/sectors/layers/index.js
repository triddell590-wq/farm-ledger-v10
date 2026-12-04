// Laying hens ledger for small flocks (design docs/superpowers/specs/2026-12-03-small-flock-layers-design.md):
// 30 to 3,000 hens selling their own eggs. Tabs: Today · Eggs · Hens · Money · More (accountant:
// Money · More). Workers record eggs and deaths only; money is for owner, manager and accountant.
import { loadLayers } from "./data.js";
import { ensureCss, n0, n1 } from "./ui.js";
import { canRead } from "../../core/policy.js";
import { liveFlocks, hensNow, layTrend } from "./model/hens.js";
import { storeOf } from "./model/store.js";
import { layerAlerts, todayTasks } from "./model/flock-alerts.js";

const OPS = ["owner", "manager", "worker", "viewer"];
const S = (name, extra = {}) => async (ctx) => { ensureCss(); const m = await import(`./screens/${name}.js`); return m.default({ ...ctx, ...extra }); };

const routes = [
  { pattern: /^sheet\/(?<houseId>[^/]+)\/(?<date>\d{4}-\d\d-\d\d)$/, load: S("houses") },
  { pattern: /^house\/(?<id>[^/]+)$/, load: S("house") },
  { pattern: /^(?:flock|curve)\/(?<id>[^/]+)$/, load: S("flock") },
  { pattern: /^flock\/(?<id>[^/]+)\/passport$/, load: S("passport") },
  { pattern: /^weekly\/(?<id>[^/]+)$/, load: S("weekly") },
  { pattern: /^mite\/(?<houseId>[^/]+)$/, load: S("mite") },
  { pattern: /^salmonella\/(?<id>[^/]+)$/, load: S("salmonella") },
  { pattern: /^samples\/(?<houseId>[^/]+)\/(?<kind>weights|eggs|feather)$/, load: S("samples") },
  { pattern: /^health\/(?<section>mortality|vaccinations|treatments|samples)$/, load: S("health-more") },
  { pattern: /^eggs\/(?<seg>production|packer|store|money|farm-gate)$/, load: S("eggs") },
  { pattern: /^statement\/(?<id>[^/]+)$/, load: S("statement") },
  { pattern: /^range(?:\/(?<sub>biosecurity))?$/, load: S("range") },
  { pattern: /^lighting$/, load: S("lighting") },
  { pattern: /^logs\/(?<kind>[a-zA-Z]+)$/, load: S("logs") },
  { pattern: /^layers-paperwork$/, load: S("paperwork") },
  { pattern: /^reg\/(?<key>[a-zA-Z]+)$/, load: S("registers") },
  { pattern: /^(?<page>lion|rspca|inspect)$/, load: S("checklist") },
  { pattern: /^tools(?:\/(?<tool>[a-z-]+))?$/, load: S("tools") },
  { pattern: /^layers-money$/, load: S("money") },
  { pattern: /^layers-settings(?:\/(?<sec>prices))?$/, load: S("settings") },
  { pattern: /^houses-setup$/, load: S("setup") },
  { pattern: /^import$/, load: S("import") },
  { pattern: /^bird-register$/, load: S("bird-register") },
];

const M = {
  type: "layers",
  tabs: [
    { id: "today", label: "Today", icon: "today", roles: OPS },
    { id: "eggs", label: "Eggs", icon: "layers", roles: OPS },
    { id: "hens", label: "Hens", icon: "chart", roles: OPS },
    { id: "money", label: "Money", icon: "money", roles: ["owner", "manager", "accountant"] },
    { id: "more", label: "More", icon: "more" },
  ],
  routes,
  async screen(tab, ctx) {
    ensureCss();
    const name = { today: "today", eggs: "eggs", hens: "hens", money: "money" }[tab] || "today";
    const m = await import(`./screens/${name}.js`); return m.default({ ...ctx, tabId: tab });
  },
  fab(ctx) { ensureCss(); return import("./quick-add.js").then((m) => m.default(ctx)); },
  async moreRows(ctx) {
    ensureCss();
    const L = (h) => `#/l/${ctx.ledger.id}/${h}`; const ops = OPS.includes(ctx.role);
    return [
      ops && { label: "Hen settings", sub: "Size of flock, egg prices, when to think about new hens", icon: "settings", href: L("layers-settings") },
      ops && { label: "Tools", sub: "Space check, pop-hole dusk time", icon: "scale", href: L("tools") },
    ].filter(Boolean);
  },
  async headline(ledger) {
    if (!OPS.includes(ledger.role)) return { value: "", unit: "", line: "Egg money is in Money" };
    const snap = await loadLayers(ledger); const c = snap.c;
    if (!liveFlocks(c).length) return { value: "", unit: "", line: "Add your hens" };
    const eggs = (c.data.days || []).filter((d) => d.date === c.today).reduce((t, d) => t + (+d.eggsTotal || 0), 0);
    const t = layTrend(c); const st = storeOf(c);
    return { value: eggs ? n0(eggs) : n0(hensNow(c)), unit: eggs ? "eggs" : "hens", line: [eggs ? null : "No eggs counted yet today", t.now != null ? `${n1(t.now)}% laying` : null, `${n1(st.dozens)} dozen in the store`].filter(Boolean).join(" · ") };
  },
  async alerts(ledger, role) {
    if (!OPS.includes(role)) return [];
    const snap = await loadLayers(ledger);
    return layerAlerts(snap.c);
  },
  /** Generated jobs for the farm Overview's merged Today list. */
  async tasks(ledger) {
    if (!OPS.includes(ledger.role)) return [];
    const snap = await loadLayers(ledger);
    const { tickGenerated } = await import("./actions.js");
    return todayTasks(snap.c).map((t) => ({ id: t.key, title: t.title, due: t.due, sub: t.sub, href: t.href, legal: t.legal, generated: true, done: false, ledger, tick: (done) => tickGenerated(ledger.id, snap, t, done) }));
  },
  async contextLine(ledger) {
    const s = ledger.settings || {};
    return [ledger.name, s.registerNo ? `Register ${s.registerNo}` : null].filter(Boolean).join(" · ");
  },
};
export default M;
