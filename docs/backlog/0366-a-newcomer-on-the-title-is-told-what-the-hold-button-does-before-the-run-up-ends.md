---
id: 0366
title: On a first run the run-up's HOLD CLIMB button says what happens when held, and the wait before the hold shows a countdown
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-11-24
pr: 578
by: scout
---

## Why
Played as a first-time visitor at 390×844 (`coldgas_howto=new`, Show): after Jump the screen shows the roadster idle
at `T +00:04.6`, SPEED 0, with a "HOLD TO GO · SKIP" strip and a round "HOLD CLIMB" button low right. Nothing moves
until the thumb holds; across 8 screenshots 2.5 s apart (20 s) the car never left the start, the HUD read the same four
rows, and "CLIMB" does not say that holding is also what accelerates the run-up. A newcomer who does not hold leaves:
11-18 counted 7 `run-quit` against 23 runs, 3 `left-title` and 2 `left-booting`. Overlaps 0265 (fewer HUD rows) and 0295
(which phase was quit) but neither changes the idle screen's words.
Funnel number to move: `run-quit` per `run` for `visit-new` sessions.

## What
- `src/main.js` / HUD copy: while the run-up is idle and the howto flag is `new`, the button label reads `HOLD TO ACCELERATE`
  (first time only), and after 3 s idle a single hairline pulse on the button (none under `prefers-reduced-motion`).
- Once the thumb is down the label returns to today's `HOLD CLIMB`.

## Acceptance criteria
- [x] `coldgas_howto=new`, 390×844, run-up idle: label is the new copy; returning players see today's label unchanged.
      (The pad reads "Hold to · Accelerate" while the guide's "Hold to go" is due, i.e. a first Jump's first attempt, thumb up;
      held it reads "Holding · Climb"; a returning player, a resumed attempt or a skipped guide keep "Hold · Climb".
      `tests/unit/thumb-first.test.js`, `tests/e2e/first-jump.spec.js`.)
- [x] Under reduced motion no pulse; `npm run audit` clean at 390×844 and 1280×720; button stays ≥ 44 px.
      (The pulse is the guide's breathe from 0248, already on the pad from the first idle frame rather than after 3 s; under
      reduced motion it is a still outline, animation `none` (asserted). The longer act word is set in the text face at 13 px
      (Michroma's capitals overran the 116 and 120 px pads); each line's box stays inside the circle on the 132, 116 and 120 px
      pads, asserted at 390×844, 375×667 and 844×390. Audit: CI.)

## Test plan
e2e with `coldgas_howto=new` asserting label text and the absence of the pulse class under reduced motion; unit none.

## Out of scope
The telemetry rows (0265), the camera framing (0115).

**2026-12-03 (builder):** the Lineup keeps its "Hold · Drive" (it already names the acceleration). No second pulse was added:
the guide's breathe (0248) already asks for the thumb on the idle run-up.
