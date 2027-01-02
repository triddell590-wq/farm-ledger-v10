// Settings → Backup: one button saves everything to a file; the other puts a file back.
import { html, raw } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { auth } from "../core/auth.js";
import { download } from "../ui/download.js";
import { toast } from "../ui/toast.js";
import { openSheet } from "../ui/sheet.js";
import { checkRow, wireForm, fieldError, guardButton } from "../ui/form.js";
import { listDate, num, plural } from "../ui/format.js";
import { collHeading } from "../content/record-kinds.js";
import { lastBackup, backupAge, backupDue, makeBackup, backupSaved, readBackup, planRestore, restore } from "../services/backup.js";
import { makeScreen, largeTitle, backLink, groupLabel, farmTabs } from "./common.js";

const isoOf = (d) => d.toISOString().slice(0, 10);

export default async function backupScreen() {
  const body = el(html`<div>${backLink("#/settings", "Settings")}${largeTitle("Backup", "Your own copy of every record.")}<div data-out></div></div>`);
  const out = body.querySelector("[data-out]");
  const paint = () => {
    const last = lastBackup(); const age = backupAge();
    out.replaceChildren(el(html`<div>
      <div class="${backupDue() ? "warn-card" : "info-card"}">${raw(icon(backupDue() ? "alert" : last ? "check" : "info"))}<span>${last ? html`<b>Last saved ${listDate(isoOf(last))}</b>${age ? `, ${plural(age, "day")} ago` : ", today"}.` : html`<b>You haven't saved a backup yet.</b>`} Once a month is plenty.</span></div>
      <div data-err></div>
      <div class="section"><button type="button" class="btn" data-save>Save a backup now</button>
        <p class="hint">On an iPhone, choose <b>Save to Files</b>. Keep it somewhere safe: it has your money and medicine records in it.</p></div>
      <div class="section">${groupLabel("Lost some records?")}<button type="button" class="btn secondary" data-back>Put a backup back</button>
        <p class="hint">This only adds records that are missing. It never changes or removes what's there now.</p><input type="file" accept=".json,application/json" data-file hidden></div></div>`));
    out.querySelector("[data-save]").onclick = save;
    const f = out.querySelector("[data-file]"); out.querySelector("[data-back]").onclick = () => f.click();
    f.onchange = async () => { const file = f.files[0]; f.value = ""; if (file) open(file); };
  };
  const err = (m) => out.querySelector("[data-err]").replaceChildren(el(fieldError(m)));
  async function save() {
    if (!navigator.onLine) { err("This needs a signal, so the backup has everything in it."); return; }
    if (!auth.user.emailVerified) { err("Confirm your email first, so only you can take your records away."); return; }
    const b = out.querySelector("[data-save]"); b.disabled = true; b.textContent = "Getting your records…";
    try {
      const x = await makeBackup(); let given = false;
      const file = typeof File === "function" ? new File([x.text], x.name, { type: "application/json" }) : null;
      if (file && navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
        // the phone lets go of the tap while records load, so the share sheet opens on a second tap
        given = await new Promise((done) => { b.disabled = false; b.textContent = "Ready: save the file"; b.onclick = async () => { try { await navigator.share({ files: [file], title: x.name }); done(true); } catch (e) { done(e.name === "AbortError" ? false : null); } }; });
      } else given = null;
      if (given === null) { download(x.name, x.text, "application/json"); given = true; }
      if (given) { backupSaved(); toast(`Backup saved: ${num(x.records)} records`); }
      const gap = given && x.missed;
      paint(); if (gap) err(`${plural(gap, "photo")} couldn't be fetched, so ${gap === 1 ? "it isn't" : "they aren't"} in the file. Every other record is. Save again on a better signal to include ${gap === 1 ? "it" : "them"}.`);
    } catch (e) { console.error("backup", e); paint(); err("Couldn't make the backup, so nothing was saved. Try again with a good signal."); }
  }
  async function open(file) {
    if (!navigator.onLine) { err("Putting a backup back needs a signal."); return; }
    let plan; try { const data = readBackup(await file.text()); plan = { at: data.exportedAt, list: await planRestore(data) }; } catch (e) { err(e.message && !e.code ? e.message : "Couldn't read that file. Try again."); return; }
    const some = plan.list.filter((p) => p.can && p.count);
    const sheet = el(html`<form novalidate><p class="hint" style="margin-top:0">Saved ${listDate(String(plan.at).slice(0, 10))}.</p>
      ${some.length ? html`<p>These records are in the backup but not in the app:</p><div class="form-group">${some.map((p, i) => checkRow(`p${i}`, p.name, false, `${p.target ? "" : "Makes it again. "}${p.missing.map(([c, l]) => `${num(l.length)} ${collHeading(c).toLowerCase()}`).slice(0, 5).join(", ")}${p.missing.length > 5 ? ` and ${p.missing.length - 5} more kinds` : ""}`))}</div>
      <p class="hint">Records you removed for good on purpose are in this list too. Only tick what you want back.</p>` : html`<div class="info-card">${raw(icon("check"))}<span>Nothing is missing. Everything in this backup is already in the app.</span></div>`}</form>`);
    if (!some.length) { openSheet({ title: "Put a backup back", body: sheet, cancelText: "Done" }); return; }
    const btn = el(html`<button type="button" class="btn">Put back</button>`); const f = wireForm(sheet);
    const picked = () => some.filter((p, i) => f.values()[`p${i}`]);
    const label = () => `Put back ${plural(picked().reduce((n, p) => n + p.count, 0), "record")}`;
    const guard = () => guardButton(btn, label(), () => (picked().length ? null : "Tick what to put back")); f.onChange(guard); guard();
    const sh = openSheet({ title: "Put a backup back", body: sheet, footer: btn });
    btn.onclick = async () => {
      const go = picked(); if (!go.length) return; btn.disabled = true;
      try { const n = await restore(go, (d, t) => { btn.textContent = `Putting back ${num(d)} of ${num(t)}…`; }); sh.close(true, { force: true }); toast(`${plural(n, "record")} put back`); paint(); }
      catch (e) { console.error("restore", e); guard(); toast("It stopped part way. Open the file again to carry on."); }
    };
  }
  paint();
  return makeScreen({ body, title: "Backup", area: "farm", tab: "more", depth: 2, chrome: { tabs: farmTabs(), tab: "more" } });
}
