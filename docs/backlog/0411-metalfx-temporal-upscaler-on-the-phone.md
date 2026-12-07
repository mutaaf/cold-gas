---
id: 0411
title: MetalFX's temporal upscaler on the phone, with the spatial path as the fallback
status: in-progress
priority: P1
size: M
lens: performance
created: 2026-11-30
by: operator
---

## Why
The spatial scaler only sharpens one frame's pixels; MetalFX's temporal scaler (MTLFXTemporalScaler) accumulates the
jittered frames and upscales them in one encode, so a phone can render fewer pixels for a sharper, steadier picture.

## What
Runs on: the operator's Mac (renderer); needs a phone to see.
- `Renderer.ensureTargets`: for Real, where `MTLFXTemporalScalerDescriptor.supportsDevice`, a temporal scaler: the jittered
  tone-mapped frame (bgra8, perceptual, as the spatial scaler reads it), the resolved depth (depth32Float, not reversed),
  the motion (rg16Float, render pixels, scale 1) and the reactive mask (r8, iOS 17.4+). It writes the drawable itself when
  the drawable allows it, as the spatial scaler did (0297). Made again when the size or the temporal switch changes.
- Not supported, refused, or `-gpu-skip metalfx`: the own TAA (0410), then the spatial scaler. Anime: spatial. 8-bit: none.
- The jitter's sign MetalFX expects (`jitterOffsetX/Y`) is −(the projection's offset) by its header's wording; `-mfx-jitter-sign 1`
  flips it on a device without a rebuild, in case the phone shows a half-pixel wobble.
- `reset` on every cut (0412).

## Acceptance criteria
- [x] Compiles for a device (generic/platform=iOS) with the temporal path; the simulator build keeps its own TAA.
- [ ] On a phone (the operator, any): Real is sharper than before at the same scale, with no wobble (else `-mfx-jitter-sign 1`).

## Test plan
`xcodebuild … -destination 'generic/platform=iOS' build`; on a phone, `make device-bench-freedrive` (the owner runs it).
