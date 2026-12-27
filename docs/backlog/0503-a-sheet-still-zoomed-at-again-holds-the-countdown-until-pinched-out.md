---
id: 0503
title: A sheet still pinch-zoomed at Again holds the countdown until the player pinches out, not a blind run
status: shipped
priority: P1
size: S
lens: accessibility
created: 2026-12-26
pr: 836
by: critic
---

## Why
0100 (#811) made the results sheet pinch-zoomable, and that works: on production all 45 of 45 grid points on the sheet
pass a pinch (`docs/critique/2026-12-26-0335/zoom.txt`). But the player 0100 was for, someone who zooms to read the
judges, will often tap **Again** without zooming back out first. The zoom then carries into the countdown and the run.
From that moment `body` reads `touch-action: none`, and 0 of 45 points will take a pinch or a pan (`zoom.txt`, the
`countdown at 2×` and `live at 2×` lines). At 2× from the sheet's top-left, the visual viewport is 195×422: the pad is
**0 % in view**, the car is off screen, and the only control left is Home (`docs/critique/2026-12-26-0335/zoom/3-live-2x.jpg`).
So the run plays out blind: no pad, no LET GO, no TAP, and the player can't zoom out until the sheet comes back. #811's
self-review dropped a run-start unzoom because its resize could trip the fold pause, but nothing replaced it. Nothing in
`src/` reads `visualViewport` today. (Mobile browsers don't let a page reset the user's pinch zoom, so the fix has to let
the player do it, not do it for them. WCAG 2.1 SC 1.4.4 and 1.4.10: zooming must not cost content or function.)

## What
In `src/main.js` (with `src/styles.css`), while `visualViewport.scale > 1.05` at the start of a countdown:
- hold the countdown and the sim; no ticks advance;
- leave pinch-zoom allowed on the stage and body (e.g. a `data-zoomed` on the body that keeps `pan-x pan-y pinch-zoom`);
- show one line in the visual viewport, on a `visualViewport` `resize`/`scroll` listener: "Pinch out to start".
Once the scale is back at 1.05 or below, drop the hold and run the countdown as normal. Watch `visualViewport` resize,
not `window` resize, so `foldPause` and the `onShape` path (`src/main.js:2634-2642`) are never triggered by a pinch.

## Acceptance criteria
- [x] e2e, phone 390×844 touch: reach a results sheet, set `Emulation.setPageScaleFactor({ pageScaleFactor: 2 })`, tap
      Again. For 3 s the sim's `run.tick` doesn't advance, and "Pinch out to start" lies inside the visual viewport.
- [x] In the same test, set the scale back to 1. The countdown then starts within 1 s, and the run's ticks and score
      match an unzoomed Again exactly (determinism; `naive-players` 32/32 and `ref-runs` stay byte-identical).
- [x] At scale 1, nothing changes: the run's `touch-action` on body, `#stage`, `.touch` and `.nozzle-pad` stays `none`.
      0100's e2e stays green, and an unzoomed Again → countdown time is within 100 ms of today's.
- [x] A pinch never sets `data-fold` and never opens the pause sheet (assert both stay unset across the zoom and unzoom).
- [x] At 1280×720 keys, nothing changes (scale is 1).

## Test plan
Extend 0100's e2e spec with the zoomed-Again case above. Keep every existing assertion.

## Out of scope
- Zooming the HUD during a run.
- A zoom control of our own.
- Resetting the browser's zoom from script.
