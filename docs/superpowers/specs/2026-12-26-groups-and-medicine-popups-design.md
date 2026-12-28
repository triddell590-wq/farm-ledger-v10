# Groups list, group page and one-screen medicine pop-ups

Date: 26 December 2026 · Status: agreed (Tom picked "A, simple list" after seeing the drawings)

## Why
Tom: key information "clearly and simply" and "easily distinguishable", detail only when tapped into, and even
then "well ordered, relevant and easy to read"; pop-ups are "clumsy", e.g. scrolling to record a medicine.

## Approaches
- **A, simple list (picked):** one row a group. Reads straight down, long names fit, works with 15 groups.
- B, tiles: more colour, harder to scan as groups are added.

## Groups (beef)
- Row: colour bar for the kind, name, kind and place, head count, **one** flag. First that applies: over BCRS age,
  over the spaces, at 8 weeks or less, feed not set (only on farms that set feed), nothing to do.
- Tapping a row opens `#/l/<lid>/groups/<id>`: BCRS age, feed, money (only for people who can see it), then
  the cattle, then Treat / Weigh / Move. Feed and money as small tables: each animal, whole group.
- The all-groups feed cost is one row under the list.

## Medicine pop-ups (every ledger)
- Same order and words: who, medicine, reason, batch and withdrawal, dose, More details, Save.
- "More details" holds what is optional or already filled in, and says what's in it while closed. Anything a save needs is
  never hidden in there. The withdrawal end date stays in view above Save.
- Nothing about the treatment is chosen until the person chooses it: no reason, medicine, rate, route or
  withdrawal of nought. Filling in from the medicine store after a medicine is picked is fine.
- Batch and withdrawal come straight after the medicine, not below a long list of doses.

## Stage 2: every other pop-up
- Same shape: what a save can stop on is in view; short boxes sit in pairs; optional or already filled-in fields go
  under More details (Date, VAT, House checks and time where that is all it holds), which says what's inside.
- Counts are one row you can type into. Lists of choices are dropdowns; two or three short choices stay as buttons.
- Weaning asks for the date, room and reason before the litters. Contract pig deaths keep the photo in view.
- The broiler check no longer saves a humidity of 60% that nobody read.
- Lists of cattle or rooms to pick from still scroll (stage 3).

## What is saved
No change to what is saved, except that a route or egg withdrawal nobody entered is no longer made up.

## Stage 3: Today, the lists and the + menu
- Every ledger's first screen runs: warnings, jobs, the season's figures, money. Two exceptions: dairy keeps the
  milk-out-of-the-tank board first, and broilers keep the house cards (they hold the AM/PM checks) above the job list.
- The + menu shows the few entries for the screen, then everything else under headings.
- The + button steps aside while reading down and is back on the way up, at the top and at the end.
- A list row has one key figure and at most one warning (beef cattle can show their light and a withdrawal). What
  came off the rows is on the animal's, batch's or mob's own page; pig batch feed money moved to the batch page.
- Dairy Groups and sheep Feeding work like beef Groups: a row a group, then a page with feed and money.
- An overdue sow shows days past her due date (it showed days in pig).

## Total so far on a group's page (28 Dec)
- Beef, dairy and sheep group pages show meal, silage and cost for the whole group: this month, and since it was first
  fed. Workers see the weights, not the money. Still "feed used": never added to money out.
- `totalFrom` on the feed group moves the start (a new batch in the same shed); nothing is deleted.
- Changed prices are kept in `priceLog` beside the prices (finance only), so days already fed keep their price. The
  Feed prices form asks when new prices start.
- Stopping a group's feed ends the ration (`stopped`) and keeps the days fed. Moves record `fromGroups`, so a group
  keeps the feed eaten there by cattle that have since moved; moves before 28 Dec did not record it.
