---
id: 0439
title: The new passes read the governor's knobs: AO, SSR, LOD, scatter density and the shadow's refresh
status: proposed
priority: P1
size: M
lens: performance
created: 2026-11-30
pr:
by: operator
---

## Why
0432 defines the knobs and the order they're shed in, but only the render scale, the cadence, the mirror, the lit air
and Free Drive's grass read them today. The passes the 100x push adds (track A's GPU timers, B's AO/SSR/TAA, C's
terrain LOD and scatter) must each read the same knobs instead of growing their own governor.

## What
- A: `QualityCenter.shared.timing = <FrameTimeSource>` (its GPU timers replace the command buffer's start-to-end), and
  the shadow pass honours `knobs.shadowEvery`.
- B: AO and SSR off when `knobs.effects` lacks them; the TAA owner conforms to `TemporalHistory`.
- C: `knobs.density` thins instanced scatter and grass (drawn only; colliders unchanged), `knobs.lodBias` coarsens LOD
  picks.

## Acceptance criteria
- [ ] Each knob, forced by a debug flag, changes its pass's cost in `-bench`'s pass times
- [ ] No knob reaches the sim, a tick or a collider (`node scripts/vectors.mjs --check`; Free Drive's prop colliders
      are the same at density 0.5)

## Test plan
- `make bench` and `make bench-freedrive` with each knob forced.
