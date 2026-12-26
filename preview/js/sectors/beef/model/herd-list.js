// The NIFAIS "Herd Animal Details" list (13 columns): cell text -> checked animal rows, for photos
// (herd-photo.js) and for text copied from the web page or a PDF. Pure. A row says what couldn't be
// proved: `check` lists the fields the farmer should look at before saving.
import { tagCheckDigit, DAERA_BREEDS, DAERA_COLOURS, normTag, breedCode } from "./tags.js";

const BREEDS = new Set(DAERA_BREEDS.map(([c]) => c)); const COLOURS = new Set(DAERA_COLOURS.map(([c]) => c));
export const FIELD_WORDS = { tag: "tag number", sex: "sex", breed: "breed", colour: "colour", dob: "date of birth", inDate: "date in", damTag: "dam's tag", fqas: "FQAS", residencies: "residencies", status: "status code", progeny: "progeny date", sireText: "sire number" };

/** "04/07/2025" (day first, slashes sometimes lost) -> ISO, or "" if it isn't a real date. */
export function readDate(t) {
  const m = String(t || "").replace(/\s+/g, "").match(/(\d{2})[^\d]?(\d{2})[^\d]?((?:19|20)\d{2})/); if (!m) return "";
  const iso = `${m[3]}-${m[2]}-${m[1]}`; const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === iso ? iso : "";
}
/** A wrapped tag ("XI 0" / "934567" / "0101 7") -> { tag, ok, part }. ok = the check digit proves it. */
export function readTag(t) {
  const s = String(t || "").toUpperCase(); const d = s.replace(/^[^\d]*[I1L|](?=\s*0)/, "").replace(/\D/g, "");
  const xi = /X/.test(s), uk = /U/.test(s); // both the letters and the figure after them must say the same
  for (let i = Math.max(0, d.length - 11); i >= 0; i--) { // the last 11 digits are herd (6), animal (4), check (1)
    const m = d.slice(i, i + 11); if (m.length < 11) continue;
    const herd = m.slice(0, 6), animal = m.slice(6, 10), check = +m[10]; const fig = i === 1 ? d[0] : "";
    const sure = (xi && !uk && fig === "0") || (uk && !xi && fig === "9");
    return { tag: `${xi || (!uk && fig === "0") ? "XI 0" : "UK 9"} ${herd} ${animal} ${check}`, ok: sure && d.length <= 13 && tagCheckDigit(herd, animal) === check };
  }
  const h = d.match(/^[09]?(\d{6})$/); if (h) return { tag: "", ok: false, part: d.length === 7 && xi !== uk && (d[0] === "0") === xi ? `${xi ? "XI 0" : "UK 9"} ${h[1]}` : "" }; // cut off by the end of the page
  return { tag: "", ok: false };
}
const monthsOld = (dob, on) => { let m = (+on.slice(0, 4) - +dob.slice(0, 4)) * 12 + (+on.slice(5, 7) - +dob.slice(5, 7)); if (on.slice(8) < dob.slice(8)) m--; return m; };
const code = (t, set) => { const w = String(t || "").toUpperCase().replace(/[^A-Z ]/g, " ").trim(); if (set.has(w)) return w; const j = w.replace(/\s+/g, ""); if (set.has(j)) return j; return w.split(/\s+/).find((x) => set.has(x)) || ""; };

