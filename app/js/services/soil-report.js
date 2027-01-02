// What a Soil Nutrient Health Scheme report says, put together from its pages and proved against itself.
// Pure (tests/unit/soil-report.test.mjs). The same results are printed more than once, so they can be checked:
//   the lab figure gives the index, the index gives the colour of its square, the summary page repeats the
//   detail page, tonnes a hectare are repeated as tonnes an acre, and kg a hectare as units an acre.
// Anything that can't be read or doesn't agree goes in `check`, and a person looks at it before it's used.
import { P_INDEX, P_BANDS, K_BANDS } from "../content/field-plan.js";

/** Where the upright rules are on each page, measured from a real report (Dec 2026 layout). */
export const LAYOUTS = {
  sum: [0, 0.131, 0.207, 0.285, 0.363, 0.441, 0.52, 0.601, 0.681, 0.76, 0.84, 0.919, 1],
  det: [0, 0.108, 0.36, 0.418, 0.475, 0.532, 0.589, 0.651, 0.701, 0.764, 0.823, 0.882, 0.938, 1],
};
export const COLS = { sum: ["field", "p", "k", "s", "mg", "ca", "som", "ph", "ip", "ik", "is", "env"], det: ["lab", "field", "p", "k", "s", "ph", "ip", "ik", "is", "lime", "p2o5", "k2o", "so3"] };
export const FIELD_WORDS = { field: "field number", p: "phosphorus", k: "potassium", s: "sulphur", mg: "magnesium", ca: "calcium", som: "organic matter", ph: "pH", ip: "P index", ik: "K index", is: "S index", env: "environment code", lime: "lime", p2o5: "phosphate advice", k2o: "potash advice", so3: "sulphur advice", ground: "soil type", crop: "crop" };

