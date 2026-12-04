# Laying hens for small flocks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the layers ledger's screens with a simple small-flock ledger — Today · Eggs · Hens · Money · More — built around a 30-second daily egg count, egg sales and customers, and cost a dozen.

**Architecture:** Same ledger type (`layers`) and folder (`app/js/sectors/layers/`), so existing ledgers open the new screens. New pure model files (`model/hens.js`, `model/store.js`, `model/sales.js`, `model/money.js`, `model/alerts.js` rewritten) with unit tests; new screens read them through the existing `data.js` snapshot. Kept from the old ledger: `model/flock.js` (hatch/age/alive helpers), `model/content.js` (rules), `model/health.js` (`salmonella`, `eggWithheld`, `withdrawalDates`), `flows/common.js`, `flows/health.js` (`treatSheet`, `salmSheet`). Everything else in the folder is deleted once nothing imports it.

**Tech Stack:** Vanilla ES modules PWA, `html`/`el` templating (`core/html.js`, `ui/dom.js`), records service (`services/records.js`), Firestore offline / in-memory test backend, `node --test` unit tests, Playwright e2e via `tests/e2e/harness.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-03-small-flock-layers-design.md`

## Global Constraints

- Ledger type stays `"layers"`; no data is deleted; old collections stay listed in `sectors/registry.js`.
- Size bands: **small** under 50 hens; **medium** 50–349; **large** 350 and over. Band = most hens alive on any day in the last 365 days across the ledger's flocks, unless `settings.sizeBand` is set by hand.
- Rules (reuse `model/content.js` `RULES`): bird register count 1 June for medium and large; ungraded eggs ≤ 28 days from lay (medium); EMI registration, egg stamping and Salmonella (first test weeks 22–26, then every 15 weeks) for large only.
- Store: sell-by warning when the oldest egg in the store is more than **21 days** from lay; best-before 28 days.
- Replace-the-flock note when lay % has been under `settings.replaceBelow` (default **65**) for **28** days.
- Money (prices, sales £, owing, cost a dozen, profit) only for roles where `canRead(role, "finance")`; workers record eggs and deaths only and never see a £ figure. Egg prices live in a finance record `id: "egg-prices"`, kind `"prices"` (never a money entry).
- A sale writes one `finance` revenue entry on the sale date (`category: "Eggs"`, `paid: true|false`, `paidOn`), plus an `eggSales` record (eggs count, no £) so the store balances for every role. Mark paid changes only `paid`/`paidOn`.
- The egg store counts only from `settings.storeFrom = { date, eggs }` (set the first time the new Today opens on a ledger that already has days; a new ledger starts at its creation date with 0).
- Keep `app/board-feed.js` / Morning Board compatibility (no change to it).
- Run `node tools/gen-asset-list.mjs` after app changes; unit tests: `node --test tests/unit/*.test.mjs tests/rules/model.test.mjs`.

## Review Focus

1. **The same day logged twice** (eggs edited later, or a death added after the eggs) must update that day's `days` record, never add a second one — test in Task 2.
2. **Selling more eggs than the store holds** (store started late, or eggs not logged) must not show a negative store — show 0 and "store count may be out" — test in Task 2.
3. **A flock with every hen gone, or no hens yet** — lay % is `null`, never a division by zero or `Infinity` — test in Task 1.
4. **A worker** must see no £ anywhere: Today, Eggs, Hens, More, the farm Overview headline — test in Task 4 and Task 8 (e2e).
5. **A flock with no hatch date or age at placing** — age shows "—", band, lay % and store still work — test in Task 1.

---

### Task 1: Hens model — hens alive, lay %, size band

**Files:**
- Create: `app/js/sectors/layers/model/hens.js`
- Test: `tests/unit/layers-hens.test.mjs`

