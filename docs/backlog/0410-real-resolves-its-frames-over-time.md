---
id: 0410
title: Real resolves its frames over time: jitter, motion vectors and a TAA that doesn't smear
status: in-progress
priority: P1
size: L
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
The owner, 2026-11-30: "100x better and more realistic, using every iPhone Duo and iOS SDK efficiency pattern". Real drew
with 4× MSAA and MetalFX's *spatial* scaler only: geometry edges were smooth but everything sub-pixel shimmered from frame to
frame: grass blades, fences, wires, the far tree line and the water's specular glints. Nothing carried a frame's samples
into the next, and nothing knew how the screen moved.

## What
Runs on: the operator's Mac (renderer). Track B of four (temporal pipeline and screen-space light).
- **Jitter** (Real only): the lens moves by a Halton (2, 3) sub-pixel offset each frame (8 phases), as a clip-space
  translation on the view-projection (the same form as 8-bit's snap). Anime and 8-bit are never jittered.
- **Motion vectors** (`ScreenSpace.swift`, `ScreenSpace.metal`), in two passes so no main-pass pipeline changes (LESSONS:
  a branch in the uber-shader cost ≈ 40 ms):
  1. *motion*: every pixel from the resolved depth, this frame's inverse and last frame's view-projection, moved into this
     frame's render space (Free Drive's floating origin). This is everything that stands still: the land, the roads, the
     GPU-culled indirect props, the grass, the water, the set.
  2. *objects*: what moves on its own drawn again over it with its last model matrix (the car, its spinning and steering
     wheels, its parts and the torn-off pieces, the parked row, the Wall's searchlights), depth-tested against the same
     depth, one draw a mesh.
  MetalFX's convention: render pixels, pointing to where the pixel was last frame, unjittered.
- **Own TAA** where MetalFX's temporal scaler isn't (the simulator has no MetalFX at all; a phone without the temporal
  scaler): on the tone-mapped frame at the render size, the nearest-depth motion in 3 × 3 (edges move with what's in front),
  a Catmull-Rom history, variance clipping inside the min/max box (no ghosts), 10 % of this frame at rest and up to 22 % in
  fast motion (less smear), and the reactive mask (0412). Then the spatial scaler (a phone) or the bilinear present.
- Every cut voids the history (0412).

## Acceptance criteria
- [x] Real's frames are jittered and resolved; Anime and 8-bit are not jittered.
- [x] Motion vectors for the camera and every moving draw; the floating origin's re-anchor doesn't smear.
- [x] The simulator shows the resolve: no ghost behind the moving car, no smear on the HUD-free frame, the grass and fences
      calmer than before (docs/shots/0410/).
- [x] GPU ms of each new pass measured on the simulator (docs/NATIVE-FREEDRIVE.md §11).
- [x] Scored sim bit-exact (`npm run vectors -- --check`, `make test`).

## Test plan
`cd ios && make test`; `node scripts/vectors.mjs --check`; Release build for the simulator and for a device (the MetalFX
path compiles only for a device); shots on "ColdGas iPhone": the lake, the sea and a moving drive, each look, on and with
`-gpu-skip taa,ao,ssr`, and `-ss-debug motion`; `-freedrive -bench` and the stage `-bench`, on and off.
