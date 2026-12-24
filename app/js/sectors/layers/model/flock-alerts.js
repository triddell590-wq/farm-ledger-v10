// Small-flock warnings and jobs (design 2026-12-03). Only what applies to the farm's size band:
// bird register count for 50+ hens, Salmonella samples for 350+. Pure. c = { data, today, s, region }.
import { addDays, daysBetween } from "../../../core/dates.js";
import { RULES } from "./content.js";
import { salmonella, eggWithheld } from "./health.js";
import { liveFlocks, hensNow, layOn, layTrend, sizeBand } from "./hens.js";
import { storeOf } from "./store.js";

const n1 = (v) => Math.round(v * 10) / 10;
const dm = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const L = (c, h) => `#/l/${c.lid || c.ledger?.id || ""}/${h}`;

export function layerAlerts(c) {
  const out = []; const today = c.today;
  const t = layTrend(c);
  if (t.drop != null && t.drop >= (+c.s?.layDropPts || 5)) out.push({ key: "lay-drop", level: "due", title: `Laying ${n1(t.now)}% — down from ${n1(t.before)}% last week`, body: "Check water, feed, lights and for red mite or illness.", href: L(c, "hens") });
  const deadOn = (d) => (c.data.days || []).filter((x) => !x.deleted && x.date === d).reduce((s, x) => s + (+x.dead || 0) + (+x.culled || 0), 0);
  let week = 0; for (let i = 0; i < 7; i++) week += deadOn(addDays(today, -i));
  const hens = hensNow(c);
  if (deadOn(today) >= 3 || (hens && week > hens * 0.02)) out.push({ key: "deaths", level: "late", title: `${week} hens dead this week`, body: "More than usual — worth a look, and the vet if it carries on.", href: L(c, "hens") });
  const st = storeOf(c);
  if (st.over) out.push({ key: "store-old", level: "due", title: `Eggs in the store laid ${dm(st.oldestLay)}`, body: `Over 21 days from lay — sell or use them first; best before ${dm(addDays(st.oldestLay, 28))}.`, href: L(c, "eggs") });
  for (const f of liveFlocks(c)) { const w = eggWithheld(c, f.houseId); if (w) out.push({ key: `withheld:${f.id}`, level: "late", title: `Don't sell eggs until ${dm(w.until)}`, body: `${w.product || "A medicine"} — egg withdrawal.`, href: L(c, "hens"), legal: true, marks: [w.until] }); }
  return out;
}

export function todayTasks(c) {
  const out = []; const today = c.today; const band = sizeBand(c).key; const region = c.region || "NI";
  if (band !== "small") {
    const r = RULES.inventories[region]?.birds || RULES.inventories.NI.birds;
    const day = `${today.slice(0, 4)}-${String(r.month).padStart(2, "0")}-${String(r.day).padStart(2, "0")}`;
    const left = daysBetween(today, day);
    if (left >= 0 && left <= r.remindDaysBefore) out.push({ key: `register:${day.slice(0, 4)}`, title: "Count your birds for the Bird Register", sub: r.text, due: day, legal: true, href: L(c, "hens") });
  }
  if (band === "large") for (const f of liveFlocks(c)) {
    const s = salmonella({ ...c, s: { ...c.s, smallFlock: false } }, f);
    if (!s.exempt && s.level !== "ok") out.push({ key: `salm:${f.id}:${s.due}`, title: s.level === "late" ? "Salmonella sample overdue" : "Salmonella sample due", sub: `Boot swabs by ${dm(s.due)}`, due: s.due, legal: true, href: L(c, "hens") });
  }
  const wd = new Date(today + "T12:00:00Z").getUTCDay();
  for (const cu of c.data.customers || []) if (!cu.deleted && cu.orderDay === wd) out.push({ key: `order:${cu.id}:${today}`, title: `${cu.name}: ${cu.usualEggs ? `${cu.usualEggs % 12 ? `${cu.usualEggs} eggs` : `${cu.usualEggs / 12} dozen`}` : "their usual order"}`, due: today, href: L(c, "eggs") });
  const thr = +c.s?.replaceBelow || 65;
  for (const f of liveFlocks(c)) {
    let logged = 0, under = true;
    for (let i = 0; i < 28 && under; i++) { const v = layOn(c, f, addDays(today, -i)); if (v == null) continue; logged++; if (v >= thr) under = false; }
    if (under && logged >= 21) out.push({ key: "replace", title: "Time to think about new hens?", sub: `Laying under ${thr}% for 4 weeks`, due: today, href: L(c, "hens") });
  }
  return out;
}