**Interfaces:**
- Consumes: `aliveAt(c, f, date, { end })`, `weekOfAge(f, date)`, `daysFor(c, flockId)` from `model/flock.js` (c = `{ data, today }`).
- Produces:
  - `liveFlocks(c, date = c.today) -> flock[]` — placed on/before `date`, no `depopDate` before it, sorted by `placedDate`.
  - `hensNow(c, date = c.today) -> number` — sum of `aliveAt(c, f, date, { end: true })` over `liveFlocks`.
  - `layOn(c, f, date) -> number|null` — `eggsTotal ÷ aliveAt(c, f, date)` × 100 for that day's record, `null` if no record or 0 hens.
  - `layAvg(c, f, from, to) -> number|null` — mean of non-null `layOn` over the dates.
  - `layTrend(c, today = c.today) -> { now, before, drop }` — 7-day average to today vs the 7 days before, all live flocks together (eggs ÷ hens); `drop = before - now` (points) or `null`.
  - `BANDS = { small: { max: 49, label: "Under 50 hens" }, medium: { max: 349, label: "50 to 349 hens" }, large: { label: "350 hens or more" } }`
  - `sizeBand(c, override = c.s?.sizeBand) -> { key: "small"|"medium"|"large", most: number, byHand: boolean }`.

- [ ] **Step 1: Write the failing tests** in `tests/unit/layers-hens.test.mjs`: a 120-hen flock placed 60 days ago (`ageAtPlacement: 18`), days with `eggsTotal` 96 and `dead` 1 on some days. Assert: `hensNow` = 120 − total dead; `layOn` for a day = eggs ÷ hens alive at the start of that day × 100; `layOn` with no day record → `null`; `layOn` when the flock has 0 hens → `null`; `layTrend` gives `drop` 10 when the last 7 days average 70% and the 7 before 80%; `sizeBand` → `"medium"` for 120 hens, `"large"` when the flock had 400 hens 200 days ago and 300 now (most in the year), `"small"` for 30, and `{ key: "large", byHand: true }` with override `"large"`; a flock with no `hatchDate` and no `ageAtPlacement` → `weekOfAge` is not required for `hensNow`/`layOn` to work (assert both still return numbers).
- [ ] **Step 2: Run** `node --test tests/unit/layers-hens.test.mjs` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `model/hens.js` with the signatures above. `sizeBand` steps day by day over the last 365 days (or since the first flock was placed) taking `max(hensNow)`.
- [ ] **Step 4: Run** the test — expect PASS.
- [ ] **Step 5: Commit** `git add app/js/sectors/layers/model/hens.js tests/unit/layers-hens.test.mjs && git commit -m "Layers: hens alive, lay %, size band"`

### Task 2: Day log, egg store and sales — model and saving

**Files:**
- Create: `app/js/sectors/layers/model/store.js`, `app/js/sectors/layers/model/sales.js`, `app/js/sectors/layers/save.js`
- Modify: `app/js/sectors/registry.js` (layers collections: add `"eggSales"`, `"customers"`)
- Test: `tests/unit/layers-store.test.mjs`

**Interfaces:**
- Records:
  - `days` (existing): `{ houseId, flockId, date, eggsTotal, dead, culled, deaths: [{ n, cause }], cracked?, usedHome?, note?, byName }`.
  - `eggSales` (new, no £): `{ date, kind: "sale"|"honesty"|"used", eggs, customerId?, financeId?, byName }`.
  - `customers` (new, no £): `{ name, phone?, note?, usualEggs?, orderDay? (0–6) }`.
  - finance `id "egg-prices"`: `{ kind: "prices", category: "Egg prices", perDozen, byCustomer: { [customerId]: perDozen } }`.
  - finance sale: `{ kind: "revenue", category: "Eggs", amount, date, paid, paidOn?, customerId?, eggs, eggSaleId, source: "eggSale" }`.
- Produces (model, pure):
  - `storeOf(c) -> { eggs, dozens, oldestLay|null, sellBy|null, over: boolean, short: boolean }` — FIFO lots by lay date from `c.s.storeFrom` (opening eggs dated `storeFrom.date`) plus each day's `eggsTotal − cracked − usedHome`, minus `eggSales` eggs oldest-first; `short` true when sales exceed what was logged (eggs clamped to 0). `sellBy = oldestLay + 21`, `over = today > sellBy`.
  - `owing(finance) -> { total, byCustomer: Map<customerId|"none", number>, entries }` — unpaid `source: "eggSale"` entries.
  - `priceFor(prices, customerId) -> number|null` — customer price, else `perDozen`.
  - `EGG_UNITS = { egg: 1, half: 6, dozen: 12, tray: 30 }`.
