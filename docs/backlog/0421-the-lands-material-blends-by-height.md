---
id: 0421
title: The land's material blends by height, reads rock from the side on a cliff, and never shows its tiling
status: shipped
pr: 558
priority: P1
size: M
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
0310's land mixed its layers linearly (grass fading into rock like a cross-dissolve), read a cliff's detail from above (stretched
down the face), and its 1.9 m and 23 m detail repeated visibly along a verge.

## What (Runs on: the operator's Mac)
`world_land2` (World.metal), tier 1 of `WorldDetail.material` (`WorldGPU.spare.x`), on the terrain and the road's verges:
- anti-tiling: the 1.9 m and 23 m reads twice (the second turned 60° and offset), blended by a slow field (+2 taps);
- height-blended layers: soil's grain, rock's strata and cracks; snow fills the hollows first, the wet creeps up the low grain;
- triplanar rock where steep (+4 taps, only on steep rock), strata as bands along the face;
- the wet margin: soil darker, a film of water in the low grain at the edge (a sheen), a tide line where the wet band starts;
- a micro relief from screen derivatives (Real, within 60 m, no taps);
- per look: Anime keeps macro tones in three flat steps and a third of the fine grain; 8-bit only the macro steps.

## Acceptance criteria
- [x] Same tile, same light: grass-to-rock and snow edges follow the detail, not a linear fade
- [x] Every look checked (shots in docs/shots/0420/)
- [x] Tier 0 is 0310's exactly (`-world-classic`)

## Test plan
Simulator shots, three looks, before (`-world-classic`) and after.
