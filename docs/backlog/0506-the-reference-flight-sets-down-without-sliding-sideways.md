---
id: 0506
title: The reference flight sets down on its mark without sliding sideways
status: ready
priority: P1
size: S
lens: authenticity
created: 2026-12-29
pr:
by: critic
---

## Why
The reference is the flight the game holds up as right. Players see it in Watch the reference, in the first run's taste and
as the ghost. Today it lands on the mark by sliding onto it. Node, main `7728eea`, body-frame velocity at the touchdown tick
(`docs/critique/2026-12-29-0935/td.txt`, script `td.mjs.txt`):

| reference | sideways at touchdown | forward at touchdown | horizontal total |
|---|---|---|---|
| Show | **2.55 m/s** (9.2 km/h) | 4.15 m/s | 4.9 m/s |
| Wall | **2.70 m/s** (9.7 km/h) | 1.03 m/s | 2.9 m/s |

On the Wall, the car comes down moving sideways 2.6 times as fast as it moves forward: a 69° crab onto four tyres. The real
car "hovered for about 1–1.5 s at under 3 m before settling", soft and upright, and touched down at 0.4 ft after 1.1 ft half a
second earlier (`docs/REVEAL_RESEARCH.md:181`, telemetry table at `:160-175`). Ours spends 1.61 s (Show) and 1.95 s (Wall)
under 3 m (`docs/critique/2026-12-23-0335/hover.txt`). It has the time to kill the drift and doesn't, because `steerToPad`
(`src/sim/autopilot.js:71-86`) stops steering for the last `level` + `fade` metres with whatever sideways speed it has.

These numbers have not moved since 0483 (#785) aimed the reference at the mark on 2026-12-23. 0194 owns the whole fix,
reference and thumb together, and has sat `proposed` since 2026-11-11 because the thumb half collides with 0182's slide
(0194, Builder attempt 2). The critic note on 0194 (2026-12-23) found that **the reference half needs no sim change**. This
ticket is that half, alone, so it can ship now.

## What
Only the input generator, `src/sim/autopilot.js` (the ledge pilots' `steerToPad` path, and its `SETTLE_LEDGE` / `FADE_LEDGE`
constants if needed). The reference has to arrive over the mark with its horizontal velocity already near zero. Plan the
time-to-go so the sideways and along-track speed reach zero at about `level` height, then hover down with the steer off as
today. No change to `src/sim/run.js`, the judge, the physics or the thumb assist, so no `SIM_VERSION` bump (#785 shipped an
autopilot change the same way). If the reference vectors or ghost hashes change, regenerate them in the same PR
(`npm run vectors`, AGENTS.md §3.4).

## Acceptance criteria
- [ ] Show and Wall references: sideways body speed at the touchdown tick **≤ 0.5 m/s** (the bar in 0194), and total
      horizontal speed **≤ 1.5 m/s**. Measured as `td.mjs.txt` does (`rotateInv(car.quat, car.vel)` on the tick the phase
      goes `air` → `landed`).
- [ ] 0483's bars in `tests/unit/reference-mark.test.js` still pass as written: `padMiss ≤ SHOW_MARK_FULL`, Precision 10,
      total ≥ 97.3, release to touchdown 4.0–4.95 s (the reveal ≈ 4.5 s), peak braking ≥ 3.0 g, soft sink.
- [ ] A new assertion in `reference-mark.test.js` pins both numbers above for the Show and the Wall.
- [ ] The Lineup reference is unchanged (its score and sha in `docs/critique/2026-12-29-0935/ref-runs.txt`: 91.7, 0378dbef).
- [ ] `naive-players` 32/32 and `naive-show` 54/54, unchanged; they don't fly the autopilot.
- [ ] At 390×844 touch, Watch the reference on the Show: a screenshot at touchdown shows the car upright in its haze on the
      mark, with no visible sideways skid in the frames either side of it.

## Test plan
Extend `tests/unit/reference-mark.test.js`: on the air → landed tick, rotate `run.car.vel` into the body frame and assert
`|x| ≤ 0.5` and `hypot(x, z) ≤ 1.5` for `show` and `wall`. Keep every existing bar. Paste the before/after table of
`td.mjs.txt` in the PR.

## Out of scope
The thumb (assist) half of 0194, and anything that touches the 0182 slide. 0194 keeps that half.
