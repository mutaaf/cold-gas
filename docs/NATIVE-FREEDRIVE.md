# NATIVE-FREEDRIVE.md: Free Drive on the iPhone, a world without an edge

The owner, 2026-11-11: "unlock a free drive mode within the same game map with semi infinite rendering using the
latest and greatest in open source metal and game repos, think superior innovation here". NATIVE.md §1 had Free Drive
as "Not in v1"; this document replaces that line for Free Drive (the Sandbox, builds, side quests and the rocket's
flight stay out). Written 2026-11-11 by the operator's session. Tickets: 0213 (this design), 0214 (the world), 0215
(driving it), 0216 (the bench).

## 1 · What the player gets

- **The same map.** Free Drive starts on the Show's apron: the Wall, the parked row, the pad, the launch complex, all
  of it drawn and solid exactly as in a scored run (the same stage, the same colliders). You can drive up the curl.
- **Then it doesn't end.** Past the 3 km concrete apron the land begins, in every direction: mountain ranges,
  mesas, forest hills and a coast, cut by roads that leave the apron and keep going, junction to junction, as far as
  anyone will drive. The horizon is real: the far ranges at 20–30 km stand against the sky.
- **Blue hour.** The keynote look (AGENTS.md §1): the sun just under the horizon, a cold gradient sky with its last
  warm band, matte land going violet with distance, the roads' delineators catching the headlamps.
- **Unscored.** No judges, no board, no vectors, no Worker: nothing a drive does reaches a score (§6).

## 2 · The survey: what's out there, what we take, what we skip

Every dependency must be permissive (MIT, Apache-2.0, BSD, zlib) and, by NATIVE.md §2.3, vendored or written by us:
no remote packages. Nothing below adds a binary dependency to the app; what we take is either an Apple framework, an
algorithm from a paper, or a tool for the offline asset pipeline.

