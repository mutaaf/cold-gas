---
id: 0436
title: Launch's phases, posture changes, resizes, quality steps and hitches are signposted
status: in-progress
priority: P2
size: S
lens: tech-health
created: 2026-11-30
pr: 554
by: operator
---

## Why
0300 put intervals for launch, the stage build and the flows on the Points of Interest lane. What the platform work
here changes (postures, resizes, the governor's steps, pausing off screen) and what a player feels (a hitch) left no
mark, so a trace couldn't say why a frame was late.

## What
- Events on the Points of Interest lane: `launch-phase scene`, `posture <name> <drawable>`, `resize <WxH>`,
  `quality <knobs>`, `stage drawing|paused`, `memory-warning`, `hitch <ms> at <Hz>`. The `launch` interval still runs
  from didFinishLaunching to the first frame; MetricKit (0293) still reports launch and hang diagnostics.

## Acceptance criteria
- [x] The events are emitted (Instruments → Points of Interest on the simulator)
- [ ] A phone trace across a fold shows `posture`, `resize` and no `hitch` after the resize frame

## Test plan
- Instruments → Points of Interest, subsystem com.mutaafaziz.coldgas, with `-pose-cycle 4`.
