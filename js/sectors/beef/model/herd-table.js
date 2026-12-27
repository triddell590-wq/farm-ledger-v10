// Finding the table in a photo of the NIFAIS "Herd Animal Details" printout (layout from Dec 2026:
// ruled table, 13 columns, tags wrapped over three lines). Pure: grey pixels and word boxes in,
// box positions out. The photo may be tilted, in perspective or shaded.
//   Everything hangs off the two date columns every row has (Date of Birth, In Date): lines are
//   fitted through them down the page, and a position across the page is u = 0 at the left of the
//   births, 1 at the left of the In Dates — so u is the same for a column on every row.

export const COLS = ["tag", "colour", "breed", "sex", "dob", "age", "inDate", "dam", "sire", "status", "progeny", "fqas", "residencies"];
// where the 14 vertical rules sit on a real printout, for any the photo doesn't show clearly
const RULES = [-1.17, -0.784, -0.465, -0.192, -0.042, 0.432, 0.977, 1.43, 1.8, 2.18, 2.85, 3.31, 3.59, 4.06];
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

export function wordsOf(tsv) {
  return String(tsv || "").split("\n").map((l) => l.split("\t")).filter((c) => c[0] === "5" && (c[11] || "").trim())
    .map((c) => ({ x: +c[6], y: +c[7], w: +c[8], h: +c[9], conf: +c[10], text: c[11].trim() }));
}
/** Least squares x = a + b*y. */
function fit(pts) { const n = pts.length; const my = pts.reduce((t, p) => t + p.y, 0) / n, mx = pts.reduce((t, p) => t + p.x, 0) / n; let a = 0, b = 0; for (const p of pts) { a += (p.y - my) * (p.x - mx); b += (p.y - my) ** 2; } const k = b ? a / b : 0; return { a: mx - k * my, b: k }; }
const mean = (pts, k) => pts.reduce((t, p) => t + p[k], 0) / pts.length;
const at = (l, y) => l.a + l.b * y;

// Where a date is, in the quick read: small print beside a rule often loses a slash or has it read as a
// figure ("14122026", "141022024[912345"). Only its place is used; the date itself is read again later.
const DATE = /(^|\D)[0-3]\d[\/147]?[01]\d[\/147]?(?:19|20)\d{2}|\d{2}\/\d{1,2}[\/147]?\d{4}/g;

/** Rows and the two date lines from the words of a whole-page read. null when it isn't this table.
 *  few = there were hardly any dates to go on (a short last page): findGrid then wants every rule seen. */
