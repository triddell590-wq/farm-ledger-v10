// Reading a photo of a NIFAIS herd list page (browser). First a quick read of the whole page to
// find the rows, then each box of the table is cut out, straightened and read on its own — small
// print next to ruled lines reads badly otherwise. readHerdPage(file) ->
//   { rows, tail, count, herdNo } or { text } when the page isn't this table.
import { recognize } from "./ocr.js";
import { COLS, wordsOf, findRows, findGrid, cutBox } from "./model/herd-table.js";
import { readRow, readTag, readDate, headOf, lastFive } from "./model/herd-list.js";

const LONG = 3000, FIRST = 2000; const C = Object.fromEntries(COLS.map((k, i) => [k, i]));
const GROUPS = [ // boxes read together; `only` = the characters that can be there
  { cols: ["tag"], only: "UKXI0123456789 " }, { cols: ["dam"], only: "UKXINA/0123456789 " }, { cols: ["sire"] },
  { cols: ["dob", "age", "inDate"], only: "0123456789/ " },
  // a lone letter or figure is easily missed, so short boxes are read on a line with a date
  { cols: ["dob", "colour", "breed", "sex"], only: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/ " },
  { cols: ["inDate", "fqas", "residencies", "progeny"], only: "0123456789/NoneYN " },
  { cols: ["status"], only: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789, " },
];
const SHORT = new Set(["colour", "breed", "sex", "fqas", "residencies"]);
const bytes = (cv) => new Promise((res, rej) => cv.toBlob((b) => (b ? b.arrayBuffer().then(res, rej) : rej(new Error("no picture"))), "image/png"));

async function load(file, turn = 0) {
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const k = Math.min(1.6, LONG / Math.max(bm.width, bm.height)); const w = Math.round(bm.width * k), h = Math.round(bm.height * k);
    const cv = document.createElement("canvas"); cv.width = turn % 2 ? h : w; cv.height = turn % 2 ? w : h; const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingQuality = "high"; cx.translate(cv.width / 2, cv.height / 2); cx.rotate((turn * Math.PI) / 2); cx.drawImage(bm, -w / 2, -h / 2, w, h);
    return cv;
  } finally { bm.close?.(); }
}
async function firstRead(cv) {
  const k = Math.min(1, FIRST / Math.max(cv.width, cv.height)); const s = document.createElement("canvas"); s.width = Math.round(cv.width * k); s.height = Math.round(cv.height * k);
  const cx = s.getContext("2d"); cx.imageSmoothingQuality = "high"; cx.drawImage(cv, 0, 0, s.width, s.height);
  const { text, tsv } = await recognize(await bytes(s), { psm: 6 }); s.width = s.height = 0;
  return { text, words: wordsOf(tsv).map((w) => ({ ...w, x: w.x / k, y: w.y / k, w: w.w / k, h: w.h / k })) };
}
function grey(cv) {
  const { data } = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height); const g = new Uint8Array(cv.width * cv.height);
  for (let i = 0; i < g.length; i++) g[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 151 + data[i * 4 + 2] * 28) >> 8;
  return { g, w: cv.width, h: cv.height };
}
/** Read these boxes for these rows. -> [{ col: text }] per box */
async function readBoxes(img, grid, boxes, group, scale, only = group.only) {
  const PAD = 22, GAP = 44; const cut = boxes.map((b) => group.cols.map((k) => cutBox(img, grid, b, C[k], scale)));
  // each row keeps only the band with print in it (the same band for its boxes, so they stay in line)
  const band = cut.map((r) => { const p = r.filter((b) => b.bot); return p.length ? [Math.max(0, Math.min(...p.map((b) => b.top)) - 2), Math.max(...p.map((b) => b.bot)) + 2] : [0, 10]; });
  const colX = []; let x = PAD; group.cols.forEach((_, j) => { colX.push(x); x += Math.max(...cut.map((r) => r[j].w)) + GAP; });
  const rowY = []; let y = PAD; band.forEach(([a, b]) => { rowY.push(y); y += b - a + PAD; });
  const cv = document.createElement("canvas"); cv.width = x; cv.height = y; const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, x, y);
  cut.forEach((r, i) => r.forEach((b, j) => { const [a, z] = band[i], hh = Math.min(b.h, z) - a; if (hh < 1) return; const im = cx.createImageData(b.w, hh); for (let n = 0; n < b.w * hh; n++) { im.data[n * 4] = im.data[n * 4 + 1] = im.data[n * 4 + 2] = b.d[n + a * b.w]; im.data[n * 4 + 3] = 255; } cx.putImageData(im, colX[j], rowY[i]); }));
  const { tsv } = await recognize(await bytes(cv), { psm: 6, whitelist: only || "" }); cv.width = cv.height = 0;
  const out = boxes.map(() => Object.fromEntries(group.cols.map((k) => [k, []])));
  const place = (v, starts) => { let i = 0; while (i + 1 < starts.length && v >= starts[i + 1] - PAD / 2) i++; return i; };
  for (const w of wordsOf(tsv)) out[place(w.y + w.h / 2, rowY)][group.cols[place(w.x + w.w / 2, colX)]].push(w);
  return out.map((r) => Object.fromEntries(Object.entries(r).map(([k, ws]) => [k, ws.map((w) => w.text).join(" ")])));
}

