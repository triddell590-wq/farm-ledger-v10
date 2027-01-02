// What is this piece of paper, and what does it say? Pure: words in (from the photo reader, or pasted),
// figures out. Every figure is one that was printed: what can't be read is null, never worked out or
// assumed. `proved` names the figures the paper itself backs up (net + VAT = total, weight × price =
// net); everything else is shown to the farmer to check.
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const two = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => { const s = `${y}-${two(m)}-${two(d)}`; const t = new Date(s + "T12:00:00Z"); return !isNaN(t) && t.toISOString().slice(0, 10) === s ? s : null; };
const yr = (y) => (String(y).length === 2 ? +`20${y}` : +y);
const num = (s) => { const n = parseFloat(String(s ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };
const r2 = (n) => Math.round(n * 100) / 100;
const close = (a, b, by = 0.02) => a != null && b != null && Math.abs(a - b) <= by;
const rowsOf = (text) => String(text || "").replace(/[|]/g, " ").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
/** A printed price: pounds and pence, or a whole number with a £. */
const MONEY = /£\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?|£\s?\d+(?:\.\d{2})?|\b\d{1,3}(?:,\d{3})+\.\d{2}\b|\b\d+\.\d{2}\b/g;
const moneyIn = (l) => (l.match(MONEY) || []).map((m) => num(m.replace(/[£\s]/g, ""))).filter((n) => n != null);

/** Every date printed in a line, day first. */
export function datesIn(l) {
  const out = []; for (const m of l.matchAll(/\b(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})\b/g)) { const d = iso(yr(m[3]), +m[2], +m[1]); if (d) out.push(d); }
  for (const m of l.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3,9})[ -,]*(\d{4}|\d{2})\b/gi)) { const mo = MON[m[2].toLowerCase().slice(0, 4)] || MON[m[2].toLowerCase().slice(0, 3)]; const d = mo && iso(yr(m[3]), mo, +m[1]); if (d) out.push(d); }
  return out;
}

const FEED = /\b(nuts?|pellets?|ration|blend|meal|crumb|creep|rolls|cubes|barley|soya|maize|beet pulp|concentrates?|finisher|grower|weanling|calf starter|milk replacer|minerals?)\b/i;
const KINDS = [ // category, words that say so, what it's called
  ["Vet & medicine", /\b(vet|vets|veterinary|veterinary surgeons?|mrcvs|call ?out|consultation|injection|inj\b|vaccine|caesar)/i], ["Fertiliser", /\b(fertili[sz]er|can 27|27[ -]?n|urea|granulated|sulphate of|\d{1,2}[.-]\d{1,2}[.-]\d{1,2}\s*(?:\+|npk|compound))\b/i],
  ["Diesel", /\b(gas ?oil|red diesel|derv|kerosene|fuels?)\b/i], ["Feed", FEED], ["Bedding", /\b(straw|sawdust|shavings|bedding|lime bedding)\b/i], ["Contractor", /\b(contract(?:or|ing)|slurry spreading|baling|silage cutting|mowing|hedge ?cutting|ploughing)\b/i], ["Machinery Maintenance", /\b(tractor|tyres?|filter|hydraulic|parts|bearing|welding|service kit)\b/i], ["Insurance", /\b(insurance|premium|policy)\b/i]];
/** The kind of cost a bill is, from its words: the kind with the most lines that say so. null when nothing does. */
export function categoryOf(text) { const rows = rowsOf(text); let best = null, top = 0; for (const [cat, re] of KINDS) { const n = rows.filter((l) => re.test(l)).length; if (n > top) { best = cat; top = n; } } return best; }

