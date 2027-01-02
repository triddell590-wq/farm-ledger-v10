// The stripes and the square code on a medicine box. The stripes (EAN-13 / EAN-8) are read here, from
// one photo, on any phone: a number is only accepted when several lines across it agree and its own
// check digit works out, so a smudged code gives nothing rather than a wrong number. Where the phone
// has its own reader (most Android phones) that is used as well, which also reads the square codes
// that carry the batch and expiry. A number says which product it is, not its name: the farmer names
// it once and every box after that is recognised.
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((s) => s.replace(/./g, (c) => (c === "1" ? "0" : "1"))), G = R.map((s) => [...s].reverse().join(""));
const FIRST = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const runs = (bits) => { const o = []; let c = bits[0], n = 0; for (const b of bits) { if (b === c) n++; else { o.push(n); c = b; n = 1; } } o.push(n); return o; };
const SHAPE = { L: L.map(runs), G: G.map(runs), R: R.map(runs) };
/** Works for 8, 13 and 14 figures. */
export function checkOk(code) { if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false; const d = [...code].reverse().map(Number); return d.reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0) % 10 === 0; }

function digit(w, sets) { // four widths → the figure they are nearest, and how sure
  const sum = w[0] + w[1] + w[2] + w[3]; let best = null, second = 9;
  for (const set of sets) SHAPE[set].forEach((s, n) => { let e = 0; for (let i = 0; i < 4; i++) e += Math.abs((w[i] * 7) / sum - s[i]); if (!best || e < best.e) { second = best ? best.e : 9; best = { e, n, set }; } else if (e < second) second = e; });
  return best && best.e < 1.5 && second - best.e > 0.25 ? best : null;
}
/** One line of run widths (dark and light in turn, starting dark at index `at`) → the number, or null. */
function decodeAt(w, at, digits) {
  const half = digits / 2; const need = 3 + half * 4 + 5 + half * 4 + 3; if (at + need > w.length) return null;
  const span = w.slice(at, at + need).reduce((a, b) => a + b, 0), unit = span / (digits === 12 ? 95 : 67); const bar = (x) => x > unit * 0.45 && x < unit * 1.75;
  const g = [0, 1, 2, ...[0, 1, 2, 3, 4].map((i) => 3 + half * 4 + i), need - 3, need - 2, need - 1]; if (!g.every((i) => bar(w[at + i]))) return null;
  // ink spread and blur make every dark bar wider (or narrower) by the same amount: the guard bars, all one unit, show how much
  const avg = (odd) => { const v = g.filter((i) => i % 2 === odd).map((i) => w[at + i]); return v.reduce((a, b) => a + b, 0) / v.length; }; const fat = (avg(0) - avg(1)) / 2;
  if (fat) { w = w.slice(at, at + need).map((x, i) => x + (i % 2 ? fat : -fat)); at = 0; }
  let out = "", par = ""; for (let i = 0; i < half; i++) { const s = at + 3 + i * 4; const d = digit(w.slice(s, s + 4), digits === 12 ? ["L", "G"] : ["L"]); if (!d) return null; out += d.n; par += d.set; }
  for (let i = 0; i < half; i++) { const s = at + 3 + half * 4 + 5 + i * 4; const d = digit(w.slice(s, s + 4), ["R"]); if (!d) return null; out += d.n; }
  if (digits === 12) { const f = FIRST.indexOf(par); if (f < 0) return null; out = f + out; } return checkOk(out) ? out : null;
}
function levels(line, win) { const n = line.length, out = new Float32Array(n); for (let i = 0; i < n; i++) { let a = 255 * 4, b = -255 * 4; for (let k = Math.max(0, i - win); k < Math.min(n, i + win + 1); k++) { if (line[k] < a) a = line[k]; if (line[k] > b) b = line[k]; } out[i] = b - a < 24 ? a - 12 : (a + b) / 2; } return out; }
/** Faint thin bars brought back up: each point pushed away from the ones either side. */
const sharpen = (line, by) => line.map((v, i) => { const a = line[Math.max(0, i - by)], b = line[Math.min(line.length - 1, i + by)]; return v + (v - (a + b) / 2) * 0.9; });
function widths(line, mid = false) { // dark/light runs, the change placed between pixels; the cut follows the light across the line
  // mid: halfway between the lightest and darkest nearby, for thin bars beside a wide white edge
  const n = line.length, win = Math.max(12, Math.round(n / 12)); const sum = new Float64Array(n + 1); for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + line[i];
  const lo = (i) => Math.max(0, i - win), hi = (i) => Math.min(n, i + win); const near = mid ? levels(line, Math.max(8, Math.round(n / 60))) : null;
  const cut = (i) => (near ? near[i] : (sum[hi(i)] - sum[lo(i)]) / (hi(i) - lo(i)));
  const out = []; let dark = line[0] < cut(0) - 6, last = 0; const first = dark;
  for (let i = 1; i < n; i++) { const c = cut(i); const d = dark ? line[i] < c + 2 : line[i] < c - 6; if (d !== dark) { const a = line[i - 1], b = line[i]; const x = a === b ? i : i - 1 + Math.min(1, Math.max(0, (a - c) / (a - b))) + 0.5; out.push(x - last); last = x; dark = d; } }
  out.push(n - last); return { w: out, dark: first };
}
const readLine = (line, hard) => (hard ? readRuns(widths(line, true)) || readRuns(widths(sharpen(line, 2), true)) || readRuns(widths(sharpen(line, 3), true)) : readRuns(widths(line)));
const readRuns = ({ w, dark }) => { for (let i = dark ? 0 : 1; i < w.length; i += 2) { const a = decodeAt(w, i, 12) || ((w[i - 1] || 0) > w[i] * 5 ? decodeAt(w, i, 8) : null); if (a) return a; } return null; };
/** grey: Uint8 brightness, w × h. Lines are tried across, down, and aslant, both ways. → { code, lines } or null. */
export function readStripes(grey, w, h) {
  const votes = new Map(); const add = (c) => c && votes.set(c, (votes.get(c) || 0) + 1);
  const scan = (x0, y0, x1, y1) => { const n = Math.round(Math.hypot(x1 - x0, y1 - y0)); if (n < 100) return; const line = new Float32Array(n); const px = -(y1 - y0) / n, py = (x1 - x0) / n;
    for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; let s = 0, c = 0; for (const o of [-1, 0, 1]) { const X = Math.round(x + px * o), Y = Math.round(y + py * o); if (X >= 0 && Y >= 0 && X < w && Y < h) { s += grey[Y * w + X]; c++; } } line[i] = c ? s / c : 255; }
    const back = line.slice().reverse(); add(readLine(line, hard) || readLine(back, hard)); };
  const best = () => [...votes].sort((a, b) => b[1] - a[1]); const done = () => { const [a, b] = best(); return a && a[1] >= 3 && a[1] > (b ? b[1] * 2 : 0); };
  const STEP = 48; let hard = false;
  for (hard of [false, true]) { for (const lean of [0, 0.12, -0.12, 0.3, -0.3]) { for (let i = 1; i < STEP; i++) { const y = (h * i) / STEP, d = (w * lean) / 2; scan(0, y - d, w - 1, y + d); } for (let i = 1; i < STEP; i++) { const x = (w * i) / STEP, d = (h * lean) / 2; scan(x - d, 0, x + d, h - 1); } if (done()) break; } if (done()) break; }
  return done() ? { code: best()[0][0], lines: best()[0][1] } : null;
}

