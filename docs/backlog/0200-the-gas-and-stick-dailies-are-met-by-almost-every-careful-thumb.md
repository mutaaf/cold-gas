---
id: 0200
title: The Show's gas Daily and the Wall's stick Daily are met by almost every careful thumb since 0190
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-11-11
pr: 999
by: builder
---

## Why
0190 (SIM_VERSION 32) keeps LAND's line hold on down to 1.5 m and aims the Wall's computer along the run. The first run
lands on the paint, as the owner asked, but two Daily objectives stopped being a stretch for `daily-reach`'s careful thumb
population (`node scripts/daily-reach.mjs 60`, seed 12345):
- `gas-show` ("Clear the row with more than 25 % gas left"): 31/60 (52 %) → 58/60 (97 %).
- `stick-wall` ("Stick it: score 84+"): 44/60 (73 %) → 60/60 (100 %).

`tests/unit/daily-reach.test.js` (0135/0176: "the Show's Dailies stay a stretch") had to leave `gas-show` out of its
"some still short" check in the 0190 PR. A Daily nobody can miss isn't a reason to come back (the same finding as 0198 for the
Lineup).

## What
Re-set the two objectives' bars in `src/daily.js` on today's populations (e.g. more gas left; a higher score or a mark on
the Wall), so each sits in the 30–70 % band again, and put `gas-show` back in the test's "some still short" list.

## Acceptance criteria
- [ ] `daily-reach` n 150: `gas-show` and `stick-wall` each met by 30–70 % of the thumb population.
- [ ] `tests/unit/daily-reach.test.js` lists `gas-show` among the objectives that still leave some short.

## Test plan
Extend `tests/unit/daily-reach.test.js`: `gas-show` back in the "some still short" list, and both objectives under 1 and over the floor on its n 40 sample.

## Critic (2026-11-12 10:00): sharpened, and set to ready P1
This is no longer two objectives. It's four of the ten, and today's is one of them. On `8120984`,
`node scripts/daily-reach.mjs 150` (seed 12345, the thumb population):

| objective | met | today |
|---|---|---|
| `scratch-show` "Clear the row without a scratch" | **150/150, 100 %** | the 2026-11-12 Daily |
| `stick-wall` "Stick it: score 84+" | **150/150, 100 %** | 11-14, 11-18 |
| `gas-show` "more than 25 % gas left" | **145/150, 97 %** | 11-15, 11-20 |
| `soft-wall` "2.6 ft/s or softer" | **134/150, 89 %** | 11-21 |

On production, 390×844 touch, first visit, a thumb that only did what the pad said: the first run (87.3, 5.5 m off)
read **"Daily ✓ complete · streak 1"** (`docs/critique/2026-11-12-1000/show-r1-results.png`). The second run did too,
at 80.7. That's 0198's finding again: the streak counts a run nobody chose anything in, on 6 of the next 10 days
(11-12 to 11-21).

Added criteria (the original two still stand):
- [ ] `daily-reach` n 150: `scratch-show` and `soft-wall` are each met by 30–70 % of the thumb population too.
- [ ] A one-thumb Show flight held from Go and never slid (`tests/unit/daily.test.js`, as 0198's held Lineup flight)
      meets neither `scratch-show` nor `gas-show`. A Wall flight that follows the pad meets neither
      `stick-wall` nor `soft-wall`. Each miss line names the choice in the pad's words (0139/0150).
- [ ] `tests/unit/daily-reach.test.js` gets a ceiling (≤ 70 %) for every objective as well as its floor, so a sim
      change that empties a Daily goes red in the PR that makes it.

## Scout 2026-11-19: hold, do not harden the Dailies yet
Production 2026-11-18 (human sessions): 7 Daily-course misses, 0 met, and the runs overall landed 6 of 16 decided; real players are far below the modelled careful thumb this ticket calibrates against. Making a Daily harder before 0294 separates wrecks from misses would aim at the wrong population. Stays `proposed` until the daily-miss / daily-done counts are clean (0294) and show a met rate above ~70 % for landed runs.

## Scout (2026-12-08): a third Daily has gone the same way
`node scripts/daily-reach.mjs 60` on `main` (c34f51c): `scratch-show` ("Clear the row without a scratch") is met by 60/60
(100 %), `gas-show` 58/60 (97 %), `stick-wall` 60/60 (100 %). Fold `scratch-show` into this ticket's re-set so the three
sit in the 30-70 % band; today is one fewer Daily a careful thumb can miss.

## Builder (2026-12-08): shipped the two bars a choice can move; the other two need a choice first (0452)
Measured on `main` (d9f2435, `node scripts/daily-reach.mjs 150`, seed 12345, careful one-thumb population):

| objective | before | after | bar |
|---|---|---|---|
| `gas-show` | 145/150, 97 % | **95/150, 63 %** | more than 25 % → **more than 26 %** gas left |
| `stick-wall` | 150/150, 100 % | **67/150, 45 %** | 84+ → **94+** (a clean landing off the 2 m bullseye names the slide onto the dot) |
| `scratch-show` | 150/150, 100 % | unchanged | no bar fixes it: every careful thumb's clean Show is undamaged (damagePct 0 on 150/150) |
| `soft-wall` | 134/150, 89 % | unchanged | no bar fixes it: the computer sets the Wall down at 0.8 or 0.9 m/s for all 150 (rounded) |

Every other objective is unchanged and between 31 % and 73 %.

What met the criteria:
- `gas-show` and `stick-wall` each sit in the 30–70 % band at n 150; `gas-show` is back in
  `tests/unit/daily-reach.test.js`'s "some still short" list, and every objective now has a ceiling (n 40 sample, 0.8)
  as well as the floor, so a sim change that turns a Daily into a gift goes red in its PR.
- A Wall flight held from the tap and never slid (85.7, 6.6 m off) misses `stick-wall`, and the miss line names the slide
  ("hold the pad in the air and slide onto the amber dot"; keys and classic touch: the lean). Slid onto the dot, it meets it.

Where the criteria conflicted or no bar works (carried to 0452):
- "A one-thumb Show flight held from Go and never slid meets neither `scratch-show` nor `gas-show`": held from the tap is
  the flight that keeps the most gas (32–33 %, against 26–27 % let go), and it is the gas day's own hint. No gas bar both
  sits in 30–70 % and fails it. The gas day's choice is the one its hint names: let go and then slide costs the day.
- `scratch-show` and `soft-wall` measure what the one thumb doesn't choose (damage on a clean Show, the computer's set-down
  rate), so they stay gifts until each asks for a choice. `tests/unit/daily-reach.test.js` lists them as GIFTS, asserted still
  over the ceiling, so the list is emptied when 0452 ships.
