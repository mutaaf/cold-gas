---
id: 0502
title: A first visit's Jump button says how long a run takes
status: shipped
priority: P2
size: S
lens: engagement
created: 2026-12-26
pr: 853
by: scout
---

## Why
Of 6 new human visitors in the last 14 days, 3 left the title without playing (`title-left` 3, dwell-fast 1, dwell-mid 2 per the digest). The first-visit
title at 390×844 (play-tested) is clear about the premise ("Ten thrusters. One roll. Stick it, or wreck it.") and about the button, but gives
no sense of the commitment: a visitor from a link doesn't know whether this is a 30-second thing or a 10-minute one. This is a game
whose run is short; saying so lowers the cost of the first tap, truthfully. Apple's onboarding guidance for games is to let players reach the core loop fast
and show it is short ([Onboarding for Games](https://developer.apple.com/app-store/onboarding-for-games/)).
(0500 fixes the black upper half while the scene loads; this is the copy beside the button, not the load.)

## What
On a first visit only (the one-button title, `howtoSeen` false), add a quiet second line under or inside the Jump button: "About N seconds a run". N is
**computed**, not typed: the reference autopilot's Show run from the tap to the results card, in sim seconds, rounded up to the next 5, from a
constant in `src/` that a unit test pins against the sim, so a physics change cannot leave the claim stale. Returning players' title is unchanged.

## Acceptance criteria
- [x] First visit at 390×844: the line is visible next to Jump, single line, no wrap, and Jump's box does not move by more than 2 px versus main.
- [x] A returning player's title DOM is identical to main's.
- [x] N is derived from the reference run (a unit test flies the Show autopilot and fails if its card time exceeds N seconds).
- [x] The line is real text, in the type already used on the title, contrast ≥ 4.5:1.
- [x] Works at 360×640 and at 1280×720; no layout shift while the scene loads (0475's reserved places stay).

## Test plan
`tests/e2e/first-title.spec.js`: new visitor → line present, one line, Jump unmoved; returning → absent. Unit test for N against the autopilot's run length.

## Out of scope
A trailer or looping clip, a loading bar, any claim about scores or difficulty.
