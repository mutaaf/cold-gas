---
id: 0180
title: On the Wall, the sight leads a tapped thumb that follows the dot to the mark
status: shipped
priority: P1
size: M
lens: player-feel
created: 2026-11-10
pr: 747
by: builder
---

## Why
0177 gave the Wall's tapped thumb (pressed again in the air, most phone players) the whole sideways reach, from its
first roof-up tick. A thumb that holds a slide gets there: (−34, −34) px pressed again at 1.5 s lands 1.8 m from the
mark. A thumb that does what the sight says still doesn't. That thumb re-reads the amber dot every 0.3 s and moves
onto it 0.25 s later (`thumb-mastery.test.js`'s re-reading thumb). It lands 3.7–4.1 m off pressed again at 1.0 s,
6.2–8.2 m at 1.5 s and 8.2 m at 2.5 s, against 0177's bar of ≤ 3.5 m. On the Show and held from the tap it lands
1.5 m off.

Three things in the way (Node, 0177's probe):
- **The dot's radius.** On the Wall the along-run part of the miss is 8–10 m (the slide there is still 0121's direct
  pitch, not a place as 0165 made it on the Show), and `markOffset` clamps the whole dot to `AIM_R` = 44 px. The first
  read is (−20, +39) px when the place needs ≈ −40 sideways.
- **The window.** The tapped car is aimable from 14 m up at 2.1 s to the aim floor at ≈ 3.2 s. A 0.25 s reaction and a
  0.3 s re-read use half of that.
- **The 2.5 s line.** That thumb presses at 7.9 m up. Even a full (−48, −48) px slide lands 7.2 m off. The ≤ 3.5 m bar
  can't be met there by any slide, so the bar for that line needs to change, not the flight.

## What
Measure before choosing. Options:
- Lay the Wall's dot out per axis (each axis clamped on its own, or the sideways part first) so the sideways read is
  the place's.
- Make the Wall's up/down slide a place too (0165's law), so the along-run dot holds still while the car flies to it.
  A first try that used the Show's law unchanged lost along-run reach (a full slide moved 3.8 m less). It needs its own
  gain.
- Show the place from the first roof-up tick of a hold pressed in the air (0177 made it valid there), so the first read
  comes earlier.

## Acceptance criteria
- [ ] Unit: the re-reading thumb on the Wall (both axes, every 0.3 s, 48/60/70 ticks late) lands ≤ 3.5 m from the mark
      pressed again at 1.0 and 1.5 s, and no worse than today at 2.5 s (8.2 m), with no contact and no Rough landing.
- [ ] 0164's and 0177's sweeps pass unchanged; the Show's sight is unchanged.
- [ ] `node scripts/daily-reach.mjs`: every objective over the floor; before and after in the PR.

## Test plan
Extend `thumb-mastery.test.js` with the re-reading thumb on the Wall for the tapped lines (`flyThumb({ course: 'wall',
again })`).

## Out of scope
- The Show's sight and slide.
- The sideways slide's law (0177).

## Builder note 2026-12-19 (shipped: the dot per axis; the 1.5 s line is LAND's envelope, not the dot)
Measured on main `4e247c8` with the acceptance thumb (re-reads every 0.3 s, moves 48/60/70 ticks later), Node:

| pressed again | main | per axis (44 each, 48 whole) | bar |
|---|---|---|---|
| held from the tap | 1.0–1.2 m | 0.8–1.1 m | (0177: ≤ 3.5) |
| 1.0 s | 3.5–4.0 m | **1.8–2.4 m** | ≤ 3.5 ✓ |
| 1.5 s | 5.9–6.6 m | 4.6–6.4 m | ≤ 3.5 ✗ (held to ≤ 6.6, no worse than main) |
| 2.5 s | 6.5–6.7 m | 6.5–6.6 m | ≤ 8.2 ✓ |

- **What fixed the 1.0 s line.** The first read has the sideways place 6.5 m out and the touchdown 11 m off along the run.
  The 44 px circle shrank both: (−22, +38) px. Per axis it reads (−32, +36). Measured alternatives: the sideways part first
  (5.6–8.3 m, because it starves the Wall's along-run pitch, 6 m long); a plain 48 px circle (3.1–3.6 m); per axis with no
  circle (1.2–2.1 m, but the dot reaches 62 px, past a 116 px pad's edge); a lower along-run gain (it costs the held
  thumb: 1.0 → 2.0 m at 0.6×). Per axis inside 48 px keeps the dot on the smallest pad (48 + 6 < 58).
- **Why the 1.5 s line can't be met by the dot.** A full sideways slide from the first read lands 0.9 m off; the same slide
  begun 48 ticks later lands 3.3 m off, and begun 60 ticks later 6.3 m off (−42 and −48 px fly the same then). By that point
  LAND is behind its brake profile, and envelope protection (`src/sim/vehicle.js` `computerTargets`: as little as a quarter of
  the stick's authority) holds the bank to uy 0.987, against 0.961 started at once. Meeting ≤ 3.5 m there for a 0.2–0.3 s
  reaction means loosening that envelope, a sim change with safety stakes. If wanted, that is a new ticket.
- **Native vectors.** Regenerated (`npm run vectors`), and the Swift `markOffset` mirrors the change. `thumb-wall-aim`, the
  vectors' held thumb on the dot (a different reader from the acceptance thumb), moves 1.08 → 1.35 m from the mark. The coach
  line changes from "1.1 m" to "1.3 m", still inside the 2 m bullseye. The Show's rows don't move.
