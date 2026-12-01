---
id: 0415
title: The car sits on the ground: ground-truth-ish AO at half size, temporally accumulated
status: in-progress
priority: P1
size: M
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
Nothing darkened where surfaces meet: the car's underside, the tyres' contact, the kerb under a fence, the ground at a
tree's foot, the set's barriers. The car floated a little on every surface the stage's blob decal (0153) or the world's
footprint rectangle (#365) didn't cover.

## What
- `cg_ao_fragment` at half size from the resolved depth: the view position and a normal from the nearer side of each axis;
  two slices (rotated per pixel by interleaved gradient noise and per frame), each side four steps out to 1 m (≤ 64 px), the
  highest horizon under a falloff (GTAO's integral, read as horizons' sines), faded out from 120 to 220 m.
- `cg_ao_accum_fragment`: a depth-aware 3 × 3 blur, then last frames' AO reprojected by the motion and clamped to this
  neighbourhood's range (no trail behind the car), 20 % of this frame a frame.
- Composed: a joint-bilateral upsample (four half-size texels by depth), multiplied into the HDR frame at 85 % strength in
  Real. **Anime:** occlusion is one more cel band (cool, flat, a hard edge). **8-bit:** none.
- With 0416 (contact shadows) in the same passes.

## Acceptance criteria
- [x] The car's sills, wheels and underside sit on the ground in Real and Anime; no halo round the car against the sky or
      far ground; no trail behind a moving car (`-ss-debug ao`).
- [x] GPU ms measured.

## Test plan
Shots: the lake (chase), the stage, the sea; `-ss-debug ao`; on and `-gpu-skip ao`; benches.
