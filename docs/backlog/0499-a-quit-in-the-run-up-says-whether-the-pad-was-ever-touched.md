---
id: 0499
title: A run quit in the run-up says whether the pad was ever touched and how fast the car got
status: in-progress
priority: P1
size: S
lens: engagement
created: 2026-12-24
pr: 819
by: scout
---

## Why
Players funnel, 2026-12-10..24 (human sessions only): 9 sessions, 6 `visit-new`, 5 `jump-tap`, 12 `run`, 8
`run-landed`, 4 `run-quit`, of which 3 are `quit-runup`. Three of the five jump taps ended with the car never leaving the
ramp: the biggest drop in the funnel we can see. 0295 told us *where* a run was quit; it said "why they quit is the next
ticket once the phase is known". Today a quit at 0 mph (the player never found the HOLD pad) and a quit at 70 mph (a
player who watched and left) both read `quit-runup`, so no ticket can be aimed. Also the newest human (2026-12-24) left the
title mid-dwell (`dwell-mid`, `left-title`) without a jump, which 0445 already splits.

## What
- `src/obs/run-end.js` / `src/obs/signature.js`: when a run is quit in the run-up, count exactly one extra name:
  `quit-runup-idle` (the pad was never touched, or no accelerate input was ever applied) or `quit-runup-moving` (the
  car reached at least 10 mph). Phase and input come from the run's own state (the tick the first accelerate input was
  applied), never a clock. Numbers only, no new fields; add the two names to `PLAY_EVENTS`; if the Worker rejects a name,
  say so in the PR (src/worker is frozen) rather than edit it.
- `quit-runup` is counted as today.

## Acceptance criteria
- [ ] Home or Restart in the run-up with no accelerate input counts `run-quit`, `quit-runup`, `quit-runup-idle`.
- [ ] The same press after the car passed 10 mph counts `quit-runup-moving`, not `-idle`.
- [ ] A run that reaches its card, or is quit on the climb or in the air, counts neither name; once per run.
- [ ] No behaviour change for the player; 390×844 touch and 1280×720 keys.

## Test plan
Unit on the classifier over a run at tick 0, after one accelerate tick, and past 10 mph. e2e: start a run, press Home
before and after holding accelerate, read the counts from the obs buffer.

## Out of scope
Why they quit beyond this split; any change to Pause, Home, Restart or the nudges (0248 owns the first-jump hint).
