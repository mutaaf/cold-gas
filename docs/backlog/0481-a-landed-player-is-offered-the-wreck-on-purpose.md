---
id: 0481
title: A landed player is offered "now wreck it": the same jump flown on purpose for the crash
status: proposed
priority: P1
size: M
lens: engagement
created: 2026-12-16
pr:
by: scout
---

## Why
The tagline promises "Stick it, or wreck it", but on Assist nearly every run lands (32/32 naive landings is a gate). Funnel
(14 days to 2026-12-16): 11 `run-landed`, 1 `run-wrecked`, 17 `run`. So a newcomer meets the stunt and almost never meets the
punchline that Wreck Club (AGENTS.md §1) is built on, and nothing on the sheet says the crash is something you can choose.
0237 (the Wreck score) and 0238 (its combos on the card) give the crash a payoff; this ticket gives it a door. Number to move:
`retry` after `run-landed` (1 in 11 today), and wreck share of runs.

## What
Blocked by 0237 and 0238 (needs the Wreck card to pay out); build after both ship.
- On the results of a **landed** Show or Wall jump, the quiet third row (beside Share, Replay, Home) gains **Wreck it**: it
  starts the same course with the countdown's one-line cue changed to what wrecks well ("Hold the brakes off. Let go late."), no
  score difference and no new sim input (it is a normal run: the player simply flies for the crash).
- The sheet after that run leads with the Wreck card (0238), then the Style card.
- It counts `wreck-it-tap` in `PLAY_EVENTS` (`src/obs/signature.js`); never shown on a wrecked sheet, a first-three-runs calm
  sheet, or on a drill. No nagging, no repeat prompt: one quiet button.

## Acceptance criteria
- [ ] After a landed Show/Wall run at 390×844 the row shows Wreck it without scrolling the sheet's pinned action rows apart.
- [ ] Tapping it starts that course's countdown with the wreck cue; the run is scored by the existing `scoreRun` and 0237's scorer, unchanged.
- [ ] Not shown after a wreck, on the calm sheet, or in a drill; keyboard path (Tab, Enter) and 44 px target.
- [ ] `wreck-it-tap` counted once per tap; `npm run determinism` and `ref-hash` unchanged (no sim change).

## Test plan
e2e: land the reference jump, assert the button, tap it, assert the countdown cue and the funnel count; unit for the visibility rule.

## Out of scope
Any sim or scorer change; a wreck board (0244, Worker frozen); a wreck Daily (0241).
