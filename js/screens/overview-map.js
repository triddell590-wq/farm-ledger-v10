// Overview → Map (design/01 §7.3) with everything the v9 map had: satellite photo with roads and
// place names, grass-growth (Sentinel-2) overlay, full screen, "Me" (GPS), saved places, jump
// chips, drawing and redrawing field boundaries with acres worked out, side lengths, a field card,
// and the map starting on the farm's postcode. Fields and places are farm-wide (farm space
// `fields` / `places`); fields kept in a sector ledger show too. Tiles are cached by the service
// worker so the map still shows at the farm with no signal.
import { html, raw, esc } from "../core/html.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { openSheet, confirmSheet } from "../ui/sheet.js";
import { textField, selectField, segmented, checkRow, wireForm, guardButton } from "../ui/form.js";
import { stockUnits, matchStock, setUnitField, fieldHeadline, headWord } from "../services/field-stock.js";
import { listRecords, addRecord, updateRecord, softDelete, restore } from "../services/records.js";
import { canRead, canWrite } from "../core/policy.js";
import { toast } from "../ui/toast.js";
import { num } from "../ui/format.js";
import { largeTitle, groupLabel, emptyState } from "./common.js";
import { areaAcres, fieldSides, mFmt, geocodePostcode, NI_CENTRE } from "./map-geo.js";
import { needOf, isGrass, stripPx, backFrom } from "../services/field-plan.js";
import { spreadOn, loadPayment } from "../services/payment.js";
import { WATERS, FERT_BACK } from "../content/field-plan.js";
import { todayStr } from "../core/dates.js";