const GS = "\u001d";
/** The square code's own words: product number, batch, expiry ("(01)…(17)…(10)…", or run together). null if it isn't one. */
export function readGs1(raw) {
  let s = String(raw || "").replace(/^\](?:d2|C1|Q3|e0)/, "").replace(/^\u001d/, ""); const out = {};
  if (/^\(\d{2}\)/.test(s)) s = s.replace(/\((\d{2,4})\)/g, (m, ai, at) => (at ? GS : "") + ai);
  const FIX = { "01": 14, "02": 14, 11: 6, 13: 6, 15: 6, 17: 6 }; let i = 0;
  while (i < s.length) { if (s[i] === GS) { i++; continue; } const ai = s.slice(i, i + 2); i += 2; let v;
    if (FIX[ai]) { v = s.slice(i, i + FIX[ai]); i += FIX[ai]; if (!/^\d+$/.test(v) || v.length !== FIX[ai]) return null; } else if (ai === "10" || ai === "21") { const e = s.indexOf(GS, i); v = s.slice(i, e < 0 ? undefined : e); i = e < 0 ? s.length : e; } else return out.gtin ? out : null;
    if (ai === "01") { if (!checkOk(v)) return null; out.gtin = v.replace(/^0+(?=\d{8})/, ""); } if (ai === "10") out.batch = v; if (ai === "17") { const y = 2000 + +v.slice(0, 2), m = +v.slice(2, 4), d = +v.slice(4, 6); if (m >= 1 && m <= 12) { const end = new Date(Date.UTC(y, m, 0)).getUTCDate(); if (d <= end) out.expiry = `${y}-${v.slice(2, 4)}-${String(d || end).padStart(2, "0")}`; } } }
  return out.gtin ? out : null;
}
export const sameCode = (a, b) => !!a && !!b && String(a).replace(/^0+/, "") === String(b).replace(/^0+/, "");

/** A photo (browser only) → { gtin, batch?, expiry? } or null. */
export async function readCode(file) {
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (typeof window.BarcodeDetector === "function") try { const can = await window.BarcodeDetector.getSupportedFormats(); const formats = ["data_matrix", "qr_code", "ean_13", "ean_8", "code_128"].filter((f) => can.includes(f)); if (formats.length) { const got = await new window.BarcodeDetector({ formats }).detect(bm); const sq = got.map((g) => readGs1(g.rawValue)).find(Boolean); if (sq) return sq; const st = got.find((g) => checkOk(g.rawValue)); if (st) return { gtin: st.rawValue }; } } catch (e) { /* the phone's reader isn't working: use ours */ }
    for (const long of [1600, 1000, 2400]) {
      const k = Math.min(1, long / Math.max(bm.width, bm.height)); const cv = document.createElement("canvas"); const w = (cv.width = Math.round(bm.width * k)), h = (cv.height = Math.round(bm.height * k)); const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(bm, 0, 0, w, h);
      const px = cx.getImageData(0, 0, w, h).data; cv.width = cv.height = 0; const grey = new Uint8Array(w * h); for (let i = 0; i < grey.length; i++) grey[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
      const r = readStripes(grey, w, h); if (r) return { gtin: r.code }; if (k === 1) break;
    }
    return null;
  } finally { bm.close && bm.close(); }
}