| Candidate | Licence | Verdict | Why |
|---|---|---|---|
| **CDLOD terrain** (Strugar 2009, "Continuous Distance-Dependent Level of Detail") | paper (an algorithm) | **Take** | A quadtree of fixed 33×33 tiles chosen by distance; each tile is a pure function of (seed, level, x, z), so it streams on any thread and caches by key. The geomorph (each vertex slides to its parent's height across the last 30 % of its range) kills popping without stitching. Maps 1:1 onto chunked procedural generation and onto the physics' cells. |
| Geometry clipmaps (Losasso & Hoppe 2004; GPU Gems 2 ch. 2) | paper | Skip | Nested rings of a heightmap texture updated toroidally. Great for a stored DEM; for a procedural source it means re-rasterising texture rings on the CPU each move and sampling in the vertex shader. CDLOD gives the same screen-space error with independent cacheable tiles. |
| Concurrent binary trees (Dupuy 2020; Benyoub & Dupuy, HPG 2024, "CBT for large-scale game components") | paper; the 2024 demo repo states no licence and is DX12 | Skip (watch) | GPU-side adaptive tessellation is the state of the art for planet-scale terrain, but it wants a GPU heightfield and compute every frame; with no licence on the reference code we'd write it from the paper. It's the v3 path if the land ever needs sub-metre detail at 120 Hz. |
| **Floating origin** (Thorne 2005; every open-world engine) | technique | **Take, twice** | The engine (Rapier) stores f32: at 30 km its ulp is 2 mm, which is suspension noise. The world's engine origin moves with the car in 512 m steps (the web's world.js rebase, ported: `World.ox/oy/oz`, constants until now). The renderer draws camera-relative: positions stay `Double` on the CPU and become `Float` only as `position − origin`, the origin snapped to 256 m (exact in f32). |
| **Background chunk streaming** (GCD) | Apple | **Take** | Tiles, road ribbons and prop instances are built on a concurrent utility queue, uploaded on the main thread under a per-frame budget, nearest-and-ahead first (the camera's velocity 2 s ahead), into a pool of preallocated slabs (no allocation in the frame, NATIVE.md §2.5). |
| **Metal 4 residency sets** (`MTLResidencySet`, iOS 18+) | Apple | **Take the shape, not yet the API** | The stage renderer is on the Metal 3 encoder API with implicit residency. The world's buffers live in a fixed slab pool so that moving to MTL4 command buffers is "add the pool to one residency set", not a rewrite. The migration is the stage renderer's (0153's track). |
| Metal 4 argument tables (`MTL4ArgumentTable`) | Apple | Skip for now | Same reason: they come with MTL4 command encoders. The world's pipelines bind three buffers. |
| ICBs and GPU-driven culling | Apple | Skip (v2) | The quadtree selects ≈ 120–180 tiles and a few dozen instanced prop draws a frame; CPU culling of the tree is microseconds. GPU-driven culling pays off at thousands of draws (forge's dense props, below). |
| **Mesh shaders** (Metal 3+, Apple7 GPUs: every phone we target) with **meshoptimizer** meshlets | meshoptimizer: MIT (v1.x, Dec 2025; `clusterlod.h` MIT) | **Take for the asset pipeline; the draw path in v2** | meshoptimizer runs offline in the forge pipeline (tools/forge, another agent's), not in the app: `meshopt_simplify` makes each prop's LOD chain, `meshopt_buildMeshlets` its meshlets, `clusterlod.h` a Nanite-style cluster hierarchy for the heaviest assets. The app's prop interface (§4.4) takes a list of LOD meshes now and a meshlet stream later. |
| **MetalFX** spatial upscaling | Apple | **Keep** (already in) | The governor's resolution floor. |
| MetalFX temporal upscaling (WWDC26's redesigned upscaler) | Apple | v2 | Needs motion vectors and jitter from every pipeline in the renderer (plumes, mist, crash included): a renderer-wide change. The biggest quality win at 0.5 scale once it's done. |
| MetalFX frame interpolation (`MTLFXFrameInterpolator`, iOS 26) | Apple | Skip in v1, documented fallback | Rendering 60 and presenting 120 doubles the budget, but adds a frame of latency to a driving game and needs motion vectors and a UI pass after interpolation. If the device bench misses 120 Hz in Free Drive at the resolution floor, this is the lever, behind a setting. |
| Sparse textures / virtual texturing | Apple / technique | Skip | The land is shaded procedurally (biome palette from the vertex, slope and two noise octaves in the fragment): there's no unique texture to page. |
| Jolt Physics | MIT | Skip | Rapier (Apache-2.0) is already vendored, bit-exact with the web's, and handles the scale once the origin floats. Two engines would be two contact models. Our vehicle is our own (Pacejka, raycast suspension), so Jolt's vehicle constraint brings nothing. |
| FastNoiseLite | MIT | Skip | Float noise in another family. We port the web's integer-hashed value noise (src/sim/noise.js): the same hills' character as the web's endless world, and only `+ − × ÷` and `floor` (deterministic everywhere). |
| Wave function collapse road layout (Gumin) | MIT | Skip | Tile-based; our roads are continuous splines on a lattice (§4.2). |

Sources: Apple's WWDC26 Metal and Games guides (Metal 4.1, the redesigned MetalFX upscaler, MetalFX frame interpolation
and upscaling session 357); meshoptimizer's README and `clusterlod.h` header (MIT, v1.0 Dec 2025, v1.2 tag); the CBT
papers (Dupuy 2020, Benyoub & Dupuy 2024) and github.com/AnisB/large_cbt (DX12, no licence file found).

## 3 · The budget

120 Hz is 8.33 ms. NATIVE.md §4 measured the Show on a cool iPhone 15 Pro Max at GPU 6.1 ms (render scale 0.5,
MetalFX). Free Drive keeps the same renderer, so the world has to fit in what the stage leaves, and the stage is
mostly out of view once you leave the apron:
- **Terrain** ≤ 1.0 ms GPU: ≤ 180 tiles × 2,048 triangles (≈ 370 k), one pipeline, no textures, receives the key
  light's shadow but never casts (the shadow box is the car's 56 m square anyway).
- **Roads** ≤ 0.3 ms: ribbons of 4 m quads within 2 km.
- **Props** ≤ 0.6 ms: instanced, ≤ 24 k instances within 1.2 km, faded out by distance (no pop).
- **Off in Free Drive:** the mirror (the wet slab's quarter redraw) once the car is off the apron, the searchlight
  beams beyond 1.5 km. The stage's static mesh is culled as a whole beyond 6 km.
- **CPU** ≤ 1 ms main thread: quadtree selection, uploads (≤ 2 tiles a frame), the sim (2 ticks at 120 Hz:
  ≈ 40 µs), the streamed colliders (one 16 m cell a tick at most).

**When it doesn't fit (0432):** the one governor (NATIVE.md §4, `ColdGasQuality`) sheds in a fixed order: pixels at 120 Hz,
then 80 Hz, then 60 Hz and pixels to 0.5, then the shadow every other frame, SSR, the mirror, `density` 0.75 (grass cut to
two thirds today; scatter when track C reads it), AO, `lodBias` +1, the lit air, `density` 0.5 (no grass). The world reads
`knobs.worldQuality` (2 full, 1 cut, 0 off) and `knobs.density`/`knobs.lodBias` directly; none of them changes a collider,
the drive's physics or a scored run. On the Duo the budget is per panel: tabletop draws the top panel only (2.74 M pixels at
3×, 47.9 % of the window), so it starts sharper (0.9) than book (5.73 M, 0.8).

The bench: `-freedrive -bench` drives the autopilot along a road out from the apron for 10 s and prints `BENCH`
with frame times and the world's counters (tiles drawn, triangles, instances, uploads, cache MB).

## 4 · The world (ColdGasWorld, pure; the app draws it)

A new target in `ios/Packages/ColdGasCore`, **`ColdGasWorld`**: Foundation only, no Metal, `swift test` on macOS and
Linux. Everything in it is a pure function of the seed and a coordinate. It never touches the scored sim.

### 4.1 Terrain

- **Noise:** src/sim/noise.js in Swift (`hash2` with `Int32` wrapping multiplies, value noise with a quintic fade and
  analytic gradients, `fbm`, `ridged`). The web's endless world draws from the same functions.
- **Land:** four biomes blended by low-frequency fields (mountain ranges from ridged noise, mesas and dunes, forest
  hills, a coast that falls into the sea), heights in metres, with the exact gradient for normals. Unlike the web's
  endless world (laid out along a north-going valley), these fields are isotropic: the land goes on in every
  direction.
- **The site:** inside the Show's 3 km floor (|x|, |z| < 1,500 m) the land is the floor: 0 m, flat. From the floor's
  edge the relief grows over 1.6 km (a smooth C¹ ramp), so the apron sits in a broad basin and the ranges rise
  around it.
- **Carving:** the ground under and beside a road is the road's own grade: flat under the shoulders, then a 1:4
  recoverable apron to the natural land (the web's roads.js rule), blended by distance to the nearest road.

### 4.2 Roads: a lattice that never ends

The web's endless road is one road generated sequentially northward (z only grows), which is why it can't serve a
world with no edge. Native Free Drive uses **lattice roads**:
- The plane is cut into 1,024 m cells. Each cell has one **junction**, jittered inside it by a hash of (seed, cell).
- Each junction joins its east and its north neighbour (so every junction has up to four roads). A hash drops some
  links (never two at one junction), so the network isn't a grid.
- A link is a Hermite curve between its junctions; the tangents at a junction come from the directions to its
  neighbours, so roads flow through junctions. It's sampled every 4 m.
- **Elevation:** each sample's target is the land averaged across ±60 m along the curve, then clamped to a 9 %
  design grade by forward/backward passes and pinned to the junctions' heights, so two links meeting at a junction
  agree. Banking from curvature, up to 6 %.
- **Locality:** any point's road depends only on the links of the 3×3 cells round it, built from (seed, cells). So
  the network is infinite in every direction and the same everywhere it's asked for, in any order.
- **The site:** links are clipped where they reach the floor: roads leave the apron's edge in every direction.
- **Look:** the web's endless road's cross-section: asphalt, white edge lines, a dashed centre line, a gravel
  shoulder, delineator posts every 50 m with a reflector that catches the headlamps.

### 4.3 Streaming and LOD (the app's `WorldView`)

- **CDLOD quadtree** over the plane: roots of 16,384 m, eight levels down to 128 m leaves (33×33 vertices, 4 m), split
  where the camera is within 2.2 tile sizes. Leaves are drawn; each tile has skirts (1.5 of its steps) against cracks.
  - The split has to be at least twice the node, or neighbours can be two levels apart and the skirts show. The first
    cut used 1.6, and from 5 km a pale sheet stood over a summit.
- **Geomorph:** each vertex carries its own height and the height its parent level would give it there (the coarse
  grid's bilinear value); the vertex shader slides between them over the last 30 % of the tile's range.
- **Tiles** are generated on a background queue, cached in an LRU (by bytes), uploaded into pooled slabs.
- **Camera-relative:** each tile's vertices are relative to its own corner; its draw passes `corner − origin` as
  `Float`. The stage at the centre is drawn with a `−origin` model; the car with `carPos − origin`.
- **Roads:** per 512 m cell, the ribbons of the links crossing it, within 2.5 km; **props:** per 128 m cell, instance
  lists within 1.2 km.

### 4.4 Props, and the forge's assets

`ScatterProp` (pure): where things stand, from a jittered 8–16 m grid per 128 m cell: kind, position, yaw, scale.
Densities by biome and slope; nothing on a road, its shoulder or the floor. Kinds are strings
(`tree.spruce`, `tree.broadleaf`, `shrub`, `rock`, `post`).

What each kind looks like is the app's **`PropLibrary`**, a small interface:

```swift
protocol PropSource {
    /// The LOD chain for a kind (finest first) in the stage's 44-byte vertex format, and each LOD's end distance (m).
    func lods(for kind: String) -> [PropMesh]?
}
```

The app ships a procedural source (cones, a canopy, a faceted boulder, a post), so Free Drive draws with no assets.
The forge pipeline's props (tools/forge, .glb → the stage's format by scripts/native-stage.mjs, not edited here) plug
in as a second source that reads `Resources/Props/<kind>/lod<i>.bin` + `props.json` when present, first match wins.
Meshlets (meshoptimizer) later extend `PropMesh`, not the interface.

## 5 · Driving

- **The car is the scored car:** the same Swift `Vehicle` and `step`, the same tyres, fan and jets; the drive levels'
  Standard hands (Hands.swift). Free Drive is a `Course` of its own (`drive`), never one of the three.
- **Its world:** `createWorld` gives the drive course the Show's colliders (floor, the Wall's deck, steel, the parked
  row, the launch complex) and a **streamer**: 16 m cells of the exact ground as trimeshes (2 m posts) within ±3 cells,
  the next cell built one a tick, plus tree trunks and boulders as solids. The world's origin floats (§2).
- **Controls:** the app's controls as they are (classic stick and pedals; LIFT/LAND fly the jets as on the Lineup).
  Another agent is reworking ios/ColdGas/Input; Free Drive consumes `Controls` and `LiveRun`'s touch types.
- **Camera:** the web's drive camera (src/drive/camera.js): chase (trailing the heading, longer with speed, clear of the
  ground) and bumper.
- **Reset:** back on the nearest road; upside down for 2 s or fallen through, the same.
- **Entry:** a Free Drive button beside Fly on the title. `-freedrive` opens it straight away (shots, bench).

### As built (0215)

- `DriveStreamer` (ColdGasPhysics/Drive.swift) is the world's `WorldStreamer`, called first in `preStep`. It's nil on
  every scored course, and the run vectors prove that path is unchanged. It streams:
  - 16 m ground cells on 2 m posts, as up to three trimeshes (asphalt, the gravel shoulder, the land's material by
    biome and slope);
  - the 3 × 3 cells round the car at once, the rest of the ±3 window from a background queue, two a tick;
  - trunks (cylinders, wood) and boulders (balls, rock) from the 128 m prop cells round the car.
- **The engine's origin** is 0 within 2.2 km of the centre, where the floor, the Wall, the steel and the launch site
  sit at their own coordinates. Further out it's the car's position snapped to 16 m, and it moves when the car gets
  512 m off it. A move:
  - takes the stage's colliders out (they're rebuilt when the origin comes back);
  - shifts the parked bodies and the car;
  - rebuilds the cells round the car.
  `FreeDriveTests` drives 30 s across rebases, and no tick moves the car further than its speed allows.
- **`FreeDrive`** (the app) steps the car at 240 Hz from the classic controls. `Controls.drive` routes the run's own
  touch pad to the drive's `InputSampler`, and the rest of it works as the web's does:
  - the web's reverse (hold the brake at a standstill);
  - the fan switch, and camera cycling;
  - reset to the nearest road (and the watchdog's reset when upside down, fallen or stuck);
  - `-fd-pilot <m/s>`, a pure-pursuit driver for the bench.

### Roam (0220)

The owner, 2026-11-12: "ensure free drive works within the game play so i can go drive around the stunt modes". A roam
is Free Drive on a scored course's own set:
- **Courses.** `drive` is the Show's set, which has the Wall's curl too. `drive-wall` and `drive-lineup` put the Wall's
  or the Lineup's set at the centre instead: its parked row (the same mass-correct bodies), its pad, its fixtures and its
  complex. `stageOf` maps each to its stage, `driveCourse(on:)` picks one, and `isDrive` is what the drive-only code
  checks. None of them is in `COURSES`.
- **Start.** The car starts on the course's own mark, facing down its run. The jets fly as in Free Drive (LIFT/LAND),
  the tanks refill on the ground (a full charge in 8 s, unscored), and the fan switch is the Wall's suction (the curl is
  solid).
- **In:** Roam beside Fly on the title (Free Drive moves to the globe button), Roam on the results sheet, or
  `-roam <course>`.
- **Out:** "Fly <course>" under Back goes straight into a scored run from the mark.
- `-fd-hold throttle,steer[,after s]` (Debug) holds the controls, for shots.

### The world takes the hits (0223)

- **Loose things** (ColdGasPhysics `Loose.swift`): cones, barriers and A-frame signs are free rigid bodies with their
  real masses, their centres of mass lowered. Each set's layout comes from `looseSet(stage)`. The wheels' rays leave
  them out (`World.rayFilter`; `RAY_ALL` on every scored course), the engine's origin carries them when it moves, and
  their poses are read after each step (`readLoose`). The app draws them instanced with a full pose (`LooseView`).
  Impacts within 0.7 m of one aren't drawn or felt as the car's crash (plastic doesn't spark); the thing itself
  knocks.
- **Rubber** (`SkidMarks`): a ring of 4,096 quads in world metres, rewritten relative to the origin when it moves. A
  wheel marks paving when its slip ratio passes 0.08 or its slip angle 0.05 rad. On the stage's black slab the marks
  read by a faint sky sheen.
- **Smoke, dust, spray** go through the crash's puff pool (`Crash.kick`), by what's underfoot.
- **Felt:** the crash's shake goes to `DriveCamera`, each impact is a haptic transient scaled by its speed, and rough
  ground and a slide are a rumble under them. `Crash.repair` (Back on the road) undoes the damage without replaying the
  drive's earlier impacts.

### Lane keeping and downforce (0224)

- The autopilot adds a Stanley term to its pure pursuit: the sideways offset from its lane's centre, abreast of the
  car, steers it back (`atan(1.4·e / v)`), with a shorter look-ahead (7 m + 0.45 s). It no longer cuts bends across the
  centre line.
- `DriveStreamer` adds aero downforce, ½ρ·ClA·v² along the car's down (ClA 0.35 m², ESTIMATE), through `World.carF`.
  Only a drive has a streamer, so scored runs never feel it.

### The drive's own car (0225)

Free Drive and Roam step the car with `driveStep` (ColdGasPhysics `DriveCar.swift`), never `step`. The scored step isn't
touched, so the run vectors keep proving the scored car. `driveStep` keeps the engine body and hull, the contacts and
impacts, the fan, the jets and the flight computer, and replaces the chassis under them. `DriveSpec` holds every number,
each with an ESTIMATE note:

| | What | Measured (DriveCarTests) |
|---|---|---|
| Springs | 52 / 60 kN/m at the wheel (≈ 1.6 / 1.5 Hz), dampers ζ 0.3 bump, 0.48 rebound, anti-roll bars 30 / 18 kN/m, progressive bump stops 6.5 cm past static. Free lengths put the car at the scored ride height | ≈ 1.8° of roll per g; ≈ 10 cm of static sag, drawn |
| Tyres | One Magic-Formula-shaped curve over the slip vector normalised by its peaks (κ 0.11; α 6° front, 5.2° rear), so braking or driving takes grip from cornering. μ 1.30 / 1.38 at the nominal load, −12 % per load added, the slip angle's peak growing as load^0.35, relaxation length, a flatter, later peak on loose ground | The lateral force at its peak falls to < 75 % with as much longitudinal slip |
| Motors | Each rear wheel its own. Torque vectoring moves up to 35 % across the axle toward the yaw rate the steering asks for. Traction control (Sport: more slip; Off: the motors couple as a limited-slip differential). Lift-off regen 0.08 g | The vectored car's yaw rate tracks the reference closer |
| Brakes | 60/40. Caliper pressure builds in ≈ 0.1 s. ABS dumps past 0.13 slip, holds just under it and builds below. Disc temperature from the brake's work, cooled by the air (≈ 1 min at 30 m/s) | 100–0 km/h in 36 m, the nose down 2°; 3 stops from 144 km/h: fronts ≈ 255 °C |
| Aero | Drag as the scored car's. 0224's downforce, at the axles (42 % front) | |

The renderer shows it. In a drive the aero disc's flat face is cut out of each wheel (`Renderer.openFace`), so the rotor
and caliper show between the spokes, and a rotor glows from ≈ 380 °C (`DriveScene.carLook`). The brake lamps follow the
pedal. The paint gets a full clear coat, which reflects the dusk off the set (`duskEnv`) and the set's own cube on it.
ABS buzzes in the hand. `-fd-classic` (Debug) drives the scored model for comparison. `-fd-discs <°C>` presets the discs
for shots.

**The cinema camera.** The camera button cycles chase → cinema → bumper. Cinema picks a spot ahead of the car, off to one
side at head height. It holds that spot as the car passes, on a lens that keeps ≈ 7 m of road across the screen, then
moves to the next spot on the other side.

**Roam's reds.** On a drive course the Show's and the Wall's red lights and red air are at 30 %, and the LED strips are
dimmed to a red their core keeps (Renderer `toneRoam`), as the web's deck look does on the run-up.

### The world, made (0226)

- **Forged props.** The forge (tools/forge, Blender, seeded, gated, no lettering or brands) has seven world slots: spruce,
  broadleaf, shrub, rock, fence, signpost and guardrail. `npm run forge -- <slot> --native` writes each one's two LODs into
  `ios/ColdGas/Resources/Props/<kind>/lod<i>.bin` + `props.json` (tools/forge/lib/native.mjs). The vertices are the
  stage's 44 bytes, coloured by the palette and the baked occlusion. `ForgeProps` reads them. Past a forged chain's last
  LOD, the procedural kit's farthest shape takes over to the horizon (a few triangles a tree).

  | Kind | LOD0 / LOD1 triangles | Drawn to |
  |---|---|---|
  | tree.spruce | 368 / 136 | the near pool (140 m) / 320 m, then the kit's to 1.2 km |
  | tree.broadleaf | 564 / 196 | the near pool / 320 m, then the kit's |
  | shrub | 320 / 60 | the near pool / 300 m, then the kit's |
  | rock | 268 / 160 | the near pool / 400 m, then the kit's |
  | fence, signpost, guardrail | 48, 116, 96 | (0227 places them) |

- **The near pool.** A 512 m block draws its instances at one LOD, chosen by the block's nearest point, so a forged LOD0
  there would draw thousands of 400-triangle trees. Instead, within 140 m of the camera each instance is drawn with its
  kind's finest LOD from a per-kind pool. The pool is gathered from the blocks every 10 m the camera moves, into
  preallocated, triple-buffered buffers. The blocks' own draws skip those instances in the vertex shader (WTile.morph.x:
  1 skips near, 2 skips far), so each instance is drawn exactly once a frame. At 5 km out on a mountain road, ≈ 530
  instances are in the pool.
- **Smooth road cuttings.** Near tiles (levels < 3) no longer paint the road into the land's colour; on a 4–16 m grid it
  was a grey sawtooth beside the ribbon. Each ribbon now carries a verge each side out to 6 m past the shoulder. The verge
  lies on the exact carved ground, sampled every 4 m along the road, in the land's own colour (`landColor`, shared with the
  tiles). Under the corridor the land dips 22 cm, so the ribbon is what's seen.