/** One row's cell texts -> an animal. */
export function readRow(c) {
  const check = []; const tag = readTag(c.tag);
  const r = { tag: tag.tag, part: tag.part || "", check };
  if (!tag.ok) check.push("tag");
  r.colour = code(c.colour, COLOURS); if (!r.colour) check.push("colour");
  r.breed = code(c.breed, BREEDS); if (!r.breed) { r.breed = breedCode(String(c.breed || "").replace(/[^A-Za-z]/g, "")); check.push("breed"); }
  const sx = String(c.sex || "").toUpperCase().match(/[MFB]/); r.sexCode = sx ? sx[0] : ""; if (!sx) check.push("sex");
  r.dob = readDate(c.dob); if (!r.dob) check.push("dob");
  const age = String(c.age || "").match(/\d{1,3}/); r.age = age ? +age[0] : null;
  r.inDate = readDate(c.inDate); if (!r.inDate || (r.dob && r.inDate < r.dob)) check.push("inDate");
  const dam = String(c.dam || "").trim();
  if (/N\s*\/?\s*A\b/i.test(dam) && !/\d{5}/.test(dam)) { r.damTag = ""; }
  else { const d = readTag(dam); r.damTag = d.tag || (d.part ? "" : dam.replace(/\s+/g, " ")); r.damPart = d.part || ""; if (!d.ok) check.push("damTag"); }
  const sire = String(c.sire || "").replace(/\s+/g, " ").trim(); const st = readTag(sire);
  r.sireText = /^\W*N\s*\/?\s*A\W*$/i.test(sire) ? "" : st.ok && /^\W*(UK|X)/i.test(sire) ? st.tag : sire.replace(/^[^\w]+|[^\w]+$/g, "").replace(/\s*-\s*/g, "-");
  const ie = r.sireText.replace(/\D/g, ""); if (/^372/.test(ie)) { if (ie.length === 15) r.sireText = `372 ${ie.slice(3, 5)}-${ie.slice(5, 10)}-${ie.slice(10)}`; else check.push("sireText"); } // Irish number
  else if (r.sireText && !st.ok && r.sireText.replace(/\D/g, "").length < 8) check.push("sireText");
  const status = String(c.status || "").toUpperCase().replace(/0(?=30|48)/g, "O").replace(/(FQP?|VDF)(?=BVD)/g, "$1 ").replace(/[^A-Z0-9]+/g, " ").replace(/\b[IJL]+(?=FQ)/g, "").trim().split(" ").filter(Boolean).map((x) => (/^M+$/.test(x) ? "M" : x)); r.status = status.join(" ");
  const bvd = status.find((x) => /^(BVD[NIUP]|INDNEG)$/.test(x)); r.bvd = bvd || ""; if (!bvd || new Set(status).size < status.length || status.some((x) => !/^(M|O\d\d|FQP?|VDF|BVD[NIUP]|INDNEG)$/.test(x))) check.push("status");
  r.progeny = readDate(c.progeny); if (!r.progeny && r.sexCode === "F" && (/\d/.test(c.progeny || "") || (r.age >= 30 && !/N|on/i.test(c.progeny || "")))) check.push("progeny");
  const fq = String(c.fqas || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); r.fqas = /^\d{1,2}$/.test(fq) ? fq : /^[YV]/.test(fq) ? "Y" : /^N/.test(fq) ? "N" : ""; if (!r.fqas) check.push("fqas");
  // the status says it too: FQ = assured (Y), FQP = days still to go
  if (r.fqas && ((status.includes("FQ") && r.fqas !== "Y") || (status.includes("FQP") && !/^\d/.test(r.fqas)))) check.push("fqas");
  const res = String(c.residencies || "").replace(/[Il|]/g, "1").match(/\d{1,2}/); r.residencies = res ? +res[0] : r.dob && r.dob === r.inDate ? 1 : null; // never left the herd it was born in
  if (r.residencies == null || r.residencies < 1 || r.residencies > 9 || (r.dob && r.inDate && (r.residencies === 1) !== (r.dob === r.inDate))) check.push("residencies");
  for (const k of c.doubt || []) { const f = { dam: "damTag", sire: "sireText", age: "" }[k] ?? k; if (f && !check.includes(f) && !(k === "residencies" && r.residencies === 1 && r.dob === r.inDate)) check.push(f); } // two reads of the photo didn't agree
  return r;
}

/** Checks that need the whole list: the printed age against the birth date, and doubles. */
export function checkList(rows, today) {
  const off = rows.filter((r) => r.dob && r.age != null).map((r) => monthsOld(r.dob, today) - r.age).sort((a, b) => a - b);
  const usual = off.length ? off[off.length >> 1] : 0; // the list may have been printed a while ago
  for (const r of rows) if (r.dob && (r.age == null || Math.abs(monthsOld(r.dob, today) - r.age - usual) > 1 || r.dob > today) && !r.check.includes("dob")) r.check.push("dob");
  return rows;
}
/** The last five figures of a tag split over two pages. Nothing else can be in that box, so a sixth figure,
 *  a 1 in front, is the ruled line beside it. (Joining still needs the check digit to prove the tag.) */
