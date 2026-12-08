---
id: 0452
title: The Show's scratch Daily and the Wall's soft Daily ask a careful thumb for a choice, not what the computer already does
status: proposed
priority: P1
size: M
lens: engagement
created: 2026-12-08
pr:
by: builder
---

## Why
0200 re-set the gas and stick days, but two of the ten Dailies can't be fixed by moving a bar, because they measure what a
careful one-thumb player doesn't choose (`node scripts/daily-reach.mjs 150`, seed 12345, on d9f2435):
- `scratch-show` "Clear the row without a scratch": 150/150. Every clean flight over the row has `damagePct` 0; a scratch
  only comes with `contact`, which already fails the "clear the row" half.
- `soft-wall` "Touch down at 2.6 ft/s or softer": 134/150. LAND's computer sets the Wall down at 0.8 or 0.9 m/s
  (`facts.sink`, rounded to 0.1) wherever the thumb is; nothing the thumb does moves it across 0.8.
Each comes up about one day in ten, and on those days the streak counts a run nobody chose anything in (0198's finding).

## What
Give each day a goal a thumb's choice moves, in `src/daily.js` (and `ios/.../ColdGasClient/Daily.swift` to match), e.g.
the scratch day as a close clean pass ("under 2 m over the roofs, no scratch": the skim day's let-go, a tighter bar) or a
landing that also keeps a hard number; the soft day on the Wall's mark or the hang's wait, whatever the population shows a
choice moves. Measure with `daily-reach.mjs 150`; keep the day's words honest about what it asks.

## Acceptance criteria
- [ ] `daily-reach` n 150: both met by 30–70 % of the careful one-thumb population.
- [ ] `tests/unit/daily-reach.test.js`: `GIFTS` is empty (the ceiling holds every objective).
- [ ] A one-thumb flight held from the tap and never slid misses both, and each miss line names the choice in the pad's words.
- [ ] Title card and results line fit at 390×844 and 320 px wide.

## Test plan
`tests/unit/daily-reach.test.js` (GIFTS emptied); `tests/unit/daily.test.js` (held flight misses, the miss names the choice).

## Out of scope
The other eight Dailies (0200 set gas and stick; the rest sit 31–73 %).
