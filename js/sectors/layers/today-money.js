// Laying hens Today money card (design 2026-12-03): eggs sold, cost a dozen and profit this month.
import { canRead } from "../../core/policy.js";
import { moneyText } from "../../ui/format.js";
import { moneyCard, moneyPrompt } from "../money-card.js";
import { moneyFor } from "./model/money.js";

export function layersMoneyCard(snap) {
  if (!canRead(snap.role, "finance")) return "";
  const href = `#/l/${snap.lid}/money`; const from = `${snap.today.slice(0, 7)}-01`;
  const m = moneyFor(snap.c, from, snap.today);
  if (!m.sold && !m.costs) return moneyPrompt("Money this month", "Sell eggs from the Eggs tab and add feed bills in Money to see what a dozen costs and the profit.", href);
  return moneyCard({ title: "Money this month", href, open: "Money",
    lines: [["Eggs sold", moneyText(m.sold, true)], ["Cost a dozen", m.costPerDozen == null ? "—" : moneyText(m.costPerDozen, true)], ["Profit", moneyText(m.profit, true), m.profit >= 0 ? "ok" : "late"]] });
}