/** What a box says, to compare two reads of it (cut = the page ends partway down it). null = not something that column can say. */
function says(k, t, cut) {
  const s = String(t || "").trim();
  if (k === "tag" || k === "dam") { const r = readTag(s); return r.ok ? r.tag : cut && r.part ? r.part : k === "dam" && /N\s*\/?\s*A/.test(s) ? "N/A" : null; }
  if (k === "dob" || k === "inDate") return readDate(s) || null;
  if (k === "age") return (s.match(/^\D*(\d{1,3})\D*$/) || [])[1] ?? null;
  if (k === "progeny") return readDate(s) || (/\d/.test(s) ? null : /[a-z]{2}/i.test(s) ? "None" : "");
  if (k === "sire") { const r = readRow({ sire: s }); return r.check.includes("sireText") ? null : r.sireText; }
  const r = readRow({ [k]: s }); return r.check.includes(k) ? null : String(k === "sex" ? r.sexCode : r[k]);
}

const ENDS = new Set(["tag", "dam", "sire"]);
/** The end of a row carried over from the page before: the last five figures of a number. */
const ending = (k, t) => { if (k === "sire") { const d = String(t || "").replace(/\D/g, ""); return d.length === 5 ? d : null; } return (ENDS.has(k) && lastFive(t)) || null; };

export async function readHerdPage(file, { onStep = () => {} } = {}) {
  let cv = await load(file), first = await firstRead(cv), found = findRows(first.words, cv.width);
  for (const turn of found && !found.few ? [] : [1, 3]) { // a page photographed sideways
    const c2 = await load(file, turn); const f2 = await firstRead(c2); const r2 = findRows(f2.words, c2.width);
    if (r2 && r2.rows.length > 2) { cv.width = 0; cv = c2; first = f2; found = r2; break; } c2.width = 0;
  }
  if (!found) { cv.width = 0; return { text: first.text }; }
  const img = grey(cv); cv.width = cv.height = 0;
  const grid = findGrid(img, found); if (!grid) return { text: first.text }; const U = grid.X(1, img.h / 2) - grid.X(0, img.h / 2); const scale = Math.min(4, Math.max(0.8, 480 / U));
  const boxes = [grid.head, ...grid.boxes];
  const reads = boxes.map(() => ({})); // box -> column -> [{ v: what it says, t: the raw text }]
  const take = (i, r) => { for (const [k, t] of Object.entries(r)) (reads[i][k] ||= []).push({ v: i ? says(k, t, boxes[i].cut) : ending(k, t), t }); }; // box 0 is only the end of a row
  const vote = (i, k) => { const by = new Map(); for (const r of reads[i][k] || []) if (r.v != null) by.set(r.v, [...(by.get(r.v) || []), r.t]); return [...by.values()].sort((a, b) => b.length - a.length)[0] || []; };
  // nothing else on the page backs these up, so they need three reads the same, and no even split
  const ALONE = new Set(["colour", "breed", "sex", "residencies", "fqas"]);
  const settled = (i, k) => { const v = vote(i, k).length, all = (reads[i][k] || []).filter((r) => r.v != null).length; return ALONE.has(k) ? v >= 3 && v > (all - v) * 2 : v >= 2 && v > all - v; };
  // every box twice, at two sizes; what the two don't agree on is read again
  const jobs = [1, 0.8].flatMap((z) => GROUPS.map((g) => [g, z])); let n = 0;
  for (const [group, z] of jobs) { onStep(n++ / (jobs.length + 3)); (await readBoxes(img, grid, boxes, group, scale * z)).forEach((r, i) => take(i, r)); }
  const real = (i) => vote(i, "tag").length || vote(i, "dob").length || vote(i, "inDate").length;
  for (let i = boxes.length - 1; i > 0; i--) if (boxes[i].extra && !real(i)) { boxes.splice(i, 1); reads.splice(i, 1); } // headings, or paper below the table
  for (const z of [1.3, 0.65, 1.6]) {
    onStep(n++ / (jobs.length + 3));
    for (const group of GROUPS) for (const k of group.cols) {
      if (GROUPS.find((g) => g.cols.includes(k)) !== group) continue; // dates are in two groups
      const at = boxes.map((_, i) => i).filter((i) => (i > 0 || ENDS.has(k)) && !settled(i, k)); if (!at.length) continue;
      const g = SHORT.has(k) ? { cols: ["inDate", k], only: group.only } : { cols: [k], only: group.only };
      (await readBoxes(img, grid, at.map((i) => boxes[i]), g, scale * z)).forEach((r, j) => take(at[j], r));
    }
  }
  const cells = reads.map((_, i) => { const c = { doubt: [], cut: !!boxes[i].cut }; for (const k of COLS) { const v = vote(i, k); c[k] = v[0] ?? reads[i][k]?.[0]?.t ?? ""; if (!settled(i, k) || boxes[i].guess || (k === "fqas" && /^\D*\d\D*$/.test(c[k]))) c.doubt.push(k); } return c; }); // "22" days can read as "2" every time, and nothing else on the row would show it
  onStep(1);
  const rows = cells.slice(1).map((c) => ({ ...readRow(c), cut: c.cut, raw: c }));
  return { rows, tail: cells[0], cutOff: grid.cutOff, ...headOf(first.text) };
}
