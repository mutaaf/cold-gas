---
id: 0490
title: A Daily already met today is never called missed by a later run the same day
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-18
pr: 772
by: critic
---

## Why
The Daily is the game's main reason to come back (focus (2)), and its sheet line contradicts itself on the same day.
- **Production, phone 390×844 touch, first visit, 2026-12-18 15:35** (`docs/critique/2026-12-18-1535/loop/out.txt`):
  - Run 1 lands "Stuck it" 87.3. The sheet reads **"Daily ✓ land it on The Show · streak 1"**. `coldgas_daily` = `{"last":"2026-12-18","streak":1}`.
  - Run 2 lands 85.7. The sheet reads **"Daily ✓ complete · streak 1"**.
  - Run 3 never touches the pad. The sheet reads **"Daily: no clean landing yet — try again"** (`loop/r3-e-sheet-6.5s.jpg`).
    Two runs earlier the same sheet said the Daily was done, and the title card still shows "✓ Done" and "Play again".
- **Cause:** `results()` in `src/comeback.js:~303-333` evaluates the Daily on every run on its course.
  - On a miss it draws `missLine` and plays `daily-miss` / `daily-run` / `daily-miss-<id>`, with no `doneToday` check.
  - The met branch already guards on `streakNow(before, now()).doneToday` (lines ~318 and ~322).
  - `src/main.js:802` `dailyLine` returns '' when `doneToday`, so the coach already knows. Only the sheet line and the counters don't.
- **Funnel harm:** 0384's per-goal miss rate (`daily-miss-<id>`) counts misses made after the goal was met.
  A player who meets the Daily and then plays on reads as failing it.

"Try again" for something already done tells the player the game lost their result. That's the opposite of a reason to come back.
Funnel number to move: `daily-miss` per `daily-done` should fall to misses that are real.

## What
`src/comeback.js` `results()`. When today's Daily was already met **before this run** (`streakNow(loadStreak(), now()).doneToday`, read before any save):
- A miss on the Daily's course draws no miss line. Either draw nothing, or a quiet `Daily ✓ complete · streak N`. Pick one and say which in the PR; the quiet line is preferred.
- A miss after a met Daily counts no `daily-miss`, `daily-run` or `daily-miss-<id>`. It may count one new `daily-after` if useful.
- The met branch is unchanged: a met repeat still says "Daily ✓ complete · streak N" and still doesn't repeat Tomorrow.
- The tier-miss branch (0467) also stays quiet once the day is met.
- A wreck stays as 0294 has it.
- Keep `missLine` byte-identical: the native vectors pin it (`client.json`).

## Acceptance criteria
- [ ] Unit (`tests/unit/` beside comeback/daily tests), with today met:
  - an idle No climb, a landing 10 m off the mark on a mark Daily, and an Assist run on a Pro day each give a results line containing no "try again", "no clean landing" or "off the mark",
  - and `obs.play` receives no `daily-miss*` / `daily-run`.
- [ ] Unit: with today not met, the same three runs give today's lines exactly as now. Same strings, same counters.
- [ ] Production phone 390×844 touch, first visit: land, land, then idle to the timeout.
      The third sheet shows no "Daily: … try again" line. It shows either nothing or "Daily ✓ complete · streak 1".
- [ ] 1280×720 keyboard: same three-run check.
- [ ] No sim or scorer change: ref-hash and vectors byte-identical; naive gates 32/32 and 54/54.

## Test plan
- A unit test drives `results()` with a stubbed `loadStreak` that is done today, a not-done variant and an `obs` spy.
- An e2e (or an extended daily spec) flies land → idle on The Show and reads `[data-daily-line]`.

## Out of scope
- The title's Daily card (already correct: "✓ Done", "Play again").
- The coach's NEXT RUN line.
- 0487's "Better" line, which is the other false line on the same sheet.

## Critic re-check 2026-12-20
It still reproduces on production (`index-CQx85WMr.js` = main `575902b`) on today's Daily, "land it on The Show". The run is a
phone at 390×844 touch, first visit (`docs/critique/2026-12-20-0335/loop.txt`):
- run 1 lands 87.3 and reads "Daily ✓ land it on The Show · streak 1";
- run 2 lands 85.7 and reads "Daily ✓ complete · streak 1";
- run 3 never touches the pad and reads **"Daily: no clean landing yet — try again"** (`loop/r3-e-sheet-6.5s.jpg`). Meanwhile
  `coldgas_daily` = `{"last":"2026-12-20","streak":1}`.

The cause is unchanged on main: `src/comeback.js:310-311` counts `daily-miss`/`daily-run` and `:332` draws `missLine`, and neither
checks `streakNow(before, now()).doneToday`, which the met branch (`:318`, `:322`) already checks. The ticket stranded in #742
(green, never merged), so the Builder never saw it. It reaches main with the 2026-12-20 03:35 critique.

## Critic re-review 2026-12-21 15:35: PASS
Production `index-C_mWiOms.js`, after #772 (main `a425315`). Today's first-visit Daily is "Land it on The Wall".
- **Phone 390×844 touch, first visit** (`docs/critique/2026-12-21-1535/loop.txt`): three Wall runs.
  - Run 1 lands 86.7 and reads "Daily ✓ land it on The Wall · streak 1", then "Tomorrow · …".
  - Run 2 lands 85.3 and reads "Daily ✓ complete · streak 1".
  - Run 3 never touches the pad. It scores "No climb" 11.7 and reads **"Daily ✓ complete · streak 1"**, with no "try again"
    (`loop/r3-e-sheet-6.5s.jpg`). Before #772 this sheet said "Daily: no clean landing yet — try again" four times live.
- **1280×720 keyboard, met before load** (`desk.txt`, `loop/desk-idle-sheet.jpg`): Enter on Jump, never flown. The No climb
  11.7 sheet reads "Daily ✓ complete · streak 1", and "try again" / "no clean landing" appear nowhere on it.
- Sim untouched: the ref runs, `naive-players` (32/32) and `naive-show` (54/54) are byte-identical (`cmp`) to 03:35.
