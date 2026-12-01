---
id: 0430
title: The Duo in tabletop draws 3D for the top panel only, and every posture's drawable is the scene rect
status: in-progress
priority: P1
size: M
lens: performance
created: 2026-11-30
pr: 554
by: operator
---

## Why
The owner (2026-11-30): "make sure we use all iPhone Duo and iOS SDK efficiency patterns". In tabletop the bottom panel
is a controller (UIKit/SwiftUI). Any 3D drawn under it is wasted GPU time and heat. The posture's pixel count should also
decide where the governor starts: a smaller panel can afford a sharper render scale for the same GPU time.

## What
- `ColdGasLayout/RenderPlan.swift` (pure): the drawable for a `FoldLayout` is its scene rect × the screen's native
  scale (tabletop: the top panel; open: the whole inner display; closed and phones: the screen), the share of the window
  it covers, and the posture's name (`phone`, `phoneWide`, `tablet`, `duoClosed`, `duoOpen`, `duoTabletop`).
- The stage view's drawable follows `RenderPlan` (the stage view is the scene rect, so the layer is the top panel in
  tabletop), and the governor is seeded from the panel's pixels (0432).
- `RootViewController` logs `POSTURE <name> drawable WxH (N px, S% of the window)` and a `posture` signpost on each change.

## Acceptance criteria
- [x] RenderPlanTests: tabletop's drawable is 2007×1367 (the top panel, 47.9 % of the window) and ends at the fold; open
      is 2853×2007 / 2007×2853; closed 1398×2034; a 6.3-inch phone 1206×2622; every posture named
- [x] On the simulator (`-pose-cycle`), tabletop's `DRAWABLE` is the top panel's pixels, not the window's
- [ ] On a Duo: the tabletop drawable is the top panel (`POSTURE duoTabletop` in the console), the controller panel shows
      nothing 3D

## Test plan
- `cd ios/Packages/ColdGasCore && swift test --filter RenderPlanTests`
- `-pose-cycle 4 -mute` on "ColdGas iPhone": the POSTURE and DRAWABLE lines per pose.
