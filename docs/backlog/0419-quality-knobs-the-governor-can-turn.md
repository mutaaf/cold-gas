---
id: 0419
title: Quality knobs the thermal and ProMotion governor can turn (RenderQuality)
status: in-progress
priority: P1
size: S
lens: performance
created: 2026-11-30
by: operator
---

## Why
Track D owns the thermal / ProMotion governor. Track B's passes cost GPU time; the governor needs a simple switch for each,
not a reach into the renderer.

## What
`RenderQuality` (ScreenSpace.swift), read by the renderer at each frame's start; set `RenderQuality.current` on the main
thread (a stale read costs one frame):
- `renderScale: Float?`: the render scale (0.5 … the thermal cap), or nil for the renderer's own governor;
- `temporal`: Real's jitter and temporal resolve (off: MSAA and the spatial scaler alone);
- `ao`, `contactShadows`, `ssr`.
`RenderQuality.full` (the default) and `.lean` (temporal only). Switching any of them voids the history once (0412).
`-gpu-skip taa,ao,contact,ssr` turns the same off for a bench's attribution.

## Acceptance criteria
- [x] Each knob turns its pass off and its GPU time goes (bench: on vs off).

## Test plan
`-freedrive -bench` with and without `-gpu-skip taa,ao,ssr`.
