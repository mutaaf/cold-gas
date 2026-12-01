---
id: 0423
title: Plants and posts feel the car go by, and a tree that holds a hit shakes (0338's first half)
status: shipped
pr: 558
priority: P2
size: M
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
A tree under its strength was a rigid post; grass and crowns ignored a car tearing past them (0338).

## What (Runs on: the operator's Mac)
- `DriveStreamer.breakCheck` reports a blow an item holds (`Hold`: a trunk under its strength, a bend sign; one per item per
  half second), `drainHolds()`.
- FreeDrive keeps the last four in `WDriveU.hitPos/hitDir` (where, when, push, swing, frequency); the props' vertex shader
  swings that instance about its foot, damped (a trunk ≈ 1 Hz, a sign ≈ 2.6 Hz), with a knock, a haptic and a camera shake.
- `WDriveU.sway` (the car's speed and direction): crowns and shrubs within 7 m lean away from the car's path (∝ v²), grass
  within 2.8 m is pushed out from under the body and bows down; grass on a tyre's track lies down (MATTER's trace B) and sits in
  the rut's floor.
- No CPU work per object: four slots in a uniform. `WorldDetail.sway` turns it off.

## Acceptance criteria
- [x] A 10 m/s hit on a thick tree shakes its crown (0338)
- [x] Grass the car drives through bends away and stands back up behind it

## Test plan
Simulator shots; RoadsideTests.