const CROPS = [[/^graz/i, "Grazing"], [/^rough/i, "Rough grazing"], [/^hay/i, "Hay"], [/^silage\s*(1|i|l)s?/i, "Silage, 1 cut"], [/^silage\s*2/i, "Silage, 2 cuts"], [/^silage\s*3/i, "Silage, 3 cuts"], [/^silage\s*4/i, "Silage, 4 cuts"], [/^s\s*r\s*p/i, "SRP"]];
const crop = (t) => CROPS.find(([r]) => r.test(t.trim()))?.[1] || t.trim();
/** "5/021/134/12/A" from a box. */
export function readFieldNo(t) {
  const s = String(t || "").replace(/[|\\]/g, "/").replace(/\s*\/\s*/g, "/"); const END = "(\\d{1,3}(?:[A-Z](?!/))?)(?:/8?([A-Z]|8))?(?![\\dA-Z/])";
  const m = s.match(new RegExp(`(?<![\\d/])(\\d)[/1](\\d{3}[A-Z]?)[/1](\\d{3}[A-Z]?)[/1]${END}`)) || s.match(new RegExp(`(?<![\\d/])(\\d)/?(\\d{3})/?(\\d{3})(?:/|(?=[02-9]|\\d(?!\\d)))${END}`)); // a slash can be missed, or read as a 1; the middle parts always have three figures
  return m && m[0].includes("/") ? m.slice(1, 6).filter(Boolean).join("/") : null; // ".../8" is settled in joinReport: a part of a field is a letter
}
const codes = (t) => (String(t).toUpperCase().match(/[A-H]\d?/g) || []).filter((x, i, a) => a.indexOf(x) === i).sort().join(",");
const LIMITS = { p: [0, 300], k: [5, 2000], s: [0, 300], mg: [3, 3000], ca: [50, 15000], som: [0.3, 99], ph: [3.5, 8.9] };
/** What one box says, or null if that isn't something the column can say. inked = there is print in the box. */
export function says(col, text, inked = true) {
  const t = String(text || "").trim(); const blank = !inked;
  if (col === "field") return readFieldNo(t);
  if (col === "lab") return (t.match(/(?<!\d)\d{6}(?!\d)/) || [null])[0];
  if (col === "env") return blank ? "" : codes(t) && /^[A-H0-9,. ]+$/i.test(t) ? codes(t) : null;
  if (LIMITS[col]) {
    const m = t.replace(/,/g, ".").match(/^\D*(\d{1,5}(?:\.\d{1,2})?)\D*$/); if (!m) return null; const point = /\.\d/.test(m[1]); let v = +m[1];
    if (col === "ph" && !point) v = /^\d\d$/.test(m[1]) ? v / 10 : NaN; // always one figure after the point
    if (!point && (col === "som" || (col !== "ph" && col !== "mg" && col !== "ca" && v < 100))) return null; // under 100 the lab prints one figure after the point, so a point was missed
    return v >= LIMITS[col][0] && v <= LIMITS[col][1] ? v : null;
  }
  if (col === "ip" || col === "ik" || col === "is") { const m = t.replace(/[—–_~]/g, "-").replace(/\s/g, "").replace(/^[+-]+/, "").match(/^(\d)([+-])?$/); if (!m) return null; if (col !== "is" && m[1] === "2") return m[2] ? m[1] + m[2] : null; return m[2] ? null : m[1]; }
  // recommendations: "3.2 (1.3)", or a 0 on its own, or nothing
  if (blank) return ""; const n = t.replace(/,/g, ".").match(/\d+(?:\.\d+)?/g); if (!n) return null;
  if (n.length === 1) return +n[0] === 0 ? 0 : null; if (n.length !== 2) return null; const [a, b] = n.map((x) => (col === "lime" && !x.includes(".") ? +x / 10 : +x)); // lime always has one figure after the point
  if (col === "lime") return a <= 20 && Math.abs(a / 2.471 - b) < 0.08 ? a : null;
  return Math.round(a * 0.8) === b || Math.abs(a * 0.8 - b) < 0.6 ? a : null;
}
/** The rest of a detail page's field box: soil type, crops and environment note. */
export function readFieldBox(t) {
  const s = String(t || ""); const into = s.match(/([A-Za-z][A-Za-z0-9 .]*?)\s+into\s+([A-Za-z][A-Za-z0-9 ]*)/); const env = s.match(/See\s+(.+?)\s*Env/i);
  const ground = s.match(/\b(PEATY|PEAT|MEDIUM|MED|LIGHT|SANDY|SAND|HEAVY|CLAY|SHALLOW|ORGANIC)\b/); const was = into && into[1].replace(/^.*?(PEATY|PEAT|MED|LIGHT|SANDY|HEAVY|CLAY|SHALLOW|ORGANIC)\s+/, "");
  return { ground: ground ? ground[1] : null, crop: into ? crop(into[2]) : null, was: into ? crop(was) : null, env: env ? codes(env[1]) || null : /See|Env/i.test(s) ? null : "" };
}
export function readHeader(t) {
  const s = String(t || ""); const day = (w) => { const m = s.match(new RegExp(`${w}\\D{0,12}(\\d{2})\\D(\\d{2})\\D(20\\d{2})`, "i")); if (!m) return null; const [, d, mo, y] = m; return +mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? `${y}-${mo}-${d}` : null; };
  return { received: day("Received"), reported: day("Reported"), no: (s.match(/Project\W{0,3}(\d{2}\W\d{6})/i) || [])[1]?.replace(/\W/, "-") || null };
}

