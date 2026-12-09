---
id: 0457
title: A missed Daily's line gives its number, and doesn't repeat the NEXT RUN line under it word for word
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-09
pr: 643
by: critic
---

## Why
On a phone, the score right after landing is the core loop (focus 1). Today's sheet tells a newcomer the same thing twice,
one line above the other.

This is production `index-BUN1AbMf.js`, at 390×844 touch, on a first visit. The pad-follower's Show is "Stuck it" 87.3,
and today's Daily is ninety-show (`docs/critique/2026-12-09-0350/follow/99-sheet.jpg`, `follow/out.txt`). The sheet
reads:

> Daily: 87.3, need 90 · hold the pad in the air and slide onto the amber dot, following it down
>
> NEXT RUN · Aim for the rings: holding the pad in the air, slide onto the amber dot

- The Daily line wraps to **3 lines** at 390 px, and its second half is the NEXT RUN line in other words.
- "need 90" also repeats "Silver at 90 · 2.7 to go", three lines higher.
- MORE's "What happened" says it a third time ("Hold the pad in the air and slide onto the amber dot").

This isn't new. The same pair sits on the 12-04 and 12-05 critique sheets (`docs/critique/2026-12-04-0400/idle-show/out.txt`,
`2026-12-05-2130/follow/out.txt`). It happens whenever a Daily whose miss hint is `aimHint` (`src/daily.js:176`) is
missed on the aim. Those are mark-show, ninety-show, stick-wall, and mark-lineup when the aim is the miss: 4 of the 10
objectives, and **9 of the next 14 days** (`objectiveFor`, 12-09 to 12-22). The NEXT RUN line for the same flight is
`src/pointer.js:139`'s aim line, so both name one change.

An instrument panel gives each fact once, in the place it's read. A sheet that says one sentence twice pushes the
buttons down and reads as boilerplate. The number is the Daily's own news, and NEXT RUN already carries the fix.

Funnel: `retry`/`run` per landed human session, and `daily-run` → `daily-miss` → `retry`. This is the step right after a
landing, which the operator's focus names first.

## What
- In `src/comeback.js` (the `missLine` call at `:294`) and `src/daily.js`: when the sheet's NEXT RUN line already names
  the Daily's fix, the missed Daily's line is just the number (`Daily: 87.3, need 90`). That's the aim days whose hint is
  `aimHint` and whose NEXT RUN is the coach's aim line.
- On a Daily whose fix is different from the coach's (gas, hang, skim: the `coach`/`swapHold` days, 0150), the line keeps
  its hint, unchanged.
- No scorer, sim, Worker or prompt change.
- Mirror it in the iOS client only if its Daily renders the hint (`Daily.swift`). If vectors cover the line, run
  `npm run vectors`.

## Acceptance criteria
- [ ] Unit: on a ninety-show miss (87.3, aim missed, one thumb) and a mark-show miss, the sheet's Daily line contains no
      clause that the NEXT RUN line for the same card and ctx contains. No two strings on the sheet share "slide onto the
      amber dot". On a gas-show and a skim-show miss, the Daily line is byte-for-byte today's.
- [ ] Production or preview, 390×844 touch, `coldgas_howto='new'`, the critique's `follow.mjs.txt` on a ninety-show or
      mark-show day (Playwright `clock.install`, as `dayshots.mjs.txt`): the Daily line is 1 line at 390 px (it's 3
      today), and "slide onto the amber dot" appears once above the action bar. Screenshot.
- [ ] 1280×720 keyboard: the same Daily miss reads as the number, and NEXT RUN has the keys' aim words. Screenshot.
- [ ] `npm test` green. `naive-players` 32/32 and the reference runs are unchanged (no sim change).

## Test plan
- Add the cases above to `tests/unit/daily.test.js`, or to the comeback test that covers `missLine`.
- No new e2e (budget, LESSONS 2026-11-30).

## Out of scope
- The NEXT RUN coach's choice of line (`pickPointer`).
- MORE's "What happened" items (collapsed on a phone).
- The Daily's goals and bars (0452, 0454).
