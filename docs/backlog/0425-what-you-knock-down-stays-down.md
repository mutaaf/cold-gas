---
id: 0425
title: What you knock down stays down (debris kept where it rests, not re-simulated)
status: shipped
pr: 558
priority: P2
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
A felled tree, a fence bay or a sign stood up again, whole, the moment its prop cell was left behind (0227/0334): drive back
and the damage was gone (NATIVE-MATTER §5).

## What
- `DriveStreamer.restore` remembers each loose piece's resting pose (`lying`, by cell and item, up to `lyingCap` = 384, the
  oldest forgotten first, which then stands again) and keeps its instance hidden.
- When the cell comes round again, `relay` lays a pooled body back at that pose, asleep (nothing simulated until something
  touches it); live again, it's remembered afresh where it next rests.

## Acceptance criteria
- [x] Drive away from a felled tree and back: it lies where it fell
- [x] No per-frame work: a pose per piece, touched only when a cell comes or goes

## Test plan
Simulator; the streamer's `relaid` / `lyingCount` counters on `-fd-stats`.