- **The land's grain.** The terrain's fragment shader adds world-anchored detail: 4 m and 8 m within 300 m, 48 m relief and
  128 / 512 m tone out to ≈ 9 km. It breaks up flat triangles near and far. `WDrive.anchor` carries the origin mod 4,096 m
  so the pattern doesn't jump when the origin moves.
- **Blue hour.** The sky's fill is a little fuller and the ground's bounce warmer, so the trees keep their greens.
- **The minimap.** Heading-up, the roads within 520 m and the set's slab, under Back. The map button shows or hides it; the
  choice is a HUD preference (`HudPrefs.driveMap`, kept by HudStore with the layouts). Placing the map with the HUD editor
  is not in this ticket.

### The roadside breaks (0227)

- **Placed with the land** (ColdGasWorld `roadside`, pure, per 128 m prop cell, one per 4 m road sample where it applies):
  - guard rails 0.35 m past the shoulder, where the road runs on a fill (the ground 3 m out ≥ 0.8 m below the road) and
    along the outside of a bend;
  - bend chevrons on the outside of the sharpest bends, every 24 m. The lattice roads are gentle: the 97th percentile turns
    0.048 rad over 48 m, so "sharp" here means ≥ 0.06;
  - post-and-rail fences in runs 10.3 m out, on a third of the 128 m stretches anywhere but the desert. Trees and rocks now
    stand clear of the fence line.

  Each item is a forged instance (`PropInstance.item` points at its solid; the block's instance floats carry it) and a
  `PropSolid` box.
- **Fixed until hit hard** (ColdGasPhysics `Drive.swift`). Near the car each item is a fixed cuboid in the loose group, so
  the wheels' rays leave it out. After every tick, `breakCheck` sums the contact impulse the car put into each one. Past
  its strength the item breaks loose:
  - the strengths (ESTIMATE): a fence bay 6,000 N·s (≈ 2.5 m/s of this car head-on), a chevron on its breakaway post
    2,500, a W-beam rail 24,000 (it holds a glancing car and gives only to ≈ 10 m/s straight in);
  - the item becomes a free rigid body with its real mass (`LooseKind` fence 45 kg, signpost 14 kg, rail 110 kg), thrown on
    at the car's speed;
  - the car gets back the impulse past the item's strength, so it ploughs through, losing what breaking the item cost.
- **Seen and felt.** The app hides the item's instance (its scale negated in the block's buffer) and the loose view draws
  the broken piece with the same forged mesh, at its engine pose. A timber crack or a steel bang, a haptic hit and a camera
  shake, scaled by the speed. When the car leaves the cell behind, the pieces are put away (collider off, the body parked
  for the next break; the engine has no body removal) and the items stand again.

### The sets, built and dressed; Roam worth doing (0273, 0274)

- **Surfaces.** The static stage's lit, opaque materials are concrete or steel (metal ≥ 0.5) and read one baked 512² texture
  (`Resources/Stages/set-detail.png`, `ios/scripts/bake-set-detail.swift`) twice in world space: a 4 m tile (grain,
  brushing) and a 37 m tile (wear, stains). Saw-cut joints every 6 m and the run line's rubber are worked out in
  `Render/SetSurface.h`. Two fetches and ≈ 40 ALU ops on a set pixel; no per-pixel noise.
- **Dressing.** `dressingSet(stage)` (ColdGasPhysics Loose.swift): tyre stacks, drums, flight cases, safety barrier, a
  generator, ≥ 6 m off every run's line. A scored run draws them as one static mesh (`Render/SetDressing.swift`, pixels only);
  a roam adds them as loose bodies at their real masses, so they topple and shove.
- **Paint.** Stencilled set names, KEEP CLEAR, CREW, UNIT B, NO JETS ON THE APRON and chevrons, from one atlas made at launch.
- **Challenges.** `SetChallenges` (pure) reads the car once a frame: the lip, the row end to end, the mark, six tyres, the
  Lineup's cone lane. Done and best kept per set on the device; no timer, no streak, nothing scored.
- `-flat-sets` turns the surfaces, the dressing and the paint off; `-roam-log` (Debug) logs the challenges to Caches/roam.log.

### Everything leaves a mark (0330–0335)

What the ground does to the car and the car to the ground and to everything it hits (ruts and berms in a per-tile trace
texture, the car's coat, roost by material, snow, ice and mud, the car's lasting damage, trees that snap) is mapped and built
in docs/NATIVE-MATTER.md. On §9's contract it's a `WorldLayer` (`MatterLayer`) whose fine trace atlas is bound for
`matter_ground` (WorldMatter.h), and `GroundMatter.of(_:wet:freezing:)` reads `FreeWorld.sample`'s wetness and snow.

## 6 · What it must not change

- `src/sim`, the vectors, `SIM_VERSION`, the Worker: untouched. The Swift scored sim's only edits are additive: the
  `World` origin becomes a variable (always 0 on a scored course) and `createWorld` learns the `drive` course. The 52 run
  vectors and every other `make test` row prove the scored path is bit-identical.
- No input log is posted, no card is scored, no medal or Daily counts a drive.

## 7 · Phases

| # | Ticket | Ships | Gate |
|---|---|---|---|
| 1 | 0213 | This document | Merged |
| 2 | 0214 | ColdGasWorld (noise, land, lattice roads, props, tiles) + the app's WorldView (CDLOD, streaming, camera-relative, blue hour) | `make test` green with the world's determinism tests; simulator shots near the complex and ~5 km out |
| 3 | 0215 | The drive: `drive` course, streamed colliders with a floating origin, the camera, controls, reset, the title's card | `make test` green (vectors bit-exact); a drive from the apron to 5 km on the simulator |
| 4 | 0216 | `-freedrive -bench` numbers on the simulator; the device command for the owner | Numbers in §8 |

## 8 · Measured

### The world (0214, simulator, Release)

`-freedrive -fd-stats` (shots: `-fd-at x,z,yaw°` near the complex; `-fd-km 5 -fd-cruise 25` out on a road):

| Where | Tiles drawn | Triangles | Road ribbons | Props drawn | Tile memory |
|---|---|---|---|---|---|
| The apron, by the complex | 91 | 233 k | 47 | 33 | 29 MB |
| 4.8 km out, a mountain road | 96 | 246 k | 47 | 11,526 | 30 MB |

`-fd-lod` colours each tile by its level, and `-fd-nocull` / `-fd-skip terrain,roads,props` help attribute a draw.

### The bench (0216)

`make bench-freedrive` builds Release, launches `-freedrive -bench -fd-km 3 -fd-pilot 25` on the Pro Max simulator, and
prints `BENCH` once the world near the car is built. That's 10 s of the autopilot on a road 3 km out, with the world's
counters. `SIM_ID=<udid>` picks another simulator.

