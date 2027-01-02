// Finding the ruled table in a photo of a Soil Nutrient Health Scheme report page. Pure: pixels in,
// boxes out. The paper may be folded, tilted or shaded, and some boxes are printed on amber, green or red.
//   1 inkOf: the print on its own. The background (paper or colour) is worked out around every point and
//     taken away, so a figure on a red square looks the same as one on white paper.
//   2 every rule is followed along the page a step at a time, so a bent rule is still one rule.
//   3 a box is the patch between two rules across and two rules down, straightened as it is cut out.

/** Brightest within r, along one line of pixels (van Herk: the same few steps whatever r is). */
function spread(src, dst, n, at, step, r, dark) {
  const k = 2 * r + 1, m = n + 2 * r; const a = spread.a?.length >= m ? spread.a : (spread.a = new Uint8Array(m * 2)), b = spread.b?.length >= m ? spread.b : (spread.b = new Uint8Array(m * 2));
  const v = (i) => { i -= r; return i < 0 || i >= n ? (dark ? 255 : 0) : src[at + i * step]; }; const top = dark ? Math.min : Math.max;
  for (let i = 0; i < m; i++) a[i] = i % k ? top(a[i - 1], v(i)) : v(i);
  for (let i = m - 1; i >= 0; i--) b[i] = i === m - 1 || i % k === k - 1 ? v(i) : top(b[i + 1], v(i));
  for (let i = 0; i < n; i++) dst[at + i * step] = top(b[i], a[i + k - 1]);
}
function spread2(g, w, h, r, dark) {
  const t = new Uint8Array(g.length), o = new Uint8Array(g.length);
  for (let y = 0; y < h; y++) spread(g, t, w, y * w, 1, r, dark);
  for (let x = 0; x < w; x++) spread(t, o, h, x, w, r, dark);
  return o;
}
/** RGBA pixels -> { ink, w, h }: 0 = no print, 255 = black. */
export function inkOf(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = Math.max(rgba[p], rgba[p + 1], rgba[p + 2]); // the brightest colour: amber, green and red all turn pale
  const r = Math.max(5, Math.round(w / 170)); const back = spread2(spread2(g, w, h, r, false), w, h, r, true);
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) ink[i] = back[i] > 24 ? Math.min(255, ((back[i] - g[i]) * 330) / back[i]) : 0;
  return { ink, w, h };
}

/** Follow every rule that runs the length of a region. down: top to bottom, else left to right.
 *  -> [{ at: position at each step, cover: how much of the way there is a line }] in order across. */
function follow({ ink, w, h }, from, to, lo, hi, down, least) {
  lo = Math.max(3, Math.round(lo)); hi = Math.min((down ? w : h) - 4, Math.round(hi)); from = Math.max(0, Math.round(from)); to = Math.min((down ? h : w) - 1, Math.round(to));
  const n = hi - lo + 1, len = to - from + 1; if (n < 8 || len < 8) return [];
  const one = down ? 1 : w, along = down ? w : 1; let best = new Float32Array(n), next = new Float32Array(n); const came = new Int8Array(n * len);
  const hit = (k, i) => { const p = (from + k) * along + (lo + i) * one; return ink[p] > 46 || ink[p - one] > 62 || ink[p + one] > 62 ? 1 : 0; };
  for (let i = 0; i < n; i++) best[i] = hit(0, i);
  for (let k = 1; k < len; k++) {
    for (let i = 0; i < n; i++) {
      let b = best[i], c = 0; if (i && best[i - 1] - 0.35 > b) { b = best[i - 1] - 0.35; c = -1; } if (i < n - 1 && best[i + 1] - 0.35 > b) { b = best[i + 1] - 0.35; c = 1; }
      next[i] = b + hit(k, i); came[k * n + i] = c;
    }
    [best, next] = [next, best];
  }
  const ends = Array.from(best, (v, i) => [v, i]).filter(([v]) => v > len * least * 0.8).sort((a, b) => b[0] - a[0]); const out = [];
  const near = Math.max(8, (down ? w : h) / 110);
  for (const [, e] of ends) {
    if (out.some((o) => Math.abs(o.at[len - 1] - lo - e) < near)) continue;
    const at = new Float32Array(len); let i = e, on = 0; for (let k = len - 1; k >= 0; k--) { at[k] = lo + i; on += hit(k, i); if (k) i += came[k * n + i]; }
    if (on / len < least || out.some((o) => Math.abs(o.at[len >> 1] - at[len >> 1]) < near || Math.abs(o.at[0] - at[0]) < near)) continue;
    out.push({ from, at, cover: on / len });
  }
  return out.sort((a, b) => a.at[len >> 1] - b.at[len >> 1]);
}
/** Where a followed rule is at k (carried on straight past its ends). */
export function posAt(rule, k) {
  const { at, from } = rule, n = at.length; const i = k - from; if (i >= 0 && i <= n - 1) return at[Math.round(i)];
  const run = Math.min(n - 1, 220); const lean = i < 0 ? (at[run] - at[0]) / run : (at[n - 1] - at[n - 1 - run]) / run;
  return i < 0 ? at[0] + lean * i : at[n - 1] + lean * (i - n + 1);
}

