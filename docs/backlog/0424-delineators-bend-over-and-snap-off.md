---
id: 0424
title: Delineator posts lie down under a slow car, stand back up, and snap off under a fast one (0338's second half)
status: shipped
pr:
priority: P2
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
Delineator posts had no collider: the car drove through them as if they were light (0338).

## What
- Posts are breakable roadside items (`PropSolid.Kind.post`, `Roadside.post`, after the rest of the roadside so their indices
  don't move), a fixed HDPE box in the engine.
- Under `DriveStreamer.postSnap` (8.5 m/s, ESTIMATE) a post gives way: its collider goes while the car is over it (the car
  keeps its speed), it swings flat and back (0423's slots), and it stands again 1.25 s later once the car is 3.2 m clear.
- Faster, it snaps: a 1.8 kg `LooseKind.post` body (the procedural post's mesh), thrown on, heard as plastic, kept (0425).

## Acceptance criteria
- [x] A post is knocked flat and lies there (0338)
- [x] A slow car isn't stopped by a post (RoadsideTests.aDelineatorBendsUnderASlowCarAndSnapsUnderAFastOne)

## Test plan
`swift test` (RoadsideTests); simulator.
