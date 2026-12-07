---
id: 0434
title: Nothing is drawn off screen, and the background lets go of the GPU's frame-sized memory
status: in-progress
priority: P1
size: S
lens: performance
created: 2026-11-30
pr: 554
by: operator
---

## Why
The display link paused in the background only. With Control Center or Notification Center pulled down, a call's
banner, the app switcher or a system alert, the app is inactive but kept drawing the full stage at up to 120 Hz behind
them. In the background it kept every course's renderer and the drawn one's frame-sized targets (HDR, LDR, bloom, the
mirror, MetalFX, the 2048² shadow map): tens of MB that make iOS end a backgrounded game first.

## What
- The stage view's link runs only while it can be seen: a window, not hidden, the app active and in the foreground
  (`updateRunning`, a `STAGE drawing|paused …` line and a `stage` signpost). A resume resets the frame clock, applies the
  drawable size at once and resets temporal history (0431's hook).
- Going to the background drops the idle renderers and releases the drawn one's frame-sized targets and shadow map
  (`Renderer.releaseTargets`; the track, the dents, the pipelines and the meshes stay). The first frame back remakes
  them. A memory warning while the stage is off screen does the same.
- `MEMORY background: A MB → B MB` in the log.

## Acceptance criteria
- [x] On the simulator: Settings opened over the game pauses the link (`STAGE paused background`), the footprint drops
      (numbers in the PR), and coming back draws again with no compile
- [ ] On a phone: Control Center pulled down over a run shows `STAGE paused inactive` and the run's pause sheet

## Test plan
- Simulator: launch, `xcrun simctl launch <id> com.apple.Preferences`, then relaunch the game: the STAGE and MEMORY lines.
