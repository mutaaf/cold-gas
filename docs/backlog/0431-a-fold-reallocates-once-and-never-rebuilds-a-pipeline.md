---
id: 0431
title: A fold or a rotation reallocates the drawable once, when the size settles, and never rebuilds a pipeline
status: in-progress
priority: P1
size: S
lens: performance
created: 2026-11-30
pr: 554
by: operator
---

## Why
LESSONS 0075: a fold is a resize that passes through sizes no pose has. The stage view applied every layout pass's size
at the next frame, so a fold could reallocate the drawable and every frame-sized target (HDR, LDR, bloom's chain, the
mirror, MetalFX's scaler) several times in a few frames: hitches exactly when the player is moving the phone. NATIVE.md
§5 already said "reallocate the drawable only once the size settles"; nothing did.

## What
- `DrawableSettler` (ColdGasLayout, pure): a new size is applied once it has held for 4 display frames (≈ 33 ms at
  120 Hz); a size that keeps changing (a window being dragged) is applied every 24 frames; a size that comes back is never
  applied; coming back from the background applies at once.
- A resize remakes the frame-sized targets only: the pipelines, meshes, rings and heaps stay (`compiles-after-launch`
  unchanged across a pose cycle).
- The hook for temporal passes (track B): `TemporalHistory.resetHistory(.resize | .scale | .resume)` (ColdGasQuality);
  the stage view calls it on the drawn renderer when it conforms, after a resize, a renderer swap and a resume.
- The governor carries the pixel load across the resize (0432 `panelChanged`).

## Acceptance criteria
- [x] RenderPlanTests: a rotation resizes once; a fold through four in-between sizes reallocates once, at the end; a size
      that comes back is never applied; a dragged window every 24 frames; `force` applies at once
- [x] `-pose-cycle` on the simulator: no compile after launch across book → tabletop → closed → sideways → book
- [ ] On a Duo: folding to tabletop mid-run shows no hitch beyond the resize frame (Instruments, `resize` and `hitch`
      signposts)

## Test plan
- `swift test --filter RenderPlanTests`; `-pose-cycle 4` (POSE lines: hitches, compiles-after-launch).
