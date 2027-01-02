// Soil results and the field plan (Northern Ireland). Every figure here was read from its source on 1 Jan 2027:
//   the law: Nutrient Action Programme Regulations (NI) 2019 (S.R. 2019/81, as amended by S.R. 2019/183), Schedules 2, 3 and 5
//   DAERA's guidance booklet to those Regulations (Annexes G, J and T); where the two differ, the stricter is used
//   soil pH: CAFRE/DAERA, 'Liming to improve soil health', Sept 2024 (AHDB RB209, March 2026, says the same)
// The 2027-2030 programme was still waiting for the Executive in December 2026, so it isn't law and isn't used.
// Content only: when DAERA changes a figure, change it here.
export const PLAN_SOURCE = "Phosphate limits and distances are from the Nutrient Action Programme Regulations (NI) 2019, the plan layout from DAERA's guidance to them, and the lime target from CAFRE. All checked 1 Jan 2027. New rules for 2027 to 2030 are proposed but weren't law on that date. Not approved by DAERA.";

export const P_INDEX = ["0", "1", "2-", "2+", "3", "4"];
export const K_INDEX = ["0", "1", "2-", "2+", "3", "4"];
/** Annex J, Table 21: top of each band, mg P a litre (Olsen). Above the last it's 4 or more. */
export const P_BANDS = [["0", 9], ["1", 15], ["2-", 20], ["2+", 25], ["3", 45], ["4", Infinity]];
/** The same for potassium, mg K a litre (AHDB RB209 section 1, March 2026; agrees with a real 2026 NI report). */
export const K_BANDS = [["0", 60], ["1", 120], ["2-", 180], ["2+", 240], ["3", 400], ["4", Infinity]];
export const SOIL_YEARS = 4; // a soil result counts for four years
export const SAMPLE_HA = 4;  // one sample can't stand for more than 4 ha
export const PH_TARGET = { mineral: 6.2, peat: 5.5 }; // grassland

export const USES = { graze: "Grazing", silage: "Silage", hay: "Hay", reseed: "Reseed" };
/** DAERA's names for the same things, for the printed plan. */
export const USE_PRINT = { graze: "Grazed grass", silage: ["First cut silage", "Second cut silage", "Third cut silage", "Fourth cut silage"], hay: "Hay", reseed: "Grass establishment" };
/** Annex J, Table 19: most phosphate, kg P2O5 a hectare a year, by soil index 0, 1, 2-, 2+, 3, 4. */
export const P_LIMIT = { graze: [80, 50, 35, 20, 0, 0], silage: [[100, 70, 55, 40, 20, 0], [25, 25, 25, 25, 0, 0], [15, 15, 15, 15, 0, 0], [10, 10, 10, 10, 0, 0]], hay: [80, 55, 43, 30, 0, 0], reseed: [120, 80, 65, 50, 30, 0] };
/** Table 20: the lower limits for extensively managed grassland. It has no second cut. */
export const P_LIMIT_LOW = { graze: [50, 35, 20, 0, 0, 0], silage: [[70, 55, 40, 0, 0, 0]], hay: [55, 43, 30, 0, 0, 0], reseed: [80, 65, 50, 30, 0, 0] };
/** Table 2b of Schedule 3: silage and hay fields over 80 kg bagged N on an extensive farm. As Table 19, but nothing at index 3 (the booklet leaves that out; the law doesn't). */
export const P_LIMIT_CUT = { silage: [[100, 70, 55, 40, 0, 0], ...P_LIMIT.silage.slice(1)], hay: P_LIMIT.hay };
export const LOW_BAG_N = 60, LOW_MANURE_N = 120, CUT_BAG_N = 80; // kg N a hectare: below either of the first two is "extensive"; a cut that gets over 80 uses P_LIMIT_CUT

/** Annex G, Table 14: kg a m³ or tonne. p = phosphate that counts at index 0-1, then at 2 and over. high: over 0.25 P to N, so the same soil test rule as bagged phosphate. */
export const MANURES = {
  cattle: { name: "Cattle slurry", kind: "slurry", n: 2.6, p: [0.6, 1.2] },
  pig: { name: "Pig slurry", kind: "slurry", n: 3.6, p: [0.75, 1.5] },
  cattleFym: { name: "Cattle farmyard manure", print: "Cattle FYM", kind: "fym", n: 6, p: [1.9, 3.2] },
  sheepFym: { name: "Sheep farmyard manure", print: "Sheep FYM", kind: "fym", n: 7, p: [1.9, 3.2] },
  broiler: { name: "Broiler litter", kind: "fym", n: 33, p: [9.6, 16] },
  layer: { name: "Layer manure", kind: "fym", n: 16, p: [7.8, 13], high: true },
  freeRange: { name: "Free range hen manure", kind: "fym", n: 18.8, p: [10.4, 17.3], high: true },
};

/** What can be marked on the map, and how far manure stays back (metres; regulation 8). "water" and "lake" change with the date and the slope. */
export const WATERS = {
  drain: { name: "Drain or sheugh", buffer: "water" },
  river: { name: "River or stream", buffer: "water" },
  lake: { name: "Lough or lake edge", buffer: "lake" },
  well: { name: "Well, spring or borehole", metres: 50, point: true },
  supply: { name: "Public water supply borehole", metres: 250, point: true },
  sink: { name: "Swallow hole or bare limestone", metres: 15, point: true },
};
/** Over 15% slope on grass the February distances apply all year, and bagged fertiliser stays back further too (regulation 8(6)). */
export const STEEP = { water: 15, lake: 30 };
export const FERT_BACK = { water: [2, 5], lake: [2, 10] }; // [usual, steep]
