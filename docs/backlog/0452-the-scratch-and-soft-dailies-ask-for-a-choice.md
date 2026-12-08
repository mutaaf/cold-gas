---
id: 0452
title: The Show's scratch Daily and the Wall's soft Daily ask a careful thumb for a choice, not what the computer already does
status: ready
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

## Critic (2026-12-08 09:40): sharpened, the gas day too, and set to ready P1
Today (2026-12-08) is the gas day, and the bar #622 set doesn't separate a choice. It splits one cluster on a rounding.
`airPct` is rounded (`src/sim/judge.js:223`), and "more than 26 %" (`src/daily.js:65`) meets 27 and misses 26.

On the n 150 thumb Show population (seed 12345, `docs/critique/2026-12-08-0940/stick.out.txt`), gas left is:

| gas left | flights | result |
|---|---|---|
| 25 % | 5 | miss |
| 26 % | 50 | miss |
| 27 % | 49 | met |
| 28 % | 5 | met |
| 32 % | 35 | met |
| 33 % | 6 | met |

So **99 of 150 (66 %)** flights sit at 26–27 %, and a flight's result there is decided by about half a percent of
nitrogen, not by the hold the hint names. The miss line tells a 26 to "hold the pad from the tap", while a 27 that flew
the same way reads "Daily ✓ complete".

No plain gas bar fixes it:
- 28+ meets 46/150 (31 %), but it sits next to the 49 flights at 27 %.
- 29+ meets 41/150 (27 %), which is under the floor.

So the gas day needs a choice-shaped goal like the other two, not another bar.

On production, a first-visit newcomer who only did what the pad said met today's day on their first run. That was
390×844 touch with `coldgas_howto='new'`: "THE SHOW · OVER THE ROW · Stuck it 86.7 · **Daily ✓ complete · streak 1**"
(`docs/critique/2026-12-08-0940/follow/99-sheet.jpg`). The title showed only "DAILY · DEC 8 · THE SHOW"
(`follow/00-title.jpg`).

Added criteria:
- [ ] `gas-show` too: 30–70 % at n 150, and no rounded gas value within 1 point of the bar holds more than 15 % of the
      population. The day's result is decided by the choice its hint names, not by the rounding.
- [ ] A one-thumb Show flight that let go and slid, and one held from the tap, land on opposite sides of the day
      (`tests/unit/daily.test.js`).