export function findRows(words, W) {
  const pts = [];
  for (const w of words) for (const m of w.text.matchAll(DATE)) pts.push({ x: w.x + (w.w * (m.index + (m[1] || "").length)) / w.text.length, y: w.y + w.h / 2, h: w.h });
  if (pts.length < 4) return onePair(pts, W);
  const tol = W * 0.009; let left = pts, few = false; const lines = [];
  while (left.length >= 2 && lines.length < 4) {
    let best = [];
    for (let i = 0; i < left.length; i++) for (let j = i + 1; j < left.length; j++) {
      const p = left[i], q = left[j]; if (Math.abs(p.y - q.y) < W * 0.02) continue;
      const b = (q.x - p.x) / (q.y - p.y); if (Math.abs(b) > 0.25) continue; const l = { a: p.x - b * p.y, b };
      const on = left.filter((r) => Math.abs(r.x - at(l, r.y)) < tol); if (on.length > best.length) best = on;
    }
    if (best.length < 2) break;
    if (lines[0] && best.length < lines[0].pts.length * 0.3) { if (lines.length > 1) break; few = true; }
    lines.push({ ...fit(best), pts: best }); left = left.filter((p) => !best.includes(p));
  }
  if (lines.length < 2) return onePair(pts, W);
  const midY = med(pts.map((p) => p.y)); lines.sort((p, q) => at(p, midY) - at(q, midY));
  const [L1, L2] = lines;
  // on a short page one date read a little to the side tips its whole line, so the two share their lean
  if (Math.min(L1.pts.length, L2.pts.length) < 5) {
    let up = 0, down = 0; for (const { pts: on } of [L1, L2]) { const y = mean(on, "y"), x = mean(on, "x"); for (const p of on) { up += (p.y - y) * (p.x - x); down += (p.y - y) ** 2; } }
    const b = down ? up / down : 0; for (const l of [L1, L2]) { l.b = b; l.a = mean(l.pts, "x") - b * mean(l.pts, "y"); }
  }
  const unit = (y) => at(L2, y) - at(L1, y);
  if (unit(midY) < W * 0.05) return null;
  // the page's tilt: how far an In Date sits above or below the birth date on its row
  const near = unit(midY) * 0.12; const pairs = [];
  for (const p of L1.pts) { const q = L2.pts.map((r) => [Math.abs(r.y - p.y), r]).sort((x, y) => x[0] - y[0])[0]; if (q && q[0] < near) pairs.push({ y: p.y, x: (q[1].y - p.y) / unit(p.y) }); }
  const tilt = pairs.length > 3 ? fit(pairs) : { a: pairs.length ? med(pairs.map((p) => p.x)) : 0, b: 0 };
  const ys = [...L1.pts.map((p) => p.y), ...L2.pts.map((p) => p.y - at(tilt, p.y) * unit(p.y))].sort((a, b) => a - b);
  const rows = []; for (const y of ys) { const r = rows[rows.length - 1]; if (r && y - r.y < near) { r.n++; r.y += (y - r.y) / r.n; } else rows.push({ y, n: 1 }); }
  const pitch = med(rows.slice(1).map((r, i) => r.y - rows[i].y)) || unit(midY) * 0.38;
  for (let i = 0; i < rows.length - 1; i++) { const k = Math.round((rows[i + 1].y - rows[i].y) / pitch); if (k > 1 && k < 6) { const step = (rows[i + 1].y - rows[i].y) / k; rows.splice(i + 1, 0, ...Array.from({ length: k - 1 }, (_, j) => ({ y: rows[i].y + step * (j + 1), n: 0 }))); i += k - 1; } }
  return { L1, L2, tilt, rows: rows.map((r) => r.y), pitch, few };
}
/** A page with one animal (or one row that could be read): its birth date and In Date, side by side. The
 *  columns run square to the row. */
function onePair(pts, W) {
  const s = [...pts].sort((a, b) => a.x - b.x);
  for (const p of s) {
    const q = s.find((r) => r.x - p.x > W * 0.05 && Math.abs(r.y - p.y) < (r.x - p.x) * 0.12); if (!q) continue;
    const t = (q.y - p.y) / (q.x - p.x); const line = (r) => ({ a: r.x + t * r.y, b: -t, pts: [r] });
    return { L1: line(p), L2: line(q), tilt: { a: t, b: 0 }, rows: [p.y], pitch: (q.x - p.x) * 0.38, few: true };
  }
  return null;
}

/** Grey picture + rows -> the place of every box. img = { g: Uint8Array, w, h }; found is from
 *  findRows, already in img's pixels. */
