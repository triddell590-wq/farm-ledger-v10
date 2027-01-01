// A PDF made on the phone from a printout already laid out in the page. iPhones ignore the print
// command in an app opened from the Home Screen, so there the app makes the document itself and
// hands it to the share screen, where Print, Save to Files and WhatsApp all are (ui/print.js).
//
// It reads the laid-out page (boxes, lines, words, where the browser put them) and writes the same
// thing as real PDF text and lines: sharp at any size, small, and no signal or library needed.
const PX = 72 / 96, MM = 96 / 25.4;             // css px → pt; css px in a millimetre
const LONG = 273 * MM, SHORT = 186 * MM;        // A4 inside 12 mm margins
const A4L = 841.89, A4S = 595.28, MARGIN = 12 / 25.4 * 72;

// ---------- what a word is made of ----------
const WIN = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159 };
const SWAP = { "→": "->", "←": "<-", "↔": "<->", "−": "-", "‑": "-", "≤": "<=", "≥": ">=", "≈": "~", "₂": "2", "₃": "3", "⚠": "!", "●": "•", "▲": "^", "▼": "v", "▾": "", "↳": ">", "\ufeff": "", "\u200b": "", "\u2009": " ", "\u202f": " " };
const DING = { "✓": "4", "✔": "4", "✕": "6", "✗": "8", "✘": "8" }; // ZapfDingbats
/** A word as PDF strings: [{ ding, hex }] — letters Helvetica lacks are swapped for the nearest. */
export function encode(word) {
  const out = []; let cur = null;
  const put = (ding, code) => { if (!cur || cur.ding !== ding) out.push(cur = { ding, hex: "", text: "" }); cur.hex += code.toString(16).padStart(2, "0"); cur.text += ding ? "✓" : String.fromCharCode(code); };
  for (const ch of word) {
    if (DING[ch]) { put(true, DING[ch].charCodeAt(0)); continue; }
    for (const c of SWAP[ch] ?? ch) { const n = c.codePointAt(0); const code = n < 128 || (n >= 160 && n < 256) ? n : WIN[c]; if (code >= 32) put(false, code); else if (code == null) put(false, 63); }
  }
  return out;
}
function colour(css) { // "rgb(a)" → [r,g,b] 0–1 on white paper, or null when there's nothing to draw
  const m = /rgba?\(([^)]+)\)/.exec(css || ""); if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); if (!a) return null;
  return [r, g, b].map((v) => +((v * a + 255 * (1 - a)) / 255).toFixed(3));
}

