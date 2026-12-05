// Quick add (design/14 §2.2): Daily sheet (asks which house if more than one) · Deaths · Egg
// collection (packer) · Feed delivery · Mite traps · Note. Money roles also get Money.
import { loadLayers } from "./data.js";
import { quickAddSheet, focusFor } from "../generic.js";
import { canWrite } from "../../core/policy.js";
import { canSell } from "./model/sales.js";
import { openMoneySheet } from "../../ui/money-sheet.js";

const F = (file, fn = "default") => async (snap, extra) => (await import(`./flows/${file}.js`))[fn](snap, extra);
export const FLOWS = {
  // small flocks (design 2026-12-03)
  eggsToday: { label: "Eggs today", icon: "layers", run: (snap, x = {}) => import("./flows/day.js").then((m) => m.dayLog(snap, x)) },
  death: { label: "A death", icon: "alert", run: (snap, x = {}) => import("./flows/day.js").then((m) => m.deathSheet(snap, x)) },
  flock: { label: "Hens", icon: "plus", run: (snap, x = {}) => import("./flows/flock.js").then((m) => m.flockSheet(snap, x)) },
  sell: { label: "Sell eggs", icon: "money", run: (snap, x = {}) => import("./flows/sale.js").then((m) => m.saleSheet(snap, x)) },
  honesty: { label: "Honesty box", icon: "money", run: (snap) => import("./flows/sale.js").then((m) => m.honestySheet(snap)) },
  customer: { label: "Customer", icon: "people", run: (snap, x = {}) => import("./flows/customer.js").then((m) => m.customerSheet(snap, x.id ? snap.data.customers.find((c) => c.id === x.id) : null)) },
  note: { label: "Note", icon: "message", run: F("note", "noteSheet") },
  salm: { label: "Salmonella sample", icon: "syringe", run: F("health", "salmSheet") },
  treat: { label: "Treatment", icon: "syringe", run: F("health", "treatSheet") },
  money: { label: "Money", icon: "money", run: (snap) => openMoneySheet(snap.ledger) },
};
export const ORDER = ["eggsToday", "death", "note"];
export default async function quickAdd(ctx) {
  const snap = await loadLayers(ctx.ledger);
  const money = canWrite(snap.role, "finance") ? [{ id: "money", label: "Money", icon: "money", run: () => openMoneySheet(snap.ledger) }] : [];
  if (!canWrite(snap.role, "days")) return quickAddSheet(ctx.ledger, money);
  const ids = [...ORDER, ...(canSell(snap.role) ? ["sell"] : [])];
  return quickAddSheet(ctx.ledger, [...ids.map((id) => ({ id, label: FLOWS[id].label, icon: FLOWS[id].icon, run: () => FLOWS[id].run(snap) })), ...money]);
}
/** Run a flow by id with a fresh snapshot (buttons on screens, tests). */
export async function runFlow(id, ledger, extra) { const snap = await loadLayers(ledger); return FLOWS[id].run(snap, extra); }
