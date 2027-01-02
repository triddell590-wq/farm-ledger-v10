// A made-up Soil Nutrient Health Scheme report (no real farm, fields or results) and "photos" of its pages,
// plus the same photos wrapped up as a scanned PDF. The layout follows the December 2026 report.
const F = [ // no, soil, crop, P, K, S, pH, lime t/ha, P2O5, K2O, SO3, Mg, Ca, SOM, env
  ["3/041/022/1", "MED", "Silage 1st into Grazing", 11.5, 174, 13.8, 5.6, 3.2, 50, 0, 0, 142, 1791, 9.1, ""],
  ["3/041/022/2", "PEATY", "Grazing into Grazing", 7, 99.7, 12.3, 5.3, 2.5, 80, 30, 0, 98, 2773, 34.7, "G"],
  ["3/041/022/4", "MED", "Hay into Hay", 24.1, 203, 16.3, 6.3, 0, 30, 65, "", 231, 1547, 12.5, ""],
  ["3/041/022/9/A", "MED", "Grazing into Grazing", 15.8, 292, 11.1, 5.9, 1.5, 35, 0, 0, 341, 1553, 10.9, "G"],
  ["3/041/022/9/B", "MED", "Silage 1st into Silage 1st", 38.2, 154, 17.4, 6.4, 0, 20, 80, 0, 263, 1865, 8.5, ""],
  ["3/041/022/11", "PEATY", "Rough G. into Rough G.", 6.1, 74.4, 16, 5.4, "", "", "", "", 119, 2109, 41.7, "F,G,H"],
  ["3/041/022/12", "MED", "Grazing into Grazing", 9.2, 128, 10.6, 5.8, 2, 80, 0, 0, 181, 2077, 11.2, ""],
  ["3/041/022/15", "MED", "Silage 2nd into Grazing", 20.7, 285, 15.3, 5.5, 3.7, 20, 0, 0, 94, 2018, 9.3, ""],
];
const pi = (v) => (Math.round(v) <= 9 ? "0" : Math.round(v) <= 15 ? "1" : Math.round(v) <= 20 ? "2-" : Math.round(v) <= 25 ? "2+" : "3"), ki = (v) => (v <= 60 ? "0" : v <= 120 ? "1" : v <= 180 ? "2-" : v <= 240 ? "2+" : "3"), si = (v) => (v < 15 ? "3" : "4");
export const fakeFields = F.map(([no, ground, crop, p, k, s, ph, lime, p2o5, k2o, so3, mg, ca, som, env], i) => ({ no, ground, crop, p, k, s, ph, lime, p2o5, k2o, so3, mg, ca, som, env, ip: pi(p), ik: ki(k), is: si(s), lab: String(700101 + i * 13) }));
const sig = (v) => (v < 100 ? v.toFixed(1) : String(v)); const AMBER = "#f0a93c", GREEN = "#7fb24a", RED = "#cf3a30"; const col = (f, k) => (/H/.test(f.env) ? "" : k === "ph" ? (f.lime > 0 ? AMBER : GREEN) : k === "is" ? (f.is === "3" ? GREEN : RED) : "01".includes(f[k]) ? AMBER : f[k][0] === "2" ? GREEN : RED);
const sq = (f, k) => `<td style="background:${col(f, k)}">${k === "ph" ? f.ph.toFixed(1) : f[k]}</td>`; const two = (v, d, k) => (v === "" ? "" : v === 0 ? "0" : `${d ? v.toFixed(1) : v}<br>(${d ? (v / 2.471).toFixed(1) : Math.round(v * k)})`);
const CSS = `body{margin:0;padding:60px 76px;font:15px Arial,Helvetica,sans-serif;background:#fff;color:#222}h1{text-align:center;font-size:25px;margin:6px;border:2px solid #222;padding:8px}.box{border:1px solid #444;background:#e3ecd6;padding:8px 14px;margin-bottom:18px}table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border:2px solid #222;text-align:center;font-size:15px;padding:0;overflow:hidden}td.f{text-align:left;padding-left:12px;position:relative;line-height:24px}td.f b{position:absolute;right:6px;top:8px;font-weight:400}small{display:block;font-size:10px;font-style:italic}`;
const HEAD = (t) => `<h1>SOIL NUTRIENT HEALTH SCHEME REPORT - ${t}</h1><div class="box">Name MR A N OTHER<br>Business Id 600000<br>Report number Project: 26-009999 R: 10001<br>Date Received 03-11-2026<br>Date Reported 27-11-2026</div>`;
const W = { sum: [13.1, 7.6, 7.8, 7.8, 7.8, 7.9, 8.1, 8, 7.9, 8, 7.9, 8.1], det: [10.8, 25.2, 5.8, 5.7, 5.7, 5.7, 6.2, 5, 6.3, 5.9, 5.9, 5.6, 6.2] };
const cols = (k) => `<colgroup>${W[k].map((w) => `<col style="width:${w}%">`).join("")}</colgroup>`; const head = (l, h) => `<tr style="height:${h}px">${l.map((x) => `<th>${x}</th>`).join("")}</tr>`;
const sum = (l) => `${HEAD("SUMMARY RESULTS")}<table>${cols("sum")}${head(["Field I.D.", "P", "K", "S", "Mg", "Ca", "SOM", "pH", "P", "K", "S", "Env Code"], 90)}${l.map((f) => `<tr style="height:92px"><td style="font-size:15px">${f.no}<br>&bull;</td><td>${sig(f.p)}</td><td>${sig(f.k)}</td><td>${sig(f.s)}</td><td>${f.mg}</td><td>${f.ca}</td><td>${f.som.toFixed(1)}</td>${["ph", "ip", "ik", "is"].map((k) => sq(f, k)).join("")}<td>${f.env}</td></tr>`).join("")}</table>`;
const det = (l) => `${HEAD("SECTION 1")}<table>${cols("det")}${head(["Laboratory Sample Reference", "Field I.D.<br>Soil type<br>Cropping details", "P", "K", "S", "pH", "P", "K", "S", "Lime<br>t/ha<br>(t/ac)", "P2O5<br>kg/ha", "K2O<br>kg/ha", "SO3<br>kg/ha"], 100)}${l.map((f) => `<tr style="height:96px"><td>${f.lab}<small>d*#</small></td><td class="f">${f.no}<b>${f.ground}</b><br>${f.crop}${f.env ? `<br>See ${f.env} Env notes` : ""}</td><td>${sig(f.p)}</td><td>${sig(f.k)}</td><td>${sig(f.s)}</td>${["ph", "ip", "ik", "is"].map((k) => sq(f, k)).join("")}<td>${two(f.lime, 1)}</td><td>${two(f.p2o5, 0, 0.8)}</td><td>${two(f.k2o, 0, 0.8)}</td><td>${two(f.so3, 0, 0.8)}</td></tr>`).join("")}</table>`;
const LETTER = `<h1>Soil Nutrient Health Scheme</h1>${"<p>Thank you for taking part. Your results are enclosed, with notes on how to use them on your farm this year.</p>".repeat(12)}`;

