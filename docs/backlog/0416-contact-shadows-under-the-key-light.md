---
id: 0416
title: Contact shadows under the key light, where the shadow map is too coarse
status: in-progress
priority: P2
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
The key light's map is 2048² over a 56 m box (2.7 cm a texel, filtered over four): the last few centimetres where a tyre
meets the ground, a sill over the road or a part lying on the slab lose their shadow, so they float.

## What
In the AO pass (0415), for pixels within 45 m that face the key light: a 10-step march toward it in view space over
0.18 m (+0.6 % of the distance), lifted off the surface a hair; a depth in the way by 1 cm to 12 cm shadows it, less the
further along the march it's met (a first try at 0.35 m with a hard 0/1 drew a hard-ended slab of shadow on the water beside
the car, where the shadow map's own shadow didn't reach: a contact shadow is the map's last centimetres, not a shadow). Accumulated
with the AO, composed at 55 % (Real), as a cel band (Anime), never in 8-bit. `RenderQuality.contactShadows` turns it off.

## Acceptance criteria
- [x] The tyres' contact and the underside's line darken on the ground under the key light.
- [x] No acne on open ground (the lift), no shadow from the sky.

## Test plan
`-ss-debug ao` on the lake and the stage; `-gpu-skip contact`.