export function findGrid(img, found) {
  const { g, w, h } = img; const { L1, L2, tilt, rows, pitch, few } = found;
  const unit = (y) => at(L2, y) - at(L1, y); const X = (u, y) => at(L1, y) + u * unit(y);
  const Y = (y, x) => y + (at(tilt, y) * (x - at(L1, y))); // y is measured on the birth-date line
  const px = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 255 : g[y * w + x]; };
  const U = unit(rows[rows.length >> 1]); const s = Math.max(1, U / 213); // 213 px = the size the rules were measured at
  const reach = Math.round(7 * s);
  // a rule is a thin line darker than the paper on both sides
  const vInk = (u, y, d0) => { const x = X(u, y) + d0; const yy = Y(y, x); let c = 255; for (let d = -1; d <= 1; d++) c = Math.min(c, px(x + d, yy)); return Math.min(px(x - reach, yy), px(x + reach, yy)) - c > 14 ? 1 : 0; };
  // the middle of the page first: in perspective a column drifts off its u towards the top and bottom
  const half = Math.min((rows[rows.length - 1] - rows[0]) / 2 + pitch * (rows.length > 1 ? 0.2 : 0.4), Math.max(pitch * 2, (rows[rows.length - 1] - rows[0]) * 0.22)), mid = (rows[0] + rows[rows.length - 1]) / 2; const top = mid - half, bot = mid + half; const du = 1 / U; const cov = [];
  const step = Math.max(2, (bot - top) / 160);
  // each rule has its own lean in a slanted photo, so try a few either side of what the dates suggest
  const lean = 0.075, dk = 1.2 / half;
  for (let u = -1.7; u < 5; u += du) {
    let best = [0, 0]; const xm = X(u, mid); if (xm < -20 || xm > w + 20) { cov.push([u, 0, 0]); continue; }
    for (let q = -lean; q <= lean; q += dk) { let n = 0, k = 0; for (let y = top; y <= bot; y += step) { n += vInk(u, y, q * (y - mid)); k++; if (k === 30 && n < 9) break; } const v = n / k - Math.abs(q) * 0.2; if (v > best[0]) best = [v, q]; }
    cov.push([u, best[0], best[1]]);
  }
  let peaks = []; for (let i = 0; i < cov.length; i++) { if (cov[i][1] < 0.45) continue; const p = peaks[peaks.length - 1]; if (p && cov[i][0] - p[0] < 0.07) { if (cov[i][1] > p[1]) peaks[peaks.length - 1] = cov[i]; } else peaks.push(cov[i]); }
  const lean4 = (u) => peaks.reduce((b, p) => (Math.abs(p[0] - u) < Math.abs(b[0] - u) ? p : b), [99, 0, 0])[2]; // a rule not seen leans like its neighbour
  // letters lined up down a column look like a faint rule: a real one runs nearly the whole way
  // (down a single row letters nearly do too, so there it must be clearer still)
  peaks = peaks.filter((p) => p[1] >= (few ? 0.8 : 0.68));
  let us = peaks.map((p) => p[0]); const seen = us.length;
  // count outwards from the two rules beside the births: 4 more to the left, then on to the right
  const born = us.findIndex((u) => u > -0.16 && u < 0.03), came = us.findIndex((u) => u > 0.86 && u < 1.03); let cutOff = false;
  const sound = born === 4 && came === 6;
  const lastX = X(us[us.length - 1] ?? 0, rows[0]);
  if (few && !(sound && seen === 14)) return null; // so few dates prove nothing by themselves
  if (!(sound && us.length === 14)) {
    if (sound && us.length > 7 && us.length < 14 && (w - lastX) / unit(rows[0]) < 0.75) { cutOff = true; while (us.length < 14) us.push(us[us.length - 1] + 1); } // ran out of picture
    else if (us.length > 7 && born >= 0 && born < 4 && came === born + 2 && us.length === 10 + born && X(us[0], rows[0]) / unit(rows[0]) < 0.5) { cutOff = true; while (us.length < 14) us.unshift(us[0] - 1); }
    else us = RULES.map((r) => { const n = peaks.map((p) => p[0]).sort((a, b) => Math.abs(a - r) - Math.abs(b - r))[0]; return n != null && Math.abs(n - r) < 0.1 ? n : r; });
  }
  // the rule between two rows, looked for in the birth-date column (empty there but for the rule)
  const hInk = (y) => { let n = 0, k = 0; const r = Math.round(6 * s); for (let u = us[4] + 0.05; u < us[6] - 0.04; u += 0.02) { const x = X(u, y), yy = Y(y, x); let c = 255; for (let d = -1; d <= 1; d++) c = Math.min(c, px(x, yy + d)); if (Math.min(px(x, yy - r), px(x, yy + r)) - c > 14) n++; k++; } return n / k; };
  const rule = (from, to) => { let b = [0.4, null]; for (let y = from; y <= to; y += 0.5) { const v = hInk(y); if (v > b[0]) b = [v, y]; } return b[1]; };
  // the rows are the spaces between the rules: never guessed from which dates happened to be read
  let marks = []; for (let y = 6 * s; y < h - 4; y++) { const v = hInk(y); if (v < 0.55) continue; const p = marks[marks.length - 1]; if (p && y - p[0] < 30 * s) { if (v > p[1]) marks[marks.length - 1] = [y, v]; } else marks.push([y, v]); }
  if (marks.length < (few ? 2 : 3)) return null;
  marks = marks.map((m) => m[0]); const gaps = marks.slice(1).map((y, i) => y - marks[i]); const boxes = [];
  marks.slice(1).forEach((y1, i) => {
    const y0 = marks[i], usual = med(gaps.slice(Math.max(0, i - 3), i + 4)); const k = Math.round((y1 - y0) / usual); const cuts = [y0]; let guess = false;
    for (let n = 1; n < k; n++) { const y = y0 + ((y1 - y0) * n) / k; const r = rule(y - usual * 0.2, y + usual * 0.2); if (r == null) guess = true; cuts.push(r ?? y); } // a rule too faint to see: look harder, or say so
    cuts.push(y1); cuts.slice(1).forEach((bot, n) => boxes.push({ y: (cuts[n] + bot) / 2, top: cuts[n], bot, guess, extra: true }));
  });
  const last = boxes[boxes.length - 1], tall = med(gaps.slice(-4)); if (last.bot + tall * 0.3 < h) { const bot = Math.min(h - 2, last.bot + tall * 0.9); boxes.push({ y: (last.bot + bot) / 2, top: last.bot, bot, cut: true, extra: true }); } // cut off by the end of the page
  // at the top of a following page: the end of the last animal on the page before
  const head0 = { y: boxes[0].top - med(gaps) * 0.3, top: Math.max(1, boxes[0].top - med(gaps) * 0.62), bot: boxes[0].top, tail: true };
  // or a whole animal, on a page that starts without a line above it (dropped again if there's no date in it)
  const firstTop = boxes[0].top, high = med(gaps.slice(0, 4)); if (firstTop - high * 0.8 > 0) boxes.unshift({ y: firstTop - high * 0.49, top: Math.max(1, firstTop - high * 0.98), bot: firstTop, extra: true });
  const all = [head0, ...boxes];
  // follow each upright rule up and down from the middle, box by box -> how far it sits from its u
  const from = all.reduce((b, x, i) => (Math.abs(x.y - mid) < Math.abs(all[b].y - mid) ? i : b), 0); const ks = us.map(lean4); for (const b of all) { b.off = us.map((u, c) => ks[c] * (b.y - mid)); b.ks = ks; }
  const follow = (i, near) => us.forEach((u, c) => {
    const b = all[i]; const was = near == null ? b.off[c] : all[near].off[c] + ks[c] * (b.y - all[near].y); let best = [0.45, was]; const r = Math.round(6 * s);
    for (let d = -r; d <= r; d++) { let n = 0, k = 0; for (let y = b.top + 3 * s; y < b.bot - 3 * s; y += 1.5 * s) { const x = X(u, y) + was + d + ks[c] * (y - b.y), yy = Y(y, x); let ink = 255; for (let q = -1; q <= 1; q++) ink = Math.min(ink, px(x + q, yy)); if (Math.min(px(x - reach, yy), px(x + reach, yy)) - ink > 14) n++; k++; } const v = n / k - Math.abs(d) * 0.004; if (v > best[0]) best = [v, was + d]; }
    b.off[c] = best[1];
  });
  follow(from); for (let i = from - 1; i >= 0; i--) follow(i, i + 1); for (let i = from + 1; i < all.length; i++) follow(i, i - 1);
  const head = head0; return { us, seen, peaks, cutOff, X, Y, at, s, boxes, head, px, w, h };
}