// ---------- read a laid-out block ----------
const canvas = () => (canvas.c ||= document.createElement("canvas").getContext("2d"));
const ratios = new Map();
function ascentShare(font) { // where the baseline sits in the line of text, 0–1 from its top
  if (!ratios.has(font)) { const c = canvas(); c.font = font; const m = c.measureText("Hg"); const a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent; ratios.set(font, a && d ? a / (a + d) : 0.81); }
  return ratios.get(font);
}
const widths = new Map();
function helvetica(text, size, bold, italic) {
  const k = `${bold}${italic}${size}|${text}`; if (widths.has(k)) return widths.get(k);
  const c = canvas(); c.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}${size}px Helvetica, Arial, "Liberation Sans", sans-serif`;
  const w = c.measureText(text).width; widths.set(k, w); return w;
}

function read(els, left, top) {
  const fills = [], turned = [], lines = [], words = [], rows = [], heads = [];
  const range = document.createRange();
  const box = (r) => ({ x: r.left - left, y: r.top - top, w: r.width, h: r.height });
  const edge = (cs, side) => { const w = parseFloat(cs[`border${side}Width`]); const st = cs[`border${side}Style`]; return w > 0 && st !== "none" && st !== "hidden" ? { w, c: colour(cs[`border${side}Color`]), dash: st === "dotted" ? [w, w * 1.5] : st === "dashed" ? [w * 3, w * 2] : null } : null; };

  const visit = (el) => {
    const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") return;
    const r = el.getBoundingClientRect(); const b = box(r);
    if (cs.transform !== "none" && cs.position === "absolute") { // the slanted mark across a copy
      const m = cs.transform.match(/-?[\d.e-]+/g).map(Number); const size = parseFloat(cs.fontSize);
      turned.push({ text: el.textContent.trim(), x: b.x + b.w / 2, y: b.y + b.h / 2, rot: Math.atan2(m[1], m[0]), size, bold: +cs.fontWeight >= 600, c: colour(cs.color) }); return;
    }
    if (el.tagName.toLowerCase() === "svg") { drawing(el); return; }
    const bg = colour(cs.backgroundColor); if (bg && r.width && r.height && bg.some((v) => v < 0.995)) fills.push({ ...b, c: bg });
    const collapsed = /^(TD|TH|TABLE)$/.test(el.tagName) && cs.borderCollapse === "collapse"; const inset = (e) => (collapsed ? 0 : e.w / 2);
    let e;
    if ((e = edge(cs, "Top"))) lines.push({ x1: b.x, y1: b.y + inset(e), x2: b.x + b.w, y2: b.y + inset(e), ...e });
    if ((e = edge(cs, "Bottom"))) lines.push({ x1: b.x, y1: b.y + b.h - inset(e), x2: b.x + b.w, y2: b.y + b.h - inset(e), ...e });
    if ((e = edge(cs, "Left"))) lines.push({ x1: b.x + inset(e), y1: b.y, x2: b.x + inset(e), y2: b.y + b.h, ...e });
    if ((e = edge(cs, "Right"))) lines.push({ x1: b.x + b.w - inset(e), y1: b.y, x2: b.x + b.w - inset(e), y2: b.y + b.h, ...e });
    if (el.tagName === "THEAD") heads.push({ y: b.y, h: b.h, end: box(el.parentElement.getBoundingClientRect()) });
    else if (el.tagName === "TR" ? !el.closest("thead") : /^(P|H1|H2|H3|H4|LI)$/.test(el.tagName) || el.classList.contains("ph") || el.classList.contains("pf")) { if (b.h) rows.push({ y: b.y, h: b.h }); }
    for (const n of el.childNodes) { if (n.nodeType === 1) visit(n); else if (n.nodeType === 3 && n.data.trim()) text(n, cs); }
  };
  const text = (n, cs) => {
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 600, italic = cs.fontStyle === "italic"; const c = colour(cs.color); if (!c || !size) return;
    const share = ascentShare(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`); const up = cs.textTransform === "uppercase";
    const add = (t, r) => { if (r.width && r.height) words.push({ t: up ? t.toUpperCase() : t, x: r.left - left, y: r.top - top, w: r.width, h: r.height, base: r.top - top + r.height * share, size, bold, italic, c }); };
    for (const m of n.data.matchAll(/\S+/g)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); const rs = range.getClientRects();
      if (rs.length === 1) { add(m[0], rs[0]); continue; }
      let run = "", at = null; // a long word broken over lines: each line's letters on their own
      for (let i = 0; i < m[0].length; i++) {
        range.setStart(n, m.index + i); range.setEnd(n, m.index + i + 1); const r = range.getBoundingClientRect(); if (!r.width) continue;
        if (at && Math.abs(r.top - at.top) < 2) { run += m[0][i]; at.width = r.right - at.left; } else { if (at) add(run, at); run = m[0][i]; at = { left: r.left, top: r.top, width: r.width, height: r.height }; }
      }
      if (at) add(run, at);
    }
  };
  const drawing = (svg) => { // the gate sign's square code: filled squares
    const c = colour(getComputedStyle(svg).color) || [0, 0, 0]; const m = svg.getScreenCTM(); if (!m) return;
    const at = (x, y, w, h, col) => fills.push({ x: m.a * x + m.e - left, y: m.d * y + m.f - top, w: m.a * w, h: m.d * h, c: col });
    for (const s of svg.querySelectorAll("rect,path")) {
      const f = getComputedStyle(s).fill; if (f === "none") continue; const col = colour(f) || c;
      if (s.tagName === "rect") { const v = (k) => s[k].baseVal.value; at(v("x"), v("y"), v("width"), v("height"), col); }
      else for (const q of s.getAttribute("d").matchAll(/M\s*([\d.]+)[ ,]+([\d.]+)\s*h\s*([\d.]+)\s*v\s*([\d.]+)\s*h\s*-[\d.]+\s*z/gi)) at(+q[1], +q[2], +q[3], +q[4], col);
    }
  };
  els.forEach(visit);
  const bottom = Math.max(0, ...words.map((w) => w.y + w.h), ...lines.map((l) => l.y2), ...rows.map((r) => r.y + r.h));
  return { fills, turned, lines, words, rows, heads, bottom };
}

