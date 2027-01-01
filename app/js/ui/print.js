// Print or save as PDF (design/00 §6.18). On a computer or an Android phone: show `content` on its own,
// open the browser's print dialog, and tidy up after. On an iPhone or iPad, where an app opened from
// the Home Screen ignores the print command, the app makes the PDF itself (ui/pdf.js) and opens the
// share screen, which has Print, Save to Files and WhatsApp on it.
import { html, raw } from "../core/html.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { toast } from "./toast.js";
import { openSheet } from "./sheet.js";
import { officialHtml } from "../content/daera-forms.js";

const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const makesOwnPdf = () => apple() || typeof window.print !== "function";

function paper(content, extraClass) {
  const w = document.createElement("div"); w.className = `print-view print-float ${extraClass}`.trim();
  if (typeof content === "string") w.innerHTML = content; else w.append(content);
  return w;
}
/** Print `content` (HTML or a node). `title` names the PDF. */
export function printView(content, extraClass = "", title = "Farm Ledger") {
  if (makesOwnPdf()) return sharePdf(content, extraClass, title);
  const w = paper(content, extraClass); document.body.appendChild(w); document.body.classList.add("printing");
  let over = false;
  const done = () => { if (over) return; over = true; w.remove(); document.body.classList.remove("printing"); removeEventListener("afterprint", done); };
  addEventListener("afterprint", done);
  // some browsers come back from print() straight away with the preview still being drawn: the page
  // stays ready (it's off screen) until they say they've finished, or a minute has gone
  setTimeout(() => { try { window.print(); } catch (e) { done(); } setTimeout(done, 60000); }, 50);
}

const fileName = (t) => `${String(t).replace(/[^\p{L}\p{N} -]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Farm Ledger"}.pdf`;
/** The printout as a PDF file. */
export async function makePdf(content, extraClass = "", title = "Farm Ledger") {
  const { pagesOf, writePdf } = await import("./pdf.js");
  const w = paper(content, `${extraClass} for-pdf`); document.body.appendChild(w);
  try {
    const pages = pagesOf(w); if (!pages.length) throw new Error("nothing to print");
    return { file: new File([await writePdf(pages, title)], fileName(title), { type: "application/pdf" }), pages: pages.length };
  } finally { w.remove(); }
}
async function sharePdf(content, extraClass, title) {
  let made; try { made = await makePdf(content, extraClass, title); } catch (e) { console.error("pdf", e); toast("Couldn't make the printout. Try again."); return; }
  const { file, pages } = made; const can = navigator.canShare && navigator.canShare({ files: [file] });
  const share = () => navigator.share({ files: [file], title });
  if (can) { try { await share(); return; } catch (e) { if (e && e.name === "AbortError") return; } } // closed it: nothing more to do
  // the phone wants a fresh tap before it will share (the printout took a moment to make), or can't share files
  const url = URL.createObjectURL(file);
  const body = el(html`<div><p class="sheet-lead">${title}</p><p class="t-callout ink-2" style="margin:0 0 16px">${pages} ${pages === 1 ? "page" : "pages"}. ${can ? "Choose Print on the next screen, or send it or save it from there." : "Open it, then print or save it from there."}</p>
    ${can ? html`<button type="button" class="btn" data-go>${raw(icon("print"))}Print, send or save</button>` : html`<a class="btn" href="${url}" target="_blank" rel="noopener">${raw(icon("print"))}Open the PDF</a>`}</div>`);
  const s = openSheet({ size: "small", auto: true, title: "Ready to print", body, onClose: () => setTimeout(() => URL.revokeObjectURL(url), 60000) });
  const go = body.querySelector("[data-go]"); if (go) go.onclick = async () => { try { await share(); s.close(); } catch (e) { if (!e || e.name !== "AbortError") toast("Couldn't open the share screen. Try again."); } };
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const table = (t) => `${t.sub ? `<h3>${esc(t.sub)}</h3>` : ""}<table>${t.headers.some(Boolean) ? `<thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` : ""}<tbody>${
  t.rows.map((r, i) => `<tr${t.refs?.[i] ? ` data-rec="${esc(t.refs[i])}" class="tap" tabindex="0" role="button"` : ""}>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${t.headers.length}">Nothing recorded yet.</td></tr>`}</tbody></table>`;

/** A register as a printable table, for every sector. A doc may hold several `tables` (each with
 *  an optional `sub` heading) or several `sections` (each a doc, on its own page). Rows with a
 *  `refs[i]` are tappable on screen, to fix that record. */
export function toHtmlTable(doc) {
  if (doc.official) return officialHtml(doc); // DAERA's own page, as it is in the book
  if (doc.sections) return doc.sections.map(toHtmlTable).join('<div style="page-break-after:always"></div>');
  return `<div class="ph"><b>${esc(doc.title)}</b><span>${(doc.top || []).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(" · ")}</span></div>
    ${(doc.tables || [doc]).map(table).join("")}
    <div class="pf">${esc(doc.note || "")} Printed from Farm Ledger on ${new Date().toLocaleDateString("en-GB")}.</div>`;
}
/** Print a register (or a doc that brings its own `__html`). */
export const printDoc = (doc) => printView(doc.__html || toHtmlTable(doc), doc.official ? "daera" : "", doc.title);
