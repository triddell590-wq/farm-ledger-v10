// One bill, saved everywhere it belongs: Money, the feed in stock, and the feed record DAERA asks for.
// Each ledger keeps its feed record where it always has, so its own pages and DAERA's forms pick it up.
import { addRecord, runAction } from "./records.js";
import { vatFields, vatFromBill, usualRate } from "./vat.js";
import { canWrite } from "../core/policy.js";

const WORDS = { beef: /\b(beef|finisher|weanling|suckler|bull|store cattle)\b/i, dairy: /\b(dairy|parlour|milker|cow cake|in-?milk|heifer rearer)\b/i, sheep: /\b(ewe|lamb|sheep|tup|hogget)\b/i, pigs: /\b(sow|pig|porker|gilt)\b/i, layers: /\b(layers?|hen|pullet|egg)\b/i, broilers: /\b(broiler|chick|bird starter)\b/i };
/** Which ledger a bill is for: the only one it can be, or the one kind of stock it names. null = ask. */
export function ledgerFor(bill, text, payers) {
  if (payers.length === 1) return payers[0]; const stock = payers.filter((l) => l.type !== "farm"); const says = (t) => stock.filter((l) => WORDS[l.type]?.test(t || "")); for (const t of [bill.what, text]) { const hit = says(t); if (hit.length === 1) return hit[0]; if (hit.length) return null; } return bill.category === "Feed" && stock.length === 1 ? stock[0] : null;
}
const STOCK = new Set(["beef", "dairy", "sheep"]); // these work their meal out from what has been bought less what was fed (feedStock)
const BOOK = { sheep: "feedRecords", pigs: "feedDeliveries", layers: "feedDeliveries", broilers: "feedDeliveries" };
/** Where it will be seen: [{ name, sub }]. Only places it really goes. */
export function goesTo(v) {
  const out = [{ name: "Money", sub: v.category }]; if (v.category !== "Feed" || !v.ledger || v.ledger.type === "farm") return out;
  if (v.tonnes && STOCK.has(v.ledger.type)) out.push({ name: "Feed in stock", sub: `${v.tonnes} t more` }); if (!BOOK[v.ledger.type] || canWrite(v.ledger.role, BOOK[v.ledger.type])) out.push({ name: "Feed record for DAERA", sub: [v.what, v.supplier].filter(Boolean).join(", ") }); return out;
}
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** The same bill saved before: the same number from the same people, or the same money, day and supplier. */
export const sameBill = (money, v) => money.find((x) => !x.deleted && x.kind === "expense" && ((v.no && key(x.invoiceNo) === key(v.no) && (!x.supplier || !v.supplier || key(x.supplier) === key(v.supplier))) || (v.total && Math.abs(+x.amount - v.total) < 0.005 && x.date === v.date && key(x.supplier) === key(v.supplier)))) || null;
/** v: { total, date, supplier, category, what, tonnes, batch, no, net, vat, ledger }. → what was made: [[lid, coll, id]] */
export async function saveBill(v, { files = [], snap = null } = {}) {
  const lid = v.ledger.id; const feed = v.category === "Feed"; const book = BOOK[v.ledger.type]; const mayBook = feed && book && canWrite(v.ledger.role, book);
  const houses = (snap?.data.houses || []).filter((h) => !h.deleted), bins = (snap?.data.bins || []).filter((b) => !b.deleted); // the only one there is
  const made = [];
  const note = [v.what, feed && v.tonnes ? `${v.tonnes} t` : ""].filter(Boolean).join(" ");
  const fin = { kind: "expense", category: v.category, amount: Math.round(v.total * 100) / 100, date: v.date, supplier: (v.supplier || "").trim(), note, vat: "inc", eu: false, ...(v.no ? { invoiceNo: v.no } : {}), fromPhoto: true };
  if (feed) Object.assign(fin, { ...(v.what ? { product: v.what } : {}), ...(v.tonnes ? { qty: `${v.tonnes} t`, tonnes: v.tonnes } : {}), ...(v.batch || v.no ? { batch: v.batch || v.no } : {}) });
  // the VAT on the bill itself; an Irish bill goes on the return as EU goods instead
  Object.assign(fin, v.eu ? { eu: true, ...vatFields({ ...fin, eu: true, vatRate: usualRate("expense", v.category) }) } : vatFromBill("expense", v.category, fin.amount, v.vat || 0)); if (v.vatNo) fin.supplierVatNo = v.vatNo;
  runAction(() => {
    const put = (coll, data) => { const id = addRecord(lid, coll, data); made.push([lid, coll, id]); return id; };
    if (mayBook && book === "feedRecords") fin.feedRecordId = put("feedRecords", { date: v.date, feed: v.what, supplier: fin.supplier, batch: fin.batch || "", ...(v.tonnes ? { tonnes: v.tonnes } : {}) });
    if (mayBook && book === "feedDeliveries") fin.feedDeliveryId = put("feedDeliveries", { date: v.date, ration: v.what, supplier: fin.supplier, ...(v.ledger.type === "pigs" ? { batchIds: [], docketNo: v.batch || v.no || "", ...(bins.length === 1 ? { binId: bins[0].id } : {}) } : { mill: fin.supplier, batch: v.batch || v.no || "", ...(houses.length === 1 ? { houseId: houses[0].id } : {}) }), ...(v.tonnes ? { kg: Math.round(v.tonnes * 1000) } : {}), ...(v.ledger.type === "broilers" ? { kind: "delivery" } : {}) });
    put("finance", fin);
  });
  // the figures are in already; the photo follows on behind, so nobody waits for it
  if (files.length) (async () => { const [{ preparePhoto }, { savePhoto }] = await Promise.all([import("./photo-image.js"), import("./photos.js")]); const id = made.find(([, c]) => c === "finance")[2];
    for (const f of files.slice(0, 6)) savePhoto(lid, { coll: "finance", id, label: `Money · ${v.category}${note ? ` · ${note}` : ""}` }, await preparePhoto(f)); })().catch((e) => { console.warn("bill photo", e); import("../ui/toast.js").then((m) => m.toast("The bill is saved, but its photo isn't. Add it in Money.")); });
  return made;
}
