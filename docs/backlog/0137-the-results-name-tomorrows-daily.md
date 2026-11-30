---
id: 0137
title: Once today's Daily is met, the results say what tomorrow's Daily is, once, quietly
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-11-03
pr: 547
by: scout
---

## Why
`visit-return` is 0 in the digest: nothing yet gives a player a reason to open the game tomorrow. The Daily is picked
from the UTC date (`objectiveFor`, `src/daily.js`), so tomorrow's is known today at no cost. Designers of daily games
argue for the pleasure of the habit without the guilt of a lost streak
([Axios on Wordle streaks](https://www.axios.com/2022/02/11/snapping-wordle-streak)), so this is a single plain line, shown
only after a Daily is met: no countdown, no "don't lose your streak", no notification.

## What
`src/comeback.js` results mount: after "Daily ✓ complete", add one muted line "Tomorrow · The Wall: touch down at 2.6 ft/s or softer"
(the objective's own goal text, in the player's units). Not shown on a miss or when no Daily was flown.

## Acceptance criteria
- [x] After a met Daily the line shows tomorrow's objective (UTC), matching `objectiveFor(now + 1 day)`
- [x] Not shown after a miss, a non-Daily run, or on a 360 px phone if it would push Retry off screen
- [x] No copy about streaks being lost, no timers; reduced motion unaffected

## Test plan
Unit: the line text for a fixed date; e2e: complete a Daily with the stubbed clock and assert the line.

## Out of scope
Notifications, reminders, any server state.

**Builder, 2026-11-30:** `tomorrowLine` (src/daily.js) writes "Tomorrow · The Lineup: roll two turns and land within 13 ft of
the mark": tomorrow's goal in the form this device will fly it (`goalOf` with the title card's own ctx, so a keys player
reads the Lineup's hand form) and in the player's units. src/comeback.js draws it under "Daily ✓ complete" only on the run
that first meets today's (`streakNow(before).doneToday` false): a Play again met the same day doesn't repeat it. Not on a
miss, a wreck (0294 draws no Daily line there) or a run on another course. The 360 px rule holds by layout: on a phone the
results' action row is `position: sticky; bottom: 0`, so the line can't push Retry off the screen. Measured with the line
shown: Retry at 458–506 of 568 (320×568), 530–578 of 640 (320×640), 670–718 of 780 (360×780). The e2e asserts it in view
at 360×780 (tests/e2e/daily-hand.spec.js).