Measured on the simulator (iPhone 18 Pro Max, iOS 27.0, Release, Xcode 27.2, on the operator's Mac), with the Show's own
bench (`-replay ref-show -bench`) on the same simulator and build for scale:

| | Frames in 10 s | Interval avg / p95 | CPU ms avg / p95 | What was drawn |
|---|---|---|---|---|
| The Show (the stage bench) | 421 | 23.8 / 33.3 ms | 0.85 / 2.29 | the stage, render scale 0.85 |
| Free Drive, 3 km out | 410 | 24.5 / 33.3 ms | 1.21 / 3.38 | 94 tiles, 241 k triangles, 43 ribbons, 10.4 k props, 31 MB of tiles, render scale 0.95 |

What it says, and what it doesn't:
- **CPU.** The world adds about 0.36 ms a frame on the main thread: the quadtree, the uploads, the sim's two ticks with
  the streamed cells, and the HUD. That's inside §3's 1 ms.
- **GPU.** The simulator's frame rate is its emulated GPU's, the same for the Show and Free Drive (≈ 41 fps). Its GPU
  timestamps are not meaningful, so §3's GPU budget can only be checked on a phone.
- **Memory.** The tiles' slabs hold about 30 MB. The LRU starts evicting past 900 tiles.

After 0220/0223 (roam, loose things, rubber, puffs, shake), the same bench run back to back on the same simulator on
2026-11-12, with `main` (d80db6c) first and then the branch. The Mac was heavily loaded by other work, so compare the two
rows with each other, not with the table above:

| | Frames in 10 s | Interval avg / p95 | CPU ms avg / p95 | What was drawn |
|---|---|---|---|---|
| Before (main) | 408 | 24.57 / 33.33 ms | 1.12 / 3.39 | 97 tiles, 248 k triangles, 21.4 k props |
| After (0223) | 408 | 24.57 / 33.33 ms | 1.23 / 3.33 | the same, plus 23 loose things and 116 rubber quads |

The drive's new work (reading the loose bodies, the tyres' effects, the marks' buffer) costs about 0.1 ms of main-thread
CPU a frame. The simulator's GPU is not a phone's, so the GPU side waits for `make device-bench-freedrive`.

After 0225 (the drive's own chassis, open wheels, glowing discs, the paint's dusk reflection), the same bench back to back
on one simulator (iPhone 18 Pro Max, iOS 27.0, Release) on 2026-11-13, `main` (8d90885) first:

| | Frames in 10 s | Interval avg / p95 | CPU ms avg / p95 | What was drawn |
|---|---|---|---|---|
| Before (main) | 413 | 24.27 / 33.33 ms | 1.08 / 2.31 | 97 tiles, 248 k triangles, 21.4 k props |
| After (0225) | 413 | 24.27 / 33.33 ms | 1.00 / 2.29 | the same |

The chassis costs nothing measurable on the main thread (two ticks a frame; it replaces the scored chassis rather than
adding to it). The duskEnv reflection is a few ALU ops on the car's pixels; the GPU side waits for the phone.

After 0226 (forged props with the near pool, verges, the land's grain, the minimap), the same bench and simulator:

| | Frames in 10 s | Interval avg / p95 | CPU ms avg / p95 | What was drawn |
|---|---|---|---|---|
| After (0226) | 412 | 24.33 / 33.33 ms | 1.08 / 2.83 | 97 tiles, 248 k triangles, 22.1 k props, 669 of them in the near pool |
| After (0227) | 414 | 24.21 / 33.33 ms | 1.11 / 2.41 | the same, plus the roadside: 22.6 k props, 194 roadside colliders round the car |

The near pool's gather (every 10 m, about twice a second at 25 m/s) lifts the CPU's p95 by ≈ 0.5 ms, while its average holds.
On the GPU, the pool adds ≈ 250 k triangles of forged trees within 140 m, and the land's grain adds a few noise taps per
terrain pixel. Neither can be judged on the simulator. If the phone misses, the first lever is `WorldView.nearR` (140 → 90 m
halves the pool), then the grain's distance.

After 0269 (the Magic-Formula tyre, the wheel's spin solved with its tyre by a few Newton steps, the props' hulls and
masses), the simulator service on the operator's Mac was wedged by other work (every `simctl` call hung), so the physics
tick was timed on its own instead: `driveStep` with the Show's loose things, weaving at 20–25 m/s for 20 s, Release
(`swift test -c release`), five runs each, back to back on 2026-11-16 (a busy Mac: compare the rows with each other):

| | µs per 240 Hz tick, best / median |
|---|---|
| Before (main, 0225's chassis) | 24.95 / 25.77 |
| After (0269), run 1 | 20.94 / 29.04 |
| After (0269), run 2 | 22.24 / 26.70 |

The difference is inside the noise (≈ ±3 µs a tick): at two to four ticks a frame, under 0.02 ms of the frame's CPU, well
inside the +0.3 ms the change was allowed. The Newton solve usually converges in two or three steps; the old linearised
step's buzzing wheel (a tyre force reversing every tick) is gone.

**On a phone (the owner runs this; an agent never runs it on the owner's phone):**

```
cd ios && make device-bench-freedrive
```

It builds Release for the paired iPhone, installs it and prints the same two `BENCH` lines (`DEVICE_ID=<udid>` picks the
phone). The bar is NATIVE.md's: a presentation p95 of 8.34 ms at 120 Hz, at thermal state 0. The bench prints the state,
and back-to-back runs heat a phone. If the frame misses at the resolution floor, these are the levers, in order:
1. Draw fewer props: lower `WorldView.propR`.
2. Make the quadtree split less: lower `WorldView.split` toward 2.0.
3. Take the shadow off the terrain.
4. Use MetalFX frame interpolation in Free Drive (§2).

### After 0310 (the land as a platform)

`make perf`'s `freedrive` (the pilot 3 km out at 25 m/s) and a new `stream` scene (carried along a road at 60 m/s while the
world streams in) on the "ColdGas iPhone" simulator, Release, 2026-11-19, main (4cbabe8c) first, then the branch. The PERF
line now also prints `cpumax`, `over` (main-thread frames past 8.33 ms) and `world=` (tiles, prop triangles, cache MB, bakes,
world-shadow redraws).

| Scene, look | Footprint MB (avg / peak) | Triangles a frame | Draws | CPU p50 / p95 / max ms | Frames over 8.3 ms CPU |
|---|---|---|---|---|---|
| freedrive, Real: before | 344 / 345 | 1,847,788 | 299 | 1.76 / 4.34 / 6.37 | 0 |
| freedrive, Real: after | 85 / 218 | 483,674 | 244 | 1.65 / 4.43 / 6.06 | 0 |
| freedrive, Anime: before → after | 343 → 90 (peak 216) | 1,845,896 → 483,365 | 299 → 244 | 1.97 / 4.64 / 8.14 → 1.70 / 2.93 / 4.67 | 0 → 0 |
| freedrive, 8-bit: before → after | 342 → 84 (peak 213) | 1,844,976 → 483,131 | 292 → 237 | 1.68 / 4.44 / 5.87 → 1.56 / 4.36 / 5.28 | 0 → 0 |
| stream (60 m/s), Real: before | 343 / 346 | 1,658,997 | 282 | 0.83 / 1.79 / 1.96 | 0 |
| stream (60 m/s), Real: after | 82 / 209 | 506,158 | 236 | 0.81 / 1.38 / 2.16 | 0 |

- **Memory.** The footprint was the road network's cache: every link a far tile had ever asked about stayed (17 k links,
  ≈ 250 MB of `[Double]` at 3 km out, by `heap`). The links are now a bounded LRU (1,536, rebuilt the same if wanted again).
  The peak is the first seconds, before the far tiles' queries have been evicted.
- **Triangles.** The props were drawn a whole 512 m block at a time at the LOD of its nearest point; the GPU cull draws each
  instance at its own LOD, only in view: ≈ 1.6 M → 80–130 k prop triangles. The terrain's quadtree no longer refines what's
  out of the lens: the drive settles with ≈ 140 tiles cached instead of needing ≈ 500 (main kept up to 900).
- **The cache's own cost.** Slabs and surfaces: 37 MB of GPU memory (`cacheMB`), each tile baked once (276 bakes in the
  window's 10 s at 25 m/s, 332 at 60 m/s); the world's shadow was redrawn 18 times in the 10 s at 25 m/s.
- **GPU.** The simulator's GPU timings say nothing about a phone's (§8 above); `make device-bench-freedrive` is the owner's.

## 9 · The land as a platform (0310): the contract for WATER and MATTER

The owner, 2026-11-19: "the landscape realism, the water realism, effects of the environment on the vehicle on the
environment … the most minimal amounts of re-renders, caching … every bit of damage, every bit of effect, cause and
effect … across the real, anime, and 8-bit versions." Three tracks share Free Drive's world: **LANDSCAPE** (0310–0319:
the terrain, its materials, vegetation, sky and distance, and the streaming and caching everything plugs into),
**WATER** (new `Water*.swift` / `Water*.metal`, buoyancy) and **MATTER** (ruts and ground deformation, surface grip,
dust/mud/snow spray, dirt and wet on the car, prop destruction). This section is the contract between them. LANDSCAPE
lands first; the others build against what's here, and say so in this section if they need it to change.

### 9.1 Ownership

| Path | Owner | Others may |
|---|---|---|
| `ColdGasWorld` (Land, Roads, Build, Noise, `Sample.swift`) | LANDSCAPE | call anything public; add lakes/rivers only through `FreeWorld.water` (ask first) |
| `World/WorldView.swift`, `WorldCache.swift`, `WorldProps.swift`, `World.metal`, `WorldShading.h`, `Render/Sky*` | LANDSCAPE | read; register layers (9.4) |
| `World/WorldHooks.swift` (this contract in code) | LANDSCAPE | propose changes here first |
| `World/WorldMatter.h` (the ground's trace look) | **MATTER** | LANDSCAPE ships it as a no-op default and never edits it after |
| `World/WorldWater.h` (the seabed's caustics, the swash on the shore) | **WATER** | the same |
| `World/Water*.swift`, `World/Water*.metal` | **WATER** | — |
| `ColdGasPhysics/DriveCar.swift` grip, `Drive.swift` `material(…)` | **MATTER** | LANDSCAPE doesn't touch the grip |
| `ColdGasPhysics/Vehicle.swift` (scored) | nobody | the 52 run vectors stay bit-exact |

### 9.2 Asking the land (CPU, pure, any thread)

`ColdGasWorld/Sample.swift`. Everything is a pure function of the seed and (x, z) in world metres, the same answer on
any thread in any order (the physics, the effects and the app may all ask).

```swift
public enum WaterKind: UInt8 { case none, sea, lake, river }
public struct WaterSample: Sendable {
    public var level: Double        // the surface's height (m); −∞ where there's no water body (the Show's slab)
    public var depth: Double        // level − ground (> 0 under water)
    public var wet: Bool            // depth > 0
    public var kind: WaterKind      // sea, lake or river
    public var flow: (Double, Double)   // a river's downstream direction (unit x, z); 0 on still water
}
public struct LandSample: Sendable {
    public var y: Double                         // the carved ground the car drives on (FreeWorld.ground)
    public var normal: (Double, Double, Double)  // the ground's normal (from ±1 m)
    public var slope: Double                     // 1 − normal.y
    public var surface: Surface                  // what a tyre meets: FreeWorld.surface(g, slope:), unchanged
    public var biome: (Double, Double, Double, Double)   // mountain, coast, desert, forest weights (sum 1)
    public var road: Double                      // to the nearest road's centreline (m, ∞ past RoadSpec.reach)
    public var wetness: Double                   // 0 dry … 1 soaked: the shore band, the water's edge
    public var snow: Double                      // 0 … 1 lying snow (the shaders' snow line, same numbers)
    public var water: WaterSample                // the water body's surface here and its depth over the ground
}
extension FreeWorld {
    public func sample(_ x: Double, _ z: Double) -> LandSample
    public func water(_ x: Double, _ z: Double, groundY: Double) -> WaterSample   // the one place water bodies are defined
    public func water(_ g: GroundPoint, groundY: Double? = nil) -> WaterSample     // the same from a ground point in hand
    public func lakes(nearX: Double, z: Double, r: Double) -> [Lake]                // each lake's centre, radius, level, depth
}
// GroundPoint (FreeWorld.ground) carries the same: `water` (the level), `waterKind`, `flow`.
```
- **Water bodies (ColdGasWorld `Waters.swift`, added for #460).** The sea at `SEA` (−2 m) wherever the ground falls under
  it; **lakes**, at most one per 2,048 m cell by a hash, radius 90–260 m with a wobbled shore, ≥ 140 m from every road, their
  level the lowest natural ground round the rim less a metre (so the shore holds them), a bowl 3–9 m deep; **rivers** where a
  low-frequency field crosses zero: meandering channels 5–12 m wide that taper out on steep ground and in the desert, their
  surface following the land's smooth lower field a metre under the banks (so it slopes gently, with a `flow` downhill), a
  bed up to 2.4 m deep. A river under a road goes through a culvert: inside the road's corridor the water is the sea's
  (under the road), never over it. All of it is carved into `FreeWorld.ground`, so the car drives into a lake's bed and the
  physics, the tiles, the props (none under water) and `water(…)` agree by construction. Deterministic per seed (tested).
- `wetness` and `snow` are the numbers the terrain's surface bake (9.3) uses, so grip, spray and the look agree.
- Cost: one `sample` ≈ three `ground` calls (a few µs). Per wheel per tick is fine; per pixel is not (use 9.3).

### 9.3 The GPU's land: tiles, surfaces, traces (WorldCache)

`World/WorldCache.swift` owns one `MTLHeap` for everything the land keeps between frames, made once when the drive's view
is built and never resized; its resources are in one `MTLResidencySet` on the renderer's queue. A tile is **generated
once when it enters** (CPU heights on the utility queue, then one compute dispatch that bakes its surface) and drawn from
cache every frame after; nothing about a tile is recomputed per frame.

| Resource | Shape | Per tile slot | What's in it |
|---|---|---|---|
| `slabs` | one buffer, 512 slots × 1,221 vertices × 36 B | 44 kB | the CDLOD grid (TileSpec, 9 floats a vertex): pos, parent height, normal, colour (rgb; a: the scree share), material (RGBA8: R snow, G wetness or, under water, depth / 16 m, B road distance × 8, A flags: 1 water, 2 the slab) |
| `surface` | `texture2d_array<float>`, RGBA8, 64 × 64 a slice | 16 kB | **R** rock, **G** snow, **B** wetness (0 … 1), **A** water depth (`depth / 16 m`, 0 on land) |
| `traces` (on demand) | `texture2d_array<float>`, RGBA8, 512 × 512 a slice (0.25 m a texel), `traceSlots` slices | 1 MB | MATTER's: **R** rut depth (0 … 1 = 0 … 0.25 m), **G** disturbed ground (scuffed, flattened, bare), **B** mud / wet splash, **A** rubber / scorch |
| `leafIndex` | `texture2d<int>` R32Sint, 32 × 32 | — | the finest tiles round the eye: `surfaceSlot | (traceSlot + 1) << 16`, −1 where none |

- Surface texels span the tile exactly (texel centres at `(i + 0.5) / 64` of its side). Every level has one (a level-L
  tile's texel is 2 m × 2^L).
- Traces exist only for level-0 tiles (128 m) within `WorldCache.traceR` (≈ 260 m) of the car. A slot is kept while its
  tile is near; when it's evicted the marks go (`WorldCache.onTraceEvict(key, slice)` is called first, so MATTER can copy
  a slice out if it wants marks to outlive it). `traces` is allocated the first time something calls
  `cache.enableTraces()`: nothing is spent on it unless MATTER uses it.
- `leafIndex` is centred on the leaf under the eye (`WorldGPU.leafOrigin`, 9.5) and rewritten only when a leaf tile comes
  or goes, not per frame.
- **Seabed.** By default the terrain draws the sea itself, flat at `SEA` (as before 0310). When a layer says
  `ownsSea = true` (9.4), tiles are built with the real seabed under the water and the terrain shades it as wet sand,
  silt and rock, darker with depth; the water's surface is then the layer's to draw.

### 9.4 Layers: how WATER and MATTER plug in (`WorldHooks.swift`)

```swift
protocol WorldLayer: AnyObject {
    var ownsSea: Bool { get }                                                        // default false
    func update(_ w: WorldView, eye: SIMD3<Double>, dt: Double)                     // main thread, after tile selection
    func encode(_ w: WorldView, cmd: MTLCommandBuffer)                               // compute/blit before the frame's passes
    func drawShadow(_ w: WorldView, _ e: MTLRenderCommandEncoder, _ c: WorldDrawContext)   // casters into the key light's map
    func drawOpaque(_ w: WorldView, _ e: MTLRenderCommandEncoder, _ c: WorldDrawContext)   // main pass, after land/roads/props
    func drawLate(_ w: WorldView, _ e: MTLRenderCommandEncoder, _ c: WorldDrawContext)     // main pass, after the sky: water, spray
}
// FreeDrive.view?.add(layer) once the view exists; FreeDrive.view?.remove(layer).
```
All methods have empty defaults; implement what you need. `encode` runs in the frame's command buffer before the shadow
pass, so a compute write (a rut stamp, a wave step) is seen by every draw of the same frame. Draw pipelines use
`Renderer.hdrFormat`, `Renderer.depthFormat` and `Renderer.samples` (shadow: `Renderer.shadowFormat`, one sample).

**Bindings in every world draw** (set by WorldView before it calls a layer; a layer may rely on them and must not move them):

| Index | Vertex / fragment | What |
|---|---|---|
| buffer 1 | both | `FrameU` (Renderer): viewProj, lightViewProj, eye, key light, the look (`style.x` 0 Real, 1 Anime, 2 8-bit) |
| buffer 4 | both | `LookU`: the sky, the air, the sun (`skySun`), the time of day (`atmo`, `sunE`) |
| buffer 5 | both | `WDriveU`: headlamps, time, wind, the floating origin's anchor, the car on the ground |
| buffer 6 | both | `WorldGPU` (9.5) |
| texture 3 | fragment | the key light's shadow map (`depth2d`) |
| texture 8 | both | the sky-view LUT (a 1 × 1 texture when the physical sky is off) |
| texture 10 | both | the baked detail (DetailTexture: R fbm, G mid noise, B grain, A Worley edges), repeat-sampled |
| texture 11 | both | `surface` (texture2d_array) |
| texture 12 | both | `traces` (texture2d_array; a 1-slice dummy until enabled) |
| texture 13 | both | `leafIndex` |
| texture 14 | fragment | the world's own cached shadow (props, 9.6) |

Buffers 0, 2, 3 and textures 0–2 are free for the layer's own draws.

### 9.5 Shading: one light, three looks (`WorldShading.h`)

`#include "WorldShading.h"` (in `ios/ColdGas/World/`) gives a layer the exact light the land uses, so water and spray sit
in the same frame in all three looks:
- the structs `WFrame`, `WLook`, `WDrive`, `WorldGPU` (field for field with the Swift side);
- `WSurf world_surf(albedo, n)`, then set `rough`, `spec` (a mirror's share: water ≈ 0.85), `ao`, `wrap`, `trans`;
- `float3 world_light(WSurf, p, lightClip, amb, f, k, dr, shadow, skyView, worldShadow)`: the key light and its shadows, the
  sky's ambient, GGX, the sky's reflection, the headlamps; in Anime and 8-bit it goes through the cel ramp itself;
- `WSky world_vsky(p, n, f, k, skyView)` per vertex → `amb` and the air as `T`, `In`; `world_air(c, T, In, p, f, k)` applies
  it (the drawn looks' flat haze bands included);
- `world_landAt(worldXZ, g, leafIndex, surface)` → the surface channels (9.3) at any point near the eye, and
  `world_traceAt(worldXZ, g, leafIndex, traces)` → the trace channels, 0 where there's none.
- WorldGPU (buffer 6): `leafOrigin` (the leafIndex's corner in render space, metres), `anchor` (the origin mod 4,096 m),
  `sea` (x: the sea's level in render space), `flags` (x: a layer owns the sea, y: traces on).

**WATER's hook in the ground:** the terrain's fragment shader calls
`water_ground(thread WSurf& s, thread float& light, float3 p, float2 anchored, float4 land, float owned, constant WDrive& dr,
constant WFrame& f)` from `WorldWater.h` after MATTER's and before the light; `light` adds caustic light on the bed (× the
key's and the sky's light). `land.a > 0` is under water (any body); `owned` is 1 when a layer owns the sea.

**MATTER's hook in the ground:** the terrain's and the verge's fragment shaders call
`matter_ground(thread WSurf& s, float3 p, float4 trace, float4 land, constant WDrive& dr)` from `WorldMatter.h` after the
land's material is chosen and before it's lit. LANDSCAPE ships it as a no-op; MATTER owns that file and turns ruts,
scuffs and mud into albedo, normal, roughness and AO there (every look takes it, since lighting runs after).

### 9.6 What the land keeps, and when it's redone

| Thing | Made | Redone |
|---|---|---|
| Atmosphere LUTs (transmittance, multi-scatter) | once a session | never |
| Sky-view LUT | when the sun or the eye's height moves | only then |
| Cloud map | when the sun moves; else every 8th frame (they drift) | — |
| Tile heights + surface | when a tile enters (CPU on the utility queue, one compute bake) | never while cached; LRU by slot |
| Prop instances | when a 512 m block enters (CPU), into the instance pool | never while cached |
| Prop visibility + LOD | GPU compute each frame (`cg_world_prop_cull`): frustum, distance, LOD, shadow box → indirect draws | per frame |
| World shadow (props) | a 2048² map round the car, texel-snapped | when the box moves far enough or the sun turns |
| Pipelines | the binary archive at launch | — |

### 9.7 Rules for layers

- No allocation per frame; buffers made at init or in the heap. Signpost your passes (`Instruments.swift`, 0300).
- Free Drive and Roam only: nothing a layer does reaches a scored run, a log or the vectors.
- Every element looks deliberate in Real, Anime (cel ramp, ink from depth, bold shapes) and 8-bit (the 32-colour palette,
  whole pixels, no dither but the sky's checker): check all three before you ship.

### 9.7½ MATTER on the contract (0330, landed with this section)

MATTER asked for one change here: its trace atlas (6.25 cm a texel, see NATIVE-MATTER.md §2) instead of the slices in 9.3,
which stay unallocated. `WorldLayer.bindGround` (default empty) lets a layer bind ground resources after WorldView's defaults;
WorldView binds an empty `WTrace` table at fragment buffer 9 and a one-slice array at fragment texture 9 on every world draw,
and `matter_ground` takes `(s, p, trace, land, dr, f, mt, mtex)`.

### 9.8 For WATER (#460): where to attach

#460 was written against main before this contract. On top of 0310 it attaches like this:
- **Its view** becomes a `WorldLayer` (`view.add(waterView)` in `FreeDrive.attach`) with `ownsSea = true`: the tiles are
  rebuilt with the seabed under every water body and the terrain stops drawing its flat sea (its 0320 edit to `Build.swift`'s
  `drawnY` isn't needed: `tile(key, seabed:)` does it).
- **Its compute** (the waves' bake) goes in `encode(_:cmd:)`, not a new `DriveScene.encode` in the renderer (0310's renderer
  already calls the world's compute before the shadow pass); **its surface** in `drawLate` (after the sky, the world's
  bindings set, `WorldShading.h`'s light and air for all three looks).
- **Its seabed and swash** (Water.h `water_ground`) move into `WorldWater.h`'s `water_ground` (the terrain calls it with the
  baked depth in `land.a`); the old terrain-fragment edit isn't needed.
- **Its levels** come from `FreeWorld.water(…)` / `GroundPoint.water` (the sea, the lakes, the rivers' sloping surface), and
  `WaterSample.flow` gives a river's current for buoyancy; `lakes(nearX:z:r:)` lists the lakes round the eye for its maps.
### 9.9 The frame's efficiency (0400–0405)

The owner, 2026-11-30: "100x better and more realistic, using every iPhone Duo and iOS SDK efficiency pattern". Four
tracks: A (this section) the Metal frame pipeline; B MetalFX temporal, AO, reflections; D the thermal/ProMotion governor
and the Duo's layout. A changes how the frame is fed, not how it looks.

**Measuring (0400).** `GPUTiming` (Render/GPUTiming.swift) times every pass:
- **counters** where the GPU samples timestamps at stage boundaries (A14 on): the frame stays one command buffer and each
  render and compute pass gets a start-of-vertex and end-of-fragment (start/end of dispatch) sample in one
  `MTLCounterSampleBuffer` ring, resolved in the completion handler, converted with the device's own GPU↔CPU clock pair;
  a TBDR GPU overlaps a pass's vertex work with the last one's fragments, so spans can sum past the frame;
- **split** where it can't (the simulator has no counters): under `-bench` or `-gpu-timing` each pass group is its own
  command buffer, timed by gpuStart/End; the frame's GPU time is their sum (before, a split bench handed the governor the
  present buffer's time alone);
- **off** otherwise: nothing sampled or split.

Every pass is made with `cmd.pass(descriptor, "name")` / `cmd.computePass("name")`: it counts the pass, adds its
attachments' loads, stores and resolves to `traffic` (under a measurement), attaches the samples and, with `-gpu-labels`,
names the encoder for Metal System Trace. Each pass group's encode is an os_signpost interval (subsystem
com.mutaafaziz.coldgas, category `encode`). `-perf`'s line adds `binds` (drawMesh's state and binding calls a frame),
`traffic` (attachment MB a frame), `hitch`, `compiles`/`compilems` (pipelines made on the main thread after the first
frame: `PipelineStats` wraps every creation site), `stall` (the drive's attach on the main thread), `gpusrc`, `gpupass`.
`scripts/perf-table.py --passes` prints the per-pass GPU table; `PERF_ARGS=-gpu-timing scripts/perf.sh …` splits on the
simulator. Pass names: world (the drive's compute group when split), tiles, cull, water, trace, sky, worldshadow, shadow,
mirror, main, glow, bloom, film, metalfx, present.

**The passes' attachments (the audit, 0401).** What each moves through memory on a tile-based GPU:

| pass | attachment | load | store | note |
|---|---|---|---|---|
| shadow | 2048² depth16 | clear | store | sampled by main |
| mirror | ¼ rg11b10 + ¼ depth32 | clear | store / — | depth memoryless; then the smear (¼, dontCare → store) |
| main | 4× MSAA hdr + 4× depth32 | dontCare / clear | resolve | both MSAA targets memoryless; resolves the hdr frame, and the depth (sample 0) when the ink, the 8-bit edges or the glows read it |
| glow | hdr | load | store | additive over the resolved frame (needs the surface's depth, which a memoryless MSAA depth can't give inside main) |
| bloom | ¼ … ¹⁄₁₂₈ rg11b10 ×7 | dontCare | store | |
| film | ldr bgra8 | dontCare | store | MetalFX's input |
| present | drawable | dontCare | store | the simulator only: on a phone MetalFX writes the drawable (0297) |
| sky LUTs, world shadow, impostor bake, traces | — | dontCare / clear / load | store | made when due; the impostors' bake depth is memoryless (0401); traces load what they accumulate |

The hdr frame is **rg11b10Float** (0401; `-hdr16` for the old rgba16Float): nothing reads its alpha, so the resolve, the
glow's load and store, bloom's bright pass and the film move half the bytes, and a 4× MSAA pixel takes 32 bytes of tile
memory with its depth instead of 48. Every pipeline that draws into it takes `Renderer.hdrFormat`.

**Textures (0402).** The sets' opaque textures of 256² or more are ASTC 4×4 KTX files beside their PNGs
(`swift ios/scripts/bake-astc.swift`; `Stages/astc.json` pins each PNG's SHA-256 and `tests/unit/ios-astc.test.js` fails
on a stale bake): 50.7 MB as RGBA8 with mips → 12.7 MB over the three sets, level 0 within 44–62 dB PSNR. Textures with
transparency stay PNG (CoreGraphics works premultiplied). Samplers: the stage's mips are the full chain, as before.

**Hitches (0403).** No pipeline is compiled on the main thread after the first frame in the measured scenes: the physical
sky's LUTs and pipelines are made with a drive's renderer on its build thread (through the archive), and Free Drive's
world view, water and traces are built on a user-initiated queue when the drive starts (`FreeDrive.prepare`); the drive's
renderer is shown once they're ready. RunSkids', Water's and TraceField's render pipelines and the world's compute
pipelines don't go through the binary archive (the phone's shader cache covers them after a first launch); all are made
off the main thread now.

**Binding (0404).** `drawMesh` keeps what it set on the encoder (`Bound`) across consecutive calls and forgets it
(`unbind()`) at each pass and wherever other code sets state between them; the shadow pass sets its cull once.

**Memory (0405).** The drawn renderer's frame targets (hdr, ldr, resolved depth, mirror, bloom, MetalFX's output, the key
light's map) are volatile while the app is in the background and non-volatile again before the next frame (a purged one
is drawn over; nothing is rebuilt). Idle renderers drop theirs (0299) and a memory warning drops idle renderers (0293).
The world's heap (§9.3) isn't volatile: its tiles are made once and would have to be rebuilt.

**Measured (simulator, Release, 2026-12-01; raw lines and A/B runs in docs/perf-2026-12-01-metal/).** Counts first (they
don't move with the Mac's load):

| look | scene | binds / frame | attachment MB / frame | Metal MB | main-thread compiles (ms) | drive attach stall ms |
|---|---|---|---|---|---|---|
| real | title | 1036 → 466 (−55 %) | 89.5 → 64.2 (−28 %) | 80 → 55 (−31 %) | 0 | – |
| real | show | 1024 → 460 (−55 %) | 89.7 → 64.8 (−28 %) | 80 → 58 (−28 %) | 0 | – |
| real | wall | 1034 → 449 (−57 %) | 89.5 → 64.7 (−28 %) | 73 → 53 (−27 %) | 0 | – |
| real | lineup | 645 → 357 (−45 %) | 89.2 → 63.8 (−28 %) | 70 → 53 (−24 %) | 0 | – |
| real | roam | 1114 → 482 (−57 %) | 92.3 → 65.4 (−29 %) | 105 → 72 (−31 %) | 24 (375) → 0 | 404 → 0 |
| real | freedrive | 487 → 263 (−46 %) | 49.8 → 40.5 (−19 %) | 105 → 72 (−31 %) | 24 (300) → 0 | 467 → 0 |
| real | cycle (3 drives) | 1099 → 500 (−55 %) | 97.1 → 69.4 (−29 %) | 85 → 59 (−31 %) | 64 (266) → 0 | 286 → 0 |
| anime | show | 844 → 370 (−56 %) | 55.2 → 46.9 (−15 %) | 84 → 58 (−31 %) | 0 | – |
| anime | freedrive | 487 → 263 (−46 %) | 59.4 → 49.9 (−16 %) | 105 → 72 (−31 %) | 24 (243) → 0 | 265 → 0 |
| pixel | show | 844 → 370 (−56 %) | 20.8 → 20.6 (−1 %) | 44 → 27 (−39 %) | 0 | – |
| pixel | freedrive | 487 → 263 (−46 %) | 21.1 → 20.9 (−1 %) | 64 → 41 (−36 %) | 24 (249) → 0 | 272 → 0 |

Draws, triangles and passes are unchanged (14 / 12 / 11 / 4 a frame). 8-bit's attachments barely move: its frame is
≈ 160 columns, and the rg11b10 change only halves a frame it hardly has. CPU (thread time, medians of three interleaved
launches): title encode 0.82 → 0.42 ms (−49 %), CPU p50 0.83 → 0.43; the Show 0.92 → 0.93 encode, p50 1.61 → 1.67
(flat); Free Drive p50 1.51 → 1.60, encode 0.66 → 0.70 (flat within the Mac's spread). Free Drive's CPU p95 is bimodal
on this Mac in both builds (before 2.09 / 4.05 / 4.06 ms, after 4.12 / 4.02 / 3.27; `-no-bindcache` and `-hdr16
-no-astc` the same), so it isn't a regression. GPU per pass with split buffers (the simulator's GPU is the Mac's: a
proxy only): the Show 0.602 → 0.581 ms, main 0.130 → 0.109; Free Drive 0.768 → 0.759, main 0.192 → 0.167. The looks:
the Lineup's held frame (the camera at rest) differs by a mean of 1.07–1.11 / 255 in all three looks (1.6–4.6 % of pixels past 8), as the JPEGs' own
noise; the Show and the Wall move by their real-time cameras and searchlights (as in docs/PERF-2026-11-18.md).

**Measured and left out** (each with the number that decided it):
- *Argument buffers (Tier 2) for the stage's materials.* After 0404 what's left per stage draw is the material's 112 bytes
  (`setFragmentBytes`) and rarely a texture; an argument buffer would swap that for an offset and pull the textures into
  residency tracking, and change `cg_stage_fragment`'s bindings for all three looks (LESSONS: that shader is the
  expensive one to touch). Worth it only if a phone's `enc50` says the encode matters; on the simulator it's ≈ 0.6 ms.
- *An indirect command buffer for the props.* The props are 21 GPU-culled indirect draws a frame (7 kinds × 3 LODs) with
  two buffer binds each: ≈ 60 encoder calls an ICB would fold into one, against ICB-compatible pipelines for every prop
  and impostor draw. Not worth it at that count.
- *MTLFence/MTLEvent.* One queue, one command buffer a frame, tracked hazards on the world's heap: there's nothing to
  order by hand. Split buffers would need events only if compute moved to its own queue.
- *Folding bloom's compose into the film.* The compose takes 35 taps at quarter size; at full size in the film that's 16×
  the samples to save one quarter-size store.
- *The glows inside the main pass.* They integrate each ray to the surface's depth, which the memoryless MSAA depth can't
  give a fragment; reading it per sample would cost the glows 4×.
- *Rasterization rate maps, tile shaders.* Variable-rate shading is the governor's (track D) to weigh against MetalFX
  temporal (track B); tile shaders would be the way to put the glows or the film in the main pass's tiles, and they need
  a phone to measure.
- *Metal 4 (MTL4CommandQueue, argument tables, MTL4 residency; iOS 26, behind `#available`).* A second path for every
  encoder: MTL4's render encoder has no `setVertexBytes`/`setFragmentBytes` (everything goes through argument tables
  and GPU addresses), so it would be a rewrite of the renderer, the world and every layer kept beside the iOS 18 one. The
  residency it would add exists already (MTLResidencySet on the queue). The simulator can't measure what it saves (CPU
  encode on a phone); revisit with `make device-bench-all` numbers showing the encode as the limit.

**For track B (MetalFX temporal, AO, reflections).** The frame's targets are made in `Renderer.ensureTargets`; a motion
vectors attachment would be a second colour attachment on the main pass (memoryless if consumed in the pass, else
`.private` rg16Float), and jitter would be a new `FrameU` field (Renderer.swift and Shaders.metal's `Frame` together; no
lane is spare: `misc.x` is the mirror's flag). Name new passes with `cmd.pass(d, "name")` so they show in `gpupass=`.

## 10 · Water (0320)

The sea, the lakes and the rivers the car drives into. Everything is unscored; the scored car (`Vehicle.swift`) is untouched.
It sits on 0310's contract (§9): a `WorldLayer` that owns the sea, its levels from `FreeWorld.water`, its mark on the ground
in `WorldWater.h`.

- **The water, pure** (`ColdGasWorld/Water.swift`): every body's still level comes from `FreeWorld.water` (§9.2: the sea at
  `SEA`, a lake's level, a river's surface sloping downstream with its `flow`). Two
  cascades of Gerstner waves (`Waves.swell`, 256 m; `Waves.chop`, 32 m; 8 waves each) with whole-cycle wave vectors, so
  each tiles its square and the GPU can bake one period; amplitudes scaled to rms 0.22 m and 0.045 m (ESTIMATE: a sea state
  3), Σ q·k·A ≤ 0.8 (crests sharpen, never fold); calmed to nothing over the last 6 m of depth. `Waves.surface` inverts the
  sideways Gerstner shift, so the height the car floats at is the drawn surface's (unit-tested to < 1 cm). The swell runs
  on the open sea only; lakes and rivers carry the chop. `WaterMap` (per cell: the ground above its body's level, that
  level, the open sea's share, a river's flow) and `Horizon` (the land's skyline from a point, 512 bearings) feed the GPU.
- **The terrain** draws the bed under every water body because WaterView says `ownsSea` (§9.3: `tile(key, seabed:)`), and
  calls WATER's `water_ground` (`World/WorldWater.h`, §9.5) for caustics on the bed (from the baked depth, `land.a`) and the
  swash moving over the shore's wet band. No new bindings in the terrain pass; `Water.h` holds the shared noise and caustics.
- **The surface** (`World/Water.swift` WaterView, a `WorldLayer` added in `FreeDrive.attach`; `World/Water.metal`):
  - a compute pass bakes both cascades into two 256² `rgba16Float` texture arrays (displacement + Jacobian; slopes +
    their second moment), mipmapped, at a capped rate per look (`Look.waterHz`: 60 Real, 24 Anime, 10 8-bit), on the
    frame's command buffer before the shadow pass (the layer's `encode`, inside the world's compute);
  - one draw for all the water to 40 km in `drawLate` (after the sky, the world's bindings set; its own at buffers 2–3 and
    textures 0–2, 15–17): a polar grid round the camera (112 rings × 96 segments, procedural from the vertex id), each
    vertex at its body's level, displaced near, normal-mapped far, calmed toward the shore by three water maps (1 km at
    4 m, 8 km at 32 m, 41 km at 320 m, `rgba16Float`: depth, level against the map's reference, open sea; `Sea`, built on
    a utility queue only when the eye has moved 256 m / 2 km / 8 km, uploaded only on a change). The far map knows the sea
    alone; lakes come in on the 8 km map and rivers (5–12 m wide) on the 1 km one. A far triangle that spans two bodies
    is drawn only where it's at its own body's level;
  - shading by look (Real: Fresnel, the physical sky (0310's sky-view LUT, the hour's sun) and the mirrored skyline, GGX
    glints from the key light and the headlamps with the slopes' spread as roughness, Beer–Lambert to the bed, whitecaps,
    shore foam; Anime: cel bands, inked foam, star glints; 8-bit: banded palette water, stepped sparkle tiles), all seen
    through the world's own air (`WorldShading.h` `world_vsky` per vertex, `world_air`), so the far water closes into the
    same haze as the land in every look;
  - the wake (256 points, spreading and fading over ≈ 8 s) and spray (2,048 drops, gravity and drag, gone in the water),
    each one instanced draw. Nothing is baked or drawn with no water on the maps.
- **The car** (`ColdGasPhysics/Buoyancy.swift`, `wade` once a tick from `driveStep`): buoyancy over 3 × 4 columns of the
  body's box (43 % of it displaces water while sealed: ≈ 3.9 m³), the cabin flooding over ≈ 50 s once a third of the body
  is under (and draining in ≈ 8 s), quadratic drag on the wet faces and the tyres, wet grip (×0.8) and aquaplaning in a
  film from 55 % of the NASA hydroplaning speed, the drive unit tripping past 0.5 m of wading for 1.5 s and back 3 s after
  it's clear, wet and the waterline drying with time and speed. `DriveModel.water` (`Wading`): `level` (FreeDrive sets it
  to `Sea.level`: the sea's swell, a lake's still level, a river's slope), `current` (`Sea.current`: a river's `flow` ×
  1.2 m/s, ESTIMATE; the drag works on the car's speed through the water, so a car afloat drifts downstream), `film`
  (rain's, 0 for now), and what it reports. `floatLoose` floats the loose things by
  `LooseKind.floatVolume`.
- **The drive** (`FreeDrive`, the `waterFrame` / `waterWatch` extension in Water.swift): splash, bow sheets, wake, rooster
  tails, drips, the splash sound and a soft haptic thud, the wading rumble, the tyres' wet hiss (SoundFeed), cues, the lens
  above the water, and the watchdog's water rules (drowned 6 s, adrift 25 s, 40 m down: towed out).
- **Debug:** `-fd-skip water`; signposts water-waves, water-maps, water-draw; the bench's passes line has `water` (the bake).

- **Rivers and edges (0352, after #465's shots):** the land's mesh (4 m near the eye) can't hold a channel 5–12 m wide and
  sags under the level between its vertices; a lake's or a river's surface (and the wake) now stops where the map's ground
  rises past its level (3 cm; the sea keeps its 0.8 m swash), and the edge's line is drawn only over water, so those sags no
  longer show as pale facets. A river isn't displaced; its ripples are the chop read in the current's frame (the near map's
  `fx`/`fz` as an rg16 texture at 18), drawn out along it and advected downstream (a two-phase flow map), with flecks of
  foam riding it. Grass (0351) stands only where its 4 m cell's corners are all dry, the baked surface has no water depth
  under it and the shore isn't soaked (`S.b ≤ 0.8`).

On 0310 (the train that landed both): 0320's own edits to `Build.swift` (the seabed) and `World.metal` (`water_ground`) and its
`DriveScene.encode` gave way to §9's seabed, hook and layer; the renderer's `world` pass carries the waves' bake.

## 11 · The temporal pipeline and the screen-space light (0410–0419)

The owner, 2026-11-30: "100x better and more realistic, using every iPhone Duo and iOS SDK efficiency pattern". Track B of
four: image realism through time and the screen. `Render/ScreenSpace.swift` and `Render/ScreenSpace.metal`; the renderer
calls them between its main pass and its lit air (`3c`), and at the end (`6`). Each is its own pipeline and pass, never a
branch of the stage's or the world's uber-shaders (LESSONS), and no main-pass pipeline changed: no new attachment, no new
binding in §9.4's table. Free Drive, Roam and the scored runs' replays all draw through it; nothing reaches the sim.

### 11.1 What runs, per look

| | Jitter + resolve | Motion + reactive | AO + contact | SSR (Free Drive) | Upscale |
|---|---|---|---|---|---|
| Real | Halton (2, 3) × 8 | yes | 85 % / 55 % | Fresnel × wetness | own TAA + MetalFX spatial (simulator: + bilinear); MetalFX temporal only under `-mfx-temporal` |
| Anime | none (the ink stays crisp) | for the AO's history | one cel band, cool | two flat bands, hard edge | MetalFX spatial |
| 8-bit | none | none | none | none | whole blocks (unchanged) |

### 11.2 The passes

- **Jitter** (Real): `ScreenSpace.jittered` adds the Halton offset as a clip-space translation (as 8-bit's `snap`).
  `FrameU.viewProj` is jittered; the motion and the AO use the unjittered `TemporalU.curVP`.
- **motion**: every pixel from the resolved depth (`depthRes`, now resolved whenever a screen pass is on), this frame's
  inverse view-projection and last frame's, moved into this frame's render space by the floating origin's shift
  (`prevVP × translate(O_now − O_prev)`). The land, the roads, the GPU-culled indirect props, the grass and the water are
  static, so this is their motion; the water's waves and the grass's wind are the resolve's neighbourhood clamp's job.
- **objects** (same pass's second half, depth-tested against `depthRes`, no depth write): the car, its spinning and steering
  wheels, its parts and torn-off pieces, the parked row, the Wall's searchlights, each mesh in one draw (its opaque triangles,
  lamps included) with its last model matrix (`ScreenSpace.prevModel`: the mesh's nth draw this frame against last frame's;
  shifted by the origin too). Not in it: Free Drive's loose things and its own GPU-animated props (a frame of camera-only
  motion on a small object; the clamp catches it).
- **reactive mask** (r8, second target of the same pass): the jets, the dust and a set's spray at 0.75, the sparks and the
  flash at 1, each drawn again with its own vertex function and `cg_reactive_fragment`. The mist isn't (3 screens of overdraw;
  soft enough not to trail).
- **ao** (half size): the view position and a normal from the depth (the nearer side of each axis), two slices × two sides ×
  four steps out to 1 m (≤ 64 px), the highest horizon's sine under a falloff; then the key light's **contact shadows**: 10
  steps toward it over 0.18 m (+0.6 % of the distance) for pixels within 45 m that face it, fading with how far along the
  march the occluder is met (a hard 0/1 over 0.35 m drew a hard-ended slab on the water beside the car).
- **ao accum** (half size): depth-aware 3 × 3 blur, last frames' AO reprojected by the motion and clamped to this
  neighbourhood's range ± 0.05, 20 % new a frame.
- **ssr** (half size, Free Drive): where `world_landAt` says water (A > 0) or wet ground (B from 0.3, ≤ 55 %), a ray from
  the eye reflected about the normal (water: up, 15 % of the depth's; ground: the depth's where it's flat), 22 growing steps
  to 90 m and 4 refining, the hit read from this frame's HDR, × Fresnel (F0 0.02) × the wetness × edge and reach fades. A
  miss adds nothing: the water's own reflection (the sky-view LUT, the mirrored skyline) is the fallback. The land comes
  from the new `DriveScene.bindLand` (WorldGPU at 6, `surface` at 11, `leafIndex` at 13: §9.4's own indices).
- **compose**: one pass over the HDR target, two blended draws: a multiply (AO × contact × (1 − the reflection's weight)),
  then an add (the reflection × its weight). (The simulator refuses programmable blending; LESSONS.)
- **taa** (no MetalFX temporal): on the tone-mapped frame at the render size: the nearest depth's motion in 3 × 3,
  Catmull-Rom history, variance clipping (γ 1.25 at rest → 0.85 fast) inside the min/max box, in YCoCg; 10 % of this frame at
  rest, 22 % past 40 px a frame, the reactive mask's share where higher. Two history textures, ping-ponged.
- **MetalFX temporal** (a phone, **off by default**: `-mfx-temporal` turns it on until a phone run verifies it; it has never run on
  hardware): `MTLFXTemporalScaler` with the jittered LDR frame, `depthRes`, the motion (render px, scale
  1), the reactive mask (iOS 17.4+), `jitterOffset = −jitter` (header's wording; `-mfx-jitter-sign 1` flips it on a phone),
  `reset` on cuts; it writes the drawable when it can (0297). Unsupported or refused: the own TAA, then the spatial scaler.
- **Cuts** (`reset`): a new track, look, render or display size (a fold's posture, the governor's scale), the temporal switch,
  or an eye that jumps > 6 m or turns > ≈ 20° in a frame.

### 11.3 For the other tracks

- **Track A (load/store, memoryless, argument buffers, GPU timers):** none of the new targets can be memoryless: each is read
  by a later pass (velocity and reactive by the resolve and the AO's history; the AO, SSR and history targets across frames).
  They're private, half size where they can be (AO, SSR), and made only for what's on (`ScreenSpace.ensure`); `idle()` lets
  them go. The motion pass stores `depthRes` (it's read later); the compose pass loads the HDR target once. `-bench`'s split
  command buffers name the passes `motion`, `ao`, `ssr`, `compose`, `taa` (PassTimes).
- **Track C (terrain, props, materials):** nothing in your shaders changed. The motion is from depth, so new static geometry
  needs nothing; a prop that animates on the GPU (beyond wind) would want an objects-pass draw.
- **Track D (thermal / ProMotion governor):** `RenderQuality.current` (`renderScale`, `temporal`, `ao`, `contactShadows`,
  `ssr`; `.full`, `.lean`), read at each frame's start. Frame interpolation (0413) is not adopted: see the ticket.
- **Wired on the train (#TRAIN, 0439).** One governor: `QualityCenter` (§4 of NATIVE.md); the renderer's own is gone.
  `RenderQualityFeed` sets `RenderQuality.current` from its knobs when they change (AO and contact with
  `.ambientOcclusion`, SSR with `.reflections`, the temporal resolve until the bottom rungs at density 0.5); `Renderer` is
  its `TemporalHistory` (`resetHistory` → `ScreenSpace.invalidate`: a resize, a renderer swap, a resume; a scale step is a
  new render size, already a cut). The passes are named for track A's timers (`cmd.pass(d, "motion" | "ao" | "ssr" |
  "compose" | "taa")`, `gpupass=`), and the TAA's history keeps its own LDR format (A's lit frame, rg11b10Float, has no
  alpha). `-rung N` holds the knobs at the ladder's rung N for a bench's attribution.
- **Not done: the temporal scaler at its largest size with `inputContentWidth/Height` per frame.** MetalFX reads the
  content rectangle out of input textures as large as `inputWidth × inputHeight`; the renderer's frame targets are made
  at the render size, so the scaler would need its inputs made at the drawable's size (more memory, a second path) to stop
  being rebuilt on a scale step. With the scaler off by default, that waits for the phone run.

### 11.4 Measured

"ColdGas iPhone" simulator (iOS 27, Release), `-freedrive -bench -fd-km 3 -fd-pilot 25`, 2026-12-01; on = everything, off =
`-gpu-skip taa,ao,ssr`. Per-pass ms from `-bench`'s split command buffers (PassTimes):

| Look | | world | shadow | main | motion | ao | ssr | compose | bloom | film | taa | present | frame interval avg / p95 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Real | on | 0.23 | 0.12 | 0.18 | 0.05 | 0.04 | 0.02 | 0.02 | 0.09 | 0.02 | 0.03 | 0.03 | 24.9 / 33.3 ms |
| Real | off | 0.27 | 0.13 | 0.24 | – | – | – | – | 0.12 | 0.05 | – | 0.04 | 25.2 / 33.3 ms |
| Anime | on | 0.22 | 0.14 | 0.18 | 0.05 | 0.03 | 0.02 | 0.02 | 0.08 | 0.02 | – | 0.03 | 25.0 / 33.3 ms |
| Anime | off | 0.24 | 0.15 | 0.20 | – | – | – | – | 0.13 | 0.03 | – | 0.04 | 25.1 / 33.3 ms |
| 8-bit | on = off | 0.23 | 0.12 | 0.16 | – | – | – | – | – | 0.04 | – | 0.05 | 25.0 / 33.3 ms |

Read with care: the simulator's GPU timestamps don't model a phone's GPU (the whole frame reads well under a millisecond,
and run-to-run noise is ±0.05 ms, larger than some passes), so these say only that the new passes are each a small fraction of
the main pass (together ≈ 0.16 ms against the main pass's 0.18 here) and that the frame's pacing didn't move (it's the
simulator's, 25 ms either way). 8-bit runs none of them. The number that matters is a phone's: `make device-bench-freedrive`
with and without `-gpu-skip taa,ao,ssr` (the owner runs it on a phone of their choosing), and `-gpu-skip metalfx` for the own
TAA against MetalFX's temporal scaler. The governor (0280) already trades pixels first if they cost a phone more than that.

The glare gate (0418), Debug, the passes on: Show / Wall / Lineup white97 max 0 / 0 / 0.017 % (≤ 0.5), car hot 0 / 0 / 0.07 %
(≤ 0.5), carFloor 40 / 17 / 2 (≤ 60): all pass.

Shots, before (main) and after, each look: docs/shots/0410/ (README there).

## 12 · The ground up close (0420–0428, Track C of "100x better", 2026-11-30)

The owner, 2026-11-30: "100x better and more realistic … each object efficiently made with minimal re-renders and caching".
Four tracks; this one (C) is the world's geometry, materials and matter. Everything here is unscored and cached once per
tile; `-world-classic` (WorldDetail.classic) is the world as it was, for A/B shots.

- **The near field (0420).** The quadtree goes on under the 128 m leaf: 64 m tiles at 2 m, 32 m at 1 m, 16 m at 0.5 m between
  vertices (`TileSpec.fineLevels`, `TileKey.size` for negative levels), built by the same `FreeWorld.tile` from the exact
  ground the car drives on, cached in WorldCache slots, geomorphed like every level. A river's banks, a ditch, a verge's cut
  are drawn as they are within ≈ 35 / 70 / 140 m of the eye. CDLOD's distance is 3D now (`WorldView.dist3`, and the vertex
  shader's morph), so a high camera doesn't pull the fine tiles in under it. The leaf stays the key for everything that
  indexes by it (leafIndex, `world_landAt`, the traces); the finer tiles only draw.
- **Ruts in the mesh (0420, 0336).** Where MATTER's atlas has a layer (`WorldView.traced`), a 16 m tile inside its split goes on
  into two GPU-only levels, 8 m at 25 cm and 4 m at 12.5 cm (`cg_world_terrain_fine_vertex`: no vertex buffer, no cache slot).
  Each vertex is the 16 m tile's own surface on its own triangles (so the finer grid needs no base morph: every finer
  triangle lies inside one coarser one), lowered by the trace's depth and raised by its berm (`matter_heightAt`, the table and
  layers now bound to the vertex stage too); the trace part morphs to the parent grid like any height and fades out between 14
  and 26 m, inside the 16 m level's 35 m split, so a rut tile meets a real one without a step. Skirts on every tile.
- **Grass on the near field.** Clumps on a world-anchored 0.7 m grid (global cell indices), each drawn by the one real tile at
  or under the leaf its jittered point falls in, standing on that tile's own (finer) ground; laid flat and sunk into the rut
  where a tyre pressed it; pushed out from under the car and bowed as it passes (0423).
- **The land's material, tier 1 (0421)** `world_land2`: anti-tiled detail, height-blended layers (soil grain, rock strata and
  cracks; snow in the hollows first; the wet creeping up the low grain), triplanar rock on steep faces, the wet margin (a film
  of water at the edge, a tide line), a micro relief from screen derivatives (Real, ≤ 50 m), and per look: Anime keeps macro
  tones in three steps and a third of the grain, 8-bit the macro steps only. `WorldGPU.spare.x` is the tier.
- **Sway (0423).** `WDrive.sway` (the car's speed and heading) leans crowns and shrubs within 7 m away from its path (∝ v²);
  `WDrive.hitPos/hitDir` hold the last four blows an item held (`DriveStreamer.Hold`: a trunk under its strength, a bend sign,
  a delineator laid over), swung about the instance's foot in the props' vertex shader, damped. No CPU work per object.
- **Delineators (0424)** are breakable roadside items with no collider (a footprint test, `postCheck`): under 8.5 m/s they lie
  down under the car and stand again 1.25 s after it's 3.2 m clear; faster they snap off as a 1.8 kg loose post that never
  touches the car again.
- **Debris stays down (0425).** A loose piece's resting pose is remembered when its prop cell is left (`lying`, ≤ 384 pieces)
  and it's laid back there asleep when the cell returns: felled trees, bays, signs and posts stay where they fell.
- **The knobs (0428)** `WorldView.knobs` (`WorldDetail`): `fineLevels` 0…3, `rutLevels` 0…2, `material` 0…1, `sway`, `grass`.
  Track D's governor sets them; each takes effect next frame (a level less is tiles no longer asked for).
  On the train (#TRAIN, 0439) `FreeDrive` is a `QualityConsumer`: `WorldDetail(knobs, base: .launch)`: `lodBias` 1 drops the
  0.5 m tiles and one rut level and thins the near grass to 0.8; the bottom rungs (density 0.5) keep one near level, no
  displaced ruts, 0310's material and no sway; never past `-world-classic`.

### 12.1 Measured

`make perf`-style runs on the "ColdGas iPhone" simulator, Release, 2026-12-01 (other agents' builds sharing the Mac, so the
CPU tails are noisy: read the medians). "main" is main's build (54139295); "classic" and "full" are this branch's build with and
without `-world-classic`, alternated twice in one session (the fairest A/B).

| Scene, look | Build | Footprint MB (avg / peak) | Triangles a frame | Draws | Terrain tiles drawn | CPU p50 / p95 / p99 ms | Encode p50 / p95 ms | Frames over 8.3 ms CPU |
|---|---|---|---|---|---|---|---|---|
| freedrive, Real | main | 86 / 221 | 505,216 | 251 | 94 | 1.45 / 3.90 / 6.54 | 0.61 / 1.34 | 2 |
| freedrive, Real | classic (×2) | 86 / 220 | 506,243 | 251 | 94 | 1.48 / 3.07–4.07 / 6.2 | 0.63 / 1.19–1.51 | 1, 1 |
| freedrive, Real | full (×2) | 93–95 / 220 | 582,468–583,759 | 292 | 124–129 | 1.55 / 3.91–4.90 / 7.0–7.9 | 0.70 / 2.63–3.39 | 1, 2 |
| freedrive, Anime | main → full | 88 → 95 | 505,235 → 580,230 | 251 → 292 | 94 → 129 | 1.48 / 3.84 → 1.68 / 6.69 | 0.63 / 1.46 → 0.78 / 5.11 | 3 → 8 (one run) |
| freedrive, 8-bit | main → full | 87 → 91 | 505,190 → 579,116 | 244 → 284 | 94 → 125 | 1.46 / 2.99 → 1.62 / 6.25 | 0.56 / 1.18 → 0.74 / 4.81 | 2 → 6 (one run) |
| stream 60 m/s, Real | classic (×2) | 87–92 | 527,068 | 243 | 100 | 0.65 / 0.94–1.46 | 0.55 / 0.84–1.26 | 0 |
| stream 60 m/s, Real | full (×2) | 93–111 | 396,315–590,298 | 202–279 | 64–133 | 0.94–1.08 / 1.84–2.11 | 0.82–0.97 / 1.53–1.69 | 0 |

- **What it costs.** ≈ 35 more terrain draws (the 64, 32 and 16 m tiles) and ≈ 77 k more triangles in view; +0.1 ms CPU median,
  and the encode's tail roughly doubles on the simulator (its Metal translation charges per call; a phone's is a few µs a draw).
  Twice the tile bakes (≈ 600 in the 10 s window at 25 m/s, on the utility queue, not the main thread). GPU memory: the same
  37 MB cache (the near field lives in the same 512 slots), footprint +7 MB (tile data in flight). The rut levels draw nothing
  when no tyre has pressed the ground (`fine:0` above); within a traced patch ≈ 16–48 small draws of 2 k triangles.
- **The levers** are `knobs.fineLevels` (2 drops the 0.5 m tiles: ≈ half the extra draws) and `knobs.rutLevels`. The simulator's
  GPU timings say nothing about a phone's: `make device-bench-freedrive` (the owner's) is the GPU gate.
- The world's cached shadow draws the near field's tiles as their 128 m leaves (its texel is coarser than they are), so its
  redraw costs what it did.
