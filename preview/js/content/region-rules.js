// Region rule records + farm-wide disease banner (design/01-platform §16.1, §17.1).
// SHARED MODULE — owned by the Coordinator. Sector code reads deadlines, day counts and
// dates through regionRule()/ruleInForce() and never hard-codes them. A change here is a
// content update (Research B re-checks the source); later the same records can arrive in a
// downloaded content bundle via useRegionRules() without a code change.
//
// Record: { region, key, status: "announced" | "in force" | "delayed" | "withdrawn",
//           from?, values{}, sectors[], source, checkedOn }
// Region keys match ledger.region (firestore.rules): "NI" today; "ENG", "SCO", "WAL" added as content later.

/** One statement of how long farm records must be kept (NI), used wherever the app warns before
 *  deleting: the same numbers as the registers' own notes (review A #32). */
export const RETENTION_LINE = "The law says you must keep your records after you stop: cattle herd registers 10 years, medicine records 5 years, sheep and pig movement records 3 years";
export const DEFAULT_RULES = [
  { region: "NI", key: "bvdBreedingFemale", status: "announced", from: "2026-03-01", sectors: ["beef", "dairy"],
    values: { minAgeMonths: 12, restrictWeeks: 41 },
    source: "DAERA news: BVD movement restrictions on breeding-age females begin 1 March 2026", checkedOn: "2026-10-15" },
  { region: "NI", key: "herdRegisterNifais", status: "in force", sectors: ["beef", "dairy"],
    values: { birthDays: 23, moveOffDays: 0, otherEventDays: 3 },
    source: "DAERA cattle identification — NIFAIS Online used as the herd register", checkedOn: "2026-10-15" },
  { region: "NI", key: "marketStandstill", status: "in force", sectors: ["beef", "sheep", "dairy", "pigs"],
    values: { days: 6, species: ["cattle", "sheep", "goats", "pigs"] },
    source: "DAERA movement rules", checkedOn: "2026-10-15" },
  { region: "NI", key: "xiTags", status: "in force", from: "2025-06-30", sectors: ["beef", "sheep", "dairy"],
    values: { prefix: "XI", alsoAccepted: ["UK"], species: ["cattle", "sheep", "goats"] },
    source: "DAERA", checkedOn: "2026-10-15" },
  { region: "NI", key: "inventories", status: "in force", sectors: ["sheep", "pigs", "layers", "broilers"],
    values: { pigsAndBirdsOn: "06-01", perEstablishment: true, sheepCountFrom: "12-01", sheepCountTo: "12-05", sheepInfoFrom: "11-15", returnDeadline: "from DAERA's yearly letter" },
    source: "NISRA June survey (pigs, birds); DAERA sheep & goat inventory", checkedOn: "2026-10-15" },
  { region: "NI", key: "freeRangeHousingOrder", status: "in force", sectors: ["layers"],
    values: { keepFreeRangeLabelWholeOrder: true, derogationWeeks: null },
    source: "Reg. (EU) 2023/2465 applies in NI — no 16-week derogation", checkedOn: "2026-10-15" },
  { region: "NI", key: "sheepTagging", status: "in force", sectors: ["sheep"],
    values: { tagByMonths: 9, tagByMonthsHoused: 6, replaceDays: 28, importRetagDays: 20, slaughterTag: false },
    source: "DAERA sheep identification", checkedOn: "2026-10-15" },
  { region: "NI", key: "sheepMovement", status: "in force", sectors: ["sheep"],
    values: { notifyDays: 7, registerDays: 7, cprRegisterHours: 48, birthRegisterDaysAfterTagging: 7, tseHours: 24, tseOverMonths: 18 },
    source: "DAERA flock register guidance", checkedOn: "2026-10-15" },
];

