// One ledger's records, ready to use, for screens that work across every kind of stock.
const AT = { beef: ["beef", "loadBeef"], sheep: ["sheep", "loadSheep"], dairy: ["dairy", "loadDairy"], pigs: ["pigs", "loadPigs"], layers: ["layers", "loadLayers"], broilers: ["broilers", "loadBroilers"] };
export async function loadSnap(ledger) { const a = AT[ledger?.type]; return a ? (await import(`./${a[0]}/data.js`))[a[1]](ledger) : null; }
