// Farm Sustainability Payment (NI): what it asks for, in plain words. Content only: when DAERA changes
// a date or a figure, change it here. Every line below was read on DAERA's own pages or in the law.
export const CHECKED = "2027-01-01";
export const SOURCE = "From DAERA's Farm Sustainability Payment and Standards pages and the Nutrient Action Programme Regulations (NI) 2019, checked 1 Jan 2027. Not approved by DAERA.";

// The three things that take money off the payment if they're not done by 15 May of that year.
export const CONDITIONS = [
  { id: "soil", name: "Soil health training", full: "Soil Nutrient Health Scheme", by: "2027-05-15", first: 10, then: 15, open: true,
    steps: [["reg", "Registered for the scheme"], ["train", "CAFRE training finished"]],
    why: "Your soil was sampled under this scheme. The training shows you how to read the results. It's online, in two parts, and both parts have to be finished.",
    closed: "Registration closed on 7 September 2026. If you never registered, ring DAERA and ask where that leaves you.",
    link: ["Open the training page", "https://www.cafre.ac.uk/business-support/agriculture/environment/soil-nutrient-health-scheme"], tel: ["Ring CAFRE", "02894426926"] },
  { id: "genetics", name: "Cattle genetics", full: "Bovine Genetics Project", by: "2028-05-15", first: 10, then: 15, open: true, cattle: true,
    steps: [["reg", "Registered on srgni.com"], ["train", "CAFRE training finished"]],
    why: "For every farm with cattle. You register with the same sign-in you use for NIFAIS, then do a short online course. Genotyping calves is a separate choice.",
    link: ["Register on srgni.com", "https://srgni.com/log-in/"], link2: ["Open the training page", "https://www.cafre.ac.uk/business-support/knowledge-transfer-programmes/bovine-genetics-project"] },
  { id: "carbon", name: "Carbon footprint", full: "Carbon Footprinting Project", by: "2029-05-15", first: 10, then: 15, open: false,
    steps: [["reg", "Registered"], ["train", "CAFRE training finished"]],
    why: "DAERA hasn't opened this for farmers yet, so there's nothing to do. It hasn't settled the date either." },
];

// Once-only or yearly paperwork for the schemes that hang on the payment.
export const APPLY = { md: "05-15", lateTo: "06-09", latePerDay: 1 };

// The seven standards. auto: which of the app's own notices belong to it. own: things only you can see.
export const STANDARDS = [
  { id: "1", name: "Water", full: "Protection of waters", auto: /slurry|nitrate|fertilis/i, own: [
    ["stores", "Slurry, dirty water and silage effluent are all caught: nothing reaches a drain or sheugh"],
    ["weeks", "There's room to store 22 weeks of slurry (26 for pigs and poultry)"],
    ["heaps", "Manure heaps are 20 m or more from water and get moved within 120 days"],
    ["bales", "Silage bales are stacked 10 m or more from water"]] },
  { id: "2", name: "Wildlife and hedges", full: "Habitats and biodiversity", own: [
    ["hedges", "No hedges or scrub cut from 1 March to 31 August"],
    ["sprays", "Every spray is written down, including the contractor's"],
    ["weeds", "Noxious weeds and invasive plants, like Japanese knotweed, are being dealt with"]] },
  { id: "3", name: "Landscape and old sites", full: "Landscape, archaeological and heritage features", own: [
    ["features", "No hedge, stone wall, sheugh or big tree taken out without DAERA's written permission"],
    ["heritage", "Raths and old ruins are left alone: no digging, dumping, bales or ruts"]] },
  { id: "4", name: "Soil", full: "Protection of soils", own: [
    ["poach", "Feeders get moved so the ground isn't badly poached or rutted"],
    ["feeders", "Feeders are 20 m or more from water, and 50 m from a well"],
    ["cover", "After harvest, stubble or a crop covers the ground until 15 January"]] },
  { id: "5", name: "Medicines and disease", full: "Food, feed, herd and flock health and biosecurity", auto: /medicin|bvd|\btb\b|salmonella|disease|otf/i, fqa: ["vmrusage", "vmrpurchase"], own: [
    ["fences", "Boundary fences will keep stock in, and neighbours' stock out"]] },
  { id: "6", name: "Animal welfare", full: "Welfare and protection of farmed livestock", auto: /welfare|lame|disbud|castrat|tail bit/i, own: [
    ["sick", "Sick and hurt animals are treated at once, with somewhere dry to keep them apart"],
    ["beds", "Calves have clean, dry bedding"]] },
  { id: "7", name: "Tags and movements", full: "Livestock identification and traceability", auto: /\btag|nifais|regist|\bmove|movement|\bdeath|inventory/i, fqa: ["herdrecords"], own: [
    ["tags", "You've looked, and every animal has both tags in"]] },
];

// Spreading. closed: first day it's not allowed → last day. Same dates every year.
export const SPREAD = {
  slurry: { name: "Slurry", from: "10-15", to: "01-31", unit: "gal", tight: true, water: 10, lake: 20, tightWater: 15, tightLake: 30, max: 50, tightMax: 30, rest: 21 },
  fym: { name: "Farmyard manure", from: "10-31", to: "01-31", unit: "t", tight: true, water: 10, lake: 20, tightWater: 15, tightLake: 30, max: 50, tightMax: 50, rest: 21 }, // the lower February rate is for slurry only: regulation 8(9)(c)
  fertiliser: { name: "Fertiliser", from: "09-15", to: "01-31", unit: "bags", water: 2, lake: null },
};
export const TIGHT = (md) => md.startsWith("02-") || (md >= "09-30" && md <= "10-15");

// kg of nitrogen a head a year: NAP Workbook worksheets A, B and C (Table 1a of the Regulations).
export const N_RATE = { dairyCow: 100, sucklerCow: 52, bull: 52, over2: 45, oneTwo: 39, calf: 19, ewe: 9, ram: 9, lamb: 4.4, goat: 9 };
export const N_NAMES = { dairyCow: "Dairy cows", sucklerCow: "Suckler cows", bull: "Breeding bull", over2: "Cattle (over 2 years)", oneTwo: "Cattle (1-2 years)", calf: "Calves 0-1 year", ewe: "Ewe (over 1 year)", ram: "Ram (over 1 year)", lamb: "Lambs 0-1 year", goat: "Non-milking goat" };
export const N_LIMIT = 170; export const N_DEROGATED = 250;
// "Stock numbers should be taken at least on the first day of each alternative month" (NAP guidance); page 66 divides by 6.
export const COUNT_DAYS = ["02-01", "04-01", "06-01", "08-01", "10-01", "12-01"];

/** The year's dates. kind: stop | go | do. */
export const DATES = [
  ["01-15", "do", "Stubble or a crop has to stay on harvested ground up to this date"],
  ["01-31", "do", "Last day to tell DAERA online about manure sent off the farm last year"],
  ["02-01", "go", "Slurry, manure and fertiliser open again. Stay further from water all February"],
  ["03-01", "stop", "Hedge cutting stops until 1 September"],
  ["04-15", "stop", "Burning whins, heather or scrub stops until 1 September"],
  ["05-15", "do", "Payment application in, and scheme training finished"],
  ["06-30", "do", "Last year's nutrient record finished"],
  ["09-01", "go", "Hedge cutting and burning allowed again. Tell NIEA before you burn"],
  ["09-15", "stop", "Chemical fertiliser stops until 1 February"],
  ["09-30", "do", "Slurry has to stay further from water until it stops on 15 October"],
  ["10-15", "stop", "Slurry stops until 1 February"],
  ["10-31", "stop", "Farmyard manure stops until 1 February"],
];