/** One box, straightened, its rules trimmed off, dark-on-white. -> { d: Uint8ClampedArray, w, h } */
export function cutBox(img, grid, box, c, scale) {
  const { us, X, Y, s } = grid; const { g, w, h } = img; const mid = (box.top + box.bot) / 2;
  const pad = 2.6 * s; const dl = box.off[c] + pad, dr = box.off[c + 1] - pad;
  // the rules above and below, as they run across this box: they drift from where the birth-date column has them
  const { px } = grid; const far = Math.round(6 * s), most = Math.round(9 * s);
  const level = (yb) => {
    const xa = X(us[c], yb) + dl + 2 * s, xb = X(us[c + 1], yb) + dr - 2 * s; let best = [0.6, 0, 0];
    for (let m = -most; m <= most; m++) for (let k = -3; k <= 3; k++) {
      let n = 0; for (let q = 0; q <= 20; q++) { const x = xa + ((xb - xa) * q) / 20, yy = Y(yb, x) + m + (k * s * (q - 10)) / 10; const ink = Math.min(px(x, yy - 1), px(x, yy), px(x, yy + 1)); if (Math.min(px(x, yy - far), px(x, yy + far)) - ink > 14) n++; }
      const v = n / 21 - Math.abs(m) * 0.004 - Math.abs(k) * 0.004; if (v > best[0]) best = [v, m - k * s, m + k * s];
    }
    return best;
  };
  const above = level(box.top), below = box.cut ? [0, 0, 0] : level(box.bot);
  const y0 = box.top + 2.6 * s, y1 = box.bot - 2.6 * s;
  const wide = X(us[c + 1], mid) + dr - X(us[c], mid) - dl; const ow = Math.max(4, Math.round(wide * scale)), oh = Math.max(4, Math.round((y1 - y0) * scale));
  const out = new Float32Array(ow * oh);
  for (let j = 0; j < oh; j++) {
    const y = y0 + j / scale; const xl = X(us[c], y) + dl + box.ks[c] * (y - box.y), xr = X(us[c + 1], y) + dr + box.ks[c + 1] * (y - box.y);
    for (let i = 0; i < ow; i++) {
      const x = xl + ((xr - xl) * i) / ow; const f = i / ow, e = j / oh; const yy = Y(y, x) + (above[1] * (1 - f) + above[2] * f) * (1 - e) + (below[1] * (1 - f) + below[2] * f) * e; const x0 = Math.floor(x), yy0 = Math.floor(yy);
      if (x0 < 0 || yy0 < 0 || x0 >= w - 1 || yy0 >= h - 1) { out[j * ow + i] = 255; continue; }
      const fx = x - x0, fy = yy - yy0, k = yy0 * w + x0;
      out[j * ow + i] = (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + w] * (1 - fx) + g[k + w + 1] * fx) * fy;
    }
  }
  const sorted = Float32Array.from(out).sort(); const paper = sorted[Math.floor(sorted.length * 0.75)], ink = Math.min(sorted[Math.floor(sorted.length * 0.01)], paper - 45);
  const d = new Uint8ClampedArray(ow * oh); for (let i = 0; i < d.length; i++) d[i] = ((out[i] - ink) / (paper * 0.94 - ink)) * 255;
  // wipe what is left of the rules above and below, then close up to the lines of print
  const dark = (j) => { let n = 0; for (let i = 0; i < ow; i++) if (d[j * ow + i] < 150) n++; return n; };
  const zone = Math.round(9 * s * scale), wipe = (j) => { for (let q = Math.max(0, j - 2); q <= Math.min(oh - 1, j + 2); q++) d.fill(255, q * ow, (q + 1) * ow); };
  const lines = []; for (let j = 0; j < oh; j++) if ((j < zone || j >= oh - zone) && dark(j) > ow * 0.45) lines.push(j); lines.forEach(wipe);
  const side = Math.round(4 * s * scale), tall = (i) => { let n = 0; for (let j = 0; j < oh; j++) if (d[j * ow + i] < 200) n++; return n > oh * 0.6; }; // and slivers of the rules at the sides
  for (let i = 0; i < ow; i++) if ((i < side || i >= ow - side) && tall(i)) for (let q = Math.max(0, i - 1); q <= Math.min(ow - 1, i + 1); q++) for (let j = 0; j < oh; j++) d[j * ow + q] = 255;
  let a = 0, b = oh - 1; while (a < oh && dark(a) < 2) a++; while (b > a && dark(b) < 2) b--;
  return { d, w: ow, h: oh, top: a >= oh ? 0 : a, bot: a >= oh ? 0 : b + 1 }; // top..bot = where there is print
}
