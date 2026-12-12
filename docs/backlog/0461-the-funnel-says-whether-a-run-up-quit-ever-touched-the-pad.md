---
id: 0461
title: The funnel says whether a quit in the run-up had ever touched the pad
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-11
pr:
by: scout
---

## Why
The last 14 days' players digest (`GET /coldgas/api/obs/digest → players`, `human` only): 6 new visits, 5 `jump-tap`,
7 `run`, 4 `run-landed`, and `quit-runup` 2 of the 3 runs that never reached a card. The biggest leak after the title is
a person who pressed Jump and then left while the car sat on the run-up. The funnel cannot say why: a player who held
the pad, saw the car move, and left is a different problem (the run-up is too long, the pad is hard to hold) from a
player who never touched the pad at all (the cue did not reach them). Played as a newcomer at 390×844
(`coldgas_howto='new'`): at +0.4 s and at +7.4 s the car is at 0 mph and the frame is the same, so an idle player is
easy to produce. Without that one bit, the next ticket for this leak is a guess.

## What
`src/obs/run-end.js` / `src/obs/signature.js`: when a run is counted `quit-runup` (0295), also count exactly one of
`quit-runup-idle` (no pad, key or tap input reached the run since Go) or `quit-runup-held` (some input did). Use the
existing run state; no new listener if one already records a first input. Add both names beside `QUIT_EVENTS` in
`PLAY_EVENTS`. Do not touch `src/worker/` (frozen): if the Worker rejects the names, drop the change and say so in the PR.
`scripts/obs-report.mjs` prints the two columns under `quit-runup`.

## Acceptance criteria
- [ ] A run quit in the run-up with no input counts one `quit-runup` and one `quit-runup-idle`, never both new names
- [ ] The same quit after any input counts `quit-runup-held`
- [ ] `quit-climb` / `quit-air` count nothing new; a run that reaches a card counts neither
- [ ] No personal data, no new host; storage or beacon blocked changes nothing the player sees

## Test plan
Unit over the classifier (idle, held, climb, air). One e2e: start a Show run, leave via Home with no input, assert the
`quit-runup-idle` event is queued; repeat after a pad hold and assert `quit-runup-held`. The PR body names the
number it should move: it moves none, it makes the next run-up ticket decidable.

## Out of scope
Any change to what the player sees. A nudge, a shorter run-up, or a bigger pad waits on what the new columns say.
