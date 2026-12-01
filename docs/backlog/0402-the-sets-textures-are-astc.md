---
id: 0402
title: The sets' big textures load as ASTC 4×4, a quarter of their memory and sampling bandwidth
status: in-progress
priority: P2
size: M
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
The three sets' textures load as RGBA8 with generated mips: 50.7 MB across the twenty that are 256² or more, held while
each set's renderer is kept. ASTC 4×4 is 8 bits a texel and every iPhone samples it in hardware.

## What
- `ios/scripts/bake-astc.swift` writes `tN.ktx` (KTX 1, ASTC 4×4, full mip chain, filtered in linear light for colour,
  flipped where the stage asks) beside each opaque PNG of 256² or more, from the PNG's raw bytes, and `Stages/astc.json`
  with each PNG's SHA-256. ImageIO's ASTC writer stores block rows bottom-up, so each level goes in upside down.
- `Stage.swift` uploads the .ktx (one blit a level into a private texture) and falls back to the PNG; `-no-astc` forces
  the PNGs. Textures with any transparency stay PNG.
- `tests/unit/ios-astc.test.js` fails when a PNG changes (scripts/native-stage.mjs) until the bake runs again.

## Acceptance criteria
- [x] Every baked level-0 decodes within 44 dB PSNR of its PNG (most 50–62 dB).
- [x] Metal MB falls on every set; the looks hold in before/after shots.
- [x] A stale .ktx fails `npm test`.

## Test plan
`swift ios/scripts/bake-astc.swift`; `npm test`; `scripts/perf.sh`; `scripts/perf-shots.sh` + `imgdiff.swift`.
