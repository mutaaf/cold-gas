---
id: 0432
title: One adaptive quality governor drives every knob from frame time, heat and Low Power Mode, with hysteresis that can't oscillate
status: in-progress
priority: P1
size: L
lens: performance
created: 2026-11-30
pr: 554
by: operator
---

## Why
The governor lived inside each course's Renderer (a scale, a 120/60 cadence and a two-level `shed`), with its own
thresholds per knob and its state reset on every course switch. The 100x push adds AO, SSR, denser props and LODs
(tracks A/B/C): each would grow its own governor and they would fight. One place has to decide, with hysteresis, and
never touch the scored sim.

## What
- `ColdGasQuality` (new pure target): `QualityKnobs` (render scale, cadence 120/80/60, effects AO/SSR/mirror/lit air,
  shadow refresh, density, LOD bias), `DeviceState` (thermal, Low Power Mode, the screen's top rate) and
  `QualityGovernor`: one ladder of rungs, each cheaper a second than the one above (pixels first at 120 Hz, then 80,
  then 60, then pixels to 0.5, then the effects one at a time). Down after 6 frames over 85 % of the budget; up only when
  the rung above is predicted under 70 % for 240 frames; a climb pushed back within 600 frames doubles that rung's wait
  (to 60 s). Heat and Low Power Mode are caps over the rung: they bite at once and let go through the climb. A posture
  change carries the pixel load across. `-scale` and `-fps` pin it; the simulator never sheds effects.
- The protocols tracks A/B/C plug into: `FrameTimeSource` (A's GPU timers), `QualityConsumer` (told when the knobs
  change), `TemporalHistory` (B's history reset).
- App: `QualityCenter` (one governor for the app, fed by the stage view), the Renderer reads `knobs` each frame; its
  old governor is gone (`shed` and Free Drive's grass quality now come from the knobs).

## Acceptance criteria
- [x] QualityTests: the ladder only gets cheaper and keeps pixels first; a light frame stays on the top rung; an
      overloaded one steps down to a rung that fits and stays; across 6–22 ms frames at full there are at most a ladder's
      length of changes in 60 s and none after; ±30 % noise holds; a bouncing climb waits longer each time (to 60 s);
      heat and Low Power bite at once, never jump back, Low Power never goes above 60 Hz; a fold carries the pixels; pins
      hold; the simulator sheds no effect; a 60 Hz screen has no ProMotion rungs
- [x] The scored sim is untouched (`node scripts/vectors.mjs --check`, the 52 run vectors)
- [ ] On a phone: a 10-minute Free Drive with thermal state rising shows `QUALITY` steps down and no step that comes
      straight back (console)

## Test plan
- `swift test --filter ColdGasQualityTests`; the simulator's QUALITY lines; `make device-bench-freedrive` on a phone.
