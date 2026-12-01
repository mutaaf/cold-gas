---
id: 0404
title: The stage's draws keep their encoder state across meshes; argument buffers and ICBs measured and left out
status: in-progress
priority: P2
size: S
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
`drawMesh` forgot what it had set at every call, so each mesh (a wheel, a wing part, a parked car) set its pipeline, depth
state, cull, bias, winding, vertex buffer and four textures again: most of the stage's binding calls (0400's `binds=`).

## What
- `drawMesh` keeps what it set on the encoder (`Bound`) across consecutive calls; every pass start and every place other
  code sets state between them (the world, the marks, the sky, the late layers, the glints) calls `unbind()`.
- The shadow pass sets its cull mode once.
- Measured and not done: Tier-2 argument buffers for the stage's materials and an ICB for the props' GPU-culled lists
  (docs/NATIVE-FREEDRIVE.md §9.9 says why: what's left per draw is one material upload, and the props are 21 indirect
  draws a frame).

## Acceptance criteria
- [x] `binds=` falls on every stage scene; the looks hold in before/after shots.

## Test plan
`scripts/perf.sh` before/after; `scripts/perf-shots.sh` + `imgdiff.swift`.
