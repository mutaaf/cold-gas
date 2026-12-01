---
id: 0414
title: Water and wet ground reflect what's on screen (SSR), with the sky LUT where a ray misses
status: in-progress
priority: P1
size: M
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
Free Drive's water reflected the physical sky and a mirrored skyline (0320), never the car standing in it, the trees on the
bank or the hill across the lake; a soaked shore reflected nothing at all.

## What
- A half-size pass (`cg_ssr_fragment`) after the main pass, in Free Drive only: each pixel's world position from the depth,
  the land's surface there (`world_landAt`, 0310's surface array: water depth in A, wetness in B, through the new
  `DriveScene.bindLand`) says water (all of it) or wet ground (from 0.3 wetness up, at most 55 %); a ray from the eye
  reflected about the normal (water: up, a touch of the depth's; ground: the depth's where it's flat) marched in up to 22
  growing steps to 90 m against the depth, refined in 4, the hit's colour read from this frame's HDR, weighted by Fresnel
  (F0 0.02), the wetness and a fade at the screen's edge and the reach.
- A miss adds nothing: what the water already reflects (the sky-view LUT, the mirrored skyline) stays: that's the fallback.
- Composed into the HDR frame with the AO in one pass (programmable blending, no copy).
- **Anime:** stylised: the reflection's colour in two flat bands with a hard edge and a fixed strength, a painted shape, not
  a mirror. **8-bit:** none (its water is banded palette tiles).
- The stage's wet slab keeps its planar mirror (0163); the sets' tanks keep theirs.

## Acceptance criteria
- [x] On the lake and the sea, the car, the bank and the hills show in the water where the ray finds them; nothing where it
      doesn't; no streaks at the screen's edge (`-ss-debug ssr`).
- [x] Anime's reflection reads as painted; 8-bit unchanged.
- [x] GPU ms measured (docs/NATIVE-FREEDRIVE.md §11).

## Test plan
Shots: the lake and the sea, Real and Anime, on and `-gpu-skip ssr`, and `-ss-debug ssr`; `-freedrive -bench` on and off.
