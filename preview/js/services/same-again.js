// "Same again?": the last few different treatments, newest first, across the ledgers given. Pure.
// Only the medicine and the reason are carried over. The dose and the withdrawal always come from the
// bottle in the store, never from the last record.
const key = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
export const TREATS = ["beef", "dairy", "sheep", "pigs"];
export function recentTreatments(snaps, max = 3) {
  const all = [];
  for (const s of snaps) if (TREATS.includes(s.ledger.type)) for (const m of s.data.medicines || []) if (!m.deleted && !m.notUsed && m.kind !== "disposal" && m.productName && m.date) all.push({ lid: s.lid, type: s.ledger.type, m });
  all.sort((a, b) => String(b.m.date).localeCompare(String(a.m.date)) || String(b.m.createdAt?.seconds ?? b.m.createdAt ?? "").localeCompare(String(a.m.createdAt?.seconds ?? a.m.createdAt ?? "")));
  const out = [], seen = new Set();
  for (const { lid, type, m } of all) { const k = [lid, key(m.productName), m.reason || "", m.sowId ? "sow" : ""].join("|"); if (seen.has(k)) continue; seen.add(k); out.push({ lid, type, product: m.productName, productId: m.productId || null, reason: m.reason || "", date: m.date, sow: !!m.sowId }); if (out.length >= max) break; }
  return out;
}
/** Which bottle to pick: the same one if it's still there, the only one of that name, or none (the farmer chooses). */
export function bottleFor(store, { productId, product }) {
  const same = (store || []).filter((p) => key(p.name) === key(product)); const was = same.find((p) => p.id === productId);
  return was ? { id: was.id } : same.length === 1 ? { id: same[0].id } : same.length ? { choose: same.length } : { isNew: true };
}