// Farm-wide disease banner items (01 §16.1). level: info | due | late. Info items can be
// dismissed for the day; due/late cannot while in force.
// The same lines are published as app/notices.json, which the app fetches by itself
// (services/notices.js), so a change reaches phones the same day without a new version. Keep both
// the same (tests/unit/notices.test.mjs checks). Every line must come from DAERA's own page.
export const DEFAULT_BANNER = [
  { region: "NI", id: "btv-2026", topic: "bluetongue", title: "Bluetongue", sectors: ["beef", "sheep", "dairy"], level: "info",
    text: "BTV-3 has been confirmed in Northern Ireland three times this season: 13 November, 24 November and 3 December. DAERA hasn't put movement limits on for it. Live cattle and sheep still can't come in from Great Britain. Tell DAERA straight away if you suspect it.",
    source: "DAERA", url: "https://www.daera-ni.gov.uk/articles/bluetongue-situation-northern-ireland", checkedOn: "2027-01-02", changedOn: "2026-12-03" },
  { region: "NI", id: "ai-2026", topic: "avian influenza", title: "Bird flu", sectors: ["layers", "broilers"], level: "due", housingOrder: true, aipz: true, from: "2026-11-19",
    text: "All poultry must be housed, or otherwise kept apart from wild birds. This has been the law across Northern Ireland since 19 November 2026. Bird gatherings are banned too.",
    source: "DAERA", url: "https://www.daera-ni.gov.uk/articles/avian-influenza-prevention-zone-aipz", checkedOn: "2027-01-02", changedOn: "2026-11-19" },
];
/** Older than this, a notice is no longer stated as fact: the farmer is sent to DAERA. */
export const NOTICE_STALE_DAYS = 30;
const dayGap = (a, b) => Math.round((new Date(b + "T12:00:00Z") - new Date(String(a).slice(0, 10) + "T12:00:00Z")) / 86400000);
const sayDate = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const noticeStale = (b, today) => !!today && (!b.checkedOn || dayGap(b.checkedOn, today) > NOTICE_STALE_DAYS);
/** The words to show: the notice itself, or "check with DAERA" once it is too old to trust. */
export function noticeText(b, today) {
  if (!noticeStale(b, today)) return b.text;
  return `${b.title}: our information is from ${sayDate(b.checkedOn)}, so it may have changed. Check with DAERA before you rely on it. What we had then: ${b.text}`;
}

let RULES = DEFAULT_RULES.slice();
let BANNER = DEFAULT_BANNER.slice();

/** Content update: records with the same region+key (or banner id) replace the old ones. */
export function useRegionRules(records = [], banner = []) {
  for (const r of records) { RULES = RULES.filter((x) => !(x.region === r.region && x.key === r.key)); RULES.push(r); }
  for (const b of banner) { BANNER = BANNER.filter((x) => x.id !== b.id); BANNER.push(b); }
}
/** For tests: back to the built-in records. */
export function resetRegionRules() { RULES = DEFAULT_RULES.slice(); BANNER = DEFAULT_BANNER.slice(); }

/** The full record (any status) or null. */
export function ruleRecord(key, region = "NI") { return RULES.find((x) => x.key === key && x.region === region) || null; }
/** The rule's values, or null when there is no record for the region or it was withdrawn. */
export function regionRule(key, region = "NI") {
  const r = ruleRecord(key, region);
  return r && r.status !== "withdrawn" ? r.values : null;
}
/** True when the rule applies on `today` (YYYY-MM-DD): in force, or announced and its date has come. */
export function ruleInForce(key, today, region = "NI") {
  const r = ruleRecord(key, region);
  if (!r) return false;
  if (r.status === "in force") return !r.from || today >= r.from;
  if (r.status === "announced") return !!r.from && today >= r.from;
  return false;
}
/** Account → About → "Rules this app follows": every record for a region, optionally one sector. */
export function rulesFor(region = "NI", sector) {
  return RULES.filter((r) => r.region === region && (!sector || (r.sectors || []).includes(sector)));
}
/** Is a banner worth the top of a home screen? Something in force (due / late), or it changed
 *  in the last 7 days. "Nothing is happening" notices live on the disease screens instead
 *  (review B #19). `changedOn` (or `updated` / `from`) is the day the situation last changed. */
export function newsworthy(b, today) {
  if (!b) return false;
  if (b.level && b.level !== "info") return !b.from || !today || today >= b.from;
  const ch = b.changedOn || b.updated || b.from; if (!ch || !today) return false;
  const d = Math.round((new Date(today + "T12:00:00Z") - new Date(String(ch).slice(0, 10) + "T12:00:00Z")) / 86400000);
  return d >= 0 && d <= 7;
}
/** Banner items for a home screen: only the newsworthy ones. */
export function homeBanners(region = "NI", types = [], today) { return bannerItems(region, types).filter((b) => newsworthy(b, today)); }
/** Banner items for a set of ledger types (Overview passes all the farm's types). */
export function bannerItems(region = "NI", types = []) {
  const want = new Set(types);
  return BANNER.filter((b) => b.region === region && (!types.length || b.sectors.some((s) => want.has(s))));
}
/** One notice by topic ("bluetongue", "avian influenza"), or null. */
export const noticeOn = (topic, region = "NI") => BANNER.find((b) => b.topic === topic && b.region === region) || null;
