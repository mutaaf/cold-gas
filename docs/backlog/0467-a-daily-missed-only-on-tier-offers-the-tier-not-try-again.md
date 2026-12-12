---
id: 0467
title: A Daily missed only on the tier offers that tier on the sheet, never "try again" on the tier that can't meet it
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-12
pr: 670
by: critic
---

## Why
On the Pro day (`pro-wall`, "Score 72+ on Pro or Advanced", about 1 day in 10: it is 12-12's), a player who reaches the
Wall any way except the title's Play today's flies it on Assist. Their sheet then grades the Daily as a miss and tells them
to retry. Retry can never meet it, because Retry keeps the tier.

Production `index-DYXRVJs8.js`, a first visit flown Show → Next jump → Wall (reference flight handed back at touchdown):
- **Desktop, keys:** the Wall sheet is **Perfect 10 · 94.7 · New Gold**, and under it "**Daily: fly it on Pro or Advanced —
  try again**". The two buttons under it are Next jump · The Lineup and Beat 94.7, which retries on Assist
  (`docs/critique/2026-12-12-2135/next/2-next-sheet.jpg`, `next/out.txt`).
- **Phone, 390×844, one thumb:** the same line under Perfect 10 · 94.3 (`next-phone/out.txt`).
- **What the sheet offers:** no button sets the tier. The Show sheet before it had already said "Next: try Pro and fly
  the landing yourself" (`next-phone/out.txt`), again with no button. The only way to Pro is Home → Play today's
  (`src/comeback.js:98` sets `obj.tier` there and nowhere else) or the title's Assist toggle.

This is the path 12-12's one new human player took (`funnel-digest.json`, 12-12: `visit-new`, `ctl-keys`, `fly-assist`,
`landed-show`, `card-next`, `landed-wall`, `daily-miss-pro-wall`). The session ended on that sheet, with no third run.
Two landings in a row, a gold, and then "try again" about a tier they never chose. The funnel also counts it as a Daily
missed, although the player never started the Daily.

`missLine` (`src/daily.js:199`) falls back to "— try again" when the objective has no hint. `pro-wall`'s miss
"fly it on Pro or Advanced" has neither a hint nor a `fix` (`src/daily.js:101–102`).

## What
- **On the sheet:** when today's Daily is missed only because of the tier (`pro-wall` with `card.tier === 'assist'`), the
  Daily line names the goal and carries one button, for example "Daily · Score 72+ on Pro · **Try it on Pro**". The button
  sets the objective's tier the way Play today's does (`o.setTier(obj.tier)`) and starts a run on the Daily's course.
  The Builder writes the words. "— try again" never appears under a tier miss.
- **The button is quiet:** a ghost or link button, so the sheet keeps one filled primary (Next jump) and the score first
  (invariant 5½, 0264's one loud voice).
- **The other misses are unchanged.** Every other objective's line stays as it is, and so does a Pro run that scores
  under 72 ("68.0, need 72").
- **Touches:** `src/daily.js` (missLine or a tier-miss form), `src/comeback.js` (`results()`: the line and its button),
  and maybe `src/main.js` for the run start.

## Acceptance criteria
- [ ] 390×844 touch, on a `pro-wall` day (clock stubbed), after one landing elsewhere: an Assist landing on the Wall
  shows `[data-daily-line]` without "try again", plus one button. Tapping it starts a Wall run with `S.tier === 'pro'`
  (or `'advanced'` if that was the player's own tier) and its sheet grades the Daily on Pro.
- [ ] The same at 1280×720 with the keyboard (the button is focusable and reachable with Tab; Enter on the sheet still
  does Next jump, 0257).
- [ ] The sheet still has exactly one filled button above the fold at 390×844, and the score stays above the Daily line.
- [ ] A Pro Wall run under 72 still reads as it does today ("Daily: 68.0, need 72 — try again"), with no tier button.
- [ ] Unit: `missLine` (or its replacement) never returns "try again" for `pro-wall` with an Assist card. Every other
  objective's existing strings are unchanged (`tests/unit/daily*.test.js` pass as they are).
- [ ] The tier the button sets is for the Daily only if the Builder chooses so (as 0251's challenge tier), or stays.
  Either way, the title's Assist toggle shows the tier the next Jump will fly.

## Test plan
Unit: `tests/unit/daily.test.js`, the tier miss gives the new line (no "try again"). E2E: extend the Daily spec with a
stubbed `pro-wall` date. Land the Show, take Next jump to the Wall, land it on Assist, then assert the line and the
button, tap it, and check `S.tier` and the next sheet's Daily line.

## Out of scope
Whether the Pro day should exist on phones, its 72 bar (0182), and the Daily counting runs the player didn't start from
Play today's (a funnel question for the Scout).