let leafletReady = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/leaflet.css"; document.head.appendChild(css);
    const s = document.createElement("script"); s.src = "vendor/leaflet.js"; s.onload = () => res(window.L); s.onerror = rej; document.head.appendChild(s);
  });
  return leafletReady;
}
const USES = ["Grazing", "Silage", "Hay", "Tillage", "Rough grazing", "Other"];
const LINE = { Grazing: "#3BE37F", Silage: "#FFC21A", Hay: "#FFC21A", Tillage: "#FF8A3D", "Rough grazing": "#B7E36B" };
// Soil view: what the soil report says, in words on the field as well as colour.
const NEED = { low: ["#FFB020", "Short"], right: ["#3BE37F", "About right"], plenty: ["#5AB0FF", "Plenty"], none: ["#E8E8E8", "No result"] };
const PH_WORD = { low: "Needs lime", right: "About right", none: "No result" };
const lineOf = (f) => LINE[f.type] || "#4FC3F7";
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
// Sentinel-2 grass growth via Copernicus Data Space (same configuration instance as v9).
const CDSE_WMS = "https://sh.dataspace.copernicus.eu/ogc/wms/1485fcf5-da2f-4b83-9ec2-9a03e1f7cf72";
const GROWTH_SCRIPT = `//VERSION=3
function setup(){return{input:["B04","B08","SCL","dataMask"],output:{bands:4}};}
function evaluatePixel(s){
  if(!s.dataMask) return [0,0,0,0];
  if([3,8,9,10].indexOf(s.SCL)>=0) return [1,1,1,0.85];
  var n=(s.B08-s.B04)/(s.B08+s.B04+1e-6);
  var c=colorBlend(n,[0.1,0.3,0.5,0.7,0.85],[[0.55,0.35,0.2],[0.85,0.6,0.25],[0.95,0.9,0.35],[0.55,0.8,0.3],[0.1,0.5,0.15]]);
  return [c[0],c[1],c[2],1];
}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

export default async function mapTab(farm) {
  const space = farm && farm.space;
  const sources = farm ? [space, ...farm.ledgers].filter((l) => l && canRead(l.role, "fields") && l.role !== "accountant") : [];
  const target = space && canWrite(space.role, "fields") ? space : sources.find((l) => canWrite(l.role, "fields"));
  const soilView = !!space && canRead(space.role, "spreads") && (!space.region || space.region === "NI"); // the rules in it are Northern Ireland's
  const postcode = (space?.settings?.postcode || "").trim();
  const body = el(html`<div>${largeTitle("Map", farm?.farmName || "")}
    <div class="map-wrap" data-wrap>
      <div class="map-box" data-map role="application" aria-label="Map of your farm"></div>
      <div class="map-top">
        <button type="button" class="map-chip strong" data-full>${raw(icon("expand"))}<span>Full screen</span></button>
        <span class="map-seg" role="group" aria-label="Map picture"><button type="button" data-mode="photo" class="on">Photo</button><button type="button" data-mode="growth">Growth</button>${soilView ? html`<button type="button" data-mode="soil">Soil</button>` : ""}</span>
      </div>
      <div class="map-soil" data-soilbar hidden><span class="map-seg" role="group" aria-label="What to show"><button type="button" data-need="p">Phosphate</button><button type="button" data-need="k">Potash</button><button type="button" data-need="ph">Lime</button></span><div class="map-key" data-key></div></div>
      <div class="map-status" data-status hidden></div>
      <div class="map-card" data-card hidden></div>
      <div class="map-draw" data-draw hidden>
        <p class="map-hint" data-hint>Tap the map at each corner of the field, then tap Finish.</p>
        <div class="map-draw-bar"><button type="button" class="map-chip" data-cancel>Cancel</button><button type="button" class="map-chip" data-undo disabled aria-label="Undo the last point">Undo</button><span class="map-count" data-count>0 points</span><button type="button" class="map-chip go" data-finish disabled>Finish</button></div>
      </div>
      <div class="map-jump" data-jump></div>
    </div>
    ${target ? html`<div class="btn-col" style="margin-top:12px"><button type="button" class="btn" data-drawnew>${raw(icon("plus"))}Draw a field on the map</button>${soilView && canWrite(space.role, "waters") ? html`<button type="button" class="btn secondary" data-water hidden>${raw(icon("water"))}Mark a drain, river or well</button>` : ""}</div>` : ""}
    <div class="section" data-list></div></div>`);
  const $ = (s) => body.querySelector(s);
  let map = null, L = null, fieldLayer = null, labelLayer = null, drawLayer = null, photo = null, growth = null;
  let fields = [], places = [], waters = [], selected = null, full = false, waterLayer = null, soil = false, need = store.get("fl-need") || "p";
  let units = [], stock = new Map(); // groups and mobs, and which field each is in (A #28)
  const gps = { watch: null, fix: null, dot: null, ring: null, follow: false, err: "" };
  const draw = { on: false, pts: [], editing: null, water: null };

  const load = async () => {
    fields = []; places = [];
    for (const l of sources) { try { (await listRecords(l.id, "fields")).forEach((f) => fields.push({ ...f, ledger: l })); } catch (e) { /* no access */ } }
    if (space) { try { places = await listRecords(space.id, "places"); } catch (e) { places = []; } }
    if (soilView) { try { waters = await listRecords(space.id, "waters"); } catch (e) { waters = []; } }
    units = farm ? await stockUnits(farm.ledgers).catch(() => []) : [];
    stock = matchStock(fields, units);
  };
  const colOf = (f) => (soil ? NEED[needOf(f, need)][0] : lineOf(f));
  const headline = (f) => fieldHeadline(stock.get(f.id) || []);
  const farmPlace = () => places.find((p) => p.id === "farm" || p.kind === "farm");
  const status = (t) => { const s = $("[data-status]"); s.textContent = t || ""; s.hidden = !t; };

  // ---------- list under the map ----------
  const paintList = () => {
    const box = $("[data-list]");
    if (!fields.length) { box.replaceChildren(el(emptyState({ iconName: "map", title: "No fields yet", body: target ? "Tap “Draw a field on the map” and trace the field's edge on the satellite photo — the acres are worked out for you." : "Fields your farm adds show here." }))); return; }
    const total = fields.reduce((s, f) => s + (Number(f.acreage) || 0), 0);
    box.replaceChildren(el(html`<div>${groupLabel("Fields", `${num(total, 1)} acres`)}<div class="list">${fields.map((f) => html`<button type="button" class="row" data-f="${f.id}"><span class="tile" style="background:${colOf(f)};color:#12301c">${raw(icon("map"))}</span><span class="main"><span class="primary">${f.name}</span><span class="secondary">${[f.type || "", headline(f)].filter(Boolean).join(" · ")}${f.polygon?.length > 2 ? "" : " · not drawn on the map yet"}</span></span><span class="value">${num(Number(f.acreage) || 0, 1)} <span class="t-callout ink-2">ac</span></span></button>`)}</div></div>`));
    box.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { const f = fields.find((x) => x.id === b.dataset.f); if (f.polygon?.length > 2 && map) { jumpField(f); $("[data-wrap]").scrollIntoView({ behavior: "smooth", block: "start" }); } else fieldSheet(f); }));
  };

  // ---------- map drawing ----------
  const paintFields = () => {
    if (!map) return; fieldLayer.clearLayers();
    for (const f of fields) if (f.polygon && f.polygon.length > 2) {
      const st = soil ? needOf(f, need) : null; const col = colOf(f);
      const ll = f.polygon.map((x) => [x.lat, x.lng]); const on = selected === f.id;
      L.polygon(ll, { color: "#000", weight: 8, opacity: 0.35, fill: false, interactive: false }).addTo(fieldLayer);
      const p = L.polygon(ll, { color: col, weight: on ? 5 : 4, fillColor: col, fillOpacity: soil ? (st === "none" ? 0.18 : on ? 0.65 : 0.45) : on ? 0.5 : 0.08 }).addTo(fieldLayer);
      const hl = soil ? (isGrass(f) || st !== "none" ? (need === "ph" ? PH_WORD[st] : NEED[st][1]) : "Ploughed") : headline(f);
      p.bindTooltip(`${esc(f.name)}${hl ? `<br><span class="fl-head">${esc(hl)}</span>` : ""}`, { permanent: true, direction: "center", className: "fl-field-label" });
      p.on("click", (e) => { L.DomEvent.stopPropagation(e); if (!draw.on) select(f.id); });
    }
    paintEdges(); paintCard(); paintWater();
  };
  // ---------- soil view: the strips to stay out of, and the key ----------
  const paintWater = () => {
    if (!map || !waterLayer) return; waterLayer.clearLayers(); const bar = $("[data-soilbar]");
    bar.hidden = !soil || draw.on || !!selected; if (!soil) return;
    body.querySelectorAll("[data-need]").forEach((b) => b.classList.toggle("on", b.dataset.need === need));
    const has = ["low", "right", "plenty", "none"].filter((k) => fields.some((f) => f.polygon?.length > 2 && needOf(f, need) === k));
    $("[data-key]").replaceChildren(...has.map((k) => el(html`<span><i style="background:${NEED[k][0]}"></i>${need === "ph" ? PH_WORD[k] : NEED[k][1]}</span>`)), ...(waters.length ? [el(html`<span><i class="strip"></i>Stay out</span>`)] : []));
    const day = spreadOn("slurry", todayStr()); const on = day.open ? day : spreadOn("slurry", day.until);
    for (const w of waters) {
      const k = WATERS[w.kind]; const pts = (w.line || []).map((x) => [x.lat, x.lng]); if (!k || !pts.length) continue; const m = backFrom(w, on);
      const open = () => { if (!draw.on) waterSheet(w, null, m); };
      if (k.point || pts.length < 2) { L.circle(pts[0], { radius: m, color: "#FF4D3D", weight: 2, fillColor: "#FF4D3D", fillOpacity: 0.3 }).addTo(waterLayer).on("click", open); L.circleMarker(pts[0], { radius: 6, color: "#fff", weight: 2, fillColor: "#1473E6", fillOpacity: 1 }).addTo(waterLayer).on("click", open); continue; }
      L.polyline(pts, { color: "#FF4D3D", weight: Math.max(6, stripPx(m, pts[0][0], map.getZoom())), opacity: 0.38, lineCap: "round", lineJoin: "round" }).addTo(waterLayer).on("click", open);
      L.polyline(pts, { color: "#1473E6", weight: 4, interactive: false }).addTo(waterLayer);
    }
    const far = [...new Set(waters.map((w) => WATERS[w.kind]?.name && `${backFrom(w, on)} m from a ${{ drain: "drain", river: "river", lake: "lough", well: "well", supply: "public supply", sink: "swallow hole" }[w.kind]}${w.steep ? " on steep ground" : ""}`).filter(Boolean))];
    status(draw.on ? "" : far.length ? `Slurry stays ${far.join(", ")}${day.open ? "" : ", from 1 February"}.` : "");
  };
  function waterSheet(w, line, m) { // a new one (line), or one that's been tapped
    const can = canWrite(space.role, "waters"); const k = w ? WATERS[w.kind] : WATERS[draw.water];
    const b = el(html`<form novalidate><p class="sheet-lead">${w ? `Slurry and manure stay ${m} m back` : k.name}</p><div class="form-group">${textField({ name: "name", label: "Name", value: w?.name || "", placeholder: "e.g. bottom sheugh", optional: true })}</div>${k.buffer ? html`<h2 class="group-label" style="margin-top:16px">Slope of the ground beside it</h2>${segmented("steep", [{ value: "", label: "Under 15%" }, { value: "1", label: "Over 15%" }], w?.steep ? "1" : "")}<p class="hint">15% is about 1 m of fall in every 7 m. ${k.buffer === "lake" ? "Slurry stays 20 m back. That goes up to 30 m on steep ground, in February, and from 30 September to 15 October." : "Slurry stays 10 m back. That goes up to 15 m on steep ground, in February, and from 30 September to 15 October. With a dribble bar or trailing shoe, on ground under 10%, it can be 3 m (5 m on those dates)."} Fertiliser stays ${FERT_BACK[k.buffer][0]} m back, or ${FERT_BACK[k.buffer][1]} m on steep ground.</p>` : ""}${w && can ? html`<button type="button" class="text-btn danger" data-del style="margin-top:12px">Take it off the map</button>` : ""}</form>`);
    const fm = wireForm(b); const btn = el(html`<button type="button" class="btn">Save</button>`); const sh = openSheet({ title: w ? w.name || k.name : "Save it on the map", body: b, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done" });
    if (!can) b.querySelectorAll("input").forEach((x) => (x.disabled = true));
    const kind = draw.water; btn.onclick = () => { const v = fm.values(); const set = { name: v.name, ...(k.buffer ? { steep: v.steep === "1" } : {}) }; if (w) updateRecord(space.id, "waters", w, set); else addRecord(space.id, "waters", { kind, line, ...set }); sh.close(true, { force: true }); toast("Saved on the map"); refresh(); };
    const del = b.querySelector("[data-del]"); if (del) del.onclick = () => { softDelete(space.id, "waters", w.id); sh.close(true, { force: true }); toast("Taken off the map", { action: "Undo", duration: 6000, onAction: () => { restore(space.id, "waters", w.id); refresh(); } }); refresh(); };
  }
  function pickWater() {
    const b = el(html`<div><div class="list">${Object.entries(WATERS).map(([k, x]) => html`<button type="button" class="row no-lead" data-k="${k}"><span class="main"><span class="primary">${x.name}</span><span class="secondary">${x.point ? "Tap the spot" : "Tap along it"}</span></span><span class="chev">${raw(icon("chevron"))}</span></button>`)}</div><p class="hint">The app shades the strip where slurry and manure can't go.</p></div>`);
    const sh = openSheet({ title: "What is it?", body: b }); b.querySelectorAll("[data-k]").forEach((x) => (x.onclick = () => { sh.close(true, { force: true }); setTimeout(() => startDraw(null, x.dataset.k), 250); }));
  }
  const paintEdges = () => {
    labelLayer.clearLayers(); const f = fields.find((x) => x.id === selected); if (!f || draw.on) return;
    for (const s of fieldSides(f.polygon).sides) L.marker(s.mid, { interactive: false, keyboard: false, icon: L.divIcon({ className: "edge-lbl", html: `<span>${mFmt(s.len)}</span>`, iconSize: [0, 0] }) }).addTo(labelLayer);
  };
  const select = (id) => { selected = id; paintFields(); };
  const paintCard = () => {
    const card = $("[data-card]"); const f = fields.find((x) => x.id === selected);
    if (!f || draw.on) { card.hidden = true; return; }
    const round = fieldSides(f.polygon).perimeter; const can = canWrite(f.ledger.role, "fields");
    card.replaceChildren(el(html`<div class="map-card-in"><span class="fc-swatch" style="background:${colOf(f)}"></span><span class="fc-text"><b>${f.name}</b><span>${num(Number(f.acreage) || 0, 1)} ac${round ? ` · ${mFmt(round)} round` : ""} · ${f.type || ""}${!soil && headline(f) ? ` · ${headline(f)}` : ""}</span></span>
      ${soil ? html`<button type="button" class="map-chip go" data-plan>Plan</button>` : can ? html`<button type="button" class="map-chip" data-redraw>Redraw</button><button type="button" class="map-chip go" data-edit>Edit</button>` : html`<button type="button" class="map-chip" data-edit>Details</button>`}<button type="button" class="map-x" data-close aria-label="Close">×</button></div>`));
    card.hidden = false;
    card.querySelector("[data-close]").onclick = () => select(null);
    const ed = card.querySelector("[data-edit]"); if (ed) ed.onclick = () => fieldSheet(f); const pl = card.querySelector("[data-plan]"); if (pl) pl.onclick = () => openPlan(f);
    const rd = card.querySelector("[data-redraw]"); if (rd) rd.onclick = () => startDraw(f);
  };
  async function openPlan(f) { const [{ openField }, d] = await Promise.all([import("./field-plan.js"), loadPayment(farm, todayStr())]); openField(d, f.id, () => refresh()); }
  const jumpField = (f) => { map.fitBounds(f.polygon.map((x) => [x.lat, x.lng]), { padding: [30, 30], maxZoom: 18 }); select(f.id); };
  const paintJump = () => {
    const bar = $("[data-jump]"); const drawn = fields.filter((f) => f.polygon?.length > 2);
    const farmP = farmPlace();
    bar.replaceChildren(el(html`<div class="map-jump-in">
      <button type="button" class="map-chip me" data-j="me"><span class="me-dot"></span>Me</button>
      ${farmP || postcode ? html`<button type="button" class="map-chip" data-j="farm">Farm</button>` : ""}
      ${places.filter((p) => p !== farmP).map((p) => html`<button type="button" class="map-chip" data-j="place" data-id="${p.id}">${p.name}</button>`)}
      ${drawn.length > 1 ? html`<button type="button" class="map-chip" data-j="all">All fields</button>` : ""}
      ${drawn.map((f) => html`<button type="button" class="map-chip fchip" data-j="field" data-id="${f.id}" style="--fc:${colOf(f)}">${f.name}</button>`)}
      ${space ? html`<button type="button" class="map-chip" data-j="places">${raw(icon("plus"))}Places</button>` : ""}</div>`));
    bar.onclick = (e) => {
      const b = e.target.closest("[data-j]"); if (!b || !map) return; const k = b.dataset.j;
      if (k === "me") startGps(true);
      if (k === "farm") goFarm(true);
      if (k === "place") { const p = places.find((x) => x.id === b.dataset.id); if (p) map.setView([p.lat, p.lng], p.zoom || 16); }
      if (k === "all") map.fitBounds(drawn.flatMap((f) => f.polygon.map((x) => [x.lat, x.lng])), { padding: [30, 30], maxZoom: 17 });
      if (k === "field") jumpField(fields.find((f) => f.id === b.dataset.id));
      if (k === "places") placesSheet();
    };
  };

  // ---------- where the map starts: Farm place → postcode → whole of NI ----------
  async function goFarm(animate) {
    const p = farmPlace();
    if (p && (!postcode || p.source !== "postcode" || p.postcode === postcode)) { map.setView([p.lat, p.lng], p.zoom || 16, { animate }); return true; }
    if (postcode) {
      const hit = await geocodePostcode(postcode, store);
      if (hit) {
        map.setView([hit.lat, hit.lng], 16, { animate });
        if (space && canWrite(space.role, "places") && navigator.onLine !== false) {
          const data = { name: "Farm", kind: "farm", lat: hit.lat, lng: hit.lng, zoom: 16, source: "postcode", postcode };
          if (p) updateRecord(space.id, "places", p, data, { history: false }); else addRecord(space.id, "places", data, "farm");
          setTimeout(async () => { await load(); paintJump(); }, 200);
        }
        return true;
      }
      if (animate) toast("Couldn't find that postcode — check it in Settings → Farm details.");
    }
    return false;
  }

  // ---------- GPS ----------
  function startGps(follow) {
    gps.follow = follow;
    if (!navigator.geolocation) { status("This phone can't share its location."); return; }
    if (gps.fix) { map.setView([gps.fix.lat, gps.fix.lng], Math.max(map.getZoom(), 17)); gps.follow = false; }
    if (gps.watch != null) return;
    status("Finding you…");
    gps.watch = navigator.geolocation.watchPosition((pos) => {
      gps.fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
      const ll = [gps.fix.lat, gps.fix.lng];
      if (gps.ring) gps.ring.setLatLng(ll).setRadius(gps.fix.acc); else gps.ring = L.circle(ll, { radius: gps.fix.acc, color: "#2E7DF6", weight: 1, fillColor: "#2E7DF6", fillOpacity: 0.12, interactive: false }).addTo(map);
      if (gps.dot) gps.dot.setLatLng(ll); else gps.dot = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#2E7DF6", fillOpacity: 1, interactive: false }).addTo(map);
      if (gps.follow) { map.setView(ll, Math.max(map.getZoom(), 17)); gps.follow = false; }
      status(`You are here (±${Math.round(gps.fix.acc)} m)`);
    }, (err) => {
      status(err.code === 1 ? "Location is blocked. Allow it in Settings › Privacy › Location Services for Safari." : "Couldn't get a GPS fix. Try outside, away from buildings.");
      stopGps();
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  function stopGps() { if (gps.watch != null) { try { navigator.geolocation.clearWatch(gps.watch); } catch (e) { /* ignore */ } } gps.watch = null; }

  // ---------- grass growth ----------
  function setMode(mode) {
    store.set("fl-imagery", mode); soil = mode === "soil"; const wb = $("[data-water]"); if (wb) wb.hidden = !soil;
    body.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
    if (mode === "growth") {
      if (!growth) {
        // Layer names are this Copernicus account's (checked 28 Oct 2026): our own colouring runs
        // on TRUE-COLOR-S2L2A (needs Sentinel-2 L2A for the cloud mask); if that ever fails, fall
        // back to the account's ready-made NDVI layer (as v9 did).
        const to = new Date(), from = new Date(Date.now() - 60 * 864e5); const d = (x) => x.toISOString().slice(0, 10);
        const make = (own) => L.tileLayer.wms(CDSE_WMS, { layers: own ? "TRUE-COLOR-S2L2A" : "NDVI", format: "image/png", transparent: true, tileSize: 512, maxZoom: 20, uppercase: true, time: `${d(from)}/${d(to)}`, maxcc: 30, priority: "mostRecent", showlogo: false, ...(own ? { evalscript: btoa(GROWTH_SCRIPT) } : {}), opacity: 0.7, zIndex: 1, attribution: "Contains modified Copernicus Sentinel data" });
        let own = true; growth = make(true);
        const onErr = () => {
          if (own && store.get("fl-imagery") === "growth") { own = false; map.removeLayer(growth); growth = make(false); growth.on("tileerror", onErr2); growth.addTo(map); return; }
        };
        const onErr2 = () => status("Couldn't load grass growth. Check your signal, or switch back to Photo.");
        growth.on("tileerror", onErr);
      }
      growth.addTo(map); status("Grass growth: newest clear satellite pass in the last 60 days. Brown = bare, green = strong, white = cloud.");
    } else { if (growth && map.hasLayer(growth)) map.removeLayer(growth); status(""); }
    paintFields(); paintList(); paintJump();
  }

  // ---------- full screen ----------
  function setFull(on) {
    full = on; const w = $("[data-wrap]");
    w.classList.toggle("map-full", on); document.documentElement.classList.toggle("map-is-full", on);
    const b = $("[data-full]"); b.querySelector("span").textContent = on ? "Exit full screen" : "Full screen";
    setTimeout(() => map && map.invalidateSize(true), 60);
  }

  // ---------- drawing a field ----------
  function startDraw(editing = null, water = null) {
    if (!map) return; draw.on = true; draw.pts = []; draw.editing = editing; draw.water = water; select(null); status("");
    $("[data-draw]").hidden = false; $("[data-hint]").textContent = water ? (WATERS[water].point ? "Tap the spot, then Finish." : "Tap along the water from one end to the other, then Finish.") : editing ? `Redrawing ${editing.name}: tap each corner, then Finish.` : "Tap the map at each corner of the field, then tap Finish. Zoom in for a tight line.";
    map.doubleClickZoom.disable(); draw.autoFull = !full; if (!full) setFull(true); paintDraw();
    setTimeout(() => drawableView(editing), 90); // after full screen has resized the map
  }
  /** Draw mode opens where you can draw: the field being redrawn, else the farm, at field zoom. */
  async function drawableView(editing) {
    if (!map) return;
    if (editing && editing.polygon?.length > 2) { map.fitBounds(editing.polygon.map((x) => [x.lat, x.lng]), { padding: [40, 40], maxZoom: 18 }); return; }
    if (map.getZoom() >= 16) return; // already close in: leave the view the farmer chose
    const drawnF = fields.filter((f) => f.polygon?.length > 2);
    if (await goFarm(true)) { if (map.getZoom() < 17) map.setZoom(17); return; }
    if (gps.fix) { map.setView([gps.fix.lat, gps.fix.lng], 17); return; }
    if (drawnF.length) { map.fitBounds(drawnF.flatMap((f) => f.polygon.map((x) => [x.lat, x.lng])), { padding: [30, 30], maxZoom: 17 }); return; }
    $("[data-hint]").textContent = "Add your postcode in Settings → Farm details so the map opens on your farm. For now, zoom in on the field, then tap its corners.";
  }
  function stopDraw() { draw.on = false; draw.pts = []; draw.editing = null; draw.water = null; drawLayer.clearLayers(); $("[data-draw]").hidden = true; map.doubleClickZoom.enable(); if (draw.autoFull && full) setFull(false); draw.autoFull = false; paintFields(); }
  function paintDraw() {
    drawLayer.clearLayers();
    draw.pts.forEach((p) => L.circleMarker(p, { radius: 6, color: "#fff", weight: 2, fillColor: "#A8432F", fillOpacity: 1 }).addTo(drawLayer));
    if (draw.water && draw.pts.length >= 2) L.polyline(draw.pts, { color: "#1473E6", weight: 4 }).addTo(drawLayer);
    if (!draw.water && draw.pts.length >= 2) L.polygon(draw.pts, { color: "#A8432F", weight: 2, dashArray: "6,6", fillOpacity: 0.15 }).addTo(drawLayer);
    const n = draw.pts.length; const least = draw.water ? (WATERS[draw.water].point ? 1 : 2) : 3; const ac = !draw.water && n >= 3 ? areaAcres(draw.pts.map(([lat, lng]) => ({ lat, lng }))) : 0;
    $("[data-count]").textContent = ac ? `${n} pts · ${num(ac, 2)} ac` : `${n} point${n === 1 ? "" : "s"}`;
    $("[data-undo]").disabled = !n; $("[data-finish]").disabled = n < least;
  }
  $("[data-undo]").onclick = () => { draw.pts.pop(); paintDraw(); };
  $("[data-cancel]").onclick = () => stopDraw();
  $("[data-finish]").onclick = () => {
    if (draw.water) { const line = draw.pts.map(([lat, lng]) => ({ lat, lng })); const k = draw.water; stopDraw(); draw.water = k; waterSheet(null, line); draw.water = null; return; }
    const poly = draw.pts.map(([lat, lng]) => ({ lat, lng })); const acres = Math.round(areaAcres(poly) * 100) / 100; const f = draw.editing;
    stopDraw();
    if (f) { updateRecord(f.ledger.id, "fields", f, { polygon: poly, acreage: acres }); toast(`${f.name} redrawn · ${num(acres, 2)} acres`); refresh(f.id); }
    else fieldSheet(null, { polygon: poly, acreage: acres });
  };

  // ---------- sheets ----------
  function fieldSheet(f = null, drawn = null) {
    const can = f ? canWrite(f.ledger.role, "fields") : !!target;
    const acres = drawn ? drawn.acreage : f?.acreage ?? "";
    const b = el(html`<form novalidate><div class="form-group">${textField({ name: "name", label: "Field name", value: f?.name || "", autofocus: !f })}${textField({ name: "acreage", label: "Acres", value: acres, inputmode: "decimal" })}${selectField({ name: "type", label: "Use", value: f?.type || "Grazing", options: USES.map((u) => ({ value: u, label: u })) })}${textField({ name: "description", label: "Notes", value: f?.description || "", optional: true })}</div>
      ${drawn ? html`<p class="hint">Worked out from the boundary you drew: ${num(drawn.acreage, 2)} acres. Change it if your maps say different.</p>` : f && f.polygon?.length > 2 ? html`<p class="hint">Drawn boundary: about ${num(areaAcres(f.polygon) || 0, 2)} acres.</p>` : can ? html`<p class="hint">Not on the map yet — use “Draw boundary” to trace it.</p>` : ""}
      ${units.length ? html`<h2 class="group-label" style="margin-top:20px">In this field</h2><div class="form-group" data-stock>${units.map((u) => { const inF = f && (stock.get(f.id) || []).includes(u); const other = !inF && fields.find((x) => x.id !== f?.id && (stock.get(x.id) || []).includes(u)); return checkRow(`u:${u.key}`, `${u.name} · ${headWord(u.type, u.n)}`, !!inF, other ? `Now in ${other.name}` : u.ledger.name); })}</div><p class="hint">Tick the groups and mobs grazing here. The map shows the head count on the field.</p>` : ""}
      ${f && soilView ? html`<div class="btn-col" style="margin-top:16px"><button type="button" class="btn secondary" data-plan>${raw(icon("document"))}Soil result and plan</button></div>` : ""}
      ${f && can ? html`<div class="btn-col" style="margin-top:16px"><button type="button" class="btn secondary" data-redraw>${f.polygon?.length > 2 ? "Redraw boundary on the map" : "Draw boundary on the map"}</button><button type="button" class="btn secondary" style="color:var(--late)" data-del>${raw(icon("trash"))}Delete this field</button></div>` : ""}</form>`);
    if (!can) b.querySelectorAll("input,select").forEach((i) => (i.disabled = true));
    const btn = el(html`<button type="button" class="btn">Save field</button>`);
    const fm = wireForm(b); const miss = () => (fm.values().name ? null : "Add the field name to save");
    fm.onChange(() => guardButton(btn, "Save field", miss)); guardButton(btn, "Save field", miss);
    const start = JSON.stringify(fm.values());
    const sh = openSheet({ title: f ? f.name : "New field", body: b, footer: can ? btn : null, cancelText: can ? "Cancel" : "Done", isDirty: () => (!f && !!drawn) || JSON.stringify(fm.values()) !== start, discardTitle: "Discard this field?" });
    btn.onclick = () => {
      if (miss()) return; const v = fm.values(); const data = { name: v.name, acreage: parseFloat(v.acreage) || 0, type: v.type, description: v.description };
      if (drawn) data.polygon = drawn.polygon;
      let id = f?.id; if (f) updateRecord(f.ledger.id, "fields", f, data); else id = addRecord(target.id, "fields", data);
      for (const u of units) { // link / unlink groups and mobs to this field
        const on = v[`u:${u.key}`]; if (on === undefined) continue;
        const was = f && (stock.get(f.id) || []).includes(u);
        if (on && !was) setUnitField(u, id); else if (!on && was) setUnitField(u, null);
      }
      sh.close(true, { force: true }); toast("Field saved"); refresh(id);
    };
    const pb = b.querySelector("[data-plan]"); if (pb) pb.onclick = () => { sh.close(true, { force: true }); setTimeout(() => openPlan(f), 300); };
    const rd = b.querySelector("[data-redraw]"); if (rd) rd.onclick = () => { sh.close(true, { force: true }); setTimeout(() => startDraw(f), 250); };
    const del = b.querySelector("[data-del]");
    if (del) del.onclick = async () => {
      if (!(await confirmSheet({ title: `Delete ${f.name}?`, body: "The field and its boundary come off the map. You can undo straight after, or bring it back from Recently deleted for 30 days.", confirm: "Delete field", danger: true }))) return;
      softDelete(f.ledger.id, "fields", f.id); sh.close(true, { force: true }); selected = null;
      toast(`${f.name} deleted`, { action: "Undo", duration: 6000, onAction: () => { restore(f.ledger.id, "fields", f.id); refresh(f.id); } }); refresh();
    };
  }
  function placesSheet() {
    const can = space && canWrite(space.role, "places");
    const fp = farmPlace();
    const b = el(html`<div><p class="hint" style="margin:0 4px 12px">Saved places show as buttons on the map. “Farm” starts at your postcode${postcode ? ` (${postcode})` : ""}. Stand in the yard and tap “Set Farm to where I am” to make it exact.</p>
      <div class="list">${places.length ? places.map((p) => html`<div class="row"><span class="main"><span class="primary">${p.name}</span><span class="secondary">${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}${p.source === "postcode" ? " · from postcode" : ""}</span></span>${can ? html`<button type="button" class="map-chip" data-delp="${p.id}" aria-label="Delete ${p.name}">${raw(icon("trash"))}</button>` : ""}</div>`) : html`<div class="row"><span class="main"><span class="secondary">No places saved yet.</span></span></div>`}</div>
      ${can ? html`<div class="form-group" style="margin-top:16px">${textField({ name: "name", label: "Place name", placeholder: "e.g. out-farm, mart, shed" })}</div>
      <div class="btn-col" style="margin-top:12px"><button type="button" class="btn" data-save="centre">Save the middle of the map</button><button type="button" class="btn secondary" data-save="gps">Save where I am (GPS)</button><button type="button" class="btn secondary" data-farmgps>${fp ? "Set Farm to where I am" : "Set Farm to where I am"}</button></div>` : ""}</div>`);
    const sh = openSheet({ title: "Map places", body: b });
    const fm = can ? wireForm(b) : null;
    const save = (name, lat, lng, id, extra = {}) => {
      const data = { name, lat, lng, zoom: Math.max(map.getZoom(), 16), ...extra };
      const old = id && places.find((p) => p.id === id);
      if (old) updateRecord(space.id, "places", old, data, { history: false }); else addRecord(space.id, "places", data, id || undefined);
      sh.close(true, { force: true }); toast(`${name} saved`); refresh();
    };
    const here = (cb) => { if (!navigator.geolocation) { toast("This phone can't share its location."); return; } toast("Finding you…"); navigator.geolocation.getCurrentPosition((p) => cb(p.coords.latitude, p.coords.longitude), () => toast("Couldn't get your location. Allow location for Farm Ledger."), { enableHighAccuracy: true, timeout: 20000 }); };
    b.addEventListener("click", async (e) => {
      const s = e.target.closest("[data-save]"); const d = e.target.closest("[data-delp]");
      if (s) { const name = fm.values().name.trim(); if (!name) { toast("Give the place a name first."); return; } if (s.dataset.save === "gps") here((la, ln) => save(name, la, ln)); else { const c = map.getCenter(); save(name, c.lat, c.lng); } }
      if (e.target.closest("[data-farmgps]")) here((la, ln) => save("Farm", la, ln, fp ? fp.id : "farm", { kind: "farm", source: "gps" }));
      if (d) { const p = places.find((x) => x.id === d.dataset.delp); if (p && (await confirmSheet({ title: `Delete ${p.name}?`, confirm: "Delete", danger: true }))) { softDelete(space.id, "places", p.id); sh.close(true, { force: true }); toast(`${p.name} deleted`, { action: "Undo", onAction: () => { restore(space.id, "places", p.id); refresh(); } }); refresh(); } }
    });
  }
  async function refresh(focusId) { await new Promise((r) => setTimeout(r, 80)); await load(); paintList(); paintJump(); paintFields(); if (focusId) { const f = fields.find((x) => x.id === focusId); if (f && f.polygon?.length > 2) jumpField(f); } }

  await load(); paintList();
  const wa = $("[data-water]"); if (wa) wa.onclick = pickWater;
  body.querySelectorAll("[data-need]").forEach((b) => (b.onclick = () => { need = b.dataset.need; store.set("fl-need", need); select(null); paintList(); paintJump(); }));
  const dn = $("[data-drawnew]"); if (dn) dn.onclick = () => startDraw(null);
  $("[data-full]").onclick = () => setFull(!full);
  body.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => map && setMode(b.dataset.mode)));

  const mounted = async () => {
    try {
      L = await loadLeaflet(); const box = $("[data-map]"); if (!box.isConnected) return;
      map = L.map(box, { zoomControl: true, attributionControl: false, tap: true }).setView(NI_CENTRE, 9);
      // Map credits sit behind a small "i" under the zoom buttons, so they never cover the chips.
      const Info = L.Control.extend({ options: { position: "topleft" }, onAdd() {
        const b = L.DomUtil.create("button", "map-info"); b.type = "button"; b.setAttribute("aria-label", "Map credits"); b.textContent = "i";
        L.DomEvent.disableClickPropagation(b);
        b.onclick = () => { const on = $("[data-status]").dataset.credits === "1"; $("[data-status]").dataset.credits = on ? "" : "1"; status(on ? "" : `Satellite photo: Esri, Maxar, Earthstar Geographics.${store.get("fl-imagery") === "growth" ? " Grass growth contains modified Copernicus Sentinel data." : ""} Map: Leaflet.`); };
        return b;
      } });
      new Info().addTo(map);
      photo = L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 20, maxNativeZoom: 19, attribution: "Tiles &copy; Esri" }).addTo(map);
      L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 20, maxNativeZoom: 19, opacity: 0.9, zIndex: 2 }).addTo(map);
      L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 20, maxNativeZoom: 19, zIndex: 2 }).addTo(map);
      fieldLayer = L.layerGroup().addTo(map); waterLayer = L.layerGroup().addTo(map); labelLayer = L.layerGroup().addTo(map); drawLayer = L.layerGroup().addTo(map);
      map.on("click", (e) => { if (draw.on) { if (map.getZoom() < 14) { toast("Zoom in on the field first (pinch or +), then tap its corners."); return; } if (draw.water && WATERS[draw.water].point) draw.pts = []; draw.pts.push([e.latlng.lat, e.latlng.lng]); paintDraw(); } else if (selected) select(null); });
      map.on("zoomend", () => { if (soil && !draw.on) paintWater(); });
      paintFields(); paintJump();
      const drawn = fields.filter((f) => f.polygon?.length > 2);
      if (!(await goFarm(false)) && drawn.length) map.fitBounds(drawn.flatMap((f) => f.polygon.map((x) => [x.lat, x.lng])), { padding: [24, 24], maxZoom: 17 });
      const was = store.get("fl-imagery"); if (was === "growth" || (was === "soil" && soilView)) setMode(was);
    } catch (e) { console.error(e); $("[data-map]").replaceChildren(el(html`<div class="center t-callout ink-2" style="padding:40px 16px">The map couldn't load. Your fields are listed below.</div>`)); }
  };
  const destroy = () => { stopGps(); document.documentElement.classList.remove("map-is-full"); if (map) map.remove(); };
  return { el: body, title: "Map", fab: null, mounted, destroy }; // the big "Draw a field" button does the + job here
}
