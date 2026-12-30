// The gap checks on the official records that feed the inspection checklist (the records themselves
// are laid out in content/daera-ledgers.js), and CSV. Pure.
import { parseTag, breedCode, sexCode } from "./tags.js";

export const useRecords = (meds) => meds.filter((m) => !m.deleted && !m.notUsed);
export const medPurchases = (purchases) => purchases.filter((p) => !p.deleted && p.kind === "medicine");
/** True when this purchase is the first from its supplier (DAERA wants the address once). */
export function isFirstUseOfSupplier(p, all) {
  const same = medPurchases(all).filter((x) => x.supplier && x.supplier === p.supplier).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
  return same[0] && same[0].id === p.id;
}

export function registerGaps(a) {
  const miss = [];
  if (!parseTag(a.tag)) miss.push("full ear tag");
  if (!a.colour) miss.push("colour");
  if (!breedCode(a.breed)) miss.push("breed");
  if (!sexCode(a.sex)) miss.push("sex");
  if (!a.dob) miss.push("date of birth");
  if (a.onDate && !a.fromText) miss.push("moved from");
  if (!a.onDate && !a.damTag) miss.push("dam's tag or date moved on");
  if (a.offDate && !a.offTo) miss.push("moved to / dead");
  if (a.offTo === "Dead" && !a.disposal) miss.push("carcass disposal");
  return miss;
}
export function medUseGaps(m) {
  const miss = [];
  if (!m.productName) miss.push("name");
  if (!(m.animalTags || []).length) miss.push("animal ID");
  if (!m.administeredBy) miss.push("person administering");
  if (!m.date) miss.push("first date");
  if (!m.quantity) miss.push("quantity");
  if (!m.batchNumber) miss.push("batch no.");
  if (!m.source) miss.push("source");
  if (m.brokenNeedle && !m.injectionSite) miss.push("injection site (broken needle)");
  return miss;
}
export function medPurGaps(p, all) {
  const miss = [];
  if (!p.productName) miss.push("name");
  if (!p.quantity) miss.push("quantity");
  if (!p.batchNumber) miss.push("batch no.");
  if (!p.expiryDate) miss.push("expiry date");
  if (!p.supplier) miss.push("supplier");
  else if (isFirstUseOfSupplier(p, all) && !p.supplierAddress) miss.push("supplier address (first time)");
  return miss;
}
/** Every medicine bought: bottles in the store (empty ones too) and purchases typed in here, in one shape. */
export const boughtOf = (c) => [...medPurchases(c.data.purchases), ...(c.bottles || []).filter((p) => !p.deleted && p.boughtOn).map((p) => ({ id: p.id, kind: "medicine", date: p.boughtOn, productName: p.name, quantity: p.quantity, batchNumber: p.batch || p.batchNumber, expiryDate: p.expiry || p.expiryDate, supplier: p.source, supplierAddress: p.sourceAddress, finishedOn: p.finishedOn }))];
/** CSV text (with BOM) for a register: { title, headers, rows, top? } */
export function toCsv(doc) {
  const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  const lines = [];
  if (doc.top) doc.top.forEach(([l, v]) => lines.push([q(l), q(v)].join(",")));
  lines.push(doc.headers.map(q).join(","));
  doc.rows.forEach((r) => lines.push(r.map(q).join(",")));
  return "﻿" + lines.join("\r\n");
}
