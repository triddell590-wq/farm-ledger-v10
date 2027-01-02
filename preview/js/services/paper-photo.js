// A photo of a piece of paper → its words. The light is evened out first (a shadow across a docket is
// what most often spoils a reading), and a page on its side is turned. Browser only; works offline.
import { recognize } from "../sectors/beef/ocr.js";
import { wordsOf } from "../sectors/beef/model/herd-table.js";
import { rowsFrom, tiltOf } from "./rows.js";
import { pagesOf } from "./soil-photo.js";

const LONG = 2600;
async function draw(file) {
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  try { const k = Math.min(2, LONG / Math.max(bm.width, bm.height)); const cv = document.createElement("canvas"); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); const cx = cv.getContext("2d", { willReadFrequently: true }); cx.imageSmoothingQuality = "high"; cx.drawImage(bm, 0, 0, cv.width, cv.height); return cv; } finally { bm.close && bm.close(); }
}
/** Grey, with each part of the page measured against the paper around it. Light words on a dark box are turned dark on light. */
function evened(cv) {
  const { width: w, height: h } = cv; const cx = cv.getContext("2d", { willReadFrequently: true }); const im = cx.getImageData(0, 0, w, h), px = im.data; const B = 32, bw = Math.ceil(w / B), bh = Math.ceil(h / B); const light = new Float32Array(bw * bh), dark = new Float32Array(bw * bh), seen = new Uint16Array(256);
  const g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { seen.fill(0); let n = 0; for (let y = by * B; y < Math.min(h, by * B + B); y += 2) for (let x = bx * B; x < Math.min(w, bx * B + B); x += 2) { seen[g[y * w + x]]++; n++; } let c = 0, v = 255; while (v > 0 && (c += seen[v]) < n * 0.2) v--; light[by * bw + bx] = v; c = 0; v = 0; while (v < 255 && (c += seen[v]) < n * 0.05) v++; dark[by * bw + bx] = v; }
  const around = (a, bx, by) => { let s = 0, n = 0; for (let y = Math.max(0, by - 2); y <= Math.min(bh - 1, by + 2); y++) for (let x = Math.max(0, bx - 2); x <= Math.min(bw - 1, bx + 2); x++) { s += a[y * bw + x]; n++; } return s / n; };
  const L = new Float32Array(bw * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) L[y * bw + x] = Math.max(30, around(light, x, y));
  for (let y = 0; y < h; y++) { const fy = Math.min(bh - 1, Math.max(0, y / B - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0; for (let x = 0; x < w; x++) { const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
    const l = (L[y0 * bw + x0] * (1 - tx) + L[y0 * bw + x1] * tx) * (1 - ty) + (L[y1 * bw + x0] * (1 - tx) + L[y1 * bw + x1] * tx) * ty; const v = Math.min(255, Math.max(0, ((g[y * w + x] / l) * 255 - 40) * 1.2)); const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = v; } }
  cx.putImageData(im, 0, 0); return cv;
}
function turned(cv, turn) { const o = document.createElement("canvas"); o.width = turn % 2 ? cv.height : cv.width; o.height = turn % 2 ? cv.width : cv.height; const cx = o.getContext("2d"); cx.translate(o.width / 2, o.height / 2); cx.rotate((turn * Math.PI) / 2); cx.drawImage(cv, -cv.width / 2, -cv.height / 2); return o; }
const bytes = (cv) => new Promise((res, rej) => cv.toBlob((b) => (b ? b.arrayBuffer().then(res, rej) : rej(new Error("no picture"))), "image/png"));
/** How many real words were read with some certainty: what tells the right way up from the wrong one. */
const sense = (tsv) => wordsOf(tsv).filter((w) => w.conf > 60 && /^[A-Za-z]{3,}|^\d[\d./,-]{2,}/.test(w.text)).length;
async function read(cv, psm) { const r = await recognize(await bytes(cv), { psm }); return { text: r.text, tsv: r.tsv, n: sense(r.tsv) }; }

/** → { text, all, sure: 0–100 } (sure: how well the words were read, on average). text "" when there's nothing to read. */
export async function readPaper(file, { onStep = () => {}, sparse = false } = {}) {
  const cv = evened(await draw(file)); onStep(0.15);
  let best = await read(cv, 4); onStep(0.5); // one column of lines of different sizes: how a docket or a bill is set out
  if (best.n < 12) for (const turn of [1, 3, 2]) { const t = turned(cv, turn); const r = await read(t, 4); t.width = 0; if (r.n > best.n * 1.5 + 2) best = { ...r, turn }; onStep(0.5 + turn * 0.1); if (best.n >= 25) break; }
  // read again as loose words, wherever they are on the page, and put back into rows by where they sit
  const t = best.turn ? turned(cv, best.turn) : cv; const loose = await read(t, 11); if (t !== cv) t.width = 0; const rows = rowsFrom([...wordsOf(best.tsv), ...wordsOf(loose.tsv)], { tilt: tiltOf(best.tsv) ?? tiltOf(loose.tsv) });
  const text = rows.join("\n"); // the page once, in rows: what figures are read from
  const all = [text, best.text, loose.text].join("\n"); // and every reading of it: for finding a name or a tag, never for adding up
  cv.width = 0; onStep(1); const w = wordsOf(best.tsv).filter((x) => x.conf >= 0); return { text, all, sure: w.length ? Math.round(w.reduce((s, x) => s + x.conf, 0) / w.length) : 0, n: best.n };
}
/** A PDF or photo → its pages as pictures. */
export { pagesOf };
