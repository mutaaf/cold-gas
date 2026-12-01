---
id: 0403
title: No pipeline is compiled and no world is built on the main thread once the first frame is up
status: in-progress
priority: P1
size: M
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
Entering Free Drive built the world's view, its water and its traces on the main thread (Game.driveFrame → attach): a
dozen pipelines, the props' meshes and the impostors' photographs. That froze the frame on the way into every drive. The
physical sky's four pipelines were made on the first drive frame that wanted them. The bench's
`compiles-after-launch` was a counter nothing incremented.

## What
- `FreeDrive.prepare` builds the view, water and traces on a user-initiated queue when the drive starts; the drive's
  renderer is shown once they're ready (the screen before keeps drawing, as it does while a renderer is built).
- The sky's LUTs and pipelines are made with a drive's renderer, on its build thread, through the archive.
- `PipelineStats` wraps every pipeline creation and counts what lands on the main thread after the first frame (`compiles=`,
  `compilems=`, BENCH's `compiles-after-launch`); the attach's own stall is `stall=`.

## Acceptance criteria
- [x] `compiles=0` and the drive's `stall=` near zero in the `freedrive` and `cycle` scenes on the simulator.
- [ ] On a phone: no frozen frame on the way into Free Drive or a roam.

## Test plan
`scripts/perf.sh` (freedrive, cycle) before/after.
