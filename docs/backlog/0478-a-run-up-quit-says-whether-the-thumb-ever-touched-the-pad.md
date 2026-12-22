---
id: 0478
title: A run quit in the run-up says whether the thumb ever touched the pad, so the fix is aimed
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-15
pr:
by: scout
---

## Why
`human` funnel, 2026-12-01 to 2026-12-15: 16 runs, 4 `run-quit`, and all 4 are `quit-runup` (the car never left the
ramp); none quit on the climb or in the air. Leaving the run-up is the single biggest drop between "Jump" and a
landing (11 of 16 runs landed). Two different causes need two different fixes and the funnel cannot tell them apart:
a newcomer who never found the HOLD pad (first-run clarity: pad ring, "HOLD TO GO" bar, 0248's breath), or a player
who held, saw a bad start, and pressed Restart/Home (a fast Retry). Played at 390×844 with `coldgas_howto=new` this
run: at +3.8 s the run-up sits at SPEED 0 with the prompt in the top bar and the pad (lower right) a dark circle. The
numbers are too few to guess; two more counters aimed at this one bar make the next ticket evidence-based.

## What
- `src/obs/run-end.js` / `src/obs/signature.js`: when a run is quit in the run-up (`quitPhase` gives `quit-runup`),
  also count exactly one of `quit-runup-idle` (the pad / Space / thrust input never went down in this run) or
  `quit-runup-held` (it did, at least once). Read the run's own input state, never a clock or the device.
- Add both names to `PLAY_EVENTS`; the Worker accepts any name in that list. If it does not, drop the counters and
  note it in the PR (never touch `src/worker/`, it is frozen). Numbers only, nothing about who the player is.
- `run-quit` and `quit-runup` stay counted as today.

## Acceptance criteria
- [ ] Home or Restart pressed in the run-up with no hold counts `run-quit`, `quit-runup`, `quit-runup-idle`, and no `-held`.
- [ ] The same press after the pad was held (even briefly) counts `quit-runup-held`, and no `-idle`.
- [ ] A quit on the climb or in the air counts neither; a run that reaches its card counts none; once per run.
- [ ] No behaviour change for the player; works at 390×844 touch and 1280×720 keys.

## Test plan
Unit: `quitPhase` plus the new split over run snapshots (idle / held / climb / air). E2E: start a Jump, press Home
without touching the pad, assert the two counters; repeat after a 300 ms hold.

## Out of scope
Any change to the run-up's look or prompts: this ticket only measures. The follow-up ticket is chosen from these numbers.
