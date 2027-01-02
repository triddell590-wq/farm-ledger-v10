// Reading a Soil Nutrient Health Scheme report from photos, or from a scanned PDF of it, on the phone
// (works offline). The ruled table is found first, then every box is read on its own several times at
// different sizes, and the colour of its square is read too. What the boxes say is proved against each
// other in services/soil-report.js.
import { recognize } from "../sectors/beef/ocr.js";
import { wordsOf } from "../sectors/beef/model/herd-table.js";
import { inkOf, findTable, cutBox, spaced, colourOf, posAt } from "./soil-table.js";
import { LAYOUTS, COLS, says, readFieldBox, readHeader } from "./soil-report.js";
import { isPdf, pagePhotos } from "./pdf-photos.js";

const LONG = 2600;
const NUM = "0123456789.", REC = "0123456789.()", IDX = "0123456789.+-";
const GROUPS = { // boxes read together on one line: a single figure is easily missed on its own
  sum: [[["field"], ""], [["p", "k", "s"], NUM], [["mg", "ca", "som"], NUM], [["ph", "ip", "ik", "is"], IDX], [["env"], "ABCDEFGH,0123456789"]],
  det: [[["field"], ""], [["lab", "p", "k", "s"], NUM], [["ph", "ip", "ik", "is"], IDX], [["lime", "p2o5", "k2o", "so3"], REC]],
};
const ALONE = new Set(["s", "ph", "mg", "ca", "som", "is"]); // nothing else on the row proves these, so they need three reads the same
const FIGURES = new Set(["p", "k", "s", "mg", "ca", "som", "ph"]);
const SQUARES = ["ph", "ip", "ik", "is"];
/** A figure, held to what is printed: as many figures as stand in the box, and the point where the point is. */
function figure(k, c) {
  const t = c.t.replace(/[^\d.]/g, ""), n = t.replace(/\./g, ""); if (!n || n.length !== c.marks) return says(k, n.length > c.marks && c.marks ? t : "", c.inked); // fewer than are printed: one was missed
  if (!(c.point > 0) || c.point >= n.length) return says(k, t, c.inked); const at = t.indexOf("."); return at > 0 && at !== c.point ? null : says(k, `${n.slice(0, c.point)}.${n.slice(c.point)}`, c.inked);
}
const bytes = (cv) => new Promise((res, rej) => cv.toBlob((b) => (b ? b.arrayBuffer().then(res, rej) : rej(new Error("no picture"))), "image/png"));

/** Files picked on the phone -> one picture a page. */
export async function pagesOf(file) {
  const b = new Uint8Array(await file.arrayBuffer()); if (!isPdf(b)) return [file];
  return pagePhotos(b).map((x) => new Blob([x], { type: "image/jpeg" }));
}
async function draw(file) {
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  try { const k = Math.min(1, LONG / Math.max(bm.width, bm.height)); const cv = document.createElement("canvas"); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); const cx = cv.getContext("2d", { willReadFrequently: true }); cx.imageSmoothingQuality = "high"; cx.drawImage(bm, 0, 0, cv.width, cv.height); return cv; } finally { bm.close?.(); }
}
function turned(cv, turn) {
  const o = document.createElement("canvas"); o.width = turn % 2 ? cv.height : cv.width; o.height = turn % 2 ? cv.width : cv.height; const cx = o.getContext("2d", { willReadFrequently: true });
  cx.translate(o.width / 2, o.height / 2); cx.rotate((turn * Math.PI) / 2); cx.drawImage(cv, -cv.width / 2, -cv.height / 2); return o;
}
const pixels = (cv) => cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data;

async function readGroup(img, rows, layout, cols, only, scale, apart = false) {
  const PAD = 24, GAP = 46, at = cols.map((k) => COLS[layout].indexOf(k)); const cut = rows.map((r) => at.map((c) => { const b = cutBox(img, r, c, scale); if (layout === "sum" && c === 0 && b.lines.length) b.bot = b.lines[0][1]; return apart && FIGURES.has(COLS[layout][c]) ? spaced(b, Math.round(scale * 3)) : b; })); // the star under a field number would read as a figure
  const band = cut.map((r) => { const p = r.filter((b) => b.bot); return p.length ? [Math.max(0, Math.min(...p.map((b) => b.top)) - 3), Math.max(...p.map((b) => b.bot)) + 3] : [0, 10]; });
  const colX = []; let x = PAD; at.forEach((_, j) => { colX.push(x); x += Math.max(...cut.map((r) => r[j].w)) + GAP; }); const rowY = []; let y = PAD; band.forEach(([a, b]) => { rowY.push(y); y += b - a + PAD; });
  const cv = document.createElement("canvas"); cv.width = x; cv.height = y; const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, x, y);
  cut.forEach((r, i) => r.forEach((b, j) => { const [a, z] = band[i], hh = (b.bot ? Math.min(b.h, z, b.bot + 3) : 0) - a; if (hh < 1) return; const im = cx.createImageData(b.w, hh); for (let n = 0; n < b.w * hh; n++) { im.data[n * 4] = im.data[n * 4 + 1] = im.data[n * 4 + 2] = b.d[n + a * b.w]; im.data[n * 4 + 3] = 255; } cx.putImageData(im, colX[j], rowY[i]); }));
  const { tsv } = await recognize(await bytes(cv), { psm: 6, whitelist: only }); cv.width = cv.height = 0;
  const out = rows.map((_, i) => Object.fromEntries(cols.map((k, j) => [k, { words: [], inked: cut[i][j].bot > 0, marks: cut[i][j].marks, point: cut[i][j].point }]))); const place = (v, starts) => { let i = 0; while (i + 1 < starts.length && v >= starts[i + 1] - PAD / 2) i++; return i; };
  for (const w of wordsOf(tsv)) out[place(w.y + w.h / 2, rowY)][cols[place(w.x + w.w / 2, colX)]].words.push(w);
  return out.map((r) => Object.fromEntries(Object.entries(r).map(([k, c]) => [k, { ...c, t: c.words.map((w) => w.text).join(" ") }])));
}