/** The upright rules crossing one row (the strip between two rules across), followed square to the strip.
 *  -> [{ a, b: x at the top and bottom, cover }] */
function uprights({ ink, w, h }, top, bot, least) {
  const mid = w / 2, tall = posAt(bot, mid) - posAt(top, mid); const len = Math.round(tall * 0.94); if (len < 12) return [];
  const y0 = new Float32Array(w), dy = new Float32Array(w); for (let x = 0; x < w; x++) { const a = posAt(top, x), b = posAt(bot, x); y0[x] = a + (b - a) * 0.03; dy[x] = ((b - a) * 0.94) / len; }
  let best = new Float32Array(w), next = new Float32Array(w); const came = new Int8Array(w * len);
  const hit = (k, x) => { const y = Math.round(y0[x] + dy[x] * k); if (x < 2 || x > w - 3 || y < 0 || y >= h) return 0; const p = y * w + x; return ink[p] > 46 || ink[p - 1] > 62 || ink[p + 1] > 62 ? 1 : 0; };
  for (let x = 0; x < w; x++) best[x] = hit(0, x);
  for (let k = 1; k < len; k++) { for (let x = 0; x < w; x++) { let b = best[x], c = 0; if (x && best[x - 1] - 0.5 > b) { b = best[x - 1] - 0.5; c = -1; } if (x < w - 1 && best[x + 1] - 0.5 > b) { b = best[x + 1] - 0.5; c = 1; } next[x] = b + hit(k, x); came[k * w + x] = c; } [best, next] = [next, best]; }
  const out = [], near = Math.max(8, w / 110);
  for (const [v, e] of Array.from(best, (v, x) => [v, x]).filter(([v]) => v > len * least).sort((a, b) => b[0] - a[0])) {
    if (out.some((o) => Math.abs(o.b - e) < near)) continue; let x = e; for (let k = len - 1; k; k--) x += came[k * w + x];
    if (out.some((o) => Math.abs(o.a - x) < near)) continue; out.push({ a: x, b: e, cover: v / len });
  }
  return out.sort((p, q) => p.a + p.b - q.a - q.b);
}
/** Which of these rules is which, for a page laid out like cols: the two outside edges that put the most rules where they should be. */
function match(ups, cols, w) {
  const us = ups.map((r) => (r.a + r.b) / 2); let best = null;
  for (let a = 0; a < us.length; a++) for (let b = us.length - 1; b > a; b--) {
    const W = us[b] - us[a]; if (W < w * 0.4) break; let hit = 0, off = 0;
    const pick = cols.map((c) => { let k = -1, d = 0.016; us.forEach((u, i) => { const e = Math.abs((u - us[a]) / W - c); if (e < d) { d = e; k = i; } }); if (k >= 0) { hit++; off += d; } return k; });
    const score = hit - off * 12 - (b - a + 1 - hit) * 0.25; if (!best || score > best.score) best = { score, hit, pick };
  }
  return best;
}
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** layouts: { name: where that page's upright rules are, 0 = the left edge of the table, 1 = the right }.
 *  -> { layout, rows: [{ top, bot, cols: [{ a, b }] }], w, h } or null when no such table is in the picture. */
export function findTable(img, layouts) {
  const { w, h } = img;
  const look = (x0, x1, least) => {
    const across = follow(img, x0, x1, h * 0.01, h * 0.99, false, least); const bands = [];
    for (let i = 0; i + 1 < across.length; i++) { const top = across[i], bot = across[i + 1]; const tall = posAt(bot, w / 2) - posAt(top, w / 2); if (tall > w * 0.016 && tall < w * 0.16) bands.push({ top, bot, ups: uprights(img, top, bot, 0.66) }); }
    return bands;
  };
  const judge = (bands) => Object.entries(layouts).map(([layout, cols]) => {
    const need = cols.length * 0.74; const all = bands.map((b) => ({ ...b, m: match(b.ups, cols, w) })); const fits = (b) => b.m && b.m.hit >= need && b.m.pick[0] >= 0;
    // a row with a worn outside edge: its rules carry on from the row beside it
    const beside = (i, j) => { const b = all[i], n = all[j]; if (!n || !fits(n) || fits(b)) return; const pick = n.m.pick.map((k, c) => { if (k < 0) return -1; const x = j > i ? n.ups[k].a : n.ups[k].b; let at = -1, d = w * 0.014; b.ups.forEach((u, q) => { const e = Math.abs((j > i ? u.b : u.a) - x); if (e < d) { d = e; at = q; } }); return at; }); const hit = pick.filter((k) => k >= 0).length; if (hit < need) return;
      for (const c of [0, cols.length - 1]) if (pick[c] < 0) { const x = (j > i ? n.ups[n.m.pick[c]]?.a : n.ups[n.m.pick[c]]?.b); if (x == null) return; b.ups = [...b.ups, { a: x, b: x, cover: 0 }]; pick[c] = b.ups.length - 1; } b.m = { hit, pick }; };
    for (let i = all.length - 1; i >= 0; i--) beside(i, i + 1); for (let i = 0; i < all.length; i++) beside(i, i - 1);
    const rows = all.filter(fits); return { layout, cols, rows, score: rows.reduce((t, r) => t + r.m.hit / cols.length, 0) }; }).sort((a, b) => b.score - a.score)[0];
  let got = judge(look(w * 0.2, w * 0.8, 0.7)); if (!got.rows.length) return null;
  const edge = (r, end) => { const k = end ? r.m.pick[r.m.pick.length - 1] : r.m.pick[0]; return k < 0 ? null : (r.ups[k].a + r.ups[k].b) / 2; };
  const L = got.rows.map((r) => edge(r, 0)).filter((v) => v != null), R = got.rows.map((r) => edge(r, 1)).filter((v) => v != null);
  const again = judge(look(Math.max(...L) + 6, Math.min(...R) - 6, 0.62)); if (again.score >= got.score - 0.5) got = again; // now that the edges are known, right to the ends
  const { layout, cols } = got; const fit = got.rows.reduce((t, r) => t + r.m.hit / cols.length - (r.ups.length - r.m.hit) * 0.03, 0) / got.rows.length;
  const rows = got.rows.map((r) => {
    const { pick } = r.m; const have = pick.map((k, c) => (k < 0 ? null : c)).filter((c) => c != null);
    const line = pick.map((k, c) => { if (k >= 0) return r.ups[k]; const l = Math.max(...have.filter((i) => i < c)), q = Math.min(...have.filter((i) => i > c)); const A = r.ups[pick[l]], B = r.ups[pick[Number.isFinite(q) ? q : have[have.length - 2]]], cl = cols[l], cr = cols[Number.isFinite(q) ? q : have[have.length - 2]], f = (cols[c] - cl) / (cr - cl); return { a: A.a + (B.a - A.a) * f, b: A.b + (B.b - A.b) * f, cover: 0 }; }); // too faint to follow: where the layout says
    return { top: r.top, bot: r.bot, cols: line, seen: r.m.hit, y: (posAt(r.top, w / 2) + posAt(r.bot, w / 2)) / 2 };
  });
  return { layout, rows, fit, across: Math.min(...R) - Math.max(...L), tall: median(rows.map((r) => posAt(r.bot, w / 2) - posAt(r.top, w / 2))), w, h };
}

/** One box, straightened and without its rules. -> { d: dark print on white, w, h, top, bot } (top..bot = where there is print) */
export function cutBox(img, row, c, scale) {
  const { ink, w, h } = img; const l = row.cols[c], r = row.cols[c + 1]; const on = (x, rule) => [x, posAt(rule, x)]; const [A, B, C, D] = [on(l.a, row.top), on(r.a, row.top), on(l.b, row.bot), on(r.b, row.bot)];
  const wide = (B[0] - A[0] + D[0] - C[0]) / 2, high = (C[1] - A[1] + D[1] - B[1]) / 2; const ow = Math.max(4, Math.round(wide * scale)), oh = Math.max(4, Math.round(high * scale)); const d = new Uint8ClampedArray(ow * oh).fill(255);
  const edge = Math.max(3, w / 400); // the rule itself and its soft edge
  const box = new Float32Array(ow * oh);
  for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
    const u = (i + 0.5) / ow, v = (j + 0.5) / oh; if (u * wide < edge || (1 - u) * wide < edge || v * high < edge || (1 - v) * high < edge) continue;
    const x = (A[0] * (1 - u) + B[0] * u) * (1 - v) + (C[0] * (1 - u) + D[0] * u) * v, y = (A[1] * (1 - u) + B[1] * u) * (1 - v) + (C[1] * (1 - u) + D[1] * u) * v;
    const xi = Math.floor(x), yi = Math.floor(y); if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= h - 1) continue; const fx = x - xi, fy = y - yi, p = yi * w + xi;
    box[j * ow + i] = (ink[p] * (1 - fx) + ink[p + 1] * fx) * (1 - fy) + (ink[p + w] * (1 - fx) + ink[p + w + 1] * fx) * fy;
  }
  let s = Float32Array.from(box).sort(); const rank = (f) => s[Math.floor(s.length * f)]; const narrow = wide < w * 0.12;
  if (narrow && rank(0.85) - rank(0.3) > 16) { // glare on a coloured square shows the grain of the paper: smooth it over
    const t = box.slice(), q = Math.max(1, Math.round(scale * 0.9)); const pass = (from, to, n, step, lines, jump) => { for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) { let v = 0, k = 0; for (let e = -q; e <= q; e++) if (i + e >= 0 && i + e < n) { v += from[l * jump + (i + e) * step]; k++; } to[l * jump + i * step] = v / k; } };
    pass(box, t, ow, 1, oh, ow); pass(t, box, oh, ow, ow, 1); s = Float32Array.from(box).sort();
  }
  const dark = Math.max(70, rank(0.995)), pale = Math.min(dark * (narrow ? 0.62 : 0.3), rank(0.6) + 14 + (narrow ? Math.max(0, rank(0.9) - rank(0.6)) * 1.3 : 0)); // print fills well under a tenth of a narrow box
  for (let i = 0; i < d.length; i++) d[i] = 255 - ((box[i] - pale) / (dark - pale)) * 255;
  const inkRow = (j) => { let n = 0; for (let i = 0; i < ow; i++) if (d[j * ow + i] < 130) n++; return n; };
  const lines = []; for (let j = 0, from = -1; j <= oh; j++) { const on = j < oh && inkRow(j) > 1; if (on && from < 0) from = j; if (!on && from >= 0) { if (j - from > (scale * w) / 190) lines.push([from, j]); from = -1; } } // lines of print; specks and stars are shorter than any letter
  // the figures standing in the first line, told apart by the gaps between them, and where its point is
  const runs = []; let marks = 0, point = 0;
  if (lines.length && narrow) {
    const [a, b] = lines[0], tall = b - a; let lo = oh, hi = -1, from = -1;
    for (let i = 0; i <= ow; i++) { let any = false; if (i < ow) for (let j = a; j < b; j++) if (d[j * ow + i] < 120) { any = true; if (j < lo) lo = j; if (j > hi) hi = j; } if (any && from < 0) from = i; if (!any && from >= 0) { const high = hi - lo + 1; runs.push([from, i]); if (high > tall * 0.6) marks++; else if (high < tall * 0.36 && lo > a + tall * 0.6 && marks) point = point ? -1 : marks; from = -1; lo = oh; hi = -1; } }
  }
  return { d, w: ow, h: oh, lines, marks, point, runs, top: lines.length ? lines[0][0] : 0, bot: lines.length ? lines[lines.length - 1][1] : 0 }; // top..bot = where there is print
}

