---
id: 0418
title: Bloom and exposure hold with the new passes: the stunt-start glare gate still passes
status: in-progress
priority: P1
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
The glare fix (0270, 0291: no blinding opening, the car never a white smear) depends on what reaches bloom and the film pass.
The new passes sit between the main pass and bloom (AO and reflections multiply and add into the HDR frame) and after the
film pass (the resolve), so either could lift a highlight over bloom's threshold or wash the car.

## What
- Order kept so the glare's numbers mean the same: AO/contact (a multiply, ≤ 1) and the reflections (Fresnel-weighted, from
  this frame's own HDR, so never brighter than what's already on screen) go in before bloom; the lit air (0291) after them
  as before; the resolve works on the tone-mapped frame, after bloom and exposure, so it can't change either.
- The TAA's YCoCg clip keeps history inside this frame's neighbourhood, so a bright jet can't linger as a bloom-sized trail.

## Acceptance criteria
- [x] `scripts/glare.sh` (the gate, Debug, "ColdGas iPhone"): Show, Wall and Lineup all pass with the passes on:
      white97 max 0 / 0 / 0.017 % (≤ 0.5), car hot 0 / 0 / 0.07 % (≤ 0.5), carFloor 40 / 17 / 2 (≤ 60).

## Test plan
`cd ios && make glare` (run here as its steps under the simulator's flock; LESSONS: the script's own `mkdir` lock and the
agents' flock file clash).
