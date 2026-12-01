---
id: 0428
title: The world's detail is one knob set the quality governor drives
status: shipped
pr: 558
priority: P2
size: S
lens: performance
created: 2026-11-30
by: operator
---

## Why
Track D (the quality governor, Duo) needs to trade the near field, the material and the land's life for frame time without
knowing their insides.

## What
`WorldDetail` (World/WorldDetail.swift), `WorldView.knobs`: `fineLevels` (0…3), `rutLevels` (0…2), `material` (0…1), `sway`,
`grass` (× radius). Each is free to change any frame (a level less is tiles no longer asked for; the rest are uniforms).
`WorldDetail.classic` is 0310's world (`-world-classic`).

## Acceptance criteria
- [x] Every knob turned at runtime takes effect the next frame without a rebuild or a hitch

## Test plan
Set each knob at runtime on the simulator (`-world-classic` for the classic set); `make perf` freedrive.
