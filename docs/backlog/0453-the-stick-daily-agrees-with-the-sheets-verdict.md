---
id: 0453
title: The Wall's "Stick it" Daily never tells a flight the sheet called "Stuck it" or "Perfect 10" that it missed
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-08
pr: 630
by: critic
---

## Why
0200 (#622) raised `stick-wall` from 84+ to 94+ (`src/daily.js:66`) and kept the words "Stick it: score 94+". But the
sheet's own verdict says "Stuck it" from 84 and "Perfect 10" from 92 (`src/sim/judge.js:210-211`). So on a stick day the
game says "you stuck it" and "you didn't stick it" about the same flight, on the same sheet.

Measured on main `b3ae4a3` (= production `index-e2X3MsV0.js`). The careful one-thumb Wall population is
`scripts/lib/daily-reach.mjs` `cards('thumb', 'wall', 150, 12345)`, and the probe is
`docs/critique/2026-12-08-0940/stick.mjs.txt` (output in `stick.out.txt`):

| sheet verdict | "Stick it" met | missed |
|---|---|---|
| Perfect 10 | 67 | **23** (totals 93.0–93.7) |
| Stuck it | 0 | **60** (e.g. 91.7: "91.7, need 94") |

That's **83 of 150 (55 %)** flights whose sheet says they stuck it, told by the Daily line under it that they didn't.
Every "Stuck it" misses "Stick it", and so do 23 "Perfect 10"s. The next stick days are **2026-12-17 and 12-21**
(`objectiveFor`). A Daily is a reason to come back (focus 2). One that contradicts the verdict reads as a broken rule,
not a stretch.

The 45 % stretch is right. The words and the verdict are what's wrong.

## What
Make the Daily and the verdict agree, in `src/daily.js`, and mirror it in
`ios/Packages/ColdGasCore/Sources/ColdGasClient/Daily.swift` (regenerate vectors if they cover it). Either option works:

- **The goal is the verdict.** "Perfect 10 on the Wall": `card.verdict === 'Perfect 10'`. On the Wall that already needs
  92+ inside the 4 m ring (`judge.js:210`), and it's **90/150 (60 %)** on the same population.
- **Keep 94+ and name what it measures.** For example "Land on the dot: score 94+". Don't use any form of "stick" or
  "perfect" that the sheet's verdict gives at a lower score.

Keep the stick-miss fix line (the slide onto the amber dot) on the flights it fits.

## Acceptance criteria
- [x] On the n 150 thumb Wall population (seed 12345), **0** flights have a sheet verdict that the Daily's goal words
      contradict. A verdict of "Stuck it" or "Perfect 10" never sits over a missed goal that says "stick" or "perfect".
      A unit test asserts this over the population or a seeded sample, as `daily-reach.test.js` does.
- [x] `daily-reach` n 150: the day is met by 30–70 % (it's 45 % now), and the ceiling in
      `tests/unit/daily-reach.test.js` holds.
- [x] The title card, the countdown tip and the results line fit at 390×844 touch and at 320 px wide (screenshots).
      The 1280×720 keyboard line reads the same.
- [x] The iOS client's Daily matches (`Daily.swift`; `npm run vectors` is clean if it's covered).

## Test plan
- `tests/unit/daily.test.js`: on a Wall card at 91.7 "Stuck it" and at 93.7 "Perfect 10", the day's goal and miss line
  never call it unstuck.
- `tests/unit/daily-reach.test.js`: the verdict/goal agreement over the sample.

## Out of scope
The other Dailies. The gas and scratch days are in 0452. The scores and verdict thresholds stay as they are.

## Shipped (#630)
"Land on the mark: score 94+" (the self-review caught that "the dot" is only the thumb's sight; keys and a pad walk a
marker onto the rings, so every device's Daily says "the mark"). n 150 thumb Wall: 150 flights the sheet calls Stuck it or
Perfect 10, **0** contradicted; met 67/150 (45 %). Only the title card shows the goal (`comeback.js` → `goalOf`): shots in
`docs/shots/0453/` at 390×844, 320×700 and 1280×720 (at 320×568 the title's fit level hides the card on every day). This day
has no countdown tip (`titleHint` is none), and its results line ("Daily: 91.7, need 94 · …") is unchanged; the unit tests
hold both free of "stick", "stuck" and "perfect" on thumb and keys.