/** What the paper is: mart | kill | herd | soil | medicine | feed | bill | null. */
export function kindOfPaper(text) {
  const t = String(text || ""); const has = (re) => re.test(t); const count = (re) => (t.match(re) || []).length;
  if (has(/soil (?:nutrient|analysis)|nutrient health scheme/i) || (has(/\bph\b/i) && has(/phosph/i) && has(/potash|potassium/i) && has(/index/i))) return "soil";
  const grades = count(/(?:^|\s)[EUROP][+\-=]?\s?[1-5][LH+\-=]?(?=\s|$)/gm);
  if (has(/\bkill ?sheet\b/i)) return "kill";
  if (has(/kill ?(?:sheet|date|no)|carcase|carcass|cold (?:wt|weight)|dead ?weight|slaughter/i) && grades >= 1) return "kill";
  const tags = count(/(?:UK|XI)\s?\d[\d ]{9,16}|\b[09]?\s?\d{6}\s\d{4}\s?\d?\b/gi);
  if (tags >= 1 && has(/\b(mart|market|livestock|auction|lot|sale)\b/i) && !has(/herd (?:list|register|printout)/i)) return "mart";
  if (tags >= 3) return "herd";
  const med = [/\bbatch|\blot\b|\bbn\b/i, /\bexp(?:iry)?\b|use by/i, /withdrawal|meat and offal/i, /\bvm\s?\d{4,5}/i, /\bpom-?v|\bpom-?vps|nfa-vps/i, /solution for|suspension for|for animal treatment|for injection|pour-?on|oral (?:solution|suspension|drench)/i, /mg\/ml|\bml\b/i].filter(has).length;
  const bill = [/invoice|statement|receipt|delivery note|docket/i, /\bvat\b/i, /\btotal\b|amount due|balance/i, /£|\b\d+\.\d{2}\b/, /account|customer|order no/i].filter(has).length;
  if (med >= 3 && med >= bill) return "medicine";
  if (bill >= 2 || (has(FEED) && has(/\b(?:tonnes?|kg|t)\b/i))) return categoryOf(t) === "Feed" ? "feed" : "bill";
  if (med >= 2) return "medicine";
  return null;
}

const NOT_NAME = /invoice|statement|receipt|docket|delivery|date|vat|customer|account|page|tel|phone|www|@|total|order|sold to|deliver(?:ed)? to|address|\bbt\d/i;
/** The firm at the top: one the farm already deals with if its name is there, else the heading that reads like a firm. */
function firm(rows, known = []) {
  const flat = rows.join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " "); const hit = known.filter((k) => k && k.length > 3 && ` ${flat} `.includes(` ${k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `)).sort((a, b) => b.length - a.length)[0];
  if (hit) return { v: hit, known: true };
  const l = rows.slice(0, 8).find((x) => /\b(ltd|limited|feeds?|mills?|agri|farm supplies|vets?|veterinary|mart|livestock|fuels?|oils?|& sons?|co-?op|fertilisers?|stores?|supplies|contracts?)\b/i.test(x) && !/^(invoice|statement|date|to)\b/i.test(x) && !datesIn(x).length)
    || rows.slice(0, 3).find((x) => /^[A-Z][A-Za-z&'. ]{4,40}$/.test(x) && !NOT_NAME.test(x)); // a plain name at the very top
  return { v: l ? l.replace(/\s*(?:invoice|statement|delivery note).*$/i, "").replace(/[^\w)]+$/, "").slice(0, 50).trim() || null : null, known: false };
}

/**
 * A bill, invoice or feed docket → { supplier, date, no, what, tonnes, perTonne, batch, net, vat, total, category, proved: Set }
 * known: suppliers the farm has used before.
 */
