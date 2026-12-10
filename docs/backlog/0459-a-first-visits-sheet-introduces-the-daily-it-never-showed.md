---
id: 0459
title: A first visit's sheet introduces the Daily the title hid, not "need 90" for a goal the player never saw
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-09
pr: 646
by: critic
---

## Why
On a first-ever visit, 0264 cuts the title's Daily down to its header line. The goal, the streak and "Play today's" are
hidden (`src/comeback.css:102-105`). At 390×844 that header reads "DAILY · DEC 9 · THE SHOW" and nothing else
(`docs/critique/2026-12-09-0800/follow/00-title.jpg`).

The first sheet still grades that Daily, though. On production (`index-DwxW2nyx.js`), the newcomer's first Show was 87.3
"Stuck it", and the sheet read **"Daily: 87.3, need 90 · hold the pad in the air and slide onto the amber dot, following
it down"** (`follow/99-sheet.jpg`). That's a pass mark the player never saw, given as a failure on their first landing. The
same sheet's NEXT RUN box already says "Aim for the rings: holding the pad in the air, slide onto the amber dot", so the
first screen after a first landing gives the same advice twice.

On 12-08 it went the other way: a newcomer was told "Daily ✓ complete · streak 1" for a goal they were never shown
(`docs/critique/2026-12-08-0940/follow/99-sheet.jpg`). The Daily is the focus's second lever, which is the reason to come
back. A newcomer's first meeting with it should be an invitation, not a grade.

## What
`src/comeback.js` (the results line, around lines 272–296): when the run was flown under `:root[data-first-title]`,
meaning the device hadn't landed a Jump before it, a Daily on the run's course isn't graded with a miss line. Instead the
sheet names today's goal once, as an invitation ("Today's Daily: score 90 or more on the Show"). It never repeats the NEXT
RUN line's coaching. If the run meets the goal, it may still complete the day, but the line says what was met ("Daily ✓
score 90+ · streak 1").

## Acceptance criteria
- [ ] On a first visit (`localStorage.coldgas_howto='new'`, nothing landed before), a landed run that misses today's goal
      shows today's goal in words, with no "need N" and no coaching that repeats NEXT RUN. Unit test in
      `tests/unit/comeback*.test.js`. Screenshot at 390×844 touch and at 320 px wide.
- [ ] On that first visit, a met Daily's line names the goal it met.
- [ ] On the second run and after, the line is unchanged (miss with the number and the fix; met with the streak).
- [ ] The funnel's `daily-miss` and `daily-done` events still count as today. Nothing is hidden from obs.

## Test plan
Add a comeback unit test that runs the results line with first-title on and off over a missed card and a met card. Take
an e2e or Playwright screenshot of the first sheet.

## Out of scope
The title's first-visit card (0264 stands). The Daily goals themselves. On later runs, the miss line repeating NEXT RUN is
0457's (critic, 2026-12-09 03:50, PR #636). If 0457 ships first, this ticket only adds the first visit's invitation
wording.
