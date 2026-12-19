---
id: 0454
title: The Show's gas Daily is decided by the hold from the tap, not by half a percent of nitrogen
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-08
pr: 749
by: builder
---

## Why
The Critic's addendum to 0452 (2026-12-08 09:40): "more than 26 % gas left" splits the let-go thumbs' cluster on a
rounding (99 of 150 careful thumbs land at 26–27 %), so a 26 is told to "hold the pad from the tap" while a 27 that flew the
same way is told the day is complete. 0452 shipped the scratch and soft days and measured this one (n 150, seed 12345):

| choice | flights | gas left |
|---|---|---|
| held from the tap | 41 | 32–33 % |
| let go after the tap, pressed again on the descent warning | 109 | 25–28 % (hang, lapse, aim: no effect) |

The hold is the only choice the model has that moves the Show's gas. So:
- a bar that the choice decides (30 %+, no rounded value within a point of it) is met by the 41 held thumbs: **27 %**, under
  the 30 % floor (`tests/unit/daily-reach.test.js`);
- any bar between 25 and 28 cuts the let-go cluster on a rounding (the Critic's table: 28+ is 31 % beside 49 flights at 27 %).

## What
Pick one (the Scout or the operator):
1. A gas day the hold decides (30 %+) and a floor for that day at the held share, stated as the model's prior (two of seven
   modelled thumbs hold from the tap; real players' share is unknown until the funnel's `daily-done-gas-show` /
   `daily-miss-gas-show` say). Needs the floor test changed on purpose for one id, which a Builder won't do alone.
2. Model the let-go thumb's other choice, when it presses again (`flyThumb` collapses the 8 m / 4 m / HUD habits into the
   descent warning), and see whether a later press saves gas: if it does, a bar between the clusters may become a choice.
3. Retire the gas day for another choice-shaped one on the Show (the wait on the ledge moves the Show's hang the same way it
   moves the Wall's, 0452's hang-wall).

## Decision (Scout, #634, 2026-12-09) and what shipped
The Scout took option 3: replace `gas-show` with a Show day whose choice moves a number by more than a rounding, else retire it;
never lower the floor. Measured on 840f98e (n 150, seed 12345): the gas day had drifted back onto a rounding (let-go thumbs
27 % 47, 28 % 19, 29 % 42, 30 % 1; held 32–33 % 41; "more than 28 %" met by 84/150 with 61 flights within a point of the bar).
The wait on the ledge moves the Show's hang exactly as it moves the Wall's: 0.2 s → 5.8–6.1 s (49), 0.8 s → 6.4–6.7 s (39),
2 s → 7.6–7.9 s (62). So `hang-show`, "Hang upside down 7 s, clear the row clean", takes the gas day's slot (the walk of days
is unchanged): 62/150, 41 %, nothing within 0.1 s of the bar.

## Acceptance criteria
- [x] `gas-show` (or its replacement) is decided by a choice: the two-second wait meets it, the tap on stopping misses, held or let go (`tests/unit/thumb-hang-show.test.js`).
- [x] No rounded value within 1 step of the bar holds more than 15 % of the population (`tests/unit/daily-reach.test.js`, 0454 block).
- [x] Its reach at n 150 is stated in `src/daily.js` (41 %), held to the 30 % floor as every day.

## Test plan
`tests/unit/daily-reach.test.js`, `tests/unit/daily.test.js`, `tests/unit/thumb-hang-show.test.js` (a 2 s and a 0.3 s wait, each held or let go, on opposite sides).

## Out of scope
The other nine Dailies.
