// DAERA's official pages for hens: the list (More), and one page on screen with Print and CSV.
import { html } from "../../../core/html.js";
import { largeTitle, backLink } from "../../../screens/common.js";
import { liveScreen } from "./live.js";
import { docButtons } from "../ui.js";
import { toHtmlTable } from "../../../ui/print.js";
import { registerView } from "../../../ui/register-cards.js";
import { wireRecordTaps } from "../../../ui/record-sheet.js";
import { officialList, officialTools, wireOfficial } from "../../../ui/daera-sheets.js";
import { officialDoc, officialTitle } from "../../../content/daera-ledgers.js";
import { session } from "../../../services/session.js";

export default async function books(ctx) {
  const doc = ctx.match.groups.doc; const title = officialTitle("layers", doc);
  return liveScreen(ctx, { title: title || "DAERA's record books", tab: "more", depth: doc ? 2 : 1, paint: (snap) => {
    const L = (h) => `#/l/${snap.lid}/${h}`;
    if (!title) return html`<div>${backLink(L("more"), "More")}${largeTitle("DAERA's record books", "Print them or show them on the screen")}${officialList("layers", (k) => L(`books/${k}`))}</div>`;
    const d = officialDoc("layers", doc, snap.c);
    return html`<div>${backLink(L("books"), "Record books")}${largeTitle(title, `${d.rows.length} ${d.rows.length === 1 ? "line" : "lines"}`)}<div data-btns style="margin-bottom:12px"></div>${officialTools(doc, snap.ledger, snap.bottles)}${registerView(d, toHtmlTable(d))}</div>`;
  }, after: (node, snap) => {
    node.querySelector("[data-btns]")?.replaceChildren(docButtons(() => officialDoc("layers", doc, snap.c)));
    wireOfficial(node, () => session.ledger(snap.lid)); wireRecordTaps(node, () => session.ledger(snap.lid));
  } });
}
