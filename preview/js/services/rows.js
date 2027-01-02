// Words with their places on the page → the page's rows. The reader takes a table a column at a time,
// or leaves its right-hand side out; put back in rows, a weight sits beside the thing it's the weight of.
const mid = (w) => w.y + w.h / 2;
/** The page's tilt, from words the reader itself put on one line: rise over run, the middle one of them
 *  by length. tsv: the reader's own table. null when there's no line long enough to tell. */
export function tiltOf(tsv) {
  const lines = new Map(); for (const l of String(tsv || "").split("\n")) { const c = l.split("\t"); if (c[0] !== "5" || +c[10] < 40 || !/[A-Za-z0-9]/.test(c[11] || "")) continue; const k = c.slice(1, 5).join("|"); if (!lines.has(k)) lines.set(k, []); lines.get(k).push({ x: +c[6] + +c[8] / 2, y: +c[7] + +c[9] / 2, h: +c[9], w: +c[8] }); }
  const got = []; for (const ws of lines.values()) { const a = ws[0], b = ws[ws.length - 1], run = b.x - a.x; if (ws.length < 2 || run < a.h * 4) continue; const mx = ws.reduce((t, w) => t + w.x, 0) / ws.length, my = ws.reduce((t, w) => t + w.y, 0) / ws.length; const den = ws.reduce((t, w) => t + (w.x - mx) ** 2, 0); got.push({ s: ws.reduce((t, w) => t + (w.x - mx) * (w.y - my), 0) / den, run }); }
  if (!got.length) return null; got.sort((a, b) => a.s - b.s); const half = got.reduce((t, g) => t + g.run, 0) / 2; let t = 0; for (const g of got) { t += g.run; if (t >= half) return g.s; } return null;
}
/** words: [{ x, y, w, h, conf, text }] → lines of text, top to bottom. tilt: see tiltOf.
 *  A word that sits between two rows is left on a line of its own: never put beside the wrong one. */
export function rowsFrom(words, { conf = 30, tilt = null } = {}) {
  const list = words.filter((w) => w.conf >= conf && /[A-Za-z0-9]/.test(w.text)); if (!list.length) return [];
  const hs = list.map((w) => w.h).sort((a, b) => a - b), tall = hs[Math.floor(hs.length / 2)] || 20; const bin = Math.max(3, tall / 3);
  const from = tilt == null ? -0.09 : tilt - 0.006, to = tilt == null ? 0.0901 : tilt + 0.0061; let slope = tilt || 0, best = -1; // the tilt that brings the words into the fewest, fullest rows
  for (let s = from; s <= to; s += 0.002) { const n = new Map(); for (const w of list) { const b = Math.round((mid(w) - s * (w.x + w.w / 2)) / bin); n.set(b, (n.get(b) || 0) + 1); } let t = 0; for (const [b, v] of n) t += (v + (n.get(b + 1) || 0)) ** 2; if (t > best) { best = t; slope = s; } }
  const at = (w) => mid(w) - slope * (w.x + w.w / 2); const rows = [];
  // rows are made by the widest words first, so their lines are known before any loose figure is placed
  for (const w of [...list].sort((a, b) => b.w - a.w)) { const near = rows.map((r) => [Math.abs(at(w) - r.y), r]).sort((a, b) => a[0] - b[0]); const [d, r] = near[0] || [1e9]; const rival = near.find(([, q]) => r && Math.abs(q.y - r.y) > tall * 0.6);
    if (r && d < tall * 0.6 && (!rival || rival[0] > d * 1.6)) { r.words.push(w); r.y = r.words.reduce((t, x) => t + at(x) * x.w, 0) / r.words.reduce((t, x) => t + x.w, 0); } else rows.push({ y: at(w), words: [w] }); }
  return rows.sort((a, b) => a.y - b.y).map((r) => { const ws = []; const shared = (p, w) => Math.min(p.x + p.w, w.x + w.w) - Math.max(p.x, w.x); // the same word read twice is kept once: the tighter box, or the surer reading
    for (const w of r.words) { const k = ws.findIndex((p) => p.text === w.text && shared(p, w) > Math.min(p.w, w.w) * 0.5); if (k < 0) ws.push(w); else if (w.w < ws[k].w) ws[k] = w; }
    const out = []; for (const w of ws.sort((a, b) => a.x - b.x)) { const p = out[out.length - 1]; if (p && shared(p, w) > Math.max(p.w, w.w) * 0.5) { if (w.conf > p.conf) out[out.length - 1] = w; } else out.push(w); }
    return out.map((w) => w.text).join(" "); });
}
