// A made-up NIFAIS "Herd Animal Details" printout (55 cattle, no real tags) and "photos" of its pages:
// tilted, in perspective, shaded and a little soft. Animals run over the page breaks like the real one.
import { tagCheckDigit } from "../../app/js/sectors/beef/model/tags.js";
const pad = (n, k = 2) => String(n).padStart(k, "0");
export function fakeHerd(n = 55, now = new Date()) {
  let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = (a) => a[Math.floor(rnd() * a.length)];
  const uk = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; const back = (days) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  const months = (d) => (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth() - (now.getDate() < d.getDate() ? 1 : 0);
  const tag = (lead, herd, a) => `${lead} ${herd} ${pad(a, 4)} ${tagCheckDigit(herd, pad(a, 4))}`; const out = [];
  for (let i = 0; i < n; i++) {
    const home = i % 5 > 2, f = home ? rnd() < 0.7 : rnd() < 0.2; const age = home && f ? 300 + Math.floor(rnd() * 2600) : 150 + Math.floor(rnd() * 700); const dob = back(age); const m = months(dob);
    const herd = home ? "912345" : pick(["934567", "945678", "956789", "967891"]); const inD = home ? dob : back(10 + Math.floor(rnd() * 120)); const wait = 90 - Math.round((now - inD) / 864e5); const fqp = !home && wait > 0 && rnd() < 0.5; const cow = f && m > 26;
    out.push({ tag: tag(rnd() < 0.5 ? "XI 0" : "UK 9", herd, 101 + i * 7), colour: pick(["R", "RN", "B", "BL", "W", "DW", "RW", "D", "BLW", "BW"]), breed: pick(["LIM", "LIM", "CH", "DAQ", "AA", "SIM", "BB", "HER"]), sex: f ? "F" : "M", dob: uk(dob), age: m, inDate: uk(inD),
      dam: tag("UK 9", herd, 11 + Math.floor(rnd() * 900)), sire: rnd() < 0.12 ? "372 21-59333-10776" : "N/A", status: `${m >= 48 ? "O48" : m >= 30 ? "O30" : "M "},${rnd() < 0.05 ? " , ,VDF" : " , , "},${fqp ? "FQP" : "FQ"},BVDN`, progeny: f && m > 18 ? (cow ? uk(back(30 + Math.floor(rnd() * 300))) : "None") : "", fqas: fqp ? String(wait) : "Y", residencies: home ? 1 : pick([2, 2, 3]) });
  }
  return out;
}
const HEAD = ["Animal<br>Number", "Colour", "Breed", "Sex", "Date Of<br>Birth", "Age(months)", "In Date", "Dam<br>Number", "Sire<br>Number", "Status Code", "Progeny<br>Details", "FQAS", "Residencies"];
const wrap = (t) => t.replace(/^(\S+ \d) (\d{6}) /, "$1<br>$2<br>");
/** -> [JPEG Buffer] one per page */
export async function photographHerd(browser, herd, { splits = true, looks, cutOff = false } = {}) {
  const W = 1040; // cutOff: the right-hand columns are out of the picture
  const ctx = await browser.newContext({ viewport: { width: W, height: 1400 }, deviceScaleFactor: 2.2 }); const p = await ctx.newPage();
  await p.setContent(`<style>body{margin:0;padding:40px 48px;font:12px "Times New Roman",Times,serif;background:#fff}h1,h2{text-align:center;font-size:19px;margin:8px}table{border-collapse:collapse;width:100%;margin-top:18px}td,th{border:1px solid #000;padding:3px 4px;line-height:17px;text-align:left}th{text-align:center}</style>
    <p>Department of Agriculture, Environment and Rural Affairs</p><h1>NIFAIS Herd Animal Details</h1><h2>Herd Number : 912345<br>Animal Count: ${herd.length}</h2>
    <table><tr>${HEAD.map((h) => `<th>${h}</th>`).join("")}</tr>${herd.map((a) => `<tr>${[wrap(a.tag), a.colour, a.breed, a.sex, a.dob, a.age, a.inDate, wrap(a.dam), a.sire, a.status, a.progeny, a.fqas, a.residencies].map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`);
  const tops = await p.locator("tr").evaluateAll((r) => r.map((x) => [x.getBoundingClientRect().top, x.getBoundingClientRect().bottom])); const end = tops[tops.length - 1][1] + 20;
  const cuts = [0]; for (;;) { const from = cuts[cuts.length - 1]; if (end - from < 1330) break; const r = tops.filter(([, b]) => b < from + 1330).pop(); cuts.push(splits ? r[0] + 38 : r[1] + 1); } cuts.push(end);
  const shots = []; for (let i = 0; i < cuts.length - 1; i++) shots.push(await p.screenshot({ fullPage: true, clip: { x: 0, y: cuts[i], width: cutOff ? W - 130 : W, height: cuts[i + 1] - cuts[i] } }));
  await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 1125, height: 1500 }, deviceScaleFactor: 2 }); const q = await c2.newPage(); const out = [];
  const L = looks || [[7, -5, 1.2], [-8, 6, -1.5], [10, 3, 0.8], [5, -8, -0.6]];
  for (const [i, s] of shots.entries()) {
    const [rx, ry, rz] = L[i % L.length];
    await q.setContent(`<body style="margin:0;background:#6b5a48;overflow:hidden;perspective:2600px"><div style="position:absolute;left:70px;top:60px;width:985px;background:#e9e4dc;padding:${i ? 34 : 0}px 0 34px;transform:rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg);filter:blur(.45px) contrast(.75)"><img src="data:image/png;base64,${s.toString("base64")}" style="width:985px;display:block;mix-blend-mode:multiply"></div><div style="position:absolute;inset:0;background:linear-gradient(${115 + i * 40}deg,rgba(0,0,0,.05),rgba(20,10,0,.42))"></div>`);
    await q.waitForTimeout(150); out.push(await q.screenshot({ type: "jpeg", quality: 82 }));
  }
  await c2.close(); return out;
}
