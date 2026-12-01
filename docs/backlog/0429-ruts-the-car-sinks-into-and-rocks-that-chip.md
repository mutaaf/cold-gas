---
id: 0429
title: Ruts the car sinks into, rocks that chip, ice you can see (what's left of Track C)
status: proposed
priority: P2
size: M
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
After 0420–0428 the ruts are in the mesh but not under the wheels: the drive's ground is `FreeWorld.ground`, so a car rolling
back along a 14 cm mud rut rides over its drawn floor. Boulders don't chip, a dragged K-rail leaves no gouge, and there is no
frozen water to see ice on (NATIVE-MATTER §5).

## What
- A CPU mirror of the trace's depth per live 16 m tile (a 64² float grid, written with the same strokes), read by the wheels'
  ground query in DriveCar (unscored: Free Drive and Roam only), so a wheel drops into a rut and a berm lifts it.
- A boulder hit past ≈ 8 m/s throws chips (the crash's pool) and leaves a lighter scar (a decal in MATTER's atlas).
- Dragged loose things press a stroke (their contact points, like a wheel's).
- WATER's lakes above the snow line frozen: the ice material drawn (a pale, glossy, cracked sheet).

## Acceptance criteria
- [ ] A wheel following a 14 cm rut sits in it (the body lower by ≈ the depth)
- [ ] A K-rail dragged across grass leaves a gouge

## Test plan
`swift test` (a drive test over a stroked tile); simulator shots in three looks.