// ---------- pages ----------
const HARD = ".dbk,.pack-cover,.pack-doc", isBreak = (n) => n.nodeType === 1 && /page-break-after:\s*always/.test(n.getAttribute("style") || "");
/** The printout as blocks that each start a page: DAERA's own pages, and runs of everything else. */
function blocks(root) {
  const out = []; let run = []; const flush = () => { if (run.length) out.push({ els: run }); run = []; };
  for (const n of root.children) {
    if (isBreak(n) && !n.textContent.trim()) { flush(); continue; }
    if (n.matches(".dbk")) { flush(); out.push({ els: [n], tall: n.classList.contains("tall"), book: true }); continue; }
    if (n.matches(HARD) || n.querySelector(HARD) || [...n.children].some(isBreak)) { flush(); out.push(...blocks(n)); continue; }
    run.push(n);
  }
  flush(); return out;
}
/** Where to cut a long block: only ever between rows or lines of writing. */
export function cuts(rows, bottom, room, heads = []) {
  const out = []; let from = 0;
  while (bottom - from > 0.5) {
    const head = heads.find((h) => from > h.y + h.h && from < h.end.y + h.end.h - 1); const space = room - (head && from ? head.h : 0);
    let to = bottom;
    if (bottom - from > space) {
      const ok = rows.map((r) => r.y + r.h).filter((y) => y > from + 1 && y <= from + space && !rows.some((r) => r.y < y - 1 && r.y + r.h > y + 1));
      to = ok.length ? Math.max(...ok) : from + space;
    }
    out.push({ from, to, head: head && from ? head : null }); from = to;
  }
  return out;
}
const n2 = (v) => String(+v.toFixed(2));
function draw(part, { from, to, head }, scale, W, H) {
  const s = PX * scale; const out = []; const shift = head ? head.h : 0;
  const X = (x) => n2(MARGIN + x * s);
  const slice = (a, b, dy) => {
    const Y = (y) => n2(H - MARGIN - (y - a + dy) * s); const mid = (y) => y >= a - 0.5 && y < b - 0.5;
    for (const f of part.fills) { const y1 = Math.max(f.y, a), y2 = Math.min(f.y + f.h, b); if (y2 - y1 > 0.2) out.push(`${f.c.join(" ")} rg ${X(f.x)} ${Y(y2)} ${n2(f.w * s)} ${n2((y2 - y1) * s)} re f`); }
    for (const t of part.turned) if (mid(t.y)) { const e = encode(t.text)[0]; if (!e) continue; const w = helvetica(e.text, t.size, t.bold, false) * s, cos = Math.cos(-t.rot), sin = Math.sin(-t.rot), cx = MARGIN + t.x * s, cy = H - MARGIN - (t.y - a + dy) * s; out.push(`${t.c.join(" ")} rg BT /${t.bold ? "F2" : "F1"} ${n2(t.size * s)} Tf 100 Tz ${[cos, sin, -sin, cos].map((v) => v.toFixed(4)).join(" ")} ${n2(cx - cos * w / 2 + sin * t.size * s * 0.35)} ${n2(cy - sin * w / 2 - cos * t.size * s * 0.35)} Tm <${e.hex}> Tj ET`); }
    for (const l of part.lines) { if (!l.c) continue; const y1 = Math.max(l.y1, a), y2 = Math.min(l.y2, b); if (l.y1 === l.y2 ? l.y1 < a - 0.6 || l.y1 > b + 0.6 : y2 - y1 < 0.2) continue; out.push(`${l.c.join(" ")} RG ${n2(l.w * s)} w [${(l.dash || []).map((d) => n2(d * s)).join(" ")}] 0 d ${X(l.x1)} ${Y(l.y1 === l.y2 ? l.y1 : y1)} m ${X(l.x2)} ${Y(l.y1 === l.y2 ? l.y1 : y2)} l S`); }
    for (const w of part.words) {
      if (!mid(w.y + w.h / 2)) continue; let x = w.x; const bits = encode(w.t); const natural = bits.map((b) => (b.ding ? w.size * 0.85 * b.text.length : helvetica(b.text, w.size, w.bold, w.italic))); const all = natural.reduce((p, q) => p + q, 0) || 1; const fit = w.w / all;
      bits.forEach((b, i) => { out.push(`${w.c.join(" ")} rg BT /${b.ding ? "F5" : `F${1 + (w.bold ? 1 : 0) + (w.italic ? 2 : 0)}`} ${n2(w.size * s)} Tf ${n2(fit * 100)} Tz 1 0 0 1 ${X(x)} ${Y(w.base)} Tm <${b.hex}> Tj ET`); x += natural[i] * fit; });
    }
  };
  if (head) slice(head.y, head.y + head.h, 0);
  slice(from, to, shift);
  return { w: W, h: H, ops: out.join("\n") };
}
/** Every page of a printout that's in the document (laid out, but off screen). */
export function pagesOf(root) {
  const out = [];
  for (const b of blocks(root)) {
    const first = b.els[0].getBoundingClientRect(); const left = Math.min(...b.els.map((e) => e.getBoundingClientRect().left)); const part = read(b.els, left, first.top);
    if (!part.bottom) continue;
    const room = b.tall ? LONG : SHORT, wide = b.tall ? SHORT : LONG; const W = b.tall ? A4S : A4L, H = b.tall ? A4L : A4S;
    const right = Math.max(...b.els.map((e) => e.getBoundingClientRect().right)) - left;
    let scale = Math.min(1, wide / Math.max(1, right)); // never off the side of the paper
    if (part.bottom * scale > room && part.bottom * scale < room * 1.18) scale = room / part.bottom; // a line or two over: fit it on the page
    for (const c of cuts(part.rows, part.bottom, room / scale + 0.5, part.heads)) out.push(draw(part, c, scale, W, H));
  }
  return out;
}

