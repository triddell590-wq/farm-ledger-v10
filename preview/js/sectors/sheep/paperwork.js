// Sheep → Paperwork (design/11 §9): inspection readiness, this year's duties, the registers.
import { officialList } from "../../ui/daera-sheets.js";
import { html, raw } from "../../core/html.js";
import { icon } from "../../ui/icons.js";
import { canWrite } from "../../core/policy.js";
import { largeTitle, groupLabel } from "../../screens/common.js";
import { liveScreen } from "./screen.js";
import { pill, short, num, banner } from "./ui.js";
import { cropTagging, toNotify, inventoryWindow, restriction } from "./model/paperwork.js";
import { readyScore } from "../../ui/ready-check.js";
import { sheepFqaRows, sheepHasData } from "./fqa.js";

const row = (href, label, sub, right = "") => html`<a class="row no-lead" href="${href}"><span class="main"><span class="primary">${label}</span>${sub ? html`<span class="secondary">${sub}</span>` : ""}</span>${right}<span class="chev">${raw(icon("chevron"))}</span></a>`;
export default async function paperwork(ctx) {
  return liveScreen(ctx, { title: "Paperwork", tab: "paperwork", depth: 0, paint: (snap) => {
    const L = (h) => `#/l/${snap.lid}/${h}`;
    const fq = readyScore(sheepFqaRows(snap, snap.meta.fqa?.items || {}), sheepHasData(snap)); // A #14: records-only score
    const tg = cropTagging(snap.data, snap.cy, snap.s); const nt = toNotify(snap.data); const inv = inventoryWindow(snap.today, snap.s);
    const invDone = snap.data.inventories.find((i) => +i.year === inv.year);
    const invPill = invDone?.submittedOn ? pill("ok", "Sent") : snap.today >= inv.from && snap.today <= inv.to ? pill("due", "Count now") : snap.today >= inv.infoFrom && snap.today < inv.from ? pill("info", "Due soon") : inv.deadline && snap.today > inv.deadline ? pill("late", "Late") : "";
    const r = restriction(snap.data);
    return html`<div>${largeTitle("Paperwork", [snap.s.flockNo ? `Flock ${snap.s.flockNo}` : "Add your flock number in Targets", snap.keeper.name].filter(Boolean).join(" · "))}
      ${r ? banner("late", `Flock restricted (${r.disease}) since ${short(r.date)}`, " Moves are stopped until your vet confirms in writing.") : ""}
      <div class="list">${row(L("paperwork/fqa"), "Inspection ready?", "FQAS self-check — sheep items", fq.pct == null ? html`<span class="kv-v">—</span>` : html`<span class="kv-v ${fq.pct >= 80 ? "v-ok" : "v-due"}">${fq.pct}%</span>`)}${row("#/farm/payment", "Farm payment", "Scheme training, slurry dates and the seven standards")}</div>
      <div class="section">${groupLabel("This year")}<div class="list">
        ${row(L("paperwork/inventory"), "Annual inventory", `Count 1–5 Dec${inv.deadline ? ` · send by ${short(inv.deadline)}` : ""}`, invPill)}
        ${row(L("paperwork/tagging"), "Tagging", tg.untagged ? `${tg.untagged} lambs to tag${tg.tagBy ? ` by ${short(tg.tagBy)}` : ""}` : "All lambs tagged", tg.untagged && tg.tagBy && tg.tagBy < snap.today ? pill("late", "Late") : "")}
        ${row(L("paperwork/movements"), "Movements to notify", nt.length ? `${nt.length} waiting for NIFAIS` : "All notified", nt.length ? pill(nt.some((x) => x.due < snap.today) ? "late" : "due", num(nt.length)) : "")}
      </div></div>
      ${officialList("sheep", (k) => L(`paperwork/${k}`))}
      <div class="section">${groupLabel("Other records")}<div class="list">
        ${row(L("paperwork/movements"), "Movement documents", `${snap.data.movements.filter((m) => m.docSerial).length} this ledger`)}
        ${row(L("paperwork/meddetail"), "Dose details", "Weights, dose each, wormer group")}
        ${row(L("medicines"), "Medicine store", "Shared with the whole farm · add, dose rate, batch, expiry")}
        ${row(L("paperwork/deaths"), "Deaths and fallen stock", "")}
        ${row(L("paperwork/vetops"), "Vet operations (castration, docking)", "")}
      </div></div>
      <div class="section"><div class="list">${row(L("paperwork/disease"), "Report a disease suspicion", "Scab, bluetongue — who to phone at DAERA")}</div></div>
      <div class="section"><a class="btn" href="${L("paperwork/inspect")}">Inspector is here</a></div></div>`;
  } });
}
export { canWrite };
