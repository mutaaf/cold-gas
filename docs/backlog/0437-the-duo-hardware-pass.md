---
id: 0437
title: The Duo hardware pass: tabletop's panel, a fold mid-run, the governor warm, on a real iPhone Duo
status: ready
priority: P1
size: S
lens: platform
created: 2026-11-30
pr:
by: operator
---

## Why
NATIVE.md §5: nobody has watched the fold work on Duo hardware; the simulator can't move the hinge (simctl), so 0430,
0431 and 0434 were measured with `-pose-cycle`'s emulated windows. Runs on: the operator's Mac and a Duo (never the
owner's own phone without asking).

## What
A checklist run on a Duo with a Debug build and the console open.

## Acceptance criteria
- [ ] Tabletop: `POSTURE duoTabletop drawable` is the top panel; nothing 3D under the controller
- [ ] Book → tabletop → book mid-run: one `DRAWABLE` line a fold, no `PIPELINES` or compile, the run doesn't pause
- [ ] Flat on a table: `duoOpen`, edge to edge; the hinge's detent haptic ticks; the angle changes only the light
- [ ] Ten minutes of Free Drive: `QUALITY` steps only down as it warms, none back within a minute
- [ ] Control Center over a run: `STAGE paused inactive`; back: no hitch beyond the first frame

## Test plan
- `make device` with a Debug build on the Duo; Instruments → Points of Interest across a fold.