/** The colour printed in a box, by the report's own key: "low" (amber), "right" (green), "high" (red), "" (left white), null = can't say. */
export function colourOf(rgba, img, row, c) {
  const { ink, w, h } = img; const paper = patch(1, 6) || patch(2, 6); const box = patch(c, 4); if (!paper || !box) return null;
  const [r, g, b] = box.map((v, i) => v / Math.max(1, paper[i])); const hi = Math.max(r, g, b), lo = Math.min(r, g, b); if (hi - lo < 0.13 * hi) return "";
  const hue = hi === r ? (60 * (g - b)) / (hi - lo) : hi === g ? 120 + (60 * (b - r)) / (hi - lo) : 240; // 0 red, 60 yellow, 120 green
  return hue < 20 ? "high" : hue > 28 && hue < 50 ? "low" : hue > 56 && hue < 150 ? "right" : null;
  function patch(k, gap) {
    const l = row.cols[k], q = row.cols[k + 1]; if (!q) return null; const cs = [[], [], []];
    for (let v = 0.35; v < 0.93; v += 0.03) { const x0 = l.a + (l.b - l.a) * v + gap, x1 = q.a + (q.b - q.a) * v - gap; for (let x = x0; x < x1; x += 2) { const t = posAt(row.top, x), y = Math.round(t + (posAt(row.bot, x) - t) * v), p = y * w + Math.round(x); if (y < 0 || y >= h || ink[p] > 30) continue; for (let i = 0; i < 3; i++) cs[i].push(rgba[p * 4 + i]); } }
    return cs[0].length < 12 ? null : cs.map(median);
  }
}

/** The same box with its figures set further apart: side by side, "11" can read as a single 1. */
export function spaced(box, gap) {
  if (box.runs.length < 2) return box; const w = box.w + gap * (box.runs.length - 1), d = new Uint8ClampedArray(w * box.h).fill(255);
  for (let i = 0, shift = 0, r = 0; i < box.w; i++) { if (r + 1 < box.runs.length && i >= box.runs[r + 1][0]) { r++; shift += gap; } for (let j = 0; j < box.h; j++) d[j * w + i + shift] = box.d[j * box.w + i]; }
  return { ...box, d, w };
}
