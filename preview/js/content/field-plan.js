// Soil results and the field plan (Northern Ireland): DAERA's figures, as printed in the Nutrients Action
// Programme guidance booklet. Content only: when DAERA changes a figure, change it here.
export const PLAN_SOURCE = "Phosphate limits, manure values and the plan layout are DAERA's (Nutrients Action Programme guidance, Annexes G, J and T), checked 1 Jan 2027. Not approved by DAERA.";

export const P_INDEX = ["0", "1", "2-", "2+", "3", "4"];
export const K_INDEX = ["0", "1", "2-", "2+", "3", "4"];
/** Annex J, Table 21: top of each band, mg P a litre (Olsen). Above the last it's 4 or more. */
export const P_BANDS = [["0", 9], ["1", 15], ["2-", 20], ["2+", 25], ["3", 45], ["4", Infinity]];
export const SOIL_YEARS = 4; // a soil result counts for four years
export const SAMPLE_HA = 4;  // one sample can't stand for more than 4 ha
export const PH_TARGET = 6;

export const USES = { graze: "Grazing", silage: "Silage", hay: "Hay", reseed: "Reseed" };
/** DAERA's names for the same things, for the printed plan. */
export const USE_PRINT = { graze: "Grazed grass", silage: ["First cut silage", "Second cut silage", "Third cut silage", "Fourth cut silage"], hay: "Hay", reseed: "Grass establishment" };
/** Annex J, Table 19: most phosphate, kg P2O5 a hectare a year, by soil index 0, 1, 2-, 2+, 3, 4. */
export const P_LIMIT = { graze: [80, 50, 35, 20, 0, 0], silage: [[100, 70, 55, 40, 20, 0], [25, 25, 25, 25, 0, 0], [15, 15, 15, 15, 0, 0], [10, 10, 10, 10, 0, 0]], hay: [80, 55, 43, 30, 0, 0], reseed: [120, 80, 65, 50, 30, 0] };
/** Table 20: the lower limits for extensively managed grassland. It has no second cut. */
export const P_LIMIT_LOW = { graze: [50, 35, 20, 0, 0, 0], silage: [[70, 55, 40, 0, 0, 0]], hay: [55, 43, 30, 0, 0, 0], reseed: [80, 65, 50, 30, 0, 0] };
export const LOW_BAG_N = 60, LOW_MANURE_N = 120, CUT_BAG_N = 80; // kg N a hectare: below either of the first two is "extensive"; a cut that gets over 80 uses Table 19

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

/** What can be marked on the map, and how far manure and fertiliser stay back (metres). */
export const WATERS = {
  drain: { name: "Drain or sheugh", buffer: "water" },
  river: { name: "River or stream", buffer: "water" },
  lake: { name: "Lough or lake edge", buffer: "lake" },
  well: { name: "Well, spring or borehole", metres: 50, point: true },
};