/** One photo -> { layout, rows: [{ v, doubt, colour }], header } or { none: true } when it has no results table. */
export async function readSoilPage(file, { onStep = () => {} } = {}) {
  const first = await draw(file); let best = null;
  for (const turn of [0, 1, 3, 2]) { // a page can be photographed sideways or upside down: the way its rules fit best is the right way up
    const c = turn ? turned(first, turn) : first; const px = pixels(c), im = inkOf(px, c.width, c.height), t = findTable(im, LAYOUTS);
    if (t && t.fit * Math.sqrt(t.rows.length) > (best ? best.good : 0)) best = { good: t.fit * Math.sqrt(t.rows.length), rgba: px, img: im, table: t }; if (turn) c.width = 0;
    if (turn === 0 && best && best.table.fit > 0.93) break;
  }
  first.width = 0; if (!best) return { none: true }; const { rgba, img, table } = best;
  if (table.across < 1000) return table.fit < 0.9 || table.rows.length < 3 ? { none: true } : { error: "This picture is too small to trust: an 8 and a 9 look the same in it. Get the page to fill the photo, and use the photo itself, not a copy sent in a message." };
  const { layout } = table; let rows = table.rows; const wide = img.w; const scale = Math.min(3.2, Math.max(1, 3000 / wide)); onStep(0.05);
  // the words above the table: dates and report number
  let header = {}; const top = Math.round(posAt(rows[0].top, wide / 2)); if (top > 60) { const c = document.createElement("canvas"); c.width = wide; c.height = top; const cx = c.getContext("2d"); const im = cx.createImageData(wide, top); for (let i = 0; i < wide * top; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255 - img.ink[i]; im.data[i * 4 + 3] = 255; } cx.putImageData(im, 0, 0); header = readHeader((await recognize(await bytes(c), { psm: 6 })).text); c.width = 0; }
  const groups = GROUPS[layout]; const reads = rows.map(() => ({})); let n = 1; const steps = groups.length * 2 + 4;
  const take = (i, r) => { for (const [k, c] of Object.entries(r)) { (reads[i][k] ||= []).push(FIGURES.has(k) ? figure(k, c) : says(k, c.t, c.inked)); // fewer figures than are printed: one was missed, as in 1.5 for 11.5
      if (k === "field" && layout === "det") for (const [q, v] of Object.entries(readFieldBox(c.t))) (reads[i][q] ||= []).push(v); } };
  const vote = (i, k) => { const by = new Map(); let all = 0; for (const v of reads[i][k] || []) if (v != null) { by.set(v, (by.get(v) || 0) + 1); all++; }
    if (FIGURES.has(k)) for (const [v, c] of [...by]) if (Number.isInteger(v) && (by.get(v / 10) || 0) >= 2) { by.set(v / 10, by.get(v / 10) + c); by.delete(v); } // 138 beside 13.8, 13.8: the same figures with the point missed
    const [v, c] = [...by].sort((a, b) => b[1] - a[1])[0] || [null, 0]; return { v, sure: c >= (ALONE.has(k) ? 3 : 2) && c > (all - c) * 2 }; };
  const extra = layout === "det" ? ["ground", "crop", "env"] : [];
  for (const z of [1, 0.78]) for (const [cols, only] of groups) { onStep(n++ / steps); (await readGroup(img, rows, layout, cols, only, scale * z, z < 1)).forEach((r, i) => take(i, r)); }
  const keep = rows.map((_, i) => i).filter((i) => vote(i, "field").v || ["p", "k", "s", "ph"].filter((k) => vote(i, k).v != null).length > 2); rows = keep.map((i) => rows[i]); const kept = keep.map((i) => reads[i]); reads.length = 0; reads.push(...kept); // headings drop out
  if (!rows.length) return { none: true };
  for (const [z, apart] of [[1.25, true], [0.9, false], [0.66, true], [1.1, true]]) { // what two reads didn't agree on is read again
    onStep(Math.min(0.98, n++ / steps));
    for (const [cols, only] of groups) { const check = cols[0] === "field" ? [...cols, ...extra] : cols; const bad = rows.map((_, i) => i).filter((i) => check.some((k) => !vote(i, k).sure)); if (bad.length) (await readGroup(img, bad.map((i) => rows[i]), layout, cols, only, scale * z, apart)).forEach((r, j) => take(bad[j], r)); }
  }
  onStep(1);
  return { layout, header, rows: rows.map((r, i) => { const v = {}, doubt = []; for (const k of [...COLS[layout], ...extra]) { const x = vote(i, k); v[k] = x.v; if (!x.sure) doubt.push(k); } return { v, doubt, colour: Object.fromEntries(SQUARES.map((k) => [k, colourOf(rgba, img, r, COLS[layout].indexOf(k))])) }; }) };
}
