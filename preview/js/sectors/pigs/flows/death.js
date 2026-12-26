// Death (design/13 §7.4) — one tap from a room, pen or crate. "Put down" opens the euthanasia
// check (Red Tractor AH.9.4–9.5): method + "checked for signs of life" (required). Suckling
// deaths in a crate are kept on the litter so pre-weaning mortality counts them once. In contract
// mode a photo note is required (the integrator's batch report).
import { checkDate } from "../../../core/sanity.js";
import { html } from "../../../core/html.js";
import { el } from "../../../ui/dom.js";
import { checkRow, stepper, textField } from "../../../ui/form.js";
import { pair, moreDetails, autoMore, chooseField, givenDay } from "../../../ui/med-form.js";
import { toast } from "../../../ui/toast.js";
import { entrySheet, roomPickRow, lawNote } from "./common.js";
import { recordDeath, undoAdd } from "../actions.js";
import { roomFacts } from "../model/facts.js";
import { DEATH_CAUSES } from "../model/litters.js";
import { sowLabel } from "../model/sows.js";
import { crateMap } from "./farrowing.js";
import { photoStrip } from "../../../ui/photo-strip.js";

const STAGES = ["Suckling", "Weaner", "Grower", "Finisher", "Sow", "Boar"];
const CAUSES = ["Found dead", "Put down", "Tail bite", "Scour", "Lame", "Respiratory", "Rupture", "Unknown", "Other"];
const STAGE_OF = { farrowing: "Suckling", weaner: "Weaner", grower: "Grower", finisher: "Finisher", service: "Sow", dry: "Sow", hospital: null };