- Produces (saving, `save.js`, each wrapped with `asAction` like `actions.js`):
  - `saveDay(snap, { flockId, date, eggs, cracked, usedHome, note })` — updates that flock's `days` record for `date` if one exists, else adds one (with `houseId`, `alive`, `wk` as `actions.js` does).
  - `addDeath(snap, { flockId, date, n, cause })` — merges into the same day record (`dead`, `deaths[]`).
  - `saveSale(snap, { date, customerId, eggs, amount, paid, kind = "sale" })` — writes `eggSales` and, only if `canRead(role,"finance")`, the finance entry linked both ways.
  - `markPaid(snap, financeEntry, date)`; `saveCustomer(snap, v, old)`; `saveEggPrices(snap, { perDozen, byCustomer })`; `setStoreFrom(snap, { date, eggs })` (settings meta).
- Consumes: Task 1 `liveFlocks`.

- [ ] **Step 1: Write failing tests** in `tests/unit/layers-store.test.mjs`: store from `{ date: D0, eggs: 24 }`, then two days of 100 eggs (5 cracked on day 2) and sales of 60 and 30 → `eggs` 129, `oldestLay` = day 1 (opening lot used first), `dozens` 10.75; a day 25 days ago still in store → `over: true`, `sellBy` = lay + 21; sales of 500 with 100 logged → `eggs` 0 and `short: true`; `owing` sums only unpaid `eggSale` entries and groups by customer; `priceFor` prefers the customer's price.
- [ ] **Step 2: Run** `node --test tests/unit/layers-store.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** `model/store.js` and `model/sales.js` to the signatures; add `"eggSales", "customers"` to the layers list in `registry.js`.
- [ ] **Step 4: Implement** `save.js` to the signatures (records written with `addRecord`/`updateRecord`, `clean()` and `me()` as in `actions.js`).
- [ ] **Step 5: Add a test** (same file) that `saveDay` twice for one flock and date leaves one `days` record with the second count — run it on the in-memory backend the way `tests/unit/` sector tests already do (see `layers-money.test.mjs` for how records are faked); if saving can't be unit-tested there, cover it in Task 8's e2e instead and note it.
- [ ] **Step 6: Run** all unit tests — expect PASS. **Commit** "Layers: egg store, sales, customers, day log saving".

### Task 3: Money and alerts model

**Files:**
- Create: `app/js/sectors/layers/model/money.js`
- Rewrite: `app/js/sectors/layers/model/alerts.js`, `app/js/sectors/layers/model/duties.js`
- Test: `tests/unit/layers-hens-money.test.mjs`

**Interfaces:**
- Produces:
  - `moneyFor(c, from, to) -> { sold, costs, dozens, costPerDozen|null, pricePerDozen|null, profit, owing }` — `sold` = Eggs revenue in range; `costs` = expense entries in range (all categories); `dozens` = eggs collected ÷ 12; `pricePerDozen` = sold ÷ dozens sold (from those entries' `eggs`).
  - `flockShare(c, f, from, to) -> { costs, sold, profit }` — costs with `flockId` go to that flock; the rest shared by hen numbers (as old `model/eggs.js` `birdShare`).
  - `layerAlerts(c) -> alert[]` (same shape the overview expects today: `{ key, level: "late"|"due"|"info", title, body, href }`): lay drop ≥ 5 points (`layTrend`), deaths ≥ 3 in a day or > 2% of hens in 7 days, store `over`, eggs withheld (`eggWithheld`) — only alerts that apply to the band.
  - `todayTasks(c) -> task[]` (same shape as now): bird register count (medium/large, from `RULES.inventories`), Salmonella sample due (large, `salmonella(c, f)`), regular customer orders on their `orderDay`, replace-the-flock note (`replaceBelow`, 28 days).
- Consumes: Tasks 1–2.

- [ ] **Step 1: Failing tests:** `moneyFor` over a month with £600 egg sales (50 dozen) and £180 feed + £40 other, 120 dozen collected → `costPerDozen` 1.83 (2 dp), `pricePerDozen` 12.00, `profit` 380; `layerAlerts` for a small band never includes Salmonella or register items; a large band 30 weeks old with no sample → Salmonella task present; a lay drop from 80% to 72% → a `"due"` alert; 4 deaths today in a 120-hen flock → alert; lay under 65% for 28 days → replace note, for 20 days → none.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** "Layers: money, alerts and jobs for small flocks".

### Task 4: Module, tabs, Today screen and the daily log

**Files:**
- Rewrite: `app/js/sectors/layers/index.js` (tabs, screen map, routes, moreRows, headline, alerts, tasks), `app/js/sectors/layers/quick-add.js`
- Create: `app/js/sectors/layers/screens/today.js`, `app/js/sectors/layers/flows/day.js`
- Rewrite: `app/js/sectors/layers/today-money.js` (`layersMoneyCard(snap)` using `moneyFor` and `sectors/money-card.js` `moneyCard`: lines Eggs sold / Cost a dozen / Profit, this month)
- Modify: `app/js/sectors/layers/model/settings.js` (defaults `replaceBelow: 65`, `boxEggs: 12`, `sizeBand: null`, `storeFrom: null`)

**Interfaces:**
- Tabs: `today` "Today" (icon today), `eggs` "Eggs" (layers), `hens` "Hens" (chart), `money` "Money" (money; roles owner/manager/accountant), `more`. Accountant: Money · More.
- Today (per spec sketch): one number box per live flock (`input[name="eggs-<flockId>"]`, Save button `data-save-day`), "+ a death" (`data-death`), "+ a note"; folded extras (cracked, used at home); lay % with the drop line only when `layTrend.drop ≥ 5`; store line (`storeOf`); for money roles: owed line (`owing`) and `layersMoneyCard`; jobs from `todayTasks`. When the ledger has older `days` and no `storeFrom`, a one-time card "How many eggs are in the store now?" calls `setStoreFrom`.
- Quick add (+ button): Eggs today · A death · Sell eggs (money roles) · A note.
- headline: `{ value: eggs today, unit: "eggs", line: "<lay>% laying · <n> in the store" }`; no £ for any role.

- [ ] **Step 1:** Rewrite `index.js` and settings defaults; screens map `{ today, eggs, hens, money }` (placeholder screens for eggs/hens/money returning a title only, filled in Tasks 5–7).
- [ ] **Step 2:** Build `flows/day.js` (`dayLog(snap, flock)` sheet: eggs, cracked, used at home, note; `deathSheet(snap, flock)`: number + cause from `DEATH_CAUSES`) using `flows/common.js` `entrySheet`, `numField`, `chipsField`, and Task 2 `saveDay`/`addDeath`.
- [ ] **Step 3:** Build `screens/today.js` with `liveScreen` (as `screens/houses.js` does).
- [ ] **Step 4:** Browser check in the preview at phone size: log 96 eggs, add a death, edit the eggs to 98 — one day record, Today shows 98. Worker role: no £ line on Today.
- [ ] **Step 5:** `node tools/gen-asset-list.mjs`; unit tests pass; **commit** "Layers: Today and the daily egg log".

### Task 5: Eggs tab — store, sell eggs, customers, honesty box

**Files:**
- Create: `app/js/sectors/layers/screens/eggs.js` (replaces the old one), `app/js/sectors/layers/flows/sale.js`, `app/js/sectors/layers/flows/customer.js`

**Interfaces:**
- Consumes: Task 2 model and `save.js`.
- Eggs tab sections: Store (eggs, dozens, oldest lay + sell by, warning), Sell eggs button, Owed to you (list, "Mark paid" `data-paid`), Customers (list, add), Honesty box takings button. Workers see the Store only.
- `saleSheet(snap, { customerId })`: customer chips ("Farm gate" = none) + quantity with unit chips (`EGG_UNITS`), price filled from `priceFor` × quantity, "Paid now" / "Owing" segmented, date. Warns (doesn't block) when quantity > store.
- `honestySheet(snap)`: £ counted, eggs taken from the stand.
- `customerSheet(snap, old)`: name, phone, usual order (eggs + weekday), their price (written to `egg-prices`).

- [ ] **Step 1:** Build the screen and sheets.
- [ ] **Step 2:** Browser check: sell 2 dozen on credit to a customer → Owed shows £; Mark paid clears it; store drops by 24; honesty box takings add to Eggs sold.
- [ ] **Step 3:** Commit "Layers: Eggs tab — store, sales, customers, honesty box".

### Task 6: Hens tab — flocks, deaths, medicines, health dates

**Files:**
- Create: `app/js/sectors/layers/screens/hens.js`, `app/js/sectors/layers/flows/flock.js`

**Interfaces:**
- Consumes: Task 1, `model/flock.js`, `flows/health.js` `treatSheet` (medicines with egg withdrawal) and `salmSheet` (large band only), `model/health.js` `salmonella`, `eggWithheld`.
- Hens tab: each flock card (name, breed, hens now, age in weeks or "—", lay % this week, simple 12-week lay line — reuse `ui/chart`-style inline SVG as other sectors do), Add a flock; Deaths (last 30 days, by cause); Medicines (list + Record a treatment → `treatSheet`, with "eggs withheld until …" line); Health dates only for the band (bird register count, Salmonella samples); replace-the-flock note.
- `flockSheet(snap, old)`: name, breed (text), hens placed, date placed, age at placing (weeks, optional), house (auto-created "Hen house" when none). With more than one flock, the card shows its money share (`flockShare`) for money roles.

- [ ] **Step 1:** Build. **Step 2:** Browser check: add a flock of 30 → band small, no Salmonella or register dates; set band by hand to large → Salmonella card appears. **Step 3:** Commit "Layers: Hens tab".

### Task 7: Money tab, settings, More, tools and onboarding

**Files:**
- Create: `app/js/sectors/layers/screens/money.js` (replaces), `app/js/sectors/layers/screens/settings.js` (replaces)
- Modify: `app/js/sectors/layers/screens/tools.js` (keep `space` and `dusk` only), `app/js/sectors/tool-links.js` (layers map: today → none; hens → space; more → dusk), `app/js/sectors/meta.js` (layers setup: Poultry register no. (optional), "How many laying hens?" number, System chips), `app/js/screens/onboard.js` `makeStarterRecords` (layers: one house "Hen house" + a flock with the hens count placed today, when given)

**Interfaces:**
- Money tab (money roles; accountant tab too): This month / Last month / This flock segmented → `moneyFor`; cards Eggs sold, Costs, Cost a dozen, Price a dozen, Profit, Owed; list of entries (existing `openMoneyEntry` to edit); Add money in or out (`openMoneySheet` with ledger); optional feed bags on feed entries (`bags`, `bagKg` default 20) giving kg feed a dozen.
- Settings: size band (Worked out / set by hand: small, medium, large), replace-below %, egg box size, "grade eggs by size" (off by default; when on, Task 5's sale sheet shows small / medium / large / very large counts saved on the `eggSales` record as `sizes`), default price a dozen (money roles), customers' prices link, store count reset (`setStoreFrom`), region.
- More rows: Settings, Tools, (money roles) Money.

- [ ] **Step 1:** Build. **Step 2:** Browser check money and settings at phone and laptop size. **Step 3:** Commit "Layers: Money, settings, More, tools, onboarding".

### Task 8: Remove the old ledger's screens; tests and test farm

**Files:**
- Delete (once `grep -rn` shows no imports): old `screens/` except `today, eggs, hens, money, settings, tools, live`; old `flows/` except `common, health, day, sale, customer, flock`; `model/` files no longer imported (`cards, controller, lion, logs, registers, standards, statement, house, eggs` — check each); `screens/import.js` etc.
- Rewrite: `tests/e2e/layers-seed.mjs` (a 120-hen free-range flock placed 30 weeks ago, 40 days of egg logs ~85%, 2 deaths, three customers — Corner Café 10 dozen Fridays at £2.80, Mrs Kelly 1 dozen, Farm gate — one sale owing), `tests/e2e/layers-flows.test.mjs`, `tests/e2e/layers-shots.test.mjs`
- Modify: `tests/e2e/wave2a.test.mjs` (drop or rewrite its layers case), `tests/e2e/tools-here.test.mjs` and `tests/e2e/money-cards.test.mjs` (layers screens list), delete `tests/unit/layers-model.test.mjs` / `layers-money.test.mjs` cases for deleted files (keep any for kept files).

- [ ] **Step 1:** Delete unused files; `node --check` every remaining layers file; app loads in the preview with no console errors.
- [ ] **Step 2:** e2e `layers-flows`: log eggs in under three taps (fill + Save), add a death, edit the day (one record), sell on credit, mark paid, worker sees no £ (Today, Eggs, Hens, More), band small hides Salmonella, store never negative after over-selling.
- [ ] **Step 3:** e2e `layers-shots`: Today, Eggs, Hens, Money at 390 px, light and dark.
- [ ] **Step 4:** Full suite: unit + every e2e file (re-run singly any file that fails in a crowded run). All pass. **Commit** "Layers: small-flock ledger — remove the old screens; tests".
- [ ] **Step 5:** Publish to FL Test (preview) only; the live app waits for Tom.
