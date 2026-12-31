// A load for the factory: what to sort out, what to do in order, the filled-in MC2 and food chain page, the
// cattle as they go on the form, and the medicines the factory's own form asks for (Tom, 30 Dec).
import { html, raw } from "../../core/html.js";
import { el } from "../../ui/dom.js";
import { icon } from "../../ui/icons.js";
import { openSheet, confirmSheet } from "../../ui/sheet.js";
import { toast } from "../../ui/toast.js";
import { canWrite } from "../../core/policy.js";
import { backLink, largeTitle, groupLabel } from "../../screens/common.js";
import { cattleCount, listDate } from "../../ui/format.js";
import { softDelete, updateRecord } from "../../services/records.js";
import { dmy } from "../../content/daera-forms.js";
import { liveSnap } from "./data.js";
import { printDoc, tagHtml, kvRows } from "./ui.js";
import { updateLoad } from "./actions.js";
import { bookSheet, fciSheet, goneSheet, checkCard } from "./flows/book-in.js";
import { checkLoad, cattleOf, formGaps, mc2Line, mc2Pages, fciPages, forms, fciDone, fciPart, hasGone, toldOn, recentMedicines, postHalf, seller, serials } from "./model/booking.js";
import { jobName } from "./model/duties.js";

export default async function loadScreen(ctx) {
  const body = el(html`<div class="beef-page"></div>`); let title = "Load";
  const { first, stop } = liveSnap(ctx.ledger, (snap) => {
    const l = (snap.data.loads || []).find((x) => x.id === ctx.match.groups.id); const y = window.scrollY;
    body.replaceChildren(l ? render(snap, l) : el(html`<div>${backLink(`#/l/${snap.lid}/finishing`, "Finishing")}<div class="card pad">That load isn't here any more.</div></div>`)); if (y) window.scrollTo(0, y);
  });
  await first;
  return { el: body, title, depth: 1, tab: "herd", destroy: stop, fab: false };
}

/** DAERA's page in a pop-up, to copy from or print. */
function pageSheet(title, pages, note) {
  const btn = el(html`<button type="button" class="btn">${raw(icon("print"))}Print</button>`); btn.onclick = () => printDoc({ title, official: true, __html: pages });
  openSheet({ title, body: el(html`<div class="page-sheet"><p class="hint daera-hint">${note} Slide it sideways to see it all.</p><div class="table-scroll daera-scroll"><div class="print-view daera">${raw(pages)}</div></div></div>`), footer: btn, cancelText: "Close" });
}

function render(snap, l) {
  const can = canWrite(snap.role, "loads"); const gone = hasGone(l, snap.data); const cattle = cattleOf(l, snap); const paper = l.how !== "online"; const n = forms(l, snap).length;
  const checks = gone ? [] : checkLoad(snap, l); const gaps = formGaps(snap, l); const told = toldOn(snap, l); const f = l.factory || {}; const done = fciDone(l);
  const stale = done && !gone && cattle.some((a) => !(l.fci.for || []).includes(a.id)); // cattle added since the questions were answered
  const urgent = checks.filter((x) => x.level !== "due"), know = checks.filter((x) => x.level === "due"); const part = done ? fciPart(l.fci) : 0;
  const bt = (act, label, cls = "secondary", ic = "") => html`<button type="button" class="btn small ${cls}" data-act="${act}">${ic ? raw(icon(ic)) : ""}${label}</button>`;
  const tick = (k, on, label) => html`<button type="button" class="check-row load-tick" role="checkbox" data-tick="${k}" aria-checked="${!!on}" ${raw(can ? "" : "disabled")}><span class="checkbox">${raw(icon("check"))}</span><span class="main" style="flex:1"><span class="t-body">${label}</span></span></button>`;
  const step = (head, text, inner, ok) => ({ head, text, inner, ok });
  const mine = seller(snap); const many = n > 1 ? ` (${n} forms, 8 cattle to each)` : "";
  const fciStep = step("Food chain information", done ? html`${stale ? html`<b class="due-ink">Cattle were added since: answer it again. </b>` : ""}${paper ? html`Copy it onto the back of the pink page (MC2C) and sign ${part === 1 ? "Part I" : "Part II"}.` : html`Copy it onto the factory's own food chain form and sign it. Ring them if you have none.`}${l.fci.restricted || l.fci.samples ? html` <b class="late-ink">Tell the factory and its vet before they travel.</b>` : ""}` : "Four questions the factory must have answered by law. Without it the meat is condemned.",
    html`<div class="step-acts">${can && !gone ? bt("fci", done ? "Change the answers" : "Answer the questions", done && !stale ? "secondary" : "") : ""}${done ? bt("fci-page", "See the page") : ""}</div>`, done && !stale);
  const steps = paper ? [
    step(`Ring ${f.name || "the factory"}`, "Book them a place, and ask if they want their own food chain form filled in.", html`${f.tel ? html`<div class="step-acts"><a class="btn small secondary" href="tel:${f.tel.replace(/\s/g, "")}">${raw(icon("phone"))}${f.tel}</a></div>` : ""}${tick("rang", l.rang, "They're expecting them")}`, l.rang),
    step("Write the MC2", html`Copy it into your own MC2 book in ballpoint${many}. Sign Part 4 yourself.`, html`<div class="step-acts">${bt("mc2", "See it filled in", gaps.length ? "secondary" : "")}</div><label class="serial"><span>MC2 number</span><input name="serial" value="${l.serial || ""}" placeholder="V" autocomplete="off" ${raw(can ? "" : "disabled")}></label>`, serials(l).length >= n),
    fciStep,
    step("Give the driver two pages", html`The <b>yellow</b> (MC2B) and the <b>pink</b> (MC2C) go with the cattle. The driver signs Part 3.`, tick("given", l.given, "Driver has the yellow and pink pages"), l.given),
    step("Send the white page to DAERA", html`The <b>white</b> page (MC2A) goes to your DAERA Direct office <b>the day they leave</b>. The driver doesn't do this one, and neither does the factory.`, tick("told", told, told ? `Sent ${listDate(told)}` : "White page sent"), told),
    step("Keep the blue page", html`The <b>blue</b> page (MC2D) stays in your book with your herd records.`, "", gone && told),
  ] : [
    step(`Ring ${f.name || "the factory"}`, "Book them a place, and ask for their herd number and a food chain form.", html`${f.tel ? html`<div class="step-acts"><a class="btn small secondary" href="tel:${f.tel.replace(/\s/g, "")}">${raw(icon("phone"))}${f.tel}</a></div>` : ""}${tick("rang", l.rang, "They're expecting them")}`, l.rang),
    step("Tell DAERA on NIFAIS Online", html`<b>Before they leave the farm.</b> No paper MC2 is needed then. It asks for:`, html`${kvRows([["Factory's herd number", f.herdNo || "Missing", f.herdNo ? "" : "late"], ["First half of its postcode", postHalf(f.address) || "Missing", postHalf(f.address) ? "" : "late"], ["Day they go", dmy(l.date)], ["Number of cattle", cattle.length]])}${tick("told", told, told ? `Done ${listDate(told)}` : "Done on NIFAIS Online")}`, told),
    fciStep,
    step("Give the driver the papers", "The signed food chain form, and proof the move is on NIFAIS (a printout or a picture of the screen).", tick("given", l.given, "Driver has them"), l.given),
  ];
  const meds = recentMedicines(snap, l); const at = steps.findIndex((s) => !s.ok);
  const node = el(html`<div class="load-page">${backLink(`#/l/${snap.lid}/finishing`, "Finishing")}${largeTitle(f.name || "Factory", `${gone ? "Left" : "Going"} ${listDate(l.date)} · ${cattleCount(cattle.length)}`)}
    ${gone ? html`<div class="card pad load-state ${told ? "ok" : "late"}">${raw(icon(told ? "check" : "alert"))}<span><b>Gone.</b> ${told ? "DAERA has been told." : paper ? "The white page still has to go to DAERA." : "DAERA still has to be told."}</span></div>` : urgent.length || gaps.length ? html`<div class="card pad load-state late">${raw(icon("alert"))}<span><b>Not ready to go yet.</b> Sort out what's below first.</span></div>` : html`<div class="card pad load-state ok">${raw(icon("check"))}<span><b>Nothing stopping them going.</b> ${at < 0 ? "Every step is done." : `Next: ${steps[at].head.toLowerCase().replace("mc2", "MC2").replace("daera", "DAERA").replace("nifais online", "NIFAIS Online").replace((f.name || "").toLowerCase() || "\0", f.name || "")}.`}</span></div>`}
    ${urgent.length || (gaps.length && !gone) ? html`<div class="section">${groupLabel("Sort out first")}<div class="alert-stack">${urgent.map((x) => checkCard(x, x.ids.length && x.key === "gaps" ? html`<div class="a-actions">${x.ids.slice(0, 4).map((id) => html`<a class="text-btn" href="#/l/${snap.lid}/animal/${id}">Open ${jobName(snap.ix.byId.get(id))}</a>`)}</div>` : ""))}${gaps.length ? checkCard({ key: "form", level: "late", title: "The MC2 still needs", body: `${gaps.join(". ")}.` }, can ? html`<div class="a-actions"><button type="button" class="text-btn" data-act="details">Fill them in</button></div>` : "") : ""}</div></div>` : ""}
    <div class="section">${groupLabel("What to do, in order")}<ol class="steps">${steps.map((s, i) => html`<li class="step${s.ok ? " done" : i === at ? " now" : ""}"><span class="step-n" aria-hidden="true">${s.ok ? raw(icon("check", { size: 18 })) : i + 1}</span><div class="step-in"><h3>${s.head}</h3><p>${s.text}</p>${s.inner}</div></li>`)}</ol></div>
    ${know.length ? html`<div class="section">${groupLabel("Worth checking")}<div class="alert-stack">${know.map((x) => checkCard(x))}</div></div>` : ""}
    <div class="section">${groupLabel("Cattle, as on the form", cattle.length)}<div class="list">${cattle.map((a) => { const m = mc2Line(a); return html`<a class="row no-lead" href="#/l/${snap.lid}/animal/${a.id}"><span class="main"><span class="primary">${tagHtml(a.tag)}</span><span class="secondary">${m.gaps.length ? html`<span class="late-ink">Needs ${m.gaps.join(", ")}</span>` : `${m.colour} · ${m.breed} · ${m.sex} · born ${dmy(m.dob)}`}</span></span><span class="chev">${raw(icon("chevron"))}</span></a>`; })}</div>
      <p class="hint">Before they load: both ear tags in, fit to travel, clean and dry, trailer washed out.</p></div>
    <div class="section" data-meds>${groupLabel("Medicines in the 28 days before", meds.length || "")}${meds.length ? html`<div class="list">${meds.map((m) => html`<div class="row no-lead"><span class="main"><span class="primary">${m.name} · ${jobName(snap.ix.byId.get(m.id))}</span><span class="secondary">${[`given ${dmy(m.last)}`, m.reason && m.reason.toLowerCase(), m.days != null ? `${m.days} days' withdrawal` : "", m.ends && `clear after ${dmy(m.ends)}`, m.vet].filter(Boolean).join(" · ")}</span></span></div>`)}</div>` : html`<div class="card pad ink-2">None recorded for these cattle.</div>`}<p class="hint">Some factories, Dunbia for one, ask for these on their own form.</p></div>
    <div class="btn-col">${gone ? html`${l.saleId ? html`<a class="btn" href="#/l/${snap.lid}/sale/${l.saleId}">Kill sheet</a>` : ""}${bt("print", "Print the papers", "secondary", "print")}` : html`${can && cattle.length ? html`<button type="button" class="btn" data-act="gone">They've gone</button>` : ""}${bt("print", "Print the papers", "secondary", "print")}${can ? html`<button type="button" class="btn secondary" data-act="edit">Change the load</button><button type="button" class="text-btn danger" data-act="cancel">Cancel this load</button>` : ""}`}</div></div>`);
  if (!mine.name && !gone) node.dataset.noKeeper = "";
  const acts = {
    mc2: () => pageSheet("The MC2, filled in", mc2Pages(snap, l), "Copy it onto your own numbered MC2."), "fci-page": () => pageSheet("Food chain information", fciPages(snap, l), paper ? "This goes on the back of the pink page." : "The same questions are on the factory's own form."),
    print: () => printDoc({ title: "MC2 and food chain page", official: true, __html: (paper ? mc2Pages(snap, l) : "") + fciPages(snap, l) }),
    fci: () => fciSheet(snap, l), details: () => bookSheet(snap, { load: l, details: true }), edit: () => bookSheet(snap, { load: l }), gone: () => goneSheet(snap, l),
    cancel: async () => { if (await confirmSheet({ title: "Cancel this load?", body: "The cattle stay on the farm. Only the booking goes. Ring the factory to let them know.", confirm: "Cancel the load", cancel: "Keep it", danger: true })) { softDelete(snap.lid, "loads", l.id); toast("Load cancelled"); location.hash = `#/l/${snap.lid}/finishing`; } },
  };
  node.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (b) return acts[b.dataset.act]();
    const t = e.target.closest("[data-tick]"); if (!t || !can) return; const on = t.getAttribute("aria-checked") !== "true"; const day = on ? snap.today : null; t.setAttribute("aria-checked", String(on));
    if (t.dataset.tick !== "told") return updateLoad(snap.lid, l, { [t.dataset.tick]: day });
    const m = gone && snap.data.movements.find((x) => x.id === l.moveId); if (m) updateRecord(snap.lid, "movements", m, { nifaisNotified: day }); else updateLoad(snap.lid, l, { notified: day });
  });
  node.querySelector("[name=serial]")?.addEventListener("change", (e) => {
    const no = e.target.value.trim(); updateLoad(snap.lid, l, { serial: no });
    const m = gone && snap.data.movements.find((x) => x.id === l.moveId); if (m) updateRecord(snap.lid, "movements", m, { mc2Serial: no }); // the register shows it too
  });
  return node;
}
