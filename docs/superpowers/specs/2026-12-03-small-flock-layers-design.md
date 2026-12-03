# Laying hens ledger — redesign for small flocks

Date: 3 December 2026 · Status: ready for Tom to approve (checked by a reviewer)

## Why

The current layers ledger (design/14-layers.md, `app/js/sectors/layers/`) was designed for large
contract units: daily house sheets against breed curves, packer statement reconciliation, Lion Code
and RSPCA checklists, controller imports, depopulation modelling. Tom asked friends who run a large
hen house what Farm Ledger could do for them. Their answer: nothing — the egg company's shared
spreadsheet already covers production, grading, pay, deaths and lay %, and they struggle with nothing
it doesn't cover. Large units already have their system. Asking them to re-type it is worthless.

Small flocks have no egg company doing the sums. Tom chose to redesign the ledger for them and
felt the old one was "very complicated". The new ledger must be simple first.

## Who it's for

Farms with roughly **30 to 3,000 laying hens**, mostly free range, where one person spends a few
minutes a day on the hens and sells the eggs themselves: farm gate, honesty box, local shops and
cafés, markets, regular customers on order. Often the hens sit alongside cattle or sheep on the same
farm (Farm Ledger's whole-farm view already handles that). Tom agreed this picture.

## Goals

1. **Log a day in under 30 seconds.** Eggs collected and any deaths — the two numbers that matter
   every day. Everything else is optional.
2. **Know where the eggs went and who owes money.** Sales to customers, by the tray or dozen, paid
   or owing.
3. **Know whether the hens pay.** Cost of a dozen (feed, pullets, other costs) against the price
   eggs sell for; profit this month and over the flock's life.
4. **Spot trouble early** without studying charts: lay dropping, a run of deaths, eggs in the store
   getting near their sell-by.
5. **Only the rules that apply to this farm's size.** A 40-hen flock sees almost no paperwork; a
   1,500-hen flock sees what it legally needs.

## Non-goals (dropped from the old ledger)

Breed-curve charts and hen-housed curves; packer collections, statements and the reconciler; Lion
Code, RSPCA and inspection checklists; controller (house computer) imports; water/temperature/
feed-per-bird logging; red-mite trap maps; lighting programmes; depop decision maths; weekly KPI
tables; uniformity and feather scoring; egg weight grading by size beyond an optional simple mix.

## Anti-goals (would make it a failure even if it works)

- Asking for the same number twice, or for a number the farmer doesn't naturally have.
- More than three taps to log the day.
- Screens that look like paperwork for a big unit — if a 40-hen farmer opens a tab and feels it
  isn't for them, it has failed.
- Rules that don't apply to the farm's size showing up as warnings.

## Approaches considered

1. **Replace the current ledger with a simple one — chosen.** One "Laying hens" ledger type rebuilt
   around the small flock; the parts that still fit (houses, flocks, daily records, deaths,
   medicines, feed and money, the bird-flu banner) are reused underneath, the rest removed. Nobody
   real uses the large-unit version, so nothing is lost.
2. A separate "Small flock" type next to the current one — keeps the big-unit version but makes a
   farmer guess between two egg ledgers and doubles maintenance. Rejected.
3. A "simple mode" switch on the current ledger — least work, but the complexity stays one tap
   away and in settings; it would still feel like the old ledger. Rejected.

## The design

### Size bands (decided once, at setup, from the hen count; changes with the count)

| Band | Hens | What the ledger asks for |
|---|---|---|
| Small | under 50 | Eggs, deaths, sales, money. Rules: keep medicine records; bird flu housing orders. |
| Medium | 50–349 | As above, plus the NI Bird Register count (1 June). Ungraded eggs: farm gate, door to door or local market within 28 days of lay — not shops, honesty boxes away from the farm or vending machines. |
| Large | 350 and over | As above, plus Egg Marketing Inspectorate registration, egg stamping, and the Salmonella testing schedule (first test 22–26 weeks, then every 15 weeks). |

The rule values already exist and are sourced in `app/js/sectors/layers/model/content.js`
(`RULES.emi`, `RULES.ungraded`, `RULES.salmonella`, `RULES.inventories`) — reuse them. Where the
small-flock rules differ by UK region (stamping at local markets under 50 hens in GB, for example),
the builder confirms with DAERA guidance and marks anything unconfirmed as such, as the app does
elsewhere. NI is the first region.

### Tabs

**Today · Eggs · Hens · Money · More** (accountant: Money · More, as now).

### Today

```
Laying hens                       Wed 3 Dec
┌──────────────────────────────────────────┐
│  Eggs today            [ 212 ]  [ Save ] │  ← one big number box; deaths is a small "+ a death"
│  + a death   + a note                    │
└──────────────────────────────────────────┘
 Laying  78%   ▼ down from 84% last week     ← only shows a warning when it matters
 In the store  31 dozen · oldest laid 25 Nov (sell by 23 Dec)
 Owed to you   £46 · 3 customers
┌ Money this month ────────────────────────┐
│ Eggs sold      £612                       │
│ Cost a dozen   £1.42                      │
│ Profit         £238                       │
└───────────────────────────────────────────┘
 To do: Salmonella sample due by 12 Dec (only for 350+ hens)
```

- One flock is the common case; with more than one flock (or house) the box becomes one row per
  flock, still one number each.
- "+ a death" records number and an optional cause (short list). "+ a note" for anything else.
- Optional extras, folded away: cracked/dirty eggs, eggs used at home or given away.
- Lay % = eggs ÷ hens alive. Hens alive = hens placed − deaths − hens sold/culled.

### Eggs

- **Store:** eggs in hand by lay date — collected minus sold, used, cracked. Shows dozens and the
  oldest lay date with its sell-by (21 days from lay for sale to consumers; best-before 28 days),
  warning when eggs pass 21 days.
- **Sell eggs:** customer (or "farm gate / honesty box" with no name), quantity in eggs, half
  dozens, dozens or trays of 30, price, paid now or owing. Quick buttons for the regular customers.
- **Customers:** name, usual order and price, what they owe; "mark paid" clears it. A regular order
  (e.g. "Corner Café, 10 dozen every Friday") can remind on the day.
- **Honesty box:** a takings entry (£ counted, eggs taken from the stand) so stock still balances.
- Optional simple size mix (small / medium / large / very large) per sale if the farmer grades by
  eye — off by default.

### Hens

- **Flocks:** name, breed, hens placed, date placed and age at placing (so the age in weeks is
  known), house. Lay % over the flock's life as one simple line chart, no breed curve.
- **Deaths and culls** list. Hens sold or moved.
- **Medicines** (the existing medicine record, with egg withdrawal: eggs from treated hens can't
  be sold until the date shows) — required at every size.
- **Health dates** (only when they apply): Salmonella samples for 350+, bird register count for
  50+, vaccination dates if the farmer bought vaccinated pullets.
- **Replace the flock?** A plain-words note when lay has been under a farmer-set level (default
  65%) for four weeks: "Laying 61% for a month — about £x a week less than at the peak."

### Money

- **Eggs sold** comes from Sell eggs (so it is never typed twice); feed, pullets and other costs
  are ordinary Money entries (existing money sheet, VAT as elsewhere).
- **Cost a dozen** = this month's costs ÷ dozens collected. **Price a dozen** = average from sales.
  **Profit** = sales − costs. This month, last month, the flock so far.
- Feed bags: an optional "bags of feed" field on a feed entry (bag size, default 20 kg) so feed a
  dozen in kg can show; never required.
- The Today money card uses the shared margin card (`sectors/money-card.js`).

### More

People, photos, fix a mistake, settings (hen count band, region, egg box size, default price,
customer list), Tools. Tools kept: space check (hens per house and per hectare of range) and
pop-hole dusk time. Others dropped with their screens.

## What happens to the old ledger and its data

- Existing layers ledgers keep all their records. The new screens read what maps: houses, flocks,
  daily records (eggs and deaths), medicines, money. Records with no screen any more
  (packer statements, mite scores, controller imports, …) stay stored and can still be seen and
  exported through More → Fix a mistake / Export, so nothing is lost.
- The collections list in `sectors/registry.js` keeps the old names until a farm deletes its
  ledger, so deleting still removes everything.
- `board-feed.js` / Morning Board compatibility must be kept in every build (standing rule).

## Decided by Tom

- Target farm and size range as above; option 1 (replace, not a second type).
- Simplicity over completeness.
- **Workers record eggs and deaths only.** Sales, prices, customers' balances, honesty-box takings
  and every money figure (Owed to you, the Today money card, cost a dozen, profit) are for the
  owner, manager and accountant, as money is everywhere else in the app. Workers' Today shows the
  egg box, deaths, lay % and the store count; the Sell eggs and Customers screens and the money lines
  aren't shown to them. No change to the security rules. Letting workers record sales can be added
  later without redoing anything.

## My calls (Tom can overrule)

- **Sales on credit count as income on the day of the sale**, like an invoice: the sale writes one
  `finance` revenue entry straight away with a paid/owing flag; "mark paid" only changes the flag and
  the date paid. Nothing is counted twice, and the whole-farm money, VAT and accountant views (which
  all read `finance`) see the sale once. Eggs are zero-rated for VAT. "Owed to you" is the unpaid
  entries.
- **The size band comes from the most hens held in the last 12 months across the ledger's flocks**
  (hens placed, less deaths and hens sold, day by day). Using the most in a year stops a flock
  near 350 flipping between bands as hens die. The farmer can set the band by hand in settings
  (for example a holding that keeps hens in two ledgers); a hand-set band is shown as such.
- **Old layers data isn't counted into the new store or sales.** Existing records stay stored and
  viewable (see below), but the egg store starts from an "eggs in the store now" count the first
  time the new ledger is opened, and sales start from then. Nobody real uses the old version, so
  migrating its packer collections and farm-gate stock isn't worth the risk of wrong numbers.
- **Money is for the whole ledger first.** Cost a dozen and profit on Today and Money are for all
  the flocks together. With more than one flock, the Hens tab shows each flock's share, splitting
  costs not tied to a flock by hen numbers (as `model/eggs.js` `birdShare` does now).
- Tabs, the Today layout and the size bands as above.
- Sale quantities in eggs/half-dozens/dozens/trays; the store counted in eggs, shown in dozens.
- 21-day sell-by warning, 65% "replace the flock" level (changeable in settings).
- Size grading off by default.
- NI first; other regions follow the app's existing region rules.

## Left to the builder

- How the new screens reuse the existing layers model code vs. new small modules.
- Exact wording, empty states and the demo/test seed (a 120-hen farm-gate flock with three regular
  customers is a good default).
- Test plan: unit tests for lay %, store balance, cost a dozen, size bands; browser tests for the
  30-second daily log, a sale on credit and marking it paid.
