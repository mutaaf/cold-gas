---
id: 0420
title: The near field is the ground the car drives on (finer CDLOD levels, ruts in silhouette)
status: shipped
pr: 558
priority: P1
size: L
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
The owner, 2026-11-30: "100x better and more realistic … landscape realism, water realism, effects of the environment on the
vehicle and the vehicle on the environment". Near the car the land was a 4 m grid: a 5–12 m river's banks were sawtooth facets
(docs/shots/0350/river-real.jpg), the wheels sat on the exact ground while the mesh under them was 4 m triangles, and MATTER's
ruts (0331) were only shaded (0336: a 14 cm mud rut had no silhouette).

## What (Runs on: the operator's Mac)
- **Three real levels under the 128 m leaf** (`TileSpec.fineLevels`): 64 m at 2 m, 32 m at 1 m, 16 m at 0.5 m between
  vertices, built by the same `FreeWorld.tile` from the exact ground, cached in WorldCache slots like every tile, geomorphed
  like every level. CDLOD's distance is now 3D (selection and the vertex morph), so a high camera doesn't ask for them.
- **Two GPU-only rut levels** (8 m at 25 cm, 4 m at 12.5 cm) only where MATTER's atlas has a layer: no vertex buffer, the
  real ancestor's surface on its own triangles (no morph needed), lowered by the trace (`matter_heightAt`), the trace part
  morphing to the parent grid and fading to nothing by 26 m (inside the 16 m level's 35 m split).
- Grass on every real tile at the leaf or under it, on a world-anchored grid (each clump drawn by the one tile its point falls in).
- Knobs: `WorldDetail.fineLevels`, `.rutLevels` (Track D's governor); `-world-classic` turns it all off for A/B.

## Acceptance criteria
- [x] A river's bank is drawn at 0.5–1 m near the car (no sawtooth)
- [x] A rut's edge shows in silhouette near the car (0336)
- [x] No cost when nothing's traced (no rut tiles drawn)
- [x] Neighbours meet without cracks (WorldTests: parent agreement, odd vertices on the parent's surface, shared edges)
- [x] Scored sim bit-exact (`node scripts/vectors.mjs --check`)

## Test plan
`swift test` (WorldTests.theNearFieldsFinerTilesAgreeWithTheLeaf); simulator shots before/after in three looks
(docs/shots/0420/); `make perf` freedrive/stream before and after.