// ---------- the file ----------
const bytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
async function squash(b) { // smaller file where the phone can do it
  if (typeof CompressionStream !== "function") return null;
  try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); } catch (e) { return null; }
}
export async function writePdf(pages, title = "Farm Ledger") {
  const parts = [], at = []; let size = 0; const put = (x) => { const b = typeof x === "string" ? bytes(x) : x; parts.push(b); size += b.length; };
  const obj = (n, head, body) => { at[n] = size; put(`${n} 0 obj\n${head}\n`); if (body) { put("stream\n"); put(body); put("\nendstream\n"); } put("endobj\n"); };
  const fonts = ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique", "ZapfDingbats"]; const P = (i) => 9 + i * 2;
  put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${P(i)} 0 R`).join(" ")}] >>`);
  fonts.forEach((f, i) => obj(3 + i, `<< /Type /Font /Subtype /Type1 /BaseFont /${f}${i < 4 ? " /Encoding /WinAnsiEncoding" : ""} >>`));
  obj(8, `<< /Title <${encode(title).filter((e) => !e.ding).map((e) => e.hex).join("")}> /Producer (Farm Ledger) >>`);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]; const raw = bytes(p.ops); const small = await squash(raw); const b = small || raw;
    obj(P(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << ${fonts.map((_, k) => `/F${k + 1} ${3 + k} 0 R`).join(" ")} >> >> /Contents ${P(i) + 1} 0 R >>`);
    obj(P(i) + 1, `<< /Length ${b.length}${small ? " /Filter /FlateDecode" : ""} >>`, b);
  }
  const start = size, n = 9 + pages.length * 2;
  put(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${n} /Root 1 0 R /Info 8 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
