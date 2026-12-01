---
id: 0417
title: Each look keeps its own pixels: the temporal path is Real's alone
status: in-progress
priority: P1
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
A temporal resolve smears what must stay crisp: Anime's ink is drawn from the depth at the render size (0290) and its edges
are the look; 8-bit's blocks are whole pixels on a snapped lens. Jittering either moves the ink and the outline by a
sub-pixel every frame and the resolve then blurs them.

## What
| | Jitter + TAA / temporal MetalFX | AO + contact | SSR | Upscale |
|---|---|---|---|---|
| Real | yes | yes (85 %, 55 %) | yes | MetalFX temporal (else TAA + spatial) |
| Anime | no | a cel band | painted: two bands, hard edge | MetalFX spatial |
| 8-bit | no | no | no | whole blocks, nearest (unchanged) |

## Acceptance criteria
- [x] Anime's ink and 8-bit's outline are pixel-identical in structure to before (no jitter) in the shots.

## Test plan
Shots of each look before (main) and after, docs/shots/0410/.
