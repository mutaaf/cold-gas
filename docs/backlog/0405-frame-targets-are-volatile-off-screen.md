---
id: 0405
title: The frame's targets are volatile while the app is off screen; Metal 4 written down, not built
status: in-progress
priority: P2
size: S
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
In the background the drawn renderer still held its frame targets (the HDR and LDR frames, resolved depth, mirror,
bloom's chain, the key light's 2048² map), tens of MB on a phone, all redrawn from scratch every frame. iOS ends the app
that holds the most when memory runs short; volatile memory it can take back without asking.

## What
- `Renderer.targetsVolatile(true)` on didEnterBackground (after the frames in flight), `false` on willEnterForeground. No
  rebuild: a purged target comes back undefined and is drawn over. Idle renderers already drop theirs (0299); a memory
  warning still drops idle renderers.
- Metal 4 (MTL4CommandQueue, argument tables, residency on iOS 26): not built. The note in NATIVE-FREEDRIVE §9.9 says why.

## Acceptance criteria
- [x] The background transition marks the drawn renderer's targets volatile and the next frame draws normally.
- [ ] On a phone: background memory (Xcode's memory report) lower with a run on screen before.

## Test plan
Simulator: background and foreground the app with `-perf`; the MEMORY line and the next frames. Phone: the memory gauge.