const bandOf = (bands, mg) => bands.find(([, top]) => Math.round(mg) <= top)[0];
const due = (i) => (i === "0" || i === "1" ? "low" : i[0] === "2" ? "right" : "high"); // the report's key: below optimum, optimum, above
const S_DUE = { 0: "low", 1: "low", 2: "low", 3: "right" };
/** Everything on one page's row that doesn't agree with the rest of that row. r = { v: values, colour: { ph, ip, ik, is } } */
export function disagree(r) {
  const { v, colour = {} } = r; const bad = new Set(); const mark = (...k) => k.forEach((x) => bad.add(x));
  for (const [mg, ix, bands] of [["p", "ip", P_BANDS], ["k", "ik", K_BANDS]]) {
    if (v[mg] != null && v[ix] && bandOf(bands, v[mg]) !== v[ix]) mark(mg, ix);
    if (v[ix] && colour[ix] && due(v[ix]) !== colour[ix]) mark(ix);
  }
  if (v.is && colour.is && (S_DUE[v.is] || "high") !== colour.is) mark("is");
  if (v.ph != null && typeof v.lime === "number" && colour.ph && (v.lime > 0) !== (colour.ph === "low")) mark("ph", "lime"); // lime is only advised on an amber pH
  return bad;
}

/** "126" in a square marked index 1 and coloured amber can only be 12.6: the point was missed. */
function mendPoint(r) {
  const v = { ...r.v }; let doubt = r.doubt;
  for (const [mg, ix, bands] of [["p", "ip", P_BANDS], ["k", "ik", K_BANDS]]) if (v[mg] >= 100 && v[ix] && !doubt.includes(ix) && bandOf(bands, v[mg]) !== v[ix] && bandOf(bands, v[mg] / 10) === v[ix] && Number.isInteger(v[mg])) v[mg] /= 10;
  return { ...r, v, doubt };
}

/** pages: [{ layout, rows: [{ v, doubt: [cols], colour, box }], header }] -> { rows, header, missing } */
export function joinReport(pages) {
  const rows = []; const header = {};
  for (const pg of pages) for (const [k, v] of Object.entries(pg.header || {})) header[k] = header[k] || v;
  for (const layout of ["det", "sum"]) for (const pg of pages.filter((x) => x.layout === layout)) for (const r of pg.rows.map(mendPoint)) {
    const same = (x) => { let yes = 0, no = 0; for (const c of ["p", "k", "s", "ph", "ip", "ik", "is"]) if (x.v[c] != null && r.v[c] != null) { if (x.v[c] === r.v[c]) yes++; else no++; } return yes >= 5 && no <= 1 && x.v.k === r.v.k; }; // its number couldn't be read, but it's plainly the same sample
    const apart = (x, y) => ["p", "k", "s"].filter((c) => x.v[c] != null && y.v[c] != null && x.v[c] !== y.v[c]).length > 1;
    const open = (x) => !x.on.includes(layout); // matched on its results first: a worn field number can read as a different one
    let at = rows.find((x) => open(x) && same(x)) || rows.find((x) => open(x) && r.v.field && x.v.field === r.v.field && !apart(x, r));
    if (!at) { at = { v: {}, sure: {}, colour: {}, clash: new Set(), on: [] }; rows.push(at); }
    const plain = (x) => String(x || "").replace(/\/(?=[A-Z]$)/, ""); if (r.v.field && at.v.field && r.v.field !== at.v.field && plain(r.v.field) === plain(at.v.field)) { const full = [r.v.field, at.v.field].sort((a, b) => b.length - a.length)[0]; r.v.field = at.v.field = full; } // "9A" on one page and "9/A" on the other
    at.on.push(layout); const bad = disagree(r);
    for (const [k, v] of Object.entries(r.v)) {
      const sure = v != null && !r.doubt.includes(k) && !bad.has(k); const had = at.v[k];
      if (had == null || (sure && !at.sure[k])) { at.v[k] = v; at.sure[k] = sure || (v != null && had === v && !bad.has(k)); } // the clearer of the two pages
      else if (v != null && v !== had && !bad.has(k) && (k !== "field" || sure)) at.clash.add(k); // a worn field number half read is no argument; the two pages say different things
      else if (v === had && !bad.has(k)) at.sure[k] = true; // the same on both pages
    }
    for (const [k, c] of Object.entries(r.colour || {})) at.colour[k] = at.colour[k] || c;
  }
  const on = (l) => pages.some((p) => p.layout === l); const want = [...(on("det") || !on("sum") ? ["lime", "p2o5", "k2o", "so3", "ground", "crop"] : []), "field", "p", "k", "s", "ph", "ip", "ik", "is", "env", ...(on("sum") ? ["mg", "ca", "som"] : [])];
  for (const r of rows) if (/\/8$/.test(r.v.field || "") && r.v.field.split("/").length === 5) { const b = r.v.field.replace(/8$/, "B"), has = (x) => rows.some((y) => y !== r && y.v.field === x); r.v.field = b; if (!has(b.replace(/B$/, "A")) || has(b)) r.sure.field = false; } // "7/8" beside a 7/A is 7/B; with no 7/A to go by, it's looked at
  for (const r of rows) {
    const bad = disagree(r); const need = want.filter((k) => !(["lime", "p2o5", "k2o", "so3", "ground", "crop"].includes(k) && !r.on.includes("det")) && !(["mg", "ca", "som"].includes(k) && !r.on.includes("sum")));
    if (r.v.field && rows.some((x) => x !== r && x.v.field === r.v.field)) r.clash.add("field"); // two samples can't both be this field
    r.check = need.filter((k) => r.v[k] == null || !r.sure[k] || r.clash.has(k) || bad.has(k));
  }
  rows.sort((a, b) => order(a.v.field, b.v.field));
  // a field on one set of pages and not the other: a page hasn't been added
  const missing = on("det") && on("sum") ? { det: rows.filter((r) => !r.on.includes("det")).length, sum: rows.filter((r) => !r.on.includes("sum")).length } : { det: on("det") ? 0 : rows.length, sum: on("sum") ? 0 : rows.length };
  return { rows: rows.map(({ v, colour, check, on: pagesOn }) => ({ v, colour, check, on: pagesOn })), header, missing };
}
const order = (a, b) => String(a || "~").localeCompare(String(b || "~"), "en", { numeric: true });