export const lastFive = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length === 5 ? d : /^1\d{5}$/.test(d) ? d.slice(1) : ""; };
/** Pages, in order -> one list: joins an animal split over two pages, drops repeats. */
export function joinPages(pages) {
  const out = [];
  const end = (part, t) => { const d = lastFive(t); return part && d && !part.replace(/\D/g, "").endsWith(d) ? readTag(`${part} ${d}`) : { tag: "", ok: false }; };
  pages.forEach((p, i) => {
    const rows = p.rows.map((r) => ({ ...r, check: [...r.check] })); const last = rows[rows.length - 1]; const tail = pages[i + 1]?.tail;
    if (last?.part && !last.tag && last.cut !== false && tail && !tail.doubt?.includes("tag") && !(last.damPart && tail.doubt?.includes("dam"))) { // the next page only, and both numbers must pass their check digits
      const t = end(last.part, tail.tag), m = last.damPart ? end(last.damPart, tail.dam) : { ok: true, tag: last.damTag };
      if (t.ok && m.ok) { last.tag = t.tag; last.damTag = m.tag; last.check = last.check.filter((k) => k !== "tag" && k !== "damTag"); }
      const ie = `${last.sireText || ""}${tail.sire || ""}`.replace(/\D/g, ""); // an Irish sire number split the same way
      if (t.ok && last.check.includes("sireText") && !tail.doubt?.includes("sire") && /^372\d{12}$/.test(ie)) { last.sireText = readRow({ sire: ie }).sireText; last.check = last.check.filter((k) => k !== "sireText"); }
    }
    out.push(...rows);
  });
  const by = new Map(), list = [];
  for (const r of out) { const k = normTag(r.tag); const had = k && by.get(k); if (!had) { if (k) by.set(k, r); list.push(r); } else if (r.check.length < had.check.length) { list[list.indexOf(had)] = r; by.set(k, r); } }
  return list;
}
export const SEX_WORD = (r) => r.sexWord || (r.sexCode === "F" ? (r.progeny ? "Cow" : "Heifer") : r.sexCode === "B" ? "Bull" : r.sexCode === "M" ? "Steer" : "");
/** A checked row -> the animal record's fields. */
export function toAnimal(r, listDate) {
  const home = !!r.dob && r.inDate === r.dob;
  return { tag: r.tag, dob: r.dob, sex: SEX_WORD(r), breed: r.breed, colour: r.colour, damTag: r.damTag || "", sireText: r.sireText || "", bornInHerd: home, onDate: home ? null : r.inDate || null,
    prevMoves: Math.max(0, (r.residencies || 1) - 2), bvd: { status: r.bvd || "" }, // residencies counts the birth herd and this one
    nifais: { status: r.status || "", progeny: r.progeny || null, fqas: r.fqas || "", residencies: r.residencies ?? null, listDate } };
}
/** What the list knows that an animal already in the app doesn't (fill), and where they disagree. */
export function compareAnimal(a, n) {
  const fill = {}, differ = [];
  for (const k of ["dob", "sex", "breed", "colour", "damTag", "sireText", "onDate"]) {
    if (!n[k]) continue; if (!a[k]) { if (!(k === "onDate" && a.bornInHerd)) fill[k] = n[k]; continue; }
    const same = k === "damTag" ? normTag(a[k]) === normTag(n[k]) : k === "breed" ? breedCode(a[k]) === n[k] : k === "colour" ? (DAERA_COLOURS.find(([c, w]) => [c, w.toUpperCase()].includes(String(a[k]).toUpperCase())) || [])[0] === n[k] : k === "sex" ? /cow|heifer/i.test(a.sex) === /cow|heifer/i.test(n.sex) : k === "sireText" ? true : a[k] === n[k];
    if (!same) differ.push(k);
  }
  if (a.bornInHerd == null) fill.bornInHerd = n.bornInHerd;
  if (!a.bvd?.status && n.bvd.status) fill.bvd = { ...(a.bvd || {}), status: n.bvd.status };
  if (a.prevMoves == null && n.prevMoves) fill.prevMoves = n.prevMoves;
  fill.nifais = n.nifais;
  return { fill, differ };
}
export const headOf = (text) => { const t = String(text || ""); const c = t.match(/Animal\s*Count\s*[:.;]?\s*(\d{1,4})/i), h = t.match(/Herd\s*Number\s*[:.;]?\s*(\d{6})/i); return { count: c ? +c[1] : null, herdNo: h ? h[1] : "" }; };

/** The same list as text (copied from the web page, a PDF, or a spreadsheet). [] when it isn't one. */
export function parseListText(text) {
  const flat = String(text || "").replace(/["|;\t]+/g, " ").replace(/\s+/g, " ");
  const T = String.raw`(?:XI|UK)\s?[09]\s?\d{6}\s?\d{4}\s?\d`, D = String.raw`\d{2}\/\d{2}\/\d{4}`;
  const re = new RegExp(String.raw`(${T}),? ?([A-Z]{1,3}),? ?([A-Z]{2,4}),? ?([MFB]),? ?(${D}),? ?(\d{1,3}),? ?(${D}),? ?(${T}|N\/A|[A-Z0-9 -]{6,24}?),? ?(N\/A|${T}|[A-Z0-9][A-Z0-9 -]{4,28}?),? ?((?:M|O\d\d|[A-Z]{1,4})? ?,[A-Z0-9, ]*?(?:BVD[NIUP]|INDNEG)[A-Z, ]*?),? ?(${D}|None)?,? ?(Y|N|\d{1,2}),? ?(\d{1,2})(?= |$|,)`, "g");
  const rows = []; for (const m of flat.matchAll(re)) rows.push(readRow({ tag: m[1], colour: m[2], breed: m[3], sex: m[4], dob: m[5], age: m[6], inDate: m[7], dam: m[8], sire: m[9], status: m[10], progeny: m[11] || "", fqas: m[12], residencies: m[13] }));
  return rows;
}
