---
id: 0433
title: The frame rate steps 120 → 80 → 60 and is always even, and every hitch is marked for Instruments
status: in-progress
priority: P2
size: S
lens: performance
created: 2026-11-30
pr: 554
by: operator
---

## Why
0280 pinned the display link (min = max) so frames are shown for an even time, but the only step down from 120 was 60:
a frame that needed 9 ms halved the rate. ProMotion shows 80 Hz evenly (every 1.5 of 120's intervals), so a frame that
fits 12.5 ms keeps two thirds of the smoothness instead of half. A hitch in a tester's hands left no mark to find.

## What
- The governor's ladder has an 80 Hz segment between 120 and 60 (0432), still pinned min = max = preferred.
- A frame shown for more than 1.5 of the cadence's intervals emits a `hitch` signpost (ms, Hz) on the Points of
  Interest lane, beside `resize`, `posture`, `quality`, `stage` and `memory-warning`.
- Audit (no change needed): three drawables (`maximumDrawableCount`), three uniform rings (`Renderer.inFlight`) behind
  one semaphore, `preferredFrameLatency` 2: the CPU can run at most two frames ahead, nothing allocates per frame.

## Acceptance criteria
- [x] QualityTests: the ladder's cadences are 120, then 80, then 60, never back up on the way down
- [x] A hitch on the simulator shows as a `hitch` event (Instruments → Points of Interest)
- [ ] On a ProMotion phone: a load that misses 8.3 ms settles at 80 Hz with an even interval (the -perf line's
      interval p95 within 10 % of 12.5 ms)

## Test plan
- `swift test --filter ColdGasQualityTests`; Instruments on the simulator; `make device-bench-all` on a phone.