/** One line of the report -> what a field keeps. */
export function toSoil(r, header) {
  const { v } = r; const n = (x) => (typeof x === "number" ? x : null);
  return {
    date: header.received || header.reported || "", p: v.ip, k: v.ik, s: v.is || null, ph: n(v.ph), pMg: n(v.p), kMg: n(v.k), sMg: n(v.s), mgMg: n(v.mg), caMg: n(v.ca), som: n(v.som), peat: /PEAT|ORGANIC/.test(v.ground || ""),
    lab: v.lab || "", env: v.env || "", advice: { lime: n(v.lime), p2o5: n(v.p2o5), k2o: n(v.k2o), so3: n(v.so3), crop: v.crop || "" }, reportNo: header.no || "",
  };
}
export const P_OK = (x) => P_INDEX.includes(x);
/** Which field in the app a line belongs to: by its number, or the name if that's how it was named. */
export const tidyNo = (x) => String(x || "").toUpperCase().replace(/[^0-9A-Z/]/g, "").replace(/(^|\/)0+(?=\d)/g, "$1");
export const matchField = (no, fields) => (no ? fields.find((f) => tidyNo(f.fieldNo) === tidyNo(no)) || fields.find((f) => tidyNo(f.name) === tidyNo(no)) || null : null);

/** What the codes mean, from section 4 of the report (Dec 2026). The others are explained in a report that has them. */
const CODES = { F: "All or part of it is priority habitat, so fertiliser, lime or any work mustn't break the cross compliance rules", G: "If it hasn't been cultivated in the last 15 years, ask DAERA before doing anything to improve it", H: "It's down as extensive grazing, so the lab gives no fertiliser advice" };
export const CODE_WORDS = (env) => { const l = String(env || "").split(",").filter(Boolean); const known = l.filter((c) => CODES[c]), more = l.filter((c) => !CODES[c]); return [...known.map((c) => `Code ${c}: ${CODES[c]}.`), more.length ? `Code ${more.join(", ")}: see section 4 of your report.` : ""].filter(Boolean).join(" "); };