export default function deathSheet(snap, { roomId = null, pen = null, crate = null, sowId = null } = {}) {
  const facts = roomFacts(snap.c); const fx = (id) => facts.find((x) => x.room.id === id);
  let rid = roomId;
  const need = snap.s.contract.on; // contract pigs: the photo is needed, so it isn't folded away
  const note = html`<div class="field"><label>Photo note${need ? "" : html` <span class="opt">(optional)</span>`}</label><input name="photo" placeholder="${need ? "Or describe the photo" : "What it shows"}"></div>`;
  const body = el(html`<form novalidate class="med-form">
    <div class="form-group" data-where><div data-penrow></div><div class="field stepper-field"><span class="label">How many</span><span class="spacer"></span>${stepper("n", 1, { min: 1, max: 500, label: "How many" })}</div>
      ${chooseField("stage", "Stage", STAGES)}<div data-causes></div>
      <div class="field stepper-field" data-kg><span class="label">Weight (kg)</span><span class="spacer"></span>${stepper("estKg", 0, { min: 0, max: 400, label: "Estimated weight" })}</div></div>
    <div class="form-group" data-eu hidden>${chooseField("method", "Method", ["Captive bolt + pithing", "Electrical", "Blunt force (piglets under 5 kg)", "Vet — injection", "Firearm"])}${checkRow("checked", "Checked for signs of life", false, "No breathing, no corneal reflex, pupils fixed")}</div>
    ${need ? html`<div class="form-group" data-photoneed>${note}</div>` : ""}
    ${moreDetails(html`${textField({ name: "date", label: "Date", type: "date", value: snap.today })}${chooseField("collection", "Collection", ["Fallen stock booked", "On farm"], "Fallen stock booked", "Not said")}${need ? "" : note}`)}
    ${lawNote("Every death goes in the mortality record with date, place and cause. Fallen stock goes to an approved collector.")}
  </form>`);
  const where = roomPickRow(snap, { label: "Where", id: rid, title: "Which room?", onChange: (v) => { rid = v; paintWhere(); es.refresh(); } });
  body.querySelector("[data-where]").prepend(where.node);
  const paintWhere = () => {
    const r = rid && snap.ix.rooms.get(rid); const x = rid && fx(rid);
    const box = body.querySelector("[data-penrow]");
    if (r?.kind === "farrowing") { const cr = crateMap(snap, r).filter((c) => c.sow); box.replaceChildren(el(chooseField("crate", "Crate", cr.map((c) => [String(c.no), `C${c.no} · ${sowLabel(c.sow)}`]), crate ? String(crate) : ""))); }
    else if (r && (r.pens || []).length) box.replaceChildren(el(chooseField("pen", "Pen", r.pens.map((p) => [String(p.no), String(p.no)]), pen ? String(pen) : "", "Not said")));
    else box.replaceChildren();
    box.hidden = !box.children.length;
    const st = body.querySelector("[name=stage]"); const def = sowId ? "Sow" : STAGE_OF[r?.kind];
    if (st && def && !st.value) st.value = def;
    const kg = body.querySelector("[name=estKg]"); if (x?.f && kg && (+kg.value === 0)) kg.value = Math.round(x.f.est);
    paintCauses();
  };
  let lastStage = null;
  const paintCauses = () => {
    const v = es ? es.form.values() : {}; const stage = v.stage || (sowId ? "Sow" : STAGE_OF[rid && snap.ix.rooms.get(rid)?.kind]);
    if (stage === lastStage && body.querySelector("[data-causes]").children.length) return; lastStage = stage;
    body.querySelector("[data-causes]").replaceChildren(el(chooseField("cause", "Cause", stage === "Suckling" ? [...DEATH_CAUSES.slice(0, 5), "Put down", "Other"] : CAUSES)));
    body.querySelector("[data-kg]").hidden = stage === "Suckling";
  };
  // Death photos (contract mode: the integrator's batch report needs one).
  const strip = photoStrip({ lid: snap.lid, role: snap.role, parent: { coll: "deaths", label: "Death" }, title: snap.s.contract.on ? "Photo (contract)" : "Photos", hint: snap.s.contract.on ? "Needed for the integrator" : "", onChange: () => es && es.refresh() });
  body.querySelector(need ? "[data-photoneed]" : ".more-in").append(strip.node);
  let es = null;
  es = entrySheet({ title: "Death", body, label: "Save death", checks: (v) => checkDate(v.date, snap.today, { what: "The date of death" }),
    missing: (v) => {
      if (!rid && !sowId) return "Choose where";
      if (!v.stage) return "Choose the stage"; if (!v.cause) return "Choose the cause";
      if (v.stage === "Suckling" && snap.ix.rooms.get(rid)?.kind === "farrowing" && !v.crate) return "Choose the crate";
      if (v.cause === "Put down" && !v.method) return "Choose the method"; if (v.cause === "Put down" && !v.checked) return "Tick checked for signs of life";
      if (snap.s.contract.on && !v.photo && !strip.count()) return "Add a photo (contract)";
      return null;
    },
    save(v, sh) {
      const r = snap.ix.rooms.get(rid); let litterId = null;
      if (v.stage === "Suckling" && r?.kind === "farrowing") litterId = crateMap(snap, r).find((c) => c.no === +v.crate)?.litter?.id || null;
      const sid = sowId || (r?.kind === "farrowing" && v.crate && (v.stage === "Sow") ? crateMap(snap, r).find((c) => c.no === +v.crate)?.sow?.id : null);
      const id = recordDeath(snap, { roomId: rid, pen: v.pen || null, crate: v.crate || null, litterId, sowId: sid, n: v.n, stage: v.stage, cause: v.cause, estKg: v.stage === "Suckling" ? undefined : v.estKg || undefined, euthanasia: v.cause === "Put down" ? { method: v.method, checked: !!v.checked } : undefined, collection: v.collection || null, photo: v.photo, date: v.date || snap.today });
      if (typeof id === "string") strip.commit(id, `Death · ${v.stage || ""}${r ? " · " + r.name : ""}`);
      sh.close(true, { force: true });
      toast(`${v.n} death${v.n > 1 ? "s" : ""} saved${r ? " · " + r.name : ""}`, typeof id === "string" ? { action: "Undo", onAction: () => undoAdd(snap.lid, "deaths", id) } : {});
    } });
  es.form.onChange((name) => { if (name === "stage") paintCauses(); body.querySelector("[data-eu]").hidden = es.form.values().cause !== "Put down"; });
  paintWhere(); autoMore(body, es.form, (v) => [givenDay(v.date, snap.today), (v.collection || "").toLowerCase(), need ? "" : "photos"]); es.rebase();
  return es.sheet.done;
}
