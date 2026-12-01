---
id: 0401
title: The iPhone's lit frame is rg11b10Float and every throwaway attachment is memoryless
status: in-progress
priority: P1
size: S
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
On a tile-based GPU the frame's cost past the shaders is what its attachments move through memory. The audit (0400's
`traffic=`) showed the HDR frame (rgba16Float, 8 B a pixel) moving the most: the MSAA resolve, the lamps' glow pass (a
load and a store of the whole frame), bloom's bright pass and the film all touch it, and nothing ever reads its alpha.

## What
- `Renderer.hdrFormat` is rg11b10Float (4 B a pixel). The MSAA tile pixel drops from 48 to 32 bytes with depth. `-hdr16`
  draws the old way for a phone A/B.
- The impostors' bake depth is memoryless (it was a private texture, cleared and never stored).
- The pass audit (docs/NATIVE-FREEDRIVE.md §9.9) records every pass's load and store actions.

## Acceptance criteria
- [x] `traffic=` falls on every scene; Metal MB falls by the frame's HDR half.
- [x] The looks hold: before/after shots at the same sim time, `imgdiff`.
- [ ] On a phone: no banding in the dusk sky (`-hdr16` against the default).

## Test plan
`scripts/perf.sh` before/after; `scripts/perf-shots.sh` + `imgdiff.swift`; a phone look at the Show's sky.