/** -> { letter, sum, det } JPEG Buffers, tilted and shaded like a photo on a kitchen table */
export async function photographReport(browser, { odd = {} } = {}) {
  const list = fakeFields.map((f) => ({ ...f, ...(odd[f.no] || {}) })); const ctx = await browser.newContext({ viewport: { width: 1240, height: 1400 }, deviceScaleFactor: 1.6 }); const p = await ctx.newPage(); const flat = {};
  for (const [k, body] of [["letter", LETTER], ["sum", sum(list)], ["det", det(list)]]) { await p.setContent(`<style>${CSS}</style>${body}`); flat[k] = await p.screenshot(); } await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 1000, height: 1333 }, deviceScaleFactor: 1.9 }); const q = await c2.newPage(); const out = {}; const L = { letter: [3, 2, 0.5], sum: [5, -4, 1.1], det: [-5, 4, -1.3] };
  for (const [k, s] of Object.entries(flat)) { const [x, y, z] = L[k]; await q.setContent(`<body style="margin:0;background:#cfc6b4;overflow:hidden;perspective:2600px"><div style="position:absolute;left:38px;top:80px;width:924px;transform:rotateX(${x}deg) rotateY(${y}deg) rotateZ(${z}deg);box-shadow:0 8px 30px #0006"><img src="data:image/png;base64,${s.toString("base64")}" style="display:block;width:100%"></div><div style="position:absolute;inset:0;background:linear-gradient(110deg,#0000 30%,#0005)"></div>`); await q.waitForTimeout(150); out[k] = await q.screenshot({ type: "jpeg", quality: 84 }); }
  await c2.close(); return out;
}
/** The same pictures as a scanned PDF. */
export function asPdf(jpegs, w = 1900, h = 2533) {
  const parts = [Buffer.from("%PDF-1.4\n")]; let n = 1; for (const j of jpegs) parts.push(Buffer.from(`${n++} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`, "latin1"), j, Buffer.from("\nendstream\nendobj\n"));
  return Buffer.concat([...parts, Buffer.from("trailer\n<< >>\n%%EOF")]);
}
