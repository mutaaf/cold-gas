---
id: 0454
title: The Show's gas Daily is decided by the hold from the tap, not by half a percent of nitrogen
status: proposed
priority: P1
size: S
lens: engagement
created: 2026-12-08
pr:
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

## Acceptance criteria
- [ ] `gas-show` (or its replacement) is decided by a choice: held from the tap and let go-and-slid land on opposite sides.
- [ ] No rounded gas value within 1 point of the bar holds more than 15 % of the n 150 population.
- [ ] Its reach at n 150 is stated in `src/daily.js`, and the floor it is held to is the one the ticket agreed.

## Test plan
`tests/unit/daily-reach.test.js`, `tests/unit/daily.test.js` (a held and a let-go flight on opposite sides).

## Out of scope
The other nine Dailies.