export function readBill(text, { known = [], today = null } = {}) {
  const rows = rowsOf(text); const out = { supplier: null, date: null, no: null, what: null, tonnes: null, perTonne: null, net: null, vat: null, total: null, category: categoryOf(text), proved: new Set() };
  const f = firm(rows, known); out.supplier = f.v; if (f.known) out.proved.add("supplier");
  const dated = rows.filter((l) => datesIn(l).length); const when = dated.find((l) => /\b(invoice|tax|delivery|docket|deliv)\w*\s*date|date of/i.test(l)) || dated.find((l) => /\bdate\b/i.test(l) && !/due|paid|order/i.test(l)) || dated.find((l) => !/due|exp/i.test(l));
  if (when) { const d = datesIn(when)[0]; if (!today || d <= today) out.date = d; }
  const no = rows.map((l) => l.match(/\b(?:invoice|docket|ticket|delivery note|receipt|inv|dn)\b\s*(?:no\.?|number|num|#)?\s*[:#.]?\s*([A-Z]{0,4}[-/]?\d[\dA-Z/-]{2,12})\b/i)?.[1]).find((x) => x && !/^\d{1,2}[/-]\d{1,2}[/-]/.test(x)); if (no) out.no = no;

  // totals: only from a line that says it is one
  const said = (re, not) => { const hits = []; rows.forEach((l, i) => { if (!re.test(l) || (not && not.test(l))) return; const m = moneyIn(l); if (m.length) hits.push(m[m.length - 1]); else if (rows[i + 1] && /^[£\d.,\s]+$/.test(rows[i + 1])) { const n = moneyIn(rows[i + 1]); if (n.length) hits.push(n[n.length - 1]); } }); return hits; };
  const nets = said(/\b(sub ?-?total|net(?: amount| total)?|goods(?: total| value)?|total (?:net|ex))\b/i), vats = said(/\bvat\b(?!\s*(?:reg|no|number))/i, /\btotal\s+inc|inc(?:l|luding)?\.? vat|ex(?:cl)?\.? vat/i);
  const dues = said(/\b(amount due|total due|balance due|to pay|grand total|invoice total|total inc\w*|total payable)\b/i), totals = said(/\btotal\b/i, /sub ?-?total|total (?:net|vat|ex|weight|kg|tonnes)|vat total/i); const all = [...dues, ...totals];
  // several VAT lines are one for each rate: they add up, unless one of them is the sum of the others
  out.vatSeen = rows.some((l) => /\bvat\b(?!\s*(?:reg|no\b|number))/i.test(l)); const vatNo = text.match(/\bvat\b\s*(?:reg(?:istration)?)?\.?\s*(?:no|number)?\.?\s*[:#]?\s*((?:GB|XI|IE)?\s?\d{3}\s?\d{4}\s?\d{2})\b/i); out.vatNo = vatNo ? vatNo[1].replace(/\s/g, "").toUpperCase() : null;
  out.euro = /€|\beur(?:o)?\b/i.test(text) || /\bvat\b[^\n]{0,20}\bIE\s?\d/i.test(text);
  if (vats.length > 1) { const s = r2(vats.reduce((a, b) => a + b, 0)); if (!vats.some((v) => close(v * 2, s))) vats.push(s); }
  search: for (const t of all) for (const n of nets.length ? nets : [null]) for (const v of vats.length ? vats : [0]) if (n != null && close(n + v, t)) { Object.assign(out, { total: t, net: n, vat: v }); ["total", "net", "vat"].forEach((k) => out.proved.add(k)); break search; }
  if (out.total == null && all.length) { out.total = dues.length ? Math.max(...dues) : Math.max(...totals); if (all.filter((x) => close(x, out.total)).length > 1) out.proved.add("total"); if (nets.length === 1 && nets[0] <= out.total) out.net = nets[0]; if (vats.length === 1 && vats[0] < out.total) out.vat = vats[0]; }

  // one of the two was missed, but the other two figures leave only one answer, at a real VAT rate
  const real = (n, v) => v === 0 || [5, 20].some((x) => Math.abs((n * x) / 100 - v) <= 0.02);
  if (out.total != null && out.vat == null && out.net != null && real(out.net, r2(out.total - out.net))) { out.vat = r2(out.total - out.net); ["net", "vat", "total"].forEach((k) => out.proved.add(k)); }
  if (out.total != null && out.net == null && vats.length) { const v = out.vat ?? vats[vats.length - 1]; if (v > 0 && real(r2(out.total - v), v)) { out.vat = v; out.net = r2(out.total - v); ["net", "vat", "total"].forEach((k) => out.proved.add(k)); } else if (out.vat == null && v <= out.total / 6 + 0.02) out.vat = v; }

  if (out.vat != null && out.total != null && out.vat > out.total / 6 + 0.02) { out.vat = null; out.net = null; } // more than there can be: misread

  // the goods line
  const head = rows.findIndex((l) => /description|product|details/i.test(l)); const goods = rows.slice(head >= 0 ? head + 1 : 0).filter((l) => !/total|vat|invoice|account|address/i.test(l));
  const line = goods.find((l) => FEED.test(l) && (/\d/.test(l) || out.category === "Feed") && !f.v?.includes(l)) || (out.category && goods.find((l) => KINDS.find(([c]) => c === out.category)[1].test(l) && moneyIn(l).length)) || null;
  const weightOf = (l) => { const kg = l.match(/\b(\d{1,3}(?:,\d{3})+|\d{2,6})(?:\.\d+)?\s?kgs?\b(?!\s*bag)/i), t = l.match(/\b(\d{1,3}(?:\.\d{1,3})?)\s?(?:tonnes?|tons?|mt|t)\b(?!\w)/i), bags = l.match(/\b(\d{1,4})\s*(?:x|bags? (?:x|of|@))\s*(\d{2}(?:\.\d)?)\s?kg/i); return bags ? r2((+bags[1] * +bags[2]) / 1000) : t ? num(t[1]) : kg && num(kg[1]) > 50 ? num(kg[1]) / 1000 : null; };
  if (line) {
    const at = rows.indexOf(line); out.tonnes = weightOf(line) ?? (rows[at + 1] && !moneyIn(rows[at + 1]).length ? weightOf(rows[at + 1]) : null);
    out.what = line.replace(/^\s*(?:\d+(?:\.\d+)?\s*(?:x|t|tonnes?|kg|bags?)\b\s*(?:of|x)?\s*(?:\d+\s?kg)?|[A-Z]{1,3}\d{3,}\b)\s*/i, "").replace(/\s+(?:£\s?)?\d[\d,]*(?:\.\d+)?\s*(?:t|tonnes?|tons?|kgs?|bags?)?\b.*$/i, (m) => (/%/.test(m.slice(0, 8)) ? (m.match(/^\s*\d+\s?%/) || [""])[0] : "")).replace(/^(?:product|ration|feed|description)\s*[:-]\s*/i, "").replace(/[^\w%)]+$/, "").trim().slice(0, 60) || null;
  }
  if (out.tonnes == null) { const w = rows.find((l) => /\b(net|nett) ?w(?:eigh)?t|quantity|weight/i.test(l) && weightOf(l)); if (w) out.tonnes = weightOf(w); }
  const per = rows.map((l) => l.match(/£?\s?(\d{2,4}(?:\.\d{1,2})?)\s*(?:\/|per)\s*(?:t|tonne|ton)\b/i)?.[1]).find(Boolean); if (per) out.perTonne = num(per);
  const net = out.net ?? out.total;
  if (out.tonnes && net) { const prices = [out.perTonne, ...(line ? moneyIn(line) : [])].filter(Boolean); const p = prices.find((x) => x < net && close(r2(x * out.tonnes), net, 0.06)); if (p) { out.perTonne = p; ["tonnes", "perTonne", out.net != null ? "net" : "total"].forEach((k) => out.proved.add(k)); } }
  const b = rows.map((l) => l.match(/\b(?:batch|lot)\s*(?:no\.?|number|code)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9/-]{3,14})\b/i)?.[1]).find((x) => x && /\d/.test(x)); out.batch = b || null;
  return out;
}

// ---- what a mart or factory took off ----
const CHARGE = /\b(commission|levy|levies|deductions?|charges?|insurance|haulage|transport|lairage|inspection|classification|grading|entry fees?|penning|premium|offal|rpa|lmc|fqas fee)\b/i;
/** Commission, levies and the VAT on them, from a mart docket or kill sheet → { net, vat, proved } or null.
 *  proved: the VAT is 20% of what it's charged on, or charges and VAT come to the total printed. */
export function readCharges(text) {
  const rows = rowsOf(text).filter((l, i, a) => a.indexOf(l) === i); const last = (l) => { const m = moneyIn(l); return m.length ? m[m.length - 1] : null; };
  const isVat = (l) => /\bvat\b(?!\s*(?:reg|no\b|number))/i.test(l) && !/inc(?:l|luding)?\.? vat|ex(?:cl)?\.? vat/i.test(l);
  const vats = rows.filter(isVat).map(last).filter((x) => x != null); const items = rows.filter((l) => CHARGE.test(l) && !isVat(l)); const totals = items.filter((l) => /\btotal\b/i.test(l)).map(last).filter((x) => x != null); const each = items.filter((l) => !/\btotal\b/i.test(l)).map(last).filter((x) => x != null);
  if (!vats.length && !each.length && !totals.length) return null; const vat = vats.length ? r2(vats.reduce((a, b) => a + b, 0)) : null; const sum = r2(each.reduce((a, b) => a + b, 0));
  if (vat != null) for (const t of totals) if (each.length && close(r2(sum + vat), t)) return { net: sum, vat, proved: true };
  if (vat > 0) for (const t of totals) if (Math.abs(r2(t - vat) * 0.2 - vat) <= 0.02) return { net: r2(t - vat), vat, proved: true }; // one of the lines was missed, the total wasn't
  const net = each.length ? sum : vat != null && totals.length && [20].some((x) => close(r2((totals[0] * x) / 120), vat)) ? r2(totals[0] - vat) : totals[0] ?? null;
  return { net, vat, proved: vat != null && net != null && vat > 0 && Math.abs(net * 0.2 - vat) <= 0.02 };
}

// ---- the medicine box or bottle ----
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const lastDay = (y, m) => `${y}-${two(m)}-${two(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
/** An expiry as printed: a full date, or a month, which runs to its last day. */
export function expiryIn(s) {
  const t = String(s || "").trim(); let m;
  if ((m = t.match(/^\W*(\d{1,2})[/.\- ](\d{1,2})[/.\- ](20\d\d|\d\d)\b/))) return iso(yr(m[3]), +m[2], +m[1]);
  if ((m = t.match(/^\W*(20\d\d)[/.\- ](\d{1,2})[/.\- ](\d{1,2})\b/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = t.match(/^\W*(\d{1,2})[/.\- ](20\d\d|\d\d)\b/)) && +m[1] >= 1 && +m[1] <= 12) return lastDay(yr(m[2]), +m[1]);
  if ((m = t.match(/^\W*(20\d\d)[/.\- ](\d{1,2})\b/)) && +m[2] >= 1 && +m[2] <= 12) return lastDay(+m[1], +m[2]);
  if ((m = t.match(/^\W*(?:(\d{1,2})[ /.-]*)?([a-z]{3,9})[ /.-]*(20\d\d|\d\d)\b/i)) && MON[m[2].toLowerCase().slice(0, 3)]) { const mo = MON[m[2].toLowerCase().slice(0, 3)]; return m[1] ? iso(yr(m[3]), mo, +m[1]) : lastDay(yr(m[3]), mo); }
  return null;
}
/**
 * The words on a medicine → { name, batch, expiry, size, vm, wdMeat, wdMilkHours, rateAmount, rateKg, unit, kinds, proved }
 * known: medicine names the farm has had, which are matched first. One label can give different figures
 * for each kind of animal, so a withdrawal or dose is only taken when the label gives one and no more.
 */
export function readMedicine(text, { known = [] } = {}) {
  const rows = rowsOf(text); const flat = ` ${key(text)} `; const out = { name: null, batch: null, expiry: null, size: null, vm: null, wdMeat: null, wdMilkHours: null, rateAmount: null, rateKg: null, unit: null, kinds: [], several: false, proved: new Set() };
  const k = [...new Set(known)].filter((n) => key(n).length > 3 && flat.includes(` ${key(n)} `)).sort((a, b) => key(b).length - key(a).length)[0] || [...new Set(known)].find((n) => { const w = key(n).split(" ")[0]; return w.length >= 5 && flat.includes(` ${w} `); });
  if (k) { out.name = k; out.proved.add("name"); }
  else { const i = rows.findIndex((l) => /solution for|suspension for|for injection|pour-?on|oral (?:solution|suspension)|intramammary|mg\/ml/i.test(l)); const l = i >= 0 ? (/^[A-Z][\w-]{3,}/.test(rows[i]) && !/^(solution|suspension|for|oral)/i.test(rows[i]) ? rows[i] : rows[i - 1]) : null; if (l && /[a-z]{4,}/i.test(l)) out.name = l.replace(/\b(solution|suspension|for injection|pour-on solution)\b.*$/i, "").replace(/[^\w/%. -]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || null; }
  rows.forEach((l, i) => {
    const b = l.match(/\b(?:batch|lot|b\.? ?n\.?|bn)\s*(?:no\.?|number|n[°o])?\s*[:.#]?\s*([A-Z0-9][A-Z0-9/-]{2,14})\b/i); if (!out.batch && b && /\d/.test(b[1]) && !/^exp/i.test(b[1])) out.batch = b[1].toUpperCase();
    const e = l.match(/\b(?:exp(?:iry|ires|\.)?(?: date)?|use by|ex)\b\s*[:.]?\s*(.{4,14})/i); if (!out.expiry && e) out.expiry = expiryIn(e[1]);
    if (!out.expiry && /\bexp(?:iry)?\b/i.test(l) && rows[i + 1]) out.expiry = expiryIn(rows[i + 1]);
    const v = l.match(/\bvm\s?(\d{4,5}\s?\/\s?\d{4})\b/i); if (v) out.vm = `Vm ${v[1].replace(/\s/g, "")}`;
    const s = l.match(/\b(\d{1,4})\s?(ml|g|l|litres?)\b(?!\s*(?:\/|per|contains|of product))/i); if (!out.size && s && !/per|each|contains|dose|\/\s?ml|mg/i.test(l)) out.size = `${s[1]} ${s[2].toLowerCase().replace(/^l.*$/, "litres")}`;
  });
  const one = (res) => { const got = [...new Set(res)]; return got.length === 1 ? got[0] : null; }; const t = rows.join(" ");
  const meat = [...t.matchAll(/meat(?: and offal)?[^.;]{0,24}?(\d{1,3})\s*days?/gi)].map((m) => +m[1]), zero = /meat(?: and offal)?\s*:?\s*(?:zero|nil) days?/i.test(t); out.wdMeat = one([...meat, ...(zero ? [0] : [])]);
  const milk = [...t.matchAll(/\bmilk\s*:?[^.;]{0,20}?(\d{1,3})\s*(hours?|days?)/gi)].map((m) => +m[1] * (/day/i.test(m[2]) ? 24 : 1)); out.wdMilkHours = one(milk);
  const dose = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(ml|g)\s*(?:\/|per|for every|for each)\s*(\d{1,3}(?:\.\d+)?)\s*kg/gi)].filter((m) => !/mg$/i.test(m[2])).map((m) => `${m[1]}|${m[2].toLowerCase()}|${m[3]}`); const d = one(dose); if (d) { const [a, u, kg] = d.split("|"); out.rateAmount = +a; out.unit = u; out.rateKg = +kg; }
  out.several = new Set(meat).size > 1 || new Set(dose).size > 1;
  for (const [kind, re] of [["cattle", /\b(cattle|bovine|cows?|calves)\b/i], ["sheep", /\b(sheep|ovine|lambs?)\b/i], ["pigs", /\b(pigs?|porcine|swine)\b/i], ["poultry", /\b(chickens?|poultry|hens?|broilers?)\b/i]]) if (re.test(t)) out.kinds.push(kind);
  return out;
}
/** What a barcode or square code said, laid over what the words said: the code always wins. */
export function withCode(med, code) {
  const out = { ...med, proved: new Set(med.proved) }; if (!code) return out; for (const k of ["batch", "expiry", "gtin"]) if (code[k]) { out[k] = code[k]; out.proved.add(k); } return out;
}
