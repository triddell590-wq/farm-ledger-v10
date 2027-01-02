// "What happened?": one sentence, typed or spoken into the keyboard's microphone, worked out into the
// record it belongs in (Tom's pick, Jan 2027). Pure. Nothing here saves anything: the answer fills in
// the ledger's own form, which the farmer checks and saves. What isn't said is listed as still needed,
// and a number or a name that could be two things is asked about, never guessed.
import { addDays, MONTHS } from "../core/dates.js";

const DIGIT = { zero: 0, oh: 0, nought: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const SMALL = { ...DIGIT, a: 1, an: 1, ten: 10, eleven: 11, twelve: 12, dozen: 12 };
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9£.,/\- ]+/g, " ").replace(/\s+/g, " ").trim();
const live = (l) => (l || []).filter((x) => !x.deleted);
const num = (s) => { const n = parseFloat(String(s ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };

/** "four eight two" → "482", and "0 4 8 2" → "0482", as a phone sometimes writes a tag said aloud. */
function joinDigits(t) {
  return t.replace(/\b(?:zero|oh|nought|one|two|three|four|five|six|seven|eight|nine)(?:\s+(?:zero|oh|nought|one|two|three|four|five|six|seven|eight|nine)){2,}\b/g, (m) => m.split(/\s+/).map((w) => DIGIT[w]).join(""))
    .replace(/\b\d(?: \d){2,}\b/g, (m) => m.replace(/ /g, ""));
}
/** Edits between two words, stopping once it's over the limit. */
export function apart(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const row = [i]; for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = row; }
  return prev[b.length];
}

// ---- who ----
const ALIVE = { beef: (a) => !a.offDate && !a.dateOff && a.status !== "gone", dairy: (a) => !a.offDate && a.status !== "gone", pigs: (s) => !s.cull?.date && !s.died, sheep: (s) => !s.offDate && s.status !== "died" && s.status !== "gone" };
/** Everything a sentence can name in one ledger: animals by tag, number or name; mobs, groups and batches by name. */
export function named(snap) {
  const type = snap.ledger.type, d = snap.data, lid = snap.lid; const out = [];
  const beast = (a) => { if (a.deleted || !ALIVE[type](a)) return; const no = String(a.cowNo ?? a.sowNo ?? a.mgmtNo ?? "").trim(); const tag = String(a.tag || "").replace(/\D/g, "");
    const tail = tag ? `${tag.slice(-5, -1)}-${tag.slice(-1)}` : ""; out.push({ id: a.id, lid, type, kind: "animal", no: no.toLowerCase(), tag, name: norm(a.name), label: [no || tail, a.name].filter(Boolean).join(" ") || a.tag, sub: a.tag || "" }); };
  const many = (list, kind, ids) => live(list).forEach((x) => x.name && !x.closed && x.active !== false && out.push({ id: x.id, lid, type, kind, name: norm(x.name), label: x.name, sub: "", ids: ids ? ids(x) : undefined }));
  if (type === "beef") { (d.animals || []).forEach(beast); many([...(snap.ix?.groups?.values?.() || d.groups || [])], "group", (g) => live(d.animals).filter((a) => a.groupId === g.id && ALIVE.beef(a)).map((a) => a.id)); }
  if (type === "dairy") (d.animals || []).forEach(beast);
  if (type === "sheep") many(d.mobs, "mob");
  if (type === "pigs") { (d.sows || []).forEach(beast); live(d.batches).filter((b) => !b.closed).forEach((b) => { const n = b.name || (b.no != null ? `Batch ${b.no}` : ""); if (n) out.push({ id: b.id, lid, type, kind: "batch", name: norm(n), label: n, sub: "" }); }); }
  return out;
}
const bare = (v) => String(v).replace(/^0+(?=\d)/, "");
const fits = (x, n) => (x.no && bare(x.no) === bare(n) ? 2 : n.length >= 3 && x.tag && (x.tag.endsWith(n) || x.tag.slice(0, -1).endsWith(n)) ? 1 : 0);

// ---- what was given ----
const STOP = new Set(["with", "from", "that", "this", "them", "calf", "cow", "cows", "gave", "given", "some", "injection", "solution", "pour", "oral", "vaccine", "each", "plus", "cattle", "sheep", "pigs", "dose", "dosed", "days", "tube", "tubes", "month", "after", "before", "about", "today", "foot", "lame"]);
/** The medicine named in the sentence, allowing for how a phone spells it. */
function medicine(t, names) {
  const w = t.split(/[ ,]+/).filter(Boolean); let best = null;
  for (const name of names) {
    const first = norm(name).split(/[ \-]/).filter((x) => /^[a-z]{4,}$/.test(x) && !STOP.has(x))[0]; if (!first) continue;
    const full = norm(name); if (` ${t} `.includes(` ${full} `)) { if (!best || best.off > 0 || full.length > norm(best.name).length) best = { name, off: 0, heard: full }; continue; }
    const max = first.length >= 8 ? 2 : first.length >= 5 ? 1 : 0;
    for (let i = 0; i < w.length; i++) for (const heard of [w[i], w[i] + (w[i + 1] || "")]) { // "drax in" is Draxxin
      if (STOP.has(heard) || heard.length < 4 || heard[0] !== first[0]) continue; const off = apart(heard, first, max); if (off <= max && (!best || off < best.off)) best = { name, off, heard: heard === w[i] ? w[i] : `${w[i]} ${w[i + 1]}` };
    }
  }
  return best;
}
const WHY = [[/pneumon|cough|lung|breathing/, ["Pneumonia", "Respiratory"]], [/mastitis|clots|hard quarter/, ["Mastitis"]], [/scour/, ["Scour"]], [/navel|joint ill/, ["Navel", "Lame / joints"]], [/\blame|foot ?rot|digital|limp/, ["Lame", "Lame / joints"]],
  [/blue ?tongue|\bbtv/, ["BTV-3 vaccine"]], [/vaccin/, ["Vaccine"]], [/fluke/, ["Fluke", "Worm/fluke"]], [/worm|drench/, ["Worms", "Worm/fluke", "Worms / lice"]], [/\blice|mange/, ["Worm/fluke", "Worms / lice"]], [/\bscab\b/, ["Scab"]], [/\bfly|maggot/, ["Fly"]], [/mening|strep/, ["Strep / meningitis"]], [/tail ?bit/, ["Tail-bite wounds"]], [/\biron\b/, ["Iron"]]];
export const REASONS_IN = { beef: ["Pneumonia", "Scour", "Navel", "Lame", "Worm/fluke", "BTV-3 vaccine", "Vaccine"], dairy: ["Mastitis", "Lame", "Pneumonia", "BTV-3 vaccine"], sheep: ["Worms", "Fluke", "Lame", "Vaccine", "Scab", "Fly", "BTV-3 vaccine"], pigs: ["Respiratory", "Scour", "Strep / meningitis", "Lame / joints", "Tail-bite wounds", "Worms / lice", "Vaccine", "BTV-3 vaccine", "Iron"] };
export function reasonIn(t, type) { const can = REASONS_IN[type] || []; for (const [re, to] of WHY) if (re.test(t)) { const r = to.find((x) => can.includes(x)); if (r) return r; } return null; }
function quartersIn(t) {
  const out = new Set(); const add = (fr, lr) => out.add(`${lr[0].toUpperCase()}${/front|fore/.test(fr) ? "F" : "H"}`);
  for (const m of t.matchAll(/\b(front|fore|back|hind|rear)[ -](left|right)\b/g)) add(m[1], m[2]); for (const m of t.matchAll(/\b(left|right)[ -](front|fore|back|hind|rear)\b/g)) add(m[2], m[1]);
  return [...out];
}

// ---- when ----
/** The day said, and the sentence without it. ahead: a weekday means the next one (a job), not the last. */
export function dayIn(t, today, ahead = false) {
  const cut = (m, date) => ({ date, t: t.replace(m, " ").replace(/\s+/g, " ").trim() }); let m;
  if ((m = t.match(/\bthe day before yesterday\b/))) return cut(m[0], addDays(today, -2));
  if ((m = t.match(/\b(yesterday|last night)\b/))) return cut(m[0], addDays(today, -1));
  if ((m = t.match(/\b(today|this morning|tonight|this evening|this afternoon|just now)\b/))) return cut(m[0], today);
  if ((m = t.match(/\btomorrow\b/))) return cut(m[0], addDays(today, 1));
  const ok = (y, mo, d) => { const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; const back = new Date(iso + "T12:00:00Z"); return !isNaN(back) && back.toISOString().slice(0, 10) === iso ? iso : null; };
  const near = (mo, d) => { const y = +today.slice(0, 4); const a = ok(y, mo, d); if (!a) return null; return !ahead && a > today ? ok(y - 1, mo, d) : ahead && a < today ? ok(y + 1, mo, d) : a; };
  if ((m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/))) { const x = ok(m[3].length === 2 ? `20${m[3]}` : m[3], +m[2], +m[1]); if (x) return cut(m[0], x); }
  if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})\b/))) { const x = near(+m[2], +m[1]); if (x) return cut(m[0], x); }
  const mon = MONTHS.map((x) => x.toLowerCase()).join("|");
  if ((m = t.match(new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${mon})[a-z]*\\b`)))) { const x = near(MONTHS.findIndex((k) => k.toLowerCase() === m[2]) + 1, +m[1]); if (x) return cut(m[0], x); }
  if ((m = t.match(new RegExp(`\\b(?:on |last |next |by )?(${DAYS.join("|")})\\b`)))) { const want = DAYS.indexOf(m[1]), now = new Date(today + "T12:00:00Z").getUTCDay(); const fwd = ahead || /^next/.test(m[0]); const off = fwd ? (want - now + 7) % 7 || 7 : -((now - want + 7) % 7); return cut(m[0], addDays(today, off)); }
  return { date: null, t };
}

const KIND_WORDS = [["sheep", /\b(ewe|ewes|lamb|lambs|sheep|tup|ram|rams|hogget|hoggets)\b/], ["pigs", /\b(sow|sows|pig|pigs|piglet|piglets|gilt|gilts|weaners?|boar)\b/], ["layers", /\b(hen|hens|egg|eggs|pullets?)\b/], ["broilers", /\b(chick|chicks|broilers?|birds?)\b/], ["dairy", /\b(milking|mastitis|parlour|dry cow|heifer in milk)\b/]];
const JOB = /\b(need to|needs? |remember|remind|must|dont forget|have to|phone|ring|call|order|book|get the|tomorrow|next week|check on)\b/;

/**
 * parse(text, snaps, { today, extra }) → {
 *   intent: treatment|calving|death|weigh|move|sold|feed|money|eggs|job, lid, type,
 *   who: [{…}] chosen, ask: [{ said, options }], product, reason, dose, unit, date, kg, sexes, n, amount, tonnes, to,
 *   rows: [[label, what]], needed: ["the dose"] }
 * extra: names of medicines used before that are no longer in the store.
 */
export function parse(text, snaps, { today } = {}) {
  today = today || snaps[0]?.today; const said = norm(text).replace(/([a-z])\.(?= |$)/g, "$1").replace(/(\d)[.,](?= |$)/g, "$1"); if (!said) return null;
  let t = joinDigits(said);
  const out = { text: String(text).trim(), who: [], ask: [], quarters: [], sexes: [] };
  const took = (re) => { const m = t.match(re); if (m) t = t.replace(m[0], " ").replace(/\s+/g, " ").trim(); return m; };

  const jobby = JOB.test(t) && !/\b(gave|given|injected|treated|died|calved|weighed|moved|sold|bought|paid)\b/.test(t);
  const day = dayIn(t, today, jobby); out.date = day.date; t = day.t;
  // amounts first, so a dose or a price is never taken for a tag
  let m;
  if ((m = took(/£ ?(\d[\d,]*(?:\.\d+)?)/) || took(/\b(\d[\d,]*(?:\.\d+)?) ?(?:pounds?|quid)\b/))) out.amount = num(m[1]);
  if ((m = took(/\b(\d+(?:\.\d+)?|half|a|one|two|three|four|five|six) ?(ml|mls|mil|mils|millilitres?|milliliters?|cc)\b/))) { out.dose = m[1] === "half" ? 0.5 : num(m[1]) ?? SMALL[m[1]]; out.unit = "ml"; }
  else if ((m = took(/\b(\d+|a|one|two|three|four) (bolus|boluses|tablets?|tubes?|doses?)\b/))) { out.dose = num(m[1]) ?? SMALL[m[1]]; out.unit = /^bol/.test(m[2]) ? "bolus" : /^tab/.test(m[2]) ? "tablet" : /^tube/.test(m[2]) ? "tube" : "dose"; }
  if ((m = took(/\b(\d+(?:\.\d+)?|half a|a|one|two|three|four|five|six|ten) ?(?:tonnes?|tons?|t)\b/))) out.tonnes = m[1] === "half a" ? 0.5 : num(m[1]) ?? SMALL[m[1]];
  if ((m = took(/\b(\d[\d,]*) ?eggs?\b/) || took(/\beggs? (\d[\d,]*)\b/))) out.eggs = num(m[1]);
  if ((m = took(/\b(\d{2,4}(?:\.\d+)?) ?(?:kg|kgs|kilos?|kilograms?)\b/))) out.kg = num(m[1]);
  if ((m = took(/\bfor (\d+|one|two|three|four|five|six|seven) days?\b/) || took(/\b(\d+) days? (?:running|in a row)\b/))) out.days = num(m[1]) ?? SMALL[m[1]];
  if ((m = took(/\b(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen) (?:dead )?(ewes?|lambs?|hens?|pigs?|piglets?|birds?|chicks?|sheep|hoggets?|rams?|tups?)\b/))) { out.n = num(m[1]) ?? SMALL[m[1]]; out.nOf = m[2]; }

  // who
  const all = snaps.flatMap(named); // one animal's number can be the end of another's tag: then it asks, it never chooses
  const pick = (list, word) => { const top = [...list].sort((a, b) => b[1] - a[1]).map(([x]) => x); if (top.length === 1) out.who.push(top[0]); else if (top.length) out.ask.push({ said: word, options: top.slice(0, 8) }); };
  const to = t.match(/\b(?:to|into|in to|in with) (?:the )?(.+)$/); let rest = t;
  if (/\b(moved?|shifted|put|housed|turned out)\b/.test(t) && to) { const g = all.filter((x) => ["group", "mob"].includes(x.kind) && x.name && ` ${to[1]} `.includes(` ${x.name} `)).sort((a, b) => b.name.length - a.name.length)[0]; out.to = g || null; out.toText = to[1].trim(); rest = t.slice(0, to.index); }
  for (const n of [...new Set(rest.match(/\b\d{1,14}\b/g) || [])]) { const hit = all.filter((x) => x.kind === "animal").map((x) => [x, fits(x, n)]).filter(([, s]) => s); if (hit.length) pick(hit, n); else if (n.length >= 3 && n.length <= 5) out.unknown = [...(out.unknown || []), n]; }
  if (!out.who.length && !out.ask.length) {
    const hit = all.filter((x) => x.name && x.name.length >= 3 && ` ${rest} `.includes(` ${x.name} `)).sort((a, b) => b.name.length - a.name.length);
    if (hit.length) { const same = hit.filter((x) => x.name === hit[0].name); if (same.length === 1) out.who.push(hit[0]); else out.ask.push({ said: hit[0].label, options: same.slice(0, 8) }); }
  }

  const mob = out.who.find((x) => x.kind === "mob" || x.kind === "batch"); if (mob && out.n == null) { const k = rest.match(new RegExp(`\\b(\\d{1,3}|${Object.keys(SMALL).join("|")}) (?:of (?:the )?)?${mob.name.replace(/[^a-z0-9 ]/g, ".")}`)); if (k) out.n = num(k[1]) ?? SMALL[k[1]]; }

  // which ledger: the animal's, else what the words say, else the only one
  const snapOf = (lid) => snaps.find((s) => s.lid === lid); const lids = [...new Set([...out.who.map((x) => x.lid), ...out.ask.flatMap((a) => a.options.map((o) => o.lid))])];
  const wordType = KIND_WORDS.find(([type, re]) => re.test(said) && snaps.some((s) => s.ledger.type === type))?.[0];
  out.lid = lids.length === 1 ? lids[0] : lids.length ? null : wordType ? snaps.filter((s) => s.ledger.type === wordType).map((s) => s.lid)[0] : snaps.length === 1 ? snaps[0].lid : null;
  out.type = out.lid ? snapOf(out.lid).ledger.type : null;

  // what
  const pool = out.lid ? [snapOf(out.lid)] : snaps; const names = [...new Set(pool.flatMap((s) => [...(s.store || []).map((p) => p.name), ...live(s.data.medicines).map((x) => x.productName)]).filter(Boolean))];
  const med = medicine(t, names); const why = pool.map((s) => reasonIn(t, s.ledger.type)).find(Boolean) || null;
  const treatWords = /\b(gave|given|give|injected|inject|jabbed|jag|jagged|treated|dosed|drenched|vaccinated|tubed|poured|medicine|antibiotic)\b/.test(t);
  if (/\b(calved|calving|calfed|had (?:a |her |twin )?(?:bull |heifer )?(?:calf|calves|twins))\b/.test(t) || (/\b(bull|heifer) calf\b/.test(t) && /\bhad|born\b/.test(t))) out.intent = "calving";
  else if (/\b(died|dead|death|found dead|lost)\b/.test(t) && !jobby) out.intent = "death";
  else if (out.eggs != null) out.intent = "eggs";
  else if (jobby) out.intent = "job";
  else if (med || out.unit || (treatWords && (out.who.length || out.ask.length || why || out.n))) out.intent = "treatment";
  else if (/\b(sold|sale)\b/.test(t) && (out.who.length || out.ask.length) && out.lid) out.intent = "sold";
  else if (out.kg && (out.who.length || out.ask.length)) out.intent = "weigh";
  else if (/\b(moved?|shifted|housed|turned out)\b/.test(t) && (out.who.length || out.ask.length)) out.intent = "move";
  else if (out.tonnes || (/\b(feed|meal|nuts|ration|pellets|blend)\b/.test(t) && /\b(bought|delivered|delivery|got|paid)\b/.test(t))) out.intent = "feed";
  else if (out.amount != null) out.intent = "money";
  else out.intent = "job";

  if (out.intent === "treatment") {
    out.product = med?.name || null; out.quarters = quartersIn(t); out.reason = out.type ? reasonIn(t, out.type) : why;
    if (out.type === "dairy" && !out.reason && out.quarters.length) out.reason = "Mastitis";
    if (med && med.off > 0) out.heard = med.heard;
  }
  if (out.intent === "calving") { const two = /\btwins?\b/.test(t); const s = [...t.matchAll(/\b(bull|heifer|male|female)\b/g)].map((x) => (/^(bull|male)$/.test(x[1]) ? "Bull" : "Heifer")); out.sexes = two ? (s.length >= 2 ? s.slice(0, 2) : /two (bulls|heifers)|(bulls|heifers)/.test(t) ? Array(2).fill(/bulls/.test(t) ? "Bull" : "Heifer") : s) : s.slice(0, 1); out.twins = two; out.dead = /\b(dead|stillborn|died)\b/.test(t); }
  if (out.intent === "feed") out.what = (t.match(/\b(?:of|bought|got)\s+(?:the |some )?([a-z][a-z0-9 ]{2,40}?)(?= from\b| for\b| at\b|$)/)?.[1] || "").replace(/^(?:of|some)\s+/, "").trim();
  if (["feed", "money"].includes(out.intent)) { out.from = (String(text).match(/\bfrom ([A-Za-z][\w&' ]{1,40}?)(?=,|\.|$| for | on | yesterday| today| at )/i)?.[1] || "").trim(); out.moneyIn = /\b(sold|got paid|received|income|cheque from)\b/.test(t); }
  return describe(out, snaps);
}

const list = (a) => (a.length > 3 ? `${a.slice(0, 2).join(", ")} and ${a.length - 2} more` : a.join(", "));
const dmy = (iso, today) => (iso === today ? "Today" : iso === addDays(today, -1) ? "Yesterday" : iso === addDays(today, 1) ? "Tomorrow" : `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`);
const WHAT = { treatment: "Medicine record", calving: "Calving", death: "A death", weigh: "A weight", move: "A move", sold: "A sale", feed: "Feed bought", money: "Money", eggs: "Eggs collected", job: "A job to do" };
/** The rows "I'll write down…" shows, and what is still to be filled in. Called again once a question is answered. */
export function describe(p, snaps) {
  const snap = snaps.find((s) => s.lid === p.lid); const today = snap?.today || snaps[0].today; const rows = [["What", WHAT[p.intent]]], need = []; const who = p.who.map((x) => x.label + (x.ids ? ` (${x.ids.length})` : p.who.length <= 3 && x.sub && x.sub !== x.label ? `, tag ${x.sub}` : "")); // the whole tag, so the wrong animal shows
  const animal = { treatment: 1, calving: 1, death: 1, weigh: 1, move: 1, sold: 1 }[p.intent];
  if (animal) { if (who.length) rows.push([p.type === "sheep" ? "Mob" : who.length > 1 ? "Animals" : "Animal", list(who)]); else if (!p.ask.length && !(p.intent === "death" && ["layers", "broilers", "pigs"].includes(p.type))) need.push(p.type === "sheep" ? "which mob" : "which animal"); }
  if (p.n && ["death", "treatment"].includes(p.intent)) rows.push(["How many", `${p.n} ${p.nOf || ""}`.trim()]);
  if (p.intent === "treatment") {
    if (p.product) rows.push(["Medicine", p.product]); else need.push("the medicine");
    if (p.dose != null) rows.push(["Dose", `${p.dose} ${p.unit}`]); else need.push("the dose");
    if (p.reason) rows.push(["Reason", p.reason]); else need.push("the reason");
    if (p.quarters?.length) rows.push(["Quarter", p.quarters.join(", ")]); if (p.days) rows.push(["For", `${p.days} day${p.days === 1 ? "" : "s"}`]);
  }
  if (p.intent === "calving") { if (p.sexes.length) rows.push([p.twins ? "Calves" : "Calf", `${p.sexes.join(" and ")}${p.dead ? ", dead" : ""}`]); else need.push(p.twins ? "each calf's sex" : "bull or heifer"); need.push("the calf's tag"); }
  if (p.intent === "death") need.push("the cause", ...(["beef", "sheep"].includes(p.type) ? ["where the carcass went"] : []));
  if (p.intent === "weigh") rows.push(["Weight", `${p.kg} kg`]);
  if (p.intent === "move") { if (p.to) rows.push(["To", p.to.label]); else if (p.toText) rows.push(["To", p.toText]); else need.push("where to"); }
  if (p.intent === "eggs") rows.push(["Eggs", p.eggs.toLocaleString("en-GB")]);
  if (p.intent === "feed") { if (p.what) rows.push(["Feed", p.what]); else need.push("what feed"); if (p.tonnes) rows.push(["Weight", `${p.tonnes} t`]); else need.push("the weight"); }
  if (["feed", "money", "sold"].includes(p.intent)) { if (p.amount != null) rows.push([p.moneyIn || p.intent === "sold" ? "Money in" : "Cost", `£${p.amount.toLocaleString("en-GB", { minimumFractionDigits: p.amount % 1 ? 2 : 0 })}`]); else need.push(p.intent === "sold" ? "the price" : "the cost"); if (p.from) rows.push(["From", p.from]); }
  if (p.intent === "job") rows.push(["Job", p.text]);
  rows.push([p.intent === "job" ? "For" : "When", dmy(p.date || today, today)]);
  return { ...p, rows, needed: need };
}
/** The farmer picked which animal a number meant. */
export function answer(p, said, option, snaps) {
  const q = { ...p, who: [...p.who, option], ask: p.ask.filter((a) => a.said !== said) }; if (!q.lid || q.who.length === 1) { q.lid = option.lid; q.type = option.type; }
  if (q.intent === "treatment") q.reason = reasonIn(norm(p.text), q.type) || (q.type === "dairy" && q.quarters?.length ? "Mastitis" : null);
  return describe(q, snaps);
}
