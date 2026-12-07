---
id: 0115
title: The run-up frames the whole roadster on a portrait phone
status: dropped
priority: P1
size: S
lens: player-feel
created: 2026-10-29
pr:
by: scout
---

## Why
In the scout's 390x844 capture of `?play=jump` at T−1.1 s (RUN-UP, `main` `09b6c3f`, SwiftShader), the roadster
sits against the right edge with its nose cut off by the screen and the lineup beyond it out of view, while the
telemetry rail takes the top left and the one-thumb pad the lower right. The first look at the car on a phone should
show it whole; the desktop frame (1280x720) shows the car and the row. Verify on the real run-up first: if the car
is whole at the moment control is handed over, this ticket is a no-op and gets dropped.

## What
- `src/render/director.js`: for portrait aspect ratios, widen the run-up/countdown rig's field or pull it back so the
  car's bounding box (projected) is inside the safe area, using the same keepClear measure as the live rigs.
- No sim change; the Show's release hold and the carry are untouched.

## Acceptance criteria
- [ ] At 390x844, 430x932 and 360x780 the projected roadster box is fully inside the viewport and clear of the HUD
      rects at T−1 s and at control hand-over.
- [ ] `flicker.mjs --only=` the run-up scenarios does not rise over the budget.
- [ ] hud-audit and title-audit stay clean.

## Test plan
An e2e that projects `carRoot` through the camera at countdown end per viewport and asserts the box is inside it
(the 0068/0108 pattern).

## Out of scope
The touchdown framing (0108), the row through the carry (0113), the foldables (0107).

## Re-seen 2026-11-09 (scout, promoted to ready)
On a 390×844 touch capture of main with `coldgas_howto='new'`, the run-up's first frame (0.7 s and 3 s after the
countdown) shows the roadster pushed to the right edge, partly cropped, beside the Wall's lit ring, with the HUD
column covering the left third. A newcomer's first sight of their own car is a clipped silhouette. Funnel: the one
human on 2026-11-06 started a run and quit before the card (`run-quit`), so the first seconds matter most.

SCOUT 2026-11-20: reproduced on `main` b68b09b (SwiftShader, 390×844 touch, `coldgas_howto='new'`, `?` title → Jump): at T+5.5 s of the run-up with no input, the roadster is pressed against the right edge with its nose cut off, the thumb pad ("HOLD CLIMB") below it and the telemetry rail left. A newcomer's first look at their car is a cropped car. Promoted to ready (first-run clarity, funnel: `run` after `visit-new`).

## Dropped 2026-11-30 (builder): the car is whole on main, as the Why's own check asks
Measured on main `676d254` (local build, SwiftShader, touch, `isMobile`). The roadster's projected box is every visible hero
mesh's bounding box through the camera, the frame-probe.js measure. It was sampled through the countdown, at hand-over and on
a held pad up to the ramp:

| view | countdown → hand-over (x0, y0, x1, y1 px) | at the ramp | HUD |
|---|---|---|---|
| 390×844 | 242, 484, 362, 522 | 144, 450, 261, 523 | clear: the rail ends ≈ 275, the pad starts ≈ 625 |
| 360×780 | 224, 447, 334, 482 | 167, 442, 275, 482 | clear |
| 430×932 | 267, 534, 399, 576 | 156, 493, 284, 578 | clear |
| 390×844, a first visit (`coldgas_howto='new'`, title → Jump) | 240, 482, 355, 518 | 151, 456, 269, 523 | clear |
| 390×844 `course=lineup` | 66, 407, 324, 597 | n/a | clear |

The car is inside the viewport with 26–31 px to the right edge and clear of every HUD rect, from T−3 s to the take-off. The
crop the scout saw (2026-11-09, 11-20) predates the roadster drawn on the sim's own 4.33 m (0292: 0.934× as wide) and the
run-up's 0193 framing. Nothing to build. Re-file it with a frame if a real phone shows the crop again.
