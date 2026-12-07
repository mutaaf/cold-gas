---
id: 0449
title: A newcomer's climb and hang show the height and the G, the numbers the real broadcast showed
status: shipped
priority: P1
size: S
lens: authenticity
created: 2026-12-06
pr: 609
by: critic
---

## Why
0265 (#603) hid HEIGHT, G and GAS from a newcomer's compact HUD line "during the run-up", because there they are "zero
or constant". It lifts the hide only when the sim leaves its `ramp` phase (`src/main.js:1184`), and on the Show the
sim's `ramp` is the whole curl: the climb, the inverted hang under the ledge and the start of the release. Measured on
production at 390×844 touch, first visit, real time (`docs/critique/2026-12-06-1530/follow/out.txt`):

- The line read `spd` alone from GO (sim 0.6 s) through **y = 26.8 m at TAP · LET GO (11.3 s)**, and only came up at the
  air (13.0 s). That's **8 of the run's 18.6 s, 3 of its 7 named phases**.
- The HUD's own phase label reads "02 CLIMB" and "04 RELEASE" over a single SPEED cell
  (`follow/13-live-ramp.png`, `follow/15-live-ramp.png`).
- A returning player at the same beat reads **HEIGHT 86.3 ft, G 1.0 g, GAS 655 lb** (`back/17-live-ramp.png`,
  `back/out.txt`).

On the curl those numbers aren't zero or constant: the car climbs 25 m, to 86 ft on the HUD. And they are the numbers the real event put on screen for this exact beat. The livestream overlay carried **ALTITUDE and
DOWNFORCE (run 1) or G-FORCE (run 2) through the climb and the hang**: "4,700 kg downforce, 170° pitch, 67 ft up", and
G 0.8–1.1 while it climbed from 26.7 to 64.8 ft (TELEMETRY, docs/REVEAL_RESEARCH.md:84-92 and :159-166). Climbing
a wall and hanging upside down 20 m up was the whole point. A first-time player watches the signature beat with the
height hidden and a speed of 4 mph as the only number, which reads as nothing happening.

## What
`src/main.js` (HUD only): clear `.hud[data-runup]` when the car leaves the flat (`run.phase !== 'drive'`, the foot
of the curl on the Show and the Wall), not at the air. The Lineup's run-up is `drive` until lift-off, so it doesn't
change. No CSS, sim, scorer or returning-player change.

## Acceptance criteria
- [x] Production or preview, 390×844 touch, `coldgas_howto='new'`: during `drive` the line shows SPEED only (0265 holds).
  From the first `ramp` tick of a Show Jump, SPEED, HEIGHT, G and GAS are visible, and the 0.5 s sample that has
  y ≥ 25 m (the ledge) shows HEIGHT ≥ 80 ft.
- [x] A returning player's HUD is unchanged at every phase (spd,alt,g,n2 on the ground and curl; sink,g,n2 in the air).
- [x] The Lineup newcomer's run-up still shows SPEED only until lift-off.
- [x] `npm run audit` (no overlap) passes at 390×844 and 1280×720.

## Test plan
`tests/e2e/first-jump.spec.js`: in the existing newcomer flight, assert that only `[data-ch="spd"]` is visible while
`phase === 'drive'`, and that `alt` and `g` are visible at the first sample with `phase === 'ramp'`, before
`air`. That's an assertion added to the existing flight, not a new test (e2e budget, LESSONS 2026-11-30).

## Out of scope
The air's line (SINK · G · N₂), More, the desktop's full HUD, and any change to what the cue banner says on the curl.
