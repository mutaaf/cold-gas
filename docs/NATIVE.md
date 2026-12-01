# NATIVE.md: COLD GAS as a native iPhone app

The plan for a native Swift + Metal build of the game, made first for the **iPhone Duo** (the book-style foldable,
September 2026) and the **Pro Max**, at 120 Hz with Core Haptics. Written 2026-11-04 by the operator. This is a
**parallel track** beside the web focus in `agents/control.json`: the web game keeps shipping, and nothing here
may slow it down or change its behaviour.

It's built on what the owner's other native projects already paid for. Each rule below that came from somewhere
else names where:
- **moon-club** is a native SwiftUI app with Metal shaders, XcodeGen, App Store Connect tooling and the Duo simulator.
- **18-0-duo-graphics** has the Duo fold APIs and measured postures.
- **kin** has the TestFlight pipeline and a bit-exact TypeScript→C# port.
- **fantasy-edge** and **saturday** cover generated projects and contracts.

## 1 · What it is

It's the same game, native:
- **The three courses:** the Show, the Wall and the Lineup.
- **The three tiers:** Assist, Pro and Advanced (ten valves by hand).
- **Mastery and scoring:** drills, the landing HUD and the coach; `scoreRun` and the judges, with the AI panel
  streaming through the theatre and the receipt.
- **Reasons to come back:** the board, medals, the daily jump, challenge links, replays and the share card.

It talks to the same frozen Worker. A run flown on the phone and the same input log flown on the web score
**identically**.

**Not in v1.** The Sandbox and builds, side quests and the rocket. They're about 7k more lines of streaming-world
code. They come in v2, once the core is proven.

**Free Drive (the owner, 2026-11-11: unlocked).** Native Free Drive has its own design, docs/NATIVE-FREEDRIVE.md
(0213–0216). It starts on the Show's apron and runs into a world with no edge, with streamed land, lattice roads and
props, a floating origin and CDLOD terrain. It's unscored. The web's baked roads and its north-going endless road stay
web-only.

**The bar.** It holds 120 fps on a Pro Max and a Duo through a whole run. It's playable on an iPhone 15 Pro. The
landing is felt in the hand (§6). It looks at least as good as `?gfx=high` on a desktop.

## 2 · Invariants (the web's, carried over, plus the native ones)

1. **One sim, two implementations, the same bits.**
   - The Swift sim is a line-for-line port of `src/sim` that matches it bit for bit, proven by vectors (§3).
   - A sim change lands on both sides in the same PR, or the vectors go red. "Change both sides together" (moon-club).
   - `SIM_VERSION` is shared: the Swift core reads it from the vectors file and refuses to run if they differ.
2. **Scores are decided by `scoreRun`** on the Worker from the telemetry, as on the web (AGENTS.md 3.5). The app
   never sends a score.
3. **Own origin only.**
   - The only network host is `mutaafaziz.com/coldgas/api/*`.
   - No third-party SDKs or remote Swift packages: lint-checked, as in moon-club's `check-rules.sh`.
   - **No ads in the app.** Marquee is a web loader, and kin skips ads on native too.
   - No accounts, no tracking. The privacy label is "Data Not Collected", except anonymous diagnostics if the
     health beacon ships.
4. **The renderer, the HUD, the audio and the haptics read the sim. They never write it.**
5. **Zero allocations in the 240 Hz tick and the frame.** In V8 the cost was boxed doubles (LESSONS 0049, 0109).
   In Swift it's ARC retain/release, closures, existentials and `Array` copy-on-write. So the tick runs on
   structs, preallocated buffers and `unsafe` storage. An allocation bench (§8) holds it at 0 B a tick.
6. **IP caution** (AGENTS.md 3.7), store listing included: no real brand, product or person, and nothing that
   names the real reveal. 18-0's rule: "the statistics are facts; the name is a trademark."
7. **Accessibility.**
   - Reduce Motion stops every shake and big transition.
   - The HUD holds 4.5:1 contrast and text of at least 11 pt.
   - Touch targets are at least 44 pt.
   - Every control has a game-controller and hardware-keyboard path.
   - Haptics can be turned off (§6).
8. **Never branch on the device model; gate on capabilities** (`hasHinge`, `supportsHaptics`, the display's
   maximum frame rate). From moon-club.

## 3 · The sim: a Swift port proven by vectors

kin ported its pure TypeScript core line for line to C# for its Unity client. It stays **bit-exact**, checked by
`ParityTests` against golden fixtures that the TypeScript writes. We do the same thing.

- **`ios/Packages/ColdGasCore`:**
  - Foundation only: no UIKit, no Metal, no SwiftUI.
  - Swift 6 tools in Swift 5 language mode (moon-club, fantasy-edge).
  - It ports `dmath`, `m3`, `spec`, `courses` (Show, Wall, Lineup), `world`, `vehicle`, `run`, `impacts`,
    `judge`, `predict`, `damage`, `coach`, `autopilot`, plus `hands`, `driving`, `onethumb` and `challenge`.
- **Rapier.** The native Rust crate at the same version as `@dimforge/rapier3d-deterministic` (0.21.0), with
  `enhanced-determinism`.
  - Built from source by `ios/scripts/rapier.sh` into an XCFramework (arm64 iOS, arm64 simulator, macOS, Linux
    for the sandboxes), behind a small C API.
  - Building it from source is what keeps the "no remote packages" rule.
  - Rapier claims cross-platform determinism. **The spike (0147) proves it against the WASM build.**
- **`npm run vectors` (web side, Node, 0146)** flies a fixed set of input logs through `src/sim` and writes
  `ios/Packages/ColdGasCore/Tests/Vectors/*.json`:
  - The logs: the reference flights for each course, the 32 naive players, crashes, Pro spin fuzz and Advanced
    valve logs.
  - What it records: per-tick fingerprints (pose, velocities, gas, phase), the telemetry, `scoreRun`'s card and
    `SIM_VERSION`.
  - Generated files are never edited by hand (18-0, fantasy-edge: hand-edited fixtures once dropped 74 % of
    their rows).
  - `npm run check` fails if the vectors are stale.
- **The Swift tests replay every vector and must match bit for bit:** compared with `Double.bitPattern`, never
  with a tolerance.
  - The core uses only Foundation, so `swift test` also runs **on Linux**. The cloud agents, which have no Xcode,
    can therefore keep both sides in step.

### Verdict of the spike (0147, 2026-11-04): proceed with the Swift port

Measured, not assumed:
- **Native Rapier is bit-exact with the WASM build.** The scripts/engine-spike.js scene matches the WASM
  hashes exactly through the C API: `ce2812cc` at 240 steps and `0ddfc5d3` at 2,400 steps, with the same car
  position. It matches from a Rust port of the spike and from the Swift one on macOS arm64 and the iPhone Duo
  simulator.
  - The engine is rapier3d 0.36.0, the crate inside @dimforge/rapier3d-deterministic 0.21.0, built with the
    same features as the WASM build: `enhanced-determinism`, `fem`, `serde-serialize`, `debug-render` and
    `profiler`.
  - Cargo.lock pins glam 0.33.10 and smallvec 1.16.2, the versions compiled into the WASM.
- **`DMath.swift` is bit-exact with `src/sim/dmath.js`.** It matches on all 11 sets of 5,000 vectors (special
  values included) on four platforms: macOS arm64, the iPhone Duo simulator, Linux arm64 and Linux x86_64.
- **The compiler doesn't contract our arithmetic.** The release build's dmath kernels are 118 `fmul`, 102 `fadd`
  and no `fmadd`. The only fused instructions (4 `fmsub`) are LLVM's lowering of
  `truncatingRemainder(dividingBy: 4)`: `x − trunc(x/4)·4`, with a power-of-two divisor, so the product is exact
  and the result is the same.
- **Still open:**
  - The physical-iPhone leg. Package tests can't run on a device without a host app, so 0148's app runs the
    same vectors with `-selftest`.
  - The 240-tick `vehicle.step` slice. It needs `vehicle.js` and `world.js` (≈2,100 lines) plus the engine's
    contact and event API, so it's the first item of phase 1 (0152).
- **Why it matched.** Every value crosses into the engine as the bindings take it: a JS number is rounded to
  f32, and the bindings' own defaults are used, not Rust's. For example, a rigid body always gets
  `additional_mass_properties` unless `mass_only`, and the TS collision groups `0xffffffff` unpack to
  `0xffff/0xffff`. ios/Vendor/Rapier/src/lib.rs mirrors the TS layer call for call. Keep it that way as the API
  grows.

### On a real iPhone (0148, 2026-11-04)

The app's `-selftest` runs the same vectors on the phone. On an iPhone 15 Pro Max (iOS 27.0.1) it printed
`SELFTEST ok dmath 55000/55000 engine 240:ce2812cc=ce2812cc 2400:0ddfc5d3=0ddfc5d3`, bit-exact on hardware.
That closes 0147's last leg.

### Phase 1: the Swift sim is the JS sim (0152, 2026-11-04)

`ColdGasPhysics` holds the sim and the scorer for the three scored courses: `World`, `Vehicle`, `Run` and `Judge`, plus
the launch complex and the static fire. It replays **all 52 run vectors bit for bit**: every 24-tick state hash, every
full state, the final hash, the telemetry and `scoreRun`'s card.
- **Where it runs:** macOS (debug and `-O`), the iPhone Duo simulator, and an iPhone 15 Pro Max with a Release build
  (`-selftest`: `runs 52/52`).
- **Speed:** on the phone the reference Show flies in 59 ms, about 17 µs a tick, roughly 0.4 % of one core at 240 Hz.
- **Allocations:** an optimised build allocates nothing per tick (`make alloc`). Free flight shows 2 one-off blocks in
  960 ticks.

What it took (keep it so as the C API grows):
- **The bindings' exact calls, not Rust's defaults.** The divergence that held five vectors back was
  `rbSetRotation`: the TS bindings normalise every quaternion they're given (and ignore a zero one). Passing it raw
  differed by an ulp in the gyroscopic step. Every call in ios/Vendor/Rapier/src/lib.rs mirrors its `raw*` twin in
  bindings/typescript/src at rapier v0.36.0. Read the twin before adding a call.
- **The WASM's arithmetic, not the platform's.** Three changes make native compute what the WASM computes. None of
  the 52 vectors happened to need them; they close ways the two could part:
  - `wide` is patched to its scalar fallback. On NEON, `mul_add` fuses; the WASM has no SIMD and doesn't
    (Vendor/Rapier/patches/wide).
  - glam runs with `scalar-math`.
  - The engine's libm calls go to Rust's `libm`, as std's do on wasm32 (src/libm_shim.rs; rapier.sh fails if a new
    one reaches the system's).
- **One sim per process at a time.** The module's scratch (`roofBelow`, `hitN`…) is global, as the JS module's is.
  The tests run `--no-parallel`; the app runs the sim on one thread.
- **Allocation checks run optimised.** At `-Onone` Swift boxes values the optimiser keeps in registers.
- **Hunting a divergence:**
  1. `node scripts/native-engine-trace.mjs <run> a b`, then `CG_TRACE="<run> a b" swift test --filter TraceDebug`.
  2. Diff the engine's inputs and outputs per tick.
  3. Compare engine outputs, not just the car's state: the engine's answer is only used while the hull touches
     something, so it can drift unseen before then.

### Phase 2 so far (0153, in progress)

The Show draws natively, from the web's own stage:
- The Wall, its truss and LED edges, the searchlights, the parked row, the pad and its paint, the roadster: 20,554 +
  50,498 triangles and 17 canvas textures, from `COURSE_BUILDERS`.
- The run is flown by the Swift sim (`-replay ref-show`; 128 ms on the phone) and drawn between its ticks. The parked
  bodies are posed from the sim.
- The look:
  - three.js's **AgX** tone mapping, line for line (it's what keeps the floodlit slab from blowing out under the
    web's physically based light intensities, up to 10,000 cd);
  - the course's spot and point lights;
  - a key-light shadow map;
  - the web's ShaderMaterial effects recomputed natively (the beams, the glow decals, the spill);
  - alpha-mapped contact shadows.
- MetalFX spatial upscaling, a resolution governor and a thermal cap.

Not yet at budget. On the iPhone 15 Pro Max the full stage took **GPU ≈ 12 ms at render scale 0.5** against 8.3 ms:
the governor floors and the frame still misses. So the cost isn't pixels. Later runs were taken at thermal state
"serious" (back-to-back benches heated the phone), so they don't count.
- `-bench` now prints the thermal state, and `-gpu-skip <pass,…>` / `-scale <s>` pin the frame for attribution.
- Per-pass command buffers overlap on the queue, so their times aren't additive.
- **Next:**
  1. Measure a cool phone with Xcode's GPU frame capture, or `MTLCounterSampleBuffer` stage timestamps.
  2. Cull the 1500 m floor and the beams to the view.
  3. Cut the shadow map to the car's neighbourhood and redraw it only when something in it moves.
  4. Bloom.
  5. Port the director's rigs.
### Live play: the same log from the same touches (0161, 2026-11-04)

`LiveRun` (ColdGasPhysics/Live.swift; its header is the app's API) flies a run tick by tick: one-thumb or classic touch,
the Wall's fan and the release, the input log, then the aftermath. `npm run vectors` writes `input/*.json`: 15 scripted
fingers pressing the page's own controls (src/input.js and src/onethumb.js through scripts/vectors-dom.mjs, the least
DOM that binds them; wallAssist and noteRelease are copied into vectors-lib.mjs because main.js can't load in Node).
`LiveInputTests` replays the same touches and must match the log entry for entry, a state hash every 24 ticks, the
telemetry, the card, the sight (`predict` + `markOffset`) and the aftermath to rest.
- **The one deliberate difference.** Easy's slide catch uses `DMath.datan2` where driving.js uses `Math.atan2`, which
  isn't the same to the bit (0.12 % of inputs, an ulp, on Node 25 arm64). It's quantised to hundredths before it counts.
- **Not ported (unscored or display only):** replay frames (`recordFrame`, phase 2), `steadyStatus`, AI drive, Easy's road
  aids, the reverse, `applyGround`, the nozzle pad's chords and the keys' valve ramp (the app supplies valve values),
  `heightAboveSurface`. The keyboard and gamepad channels in `InputSampler` are ported but no vector drives them yet.
- **Don't name a module-level constant what ColdGasCore already exports** (LESSONS, 0161).

### On a cool phone (2026-11-04, Release, iPhone 15 Pro Max)
The whole Show, 10 s: 1,193 frames, presentation p95 8.34 ms, 5 hitches, CPU avg 0.75 ms, GPU avg 6.08 ms, p95 6.54 ms, 0
compiles after launch, thermal 0. The governor settles at render scale 0.50 with MetalFX. The earlier 12 ms readings were a
throttled phone: benches back to back heat it, and the numbers mean nothing above thermal state 0. The bench prints it.

### Porting rules (each one is a bug waiting to happen)

| JS | Swift |
|---|---|
| `Math.round(x)` rounds half **up** (toward +∞): `Math.round(-2.5) = -2` | `(x + 0.5).rounded(.down)`, **never** `.rounded()` (which rounds a half away from zero) |
| `a % b` on doubles truncates | `a.truncatingRemainder(dividingBy: b)`, never `remainder` |
| `Math.max/min` propagate NaN; `Math.max(-0, 0) = +0` | `jsMax` / `jsMin` helpers with the same semantics; Swift's `max`/`min` differ on NaN |
| `Math.imul`, `\|0`, `>>>`, `<<` | `Int32` with `&*`, `&+`, `&<<`; `UInt32` for `>>>` |
| `Math.floor` / `ceil` / `sqrt` / `abs` | `.rounded(.down)` / `.rounded(.up)` / `.squareRoot()` / `abs()`; all are exact |
| `Math.LN10`, `Math.PI` | The same literal, written out |
| `DataView` big-endian bit tricks (`dexp`, `dlog`) | `Double(bitPattern:)` / `.bitPattern` |
| A `number` | `Double`. Never `Float`, and never `Int` where JS does double arithmetic |
| An expression's evaluation order | Kept exactly, with the same parentheses: `a*b + c` must not become a fused multiply-add |

- **Compiler settings.** No `-Ounchecked`, no fast-math, no `-ffp-contract=fast`. Swift doesn't contract
  floating point by default. The spike checks the shipping `-O` build's disassembly for `fmadd`/`fmsub` in the hot
  kernels anyway.
- **`dmath` only:** never `Foundation.sin/atan2/hypot/pow` (LESSONS: "Engines disagree on transcendental
  functions"). The same lint as the web runs over the Swift sources.

## 4 · Rendering: Metal 4 at 120 Hz

- **Frame pacing.**
  - `CADisableMinimumFrameDurationOnPhone = YES` (moon-club, 18-0); without it the phone is capped at 60.
  - A `CAMetalDisplayLink` with `preferredFrameRateRange` up to 120.
  - Two sim ticks per frame at 120 Hz, with the car interpolated between ticks, as `src/render/interp.js` does now.
  - Triple-buffered uniforms in a ring, so nothing is allocated per frame.
- **The look,** ported pass for pass from `src/render`:
  - Lighting: physically based materials with clear-coat paint, cascaded shadows, the floor reflection.
  - The film-look pass (bloom, tone mapping, grain) and the mist.
  - On the GPU as compute: the plumes (shock diamonds and condensation), and the crash (sparks, chips, dust,
    debris).
  - In practice the plumes' mist and the crash's particles run on the CPU in fixed pools, seeded as the web's, and only their instances go
    to the GPU (`Plumes.swift`, `Crash.swift`, `Debris.swift`, 0159). Attribution: `-fx-log` (the mist's fragments per frame) and
    `-gpu-skip plumes,mist,beams`. Debug shots on a loaded Mac: `-holds <sim times>`, `-fx-cam rear|front|top`, `-replay <absolute path>`.
- **The picture beside the web's (0163).** The environment is three's PMREM read back into a cube at export; the launch complex is baked
  into vertex colours; the mirror is a quarter-size redraw of what stands on the stage; bloom a quarter-size chain added in one pass;
  film.js's haze lives in each material and in billboards. Attribution: `-gpu-skip env,stars,haze,wet,mirror,complex,lattice,floodbeams,glints,glows,bloom`
  and `-bench`'s `mirror` and `bloom` lines. `Renderer.shed`: at the resolution floor and over budget, or hot, or on Low Power Mode, the mirror
  goes first, then the lit air and half the mist's budget (`LOOK shed` in the log).
- **Anti-aliasing.** 4× MSAA in memoryless tile memory. It's cheap on Apple GPUs, and it fixes what SMAA couldn't:
  - The sub-pixel lamp strips that flicker through the bloom (LESSONS 0037, "Sub-pixel emissive geometry").
  - Keep the `sliver()` minimum-width idea for strips under a pixel.
- **MetalFX** upscaling at the resolution floor.
- **Meshes from the JS, never redrawn by hand.**
  - `scripts/native-stage.mjs` runs the web's own builders (scene.js `COURSE_BUILDERS`, `roadster.js`) in headless Chromium (the real canvas draws the procedural textures) and writes the stage, the parked row, the car, the lights and the textures (0153). It replaced the spike's
    `scripts/meshes.mjs` (the car alone, in Node, with the canvas stubbed out).
  - What the car moves or lights on its own, and what a crash throws off it, are separate parts in their own frames (`carParts`, 0159);
    the body keeps the merged skin the dents push in. The app recomputes each part's pose and lamp level from roadster.js (`CarState.swift`).
  - The JS stays the only source of the car and the row. A mesh changes when its generator changes.
- **Shaders.**
  - Every pipeline is built **at launch, off the main thread, for the real pixel formats** (LESSONS 0046: compile
    where the frame draws), and cached in an `MTLBinaryArchive`.
  - kin's Unity client hitched 2.4–3.4 s on first play compiling shaders. The first frame of a run must never
    compile anything.
  - One `.metal` namespace with no duplicate function names (moon-club).
  - Clamp everything that goes into `pow`, `sqrt` and `normalize` (LESSONS: "One NaN pixel is a flicker storm").
  - Generated meshes are wound outward (LESSONS: "Loft winding").
- **Camera.** The director's live rigs are ported (0158, `Render/Director.swift`), with what differs from the web listed
  at its head. The lens is vertical, as three's is. The shots framed side-on to the car keep the **horizontal** field of
  view under an aspect (LESSONS 0108, `lens()` in director.js), and the aspect comes from the scene's rect. The HUD's foot
  and the touch controls reach the camera as `CameraFraming`, worked out from the layout.
- **Thermal and power: one quality governor (0432).** `ColdGasQuality` (pure, `QualityTests`) holds it; the app's
  `QualityCenter` feeds it once a frame and every renderer reads its `QualityKnobs` at the top of the frame.
  - **The knobs:** render scale (0.5–1 of the drawable, MetalFX brings it back), cadence (120, 80 or 60, the link pinned
    min = max), effects (AO, SSR, the mirror, the lit air), the shadow's refresh (every frame or every other), density
    (scatter, grass, particles' budget) and LOD bias. **Render only:** no knob reaches the sim, a tick, an input or a
    collider (the scored sim is bit-exact on every device; Free Drive's props keep their colliders at any density).
  - **One ladder, best first,** each rung cheaper a second than the one above: 120 Hz at 1.0 → 0.8, then 80 Hz at
    0.95 → 0.8, then 60 Hz at 0.9 → 0.5, then the effects one at a time (shadow every other frame, SSR, the mirror,
    density 0.75, AO, LOD +1, the lit air, density 0.5). Pixels first, effects last, as `src/obs/ledger.js`.
  - **Hysteresis:** down after 6 frames over 85 % of the budget (and 12 frames after any change, while the frames in
    flight still carry the old cost); up only when the rung above is predicted under 70 % of its budget for 240 frames,
    so a climb never lands over the down line; a climb pushed back within 600 frames doubles that rung's wait, to 60 s.
  - **Heat and Low Power Mode are caps over the rung,** never rungs: serious holds 60 Hz, ≤ 0.7, no mirror or SSR;
    critical ≤ 0.55 and every effect off; Low Power Mode 60 Hz, ≤ 0.75, no mirror. They bite at once and let go only
    through the ordinary climb (a cooled phone doesn't jump back to 120 Hz at 1.0).
  - **A posture change carries the pixel load:** the new panel starts at the scale that draws as many pixels a second
    as the old one did, same cadence and effects (0.8 is 120 Hz's floor: a fold never drops the cadence on a guess).
    The first drawable seeds the rung: the 120 Hz scale that draws about a 6.9-inch phone's pixels at 0.8.
  - The simulator never sheds an effect (its GPU isn't a phone's); `-scale` and `-fps` pin the knobs for the benches, and
    `-rung N` holds every knob at the full ladder's rung N (the effects' rungs too, on the simulator) for attribution.
  - **Plugging in (tracks A/B/C):** `QualityCenter.shared.timing = <FrameTimeSource>` (GPU timers replace the command
    buffer's start-to-end), `QualityCenter.shared.add(<QualityConsumer>)` (told when the knobs change, never per frame)
    or read `renderer.knobs` in the pass; a pass with history conforms to `TemporalHistory` and is reset on a resize, a
    renderer swap and a resume.
  - **Plugged in (the train, #TRAIN, 0439):** A's `GPUTiming` is the `FrameTimeSource` (the drawn renderer's, set when it's
    shown); B's `RenderQuality.current` follows the knobs through `RenderQualityFeed` (AO + contact: `.ambientOcclusion`,
    SSR: `.reflections`, the temporal resolve until density 0.5) and `Renderer` is the `TemporalHistory`; C's
    `WorldDetail` follows them through `FreeDrive` (`lodBias`, density); the key light's map honours `shadowEvery` (the
    frames between read it with the box it was drawn with). The 0405 volatile targets apply while inactive (Control
    Center, a banner); the background releases them (0434).
  - `QUALITY <knobs> (was …): <why>` in the log and a `quality` signpost on every change.
- **Frame pacing (0433).** Three drawables, three uniform rings behind one semaphore, `preferredFrameLatency` 2, the rate
  pinned so every frame shows for the same time. A frame shown for more than 1.5 intervals is a `hitch` signpost.
- **Off screen (0434).** The link runs only while the stage can be seen: a window, not hidden, the app active and in the
  foreground (Control Center, a call's banner, the app switcher and system alerts pause it). In the background the idle
  renderers go and the drawn one releases its frame-sized targets and shadow map (`Renderer.releaseTargets`); the first
  frame back remakes them (no pipeline, mesh or archive work).
- A resize is applied at the start of the next frame, never between a draw and its presentation (LESSONS 0044:
  a black frame), and only once the size settles (§5, `DrawableSettler`).
- **Privacy manifest.** Declare 35F9.1 (system boot time) for `CACurrentMediaTime` frame timing, plus the
  UserDefaults and file-timestamp reasons (moon-club).

## 5 · iPhone Duo and Pro Max

Use the facts 18-0-duo-graphics measured on the Xcode 27.1/27.2 simulator. They're locked in as layout tests here
too.

| Pose | Window (pt) | Insets | Fold band |
|---|---|---|---|
| Book (open, upright) | 951 × 669 | right 84 (the vertical status bar), bottom 34 | vertical, x 455.5, 40 wide |
| Tabletop (half open) | 669 × 951 | top 82, bottom 34 | horizontal, y 455.5, 40 high |
| Closed (outer screen) | 466 × 678 | right 84 | none |

- **APIs (iOS 27.1 SDK; UIScene is required on the 27 SDK, or the app crashes at launch):**
  - `reservedRegions(kind: .division, options: .includeInactive)` is read on **every** `layoutSubviews` pass. There
    is no fold notification, trait or `UIDevice` property, and UIKit re-lays-out on a fold only for a view that
    read the regions last pass.
  - `UIHingeInteraction` gives the hinge angle.
- **Rules:**
  - **Lay out from the fold region; never use the hinge angle for layout.** The angle only drives effects: the
    stage lights warm as the phone opens, and a haptic tick at the detents (§6).
  - **Flat and folded lay out the same.** A flat Duo reports the fold as an inactive region at the same frame.
  - **The fold isn't in the middle of the safe area.** Halving the safe width puts the gutter 42 pt off the crease.
  - Pick the fold region by its shape; the array order isn't documented.
- **Layouts:**
  - **Open (book or flat):** the scene runs edge to edge across the whole inner display, with the HUD and controls
    over it inside the safe area (the owner, 2026-11-04: "in open mode we need the edge to edge display used in full
    screen mode"). This replaces the first plan, a scene panel and a controls panel with nothing across the hinge.
  - **Tabletop:** the scene above the fold, the controls below, like a handheld console. It's the same split
    `src/fold.js` already makes for a horizontal fold.
  - **Closed:** the phone layout, with the one-thumb pad.
- **The flight deck (0210).** The classic controls (Pro, Advanced on the ground, Assist when classic is chosen) and
  Advanced's valve deck are placed per shape by `ColdGasLayout/Deck.swift` (pure, `DeckTests`), from the spread and the
  controls rect, never the model:
  - **The phone, upright:** both clusters low in the corners.
  - **The phone sideways, and the Duo open:** they climb the side edges. On the Duo open they're bigger, and off the
    crease.
  - **The Duo in tabletop:** a console, with two wells either side of a DRIVE · CLIMB · HANG · AIR · LAND strip.
  - **An iPad:** at the side grips, at mid height.
  - The right thumb gets a fan of three slots on its reach arc, and it shows only what the moment uses (the web's
    `syncTouchPhase` rule, `Deck.buttons`). A ghost ring breathes round what the cue names.
  - The valve deck is the car whole on an upright phone. Everywhere else it's split down the spine, the car's left
    valves under the left thumb, and the HUD steps into the top middle.
- **The player's layout (0221).** That deck is the factory. `ColdGasLayout/HudLayout.swift` (pure, `HudLayoutTests`)
  lays the player's changes over it, per tier (assist, pro, advanced, drive) and per shape (phone, phoneWide, duoClosed,
  duoBook, duoFlat, duoTabletop, tablet). Each change is a control's centre as a fraction of the controls rect, a size and
  an opacity, kept legal: inside the rect and never across the fold. Presets (Thumbs, Claw, Left-handed, Minimal) are
  recipes worked out on each shape. The editor is `UI/HudEditor.swift`, opened from Settings → Controls and the pause
  sheet. The save is `SaveData.hud`. Every surface reads `DeckGeometry.layout(size)`, and so does the camera's framing.
  - The stick's mode, its dead zone and sensitivity, and BRAKE/BOOST latches and RELEASE on lift only change when and
    where presses land. At the factory settings they're the identity.
  - Free Drive's controls are the same `FlightDeck` with `look: true`: swipe-to-look reaches the chase camera through
    `DriveLook.shared.step(dt)`.
  - DEBUG `-hudEdit <tier>`, `-hudPreset <name>`, `-hudReset` and `-hudStick <mode>`; `scripts/hud-shots.sh`.
- **iPad** (0210): `TARGETED_DEVICE_FAMILY` 1,2, full screen, every orientation. It's a `tablet` deck. From 1.1.0 the App
  Store listing carries the 13" iPad set (`ipad-13`, APP_IPAD_PRO_3GEN_129; `asc.mjs store-shots` requires it).
- **A fold mid-run doesn't pause the run.** The sim doesn't know about views. A fold is a resize that passes through
  sizes no pose has (LESSONS 0075):
  - Re-fit the camera on every layout pass.
  - Reallocate the drawable only once the size settles (0431, `ColdGasLayout/RenderPlan.swift` `DrawableSettler`,
    `RenderPlanTests`): a new size is applied after it holds for 4 display frames, a size still changing (a window being
    dragged) every 24, a size that comes back never; back from the background at once. A resize remakes the frame-sized
    targets only, never a pipeline, a mesh or a heap, and resets temporal history (`TemporalHistory`, §4).
- **What's drawn per posture (0430).** The drawable is the scene rect × the screen's native scale (`RenderPlan.drawable`),
  never the window. Tabletop draws 3D for the top panel only: the controller below is UIKit and SwiftUI over the root's
  plain background, nothing 3D under it. At 3× (assumed for the Duo, as the Pro phones):

  | Posture | Scene (pt) | Drawable (px) | Share of the window | Governor's seed |
  |---|---|---|---|---|
  | Book / flat (open) | 951 × 669 | 2853 × 2007 (5.73 M) | 100 % | 120 Hz · 0.80 |
  | Tabletop | 669 × 455.5 (top panel) | 2007 × 1367 (2.74 M) | 47.9 % | 120 Hz · 0.90 |
  | Closed | 466 × 678 | 1398 × 2034 (2.84 M) | 100 % | 120 Hz · 0.90 |
  | 6.3-inch phone | 402 × 874 | 1206 × 2622 (3.16 M) | 100 % | 120 Hz · 0.85 |
  | 6.9-inch phone | 440 × 956 | 1320 × 2868 (3.79 M) | 100 % | 120 Hz · 0.80 |

  A fold carries the governor's pixel load across (§4). `POSTURE <name> drawable WxH` and a `posture` signpost on each
  change. The hinge angle stays an effect input (the stage light, the detent tick): it's read by `UIHingeInteraction` and
  sets one float, never the layout or the drawable.
- **Rotation and multitasking.** The drawable follows the window's bounds, whatever made them change (a rotation, an
  iPad window on iOS 26's resizable windows, where `UIRequiresFullScreen` no longer holds the app full screen); the settle
  makes a drag one reallocation every 24 frames, never one a frame.
- **Measuring a fold on any simulator:** DEBUG `-pose-cycle <s>` lays out book → tabletop → closed → closed on its side
  → book (the measured windows, `-window`'s emulation), and prints a `POSE` line per pose: drawable, pixels rendered, the
  knobs, frame interval mean/sd/p99, hitches, CPU and compiles after launch (`-pose-cycle-exit` quits after).
- **Pro Max:** Dynamic Island insets, controls in thumb reach on a 6.9" screen, and the full look by default.
- **Testing:**
  - The simulators are `iPhone Duo` and `iPhone 18 Pro Max`.
  - The Duo simulator boots closed, and `simctl` can't move the hinge (moon-club). So debug launch arguments set
    it: `-pose closed|book|tabletop|flat`, `-hinge <deg>` and `-window WxH`.
  - Nobody has watched any of this on Duo hardware yet. A real-device pass is a gate before TestFlight.

## 6 · Haptics (first-class: the landing is felt in the hand)

**Why it matters.** On the web, `buzz()` (src/touch-settings.js) uses `navigator.vibrate`. **iOS Safari doesn't
have it**, so today an iPhone player feels nothing. The web buzzes at six moments: a pad tap, the release, the
landing HUD going amber/red, the touchdown (length scaled by sink rate), a crash and the first contact. Native
Core Haptics turns those buzzes into **a continuous track driven by the sim**, synced with the audio.

**Architecture.**
- **`HapticScore` (in ColdGasCore, pure, tested)** reads the sim's state each tick and emits haptic events into a
  fixed ring.
  - It never writes the sim, and replays produce the same track.
  - Vectors pin which events a reference flight produces, and on which ticks.
- **`HapticPlayer` (in the app)** maps events to `CHHapticEngine` players:
  - One engine, started at launch with `playsHapticsOnly` off, sharing the audio session. That way the hiss and
    the buzz line up. It's made on a user-initiated queue at scene connect (0435), so the first frame never waits for
    the engine's start; a first use waits for it once if it isn't ready.
  - Continuous players are created once and modulated with `CHHapticDynamicParameter`. Nothing is allocated per
    event (invariant 5).
- **The same track on a controller:** `GCController.haptics` (e.g. a DualSense) gets it through its own engine
  (planned: 0438; today a pad plays nothing).
- **Game Mode (0435):** Info.plist `GCSupportsGameMode` = YES beside the racing-games category and the controller keys:
  while the game is frontmost iOS lowers background work and Bluetooth latency for pads and AirPods.

**The track.**

| Moment | Haptic | Driven by |
|---|---|---|
| Rolling on the concrete | A low continuous rumble; intensity ∝ speed, sharpness from surface (concrete, deck steel) | Wheel contact and speed |
| The kicker / the Wall's curl | Rumble sharpness rises with the normal load (the g you feel in the climb) | Suspension load |
| The release (thrusters armed / let go) | A crisp transient + a 120 ms swell | `noteRelease` (as `buzz('release')` today) |
| The ten jets firing | A continuous "hiss": intensity ∝ total valve flow, sharpness ∝ tank pressure (it softens as the nitrogen blows down) | Valves, `gas` |
| Apex | The rumble drops to nothing: the weightless moment is felt as silence | Vertical speed crossing 0 |
| Landing HUD amber → red | Two soft ticks → three sharp ticks, once per change (as `buzz('warn')`) | `hud-landing` status |
| Retro-burn | A rising hiss + a shudder at peak flow | Valves in the LAND phase |
| **Touchdown** | **One transient per wheel, at the tick that wheel touched, scaled by its sink rate.** A synced landing is one clean thump; a sloppy one is felt as four | Per-wheel contact ticks |
| Scrape / hit / crush | A transient scaled by impact speed and part, from `run.impacts`; a crash = a heavy hit + a decaying grind | `impacts.js` events |
| Stuck it | A settle: a soft tap when a clean landing decides the run (the scored run ends while the car still rolls) | Phase → done after four wheels down, no hit |
| The judges' scores | A light tick as each judge's number lands; a medal is a rising triple | Results sheet |
| UI | System selection / impact feedback (`UISelectionFeedbackGenerator`) on taps, toggles, the one-thumb pad | UIKit |
| Duo hinge | A light tick at the open, tabletop and closed detents (effect only, never layout) | `UIHingeInteraction` |

**Rules.**
- **Settings: Off / Subtle / Full,** default Full. Subtle halves intensity and drops the continuous rumble. The
  system's own haptics switch is always respected.
- **Reduce Motion doesn't turn haptics off** (they're a separate preference). But a crash shake that's off stays
  off; the haptic replaces it.
- **Haptics never carry information that isn't also on the screen or in the sound.** The landing HUD's colour and
  tone still say amber and red.
- **The engine stops on background, resumes on return, and restarts itself** after
  `stoppedHandler`/`resetHandler` (the audio session can take it away).
- **Replay plays the same track** from the replay's own events. Scrubbing silences it.
- **Budget:** one engine. At most three continuous players (rumble, hiss, grind) plus transients. The track is
  rate-limited to what the actuator can render (no more than a transient per 10 ms per channel).
- **Tested:**
  - Unit: `HapticScore` against the vectors (the reference Show fires the release, warn and touchdown events on
    the right ticks).
  - Manual: a hardware pass on a Pro Max and a Duo, recorded as a ticket's acceptance item.
  - The simulator can't play haptics, so `-haptics log` prints the track for the shots harness.

## 7 · The app around the sim

- **UI.**
  - SwiftUI for the title, how-to, results sheet, board, settings and theatre. The HUD in the run is drawn in Metal
    (or Core Animation layers updated on change, like the web's "DOM on change").
  - Michroma and Geist are bundled (OFL).
  - No `alert`/`confirm`-style blocking dialogs.
  - **Never force-unwrap state or content lookups in views:** moon-club 0.8.0 crashed on TestFlight from exactly
    that, so it's a lint rule.
- **Input.**
  - Touch: one-thumb and classic, read at the display rate with coalesced touches, with the 15 % stick dead zone
    (LESSONS: "A resting thumb flies the car").
  - Tilt steering through CoreMotion.
  - Gamepads and hardware keyboards through GameController.
  - `freshRun`: every run starts with nothing held.
- **Audio.** The procedural WebAudio sounds port to `AVAudioEngine` with `AVAudioSourceNode` synths, and the jets
  get spatial audio.
- **Network.** The production API, unchanged. The Worker doesn't check Origin, and rate limits are per IP (kin
  works the same way).
  - Deadlines and retries as `src/net.js`.
  - The judges' theatre and receipt are the same, and the panel's fallback lines are local.
  - **The crew, then on-device judges (0236, 0240, 0219):** the crew's authored lines (ColdGasClient `Crew.swift`: Hollis
    the engineer, Mags the stunt coordinator, Vee the designer, written from the card's numbers) are on the sheet at once.
    Where the device has Apple Intelligence (iOS 26+), Apple's on-device model writes the words instead
    (`Net/OnDeviceJudge.swift`; the route, deadline, fallback and receipt in ColdGasClient `OnDeviceJudge.swift`); on any
    failure the crew's lines stand. The app makes no automatic cloud judge call, and no model id is ever shown (§3.7).
  - **Wreck and Wreck Club (0239, 0242):** ColdGasPhysics `WreckTracker` reads each tick (live and in the aftermath, up to
    2.5 s after the end; never writes the sim) and ColdGasClient `Wreck.swift` scores it: a second score with combos, called
    on the HUD and played as haptic patterns. `WreckClub.swift` keeps feats, ranks and paints in the save (`club`).
  - A BYOK key lives in the **Keychain** and is sent per call as `x-cg-key`.
  - The health beacon (`/obs`) sends only fields `cleanObs` accepts today; the Worker is frozen.
- **Saves.** Medals, the daily streak, initials and settings live in UserDefaults. Every new field is optional or
  has a merge rule, or old saves fail to decode and progress resets (moon-club).
- **Challenge links.**
  - v1: the app makes and reads `#vs=` payloads (the same bytes as `src/challenge.js`, pinned by vectors), and a
    shared link opens the web game.
  - Opening links in the app needs an `apple-app-site-association` file on mutaafaziz.com (another repo; none of
    the owner's apps has one yet). That's a v1.1 decision.

## 8 · Repo, tooling and agents

```
ios/
  project.yml                XcodeGen; ColdGas.xcodeproj is gitignored ("edit project.yml, never the project")
  Makefile                   up · test · sim · shots · bench · device · testflight · vectors
  Packages/ColdGasCore/      the sim, the scorer, HapticScore; Foundation only; swift test on macOS and Linux
    Tests/Vectors/           GENERATED by `npm run vectors`; never hand-edited
  ColdGas/                   the app: Render/ (Metal), HUD/, UI/ (SwiftUI), Input/, Audio/, Haptics/, Net/
  Vendor/Rapier/             built by scripts/rapier.sh from the pinned crate; the C header is checked in
  scripts/                   rapier.sh · shots.sh · device.sh · testflight.sh · asc.mjs · check-rules.sh
  release-notes/<version>.md required per release, linted
```

- **Copy the tooling instead of rewriting it:**
  - From moon-club: `asc.mjs`, the zero-dependency App Store Connect client. It handles signing, because cloud
    signing failed with the API key and it mints its own distribution certificate and profiles. It also does the
    upload and submit.
  - From moon-club: `shots.sh` (launch arguments, a readiness token file instead of sleeps, a timeout on every
    `simctl` call, the status bar at 9:41).
  - From fantasy-edge: `device.sh`, which turns the three common device failures into plain English.
  - From kin: the TestFlight flow, with UTC-timestamp build numbers.
- **Launch arguments for every screen:**
  - `-demo -course show|wall|lineup -tier assist|pro|advanced -play`.
  - `-autopilot` flies the reference run; `-results` jumps to the results sheet.
  - `-pose` and `-window` as in §5, plus `-bench` and `-haptics log`.
  - DEBUG `-freeze <tick>` stops a run at that tick with its controls up (marks `frozen`), and `-orient landscape`
    turns the simulator. `scripts/deck-shots.sh` shoots the flight deck on every shape with them (0210).
  - `-mute`: **a simulator never makes a sound on the Mac** (the owner's rule, 2026-11-16, 0268). The audio engine is never
    started (the log says `SOUND muted (-mute): the engine stays off` and never `SOUND engine started`); a `-sound-capture`
    still records through its tap with the master at 0. Honoured in Debug and in any simulator build, ignored by a device's
    Release build. Every launcher passes it: `sim.sh`, `shots.sh`, `look-shots.sh`, `hud-shots.sh`, `deck-shots.sh`,
    `store-capture.py` and the UI tests. A hand-typed `simctl launch` passes it too. Never mute the Mac itself.
- **`make bench`** flies the reference Show and prints `BENCH frames avg p95 hitches alloc/tick`. Read it with
  `simctl launch --console`; `--console-pty` printed nothing (moon-club).
- **Definition of done for native work:**
  - `make test`, plus `swift test` on Linux for the core.
  - Vectors green.
  - Screenshots on the iPhone 18 Pro Max and the Duo in every pose. You looked at a real render, not just the
    tests (kin).
  - For haptics changes, `-haptics log` matches what the ticket asks for.
- **Who builds what:**
  - The cloud agents run in Linux sandboxes with no Xcode, and none of the owner's repos has macOS CI.
  - So the **web-side and core** tickets (vectors, meshes, the Swift core on Linux) can go to the Builder.
  - App, renderer and device tickets are built in the operator's local sessions on this Mac and say so in their
    frontmatter (`size`, and "Runs on: the operator's Mac" under What).
  - Adding a macOS runner needs `.github/workflows/`, which is frozen: an owner decision.
- **Machine gotchas:**
  - Each Xcode update needs its Metal toolchain (`xcodebuild -downloadComponent MetalToolchain`).
  - `xcode-select -p` must point at Xcode.app.
  - The first `xcodebuild` after `xcodegen generate` sometimes fails; run it again.
  - Simulator names repeat across runtimes, so use UDIDs.
  - Open the simulator with `open -b com.apple.iphonesimulator`.
- **Learned building the spike (0148):**
  - `devicectl device process launch` reads the app's arguments as its own flags: put them after `--`.
  - The simulator can't build an `MTLBinaryArchive` ("Target device architecture is nil"), so the archive is
    device-only.
  - The app's stdout is block-buffered into a pipe: `setvbuf(stdout, nil, _IOLBF, 0)` at launch, or the scripts
    see nothing.
  - Killing `simctl launch --console` also ends the app, so take screenshots from a plain launch.
  - The Duo simulator's inner display (`--display=primary-1`) is black while it's closed. The shots script drops
    a black inner shot.
  - The engine is arm64 only, so `EXCLUDED_ARCHS[sdk=iphonesimulator*] = x86_64`.
- **Measured on the iPhone 15 Pro Max (-bench, the car on the stage):**
  - 120 Hz held: 1,195 frames in 10 s, presentation p95 8.34 ms, 5 hitches.
  - CPU 0.26 ms a frame.
  - GPU 6.6 ms (p95 6.9) at the full 1290×2796 with 4× MSAA.
  - The binary archive takes pipeline setup from 429 ms (first launch) to 22 ms, with 0 compiles after launch.
  - The GPU number is the warning: the full stage needs MetalFX and the resolution governor (phase 2).
- **Git:** one agent per checkout, and stage by path, never `git add -A`. It once swept four agent worktrees into a
  commit (fantasy-edge).

## 9 · App Store

- **Signing and builds.** The owner's existing Apple team (the same one as moon-club, kin and 18-0), with
  `asc.mjs` for certificates and profiles. Build numbers are UTC timestamps.
- **Info.plist:** `ITSAppUsesNonExemptEncryption = false`.
- **Review preflight** (18-0: Apple refuses with no reason given): primary category (Games › Racing or Sports),
  content rights, the price schedule, `usesIdfa` = no, and App Privacy, which is set by hand in the browser.
- **Expect a guideline 2.1 "Information Needed"** (18-0's v1.0 got one). Have these ready before submitting:
  - Review notes.
  - A recording on a physical device.
  - The answer on rights to third-party material: everything is original, it's a fan game with no real brands,
    and the fonts are OFL.
- **Screenshots.** The 6.9" set goes in `APP_IPHONE_67` (there's no `APP_IPHONE_69`). The `APP_IPHONE_DUO` set
  with a 27.1+ SDK build earns the "Made for iPhone Duo" badge.
- **TestFlight's `whatsNew` rejects emoji.**
- **Submitting** to TestFlight's external group or to review happens **only on a fresh yes from the owner in chat.**
- **The tooling (0157).** `ios/scripts/` has moon-club's `asc.mjs`, `testflight.sh`, `provision.sh` and
  `check-rules.sh`, adapted. The key config is the owner's `ios/.env.testflight` (gitignored; a copy of moon-club's)
  or `ASC_ENV=<file>`.
  - `make rules`, `make archive` (Release archive + App Store export, no upload), `make validate`,
    `make testflight` (uploads; internal group only) and `make store-check`.
  - The distribution certificate is the team's one in `~/.appstoreconnect/signing`, shared with moon-club. The App
    Store profile is "Cold Gas App Store".
  - The listing lives in `ios/store/`: texts, `listing.json`, `age-rating.json`, `app-privacy.md` (set by hand),
    `review-notes.txt`, `review-reply.md` (the 2.1 answers) and a draft privacy policy.
  - `node scripts/asc.mjs status` reports what exists without changing anything.
  - **The next version beside one in review (0268):** `node scripts/asc.mjs store-prep [--shots <dir>]` is a dry run (GETs
    only) of what it would do to the MARKETING_VERSION version; `--yes` creates it if absent and uploads the copy, review
    notes, What's New (`store/whats-new.txt`, once a version is live) and screenshots. It addresses that version by its
    versionString, checks it before any write, never submits and never touches another version, pricing or the app info
    while it's locked. `store-meta` renames an editable version only with `--rename`; `store-shots` targets only
    MARKETING_VERSION. Apple may refuse a second version while another is in review or pending release (a 409).

## 10 · Phases (each ends at a gate; tickets in docs/backlog)

| # | Phase | Gate |
|---|---|---|
| 0 | **Spike** (0146 vectors, 0147 determinism, 0148 first frame) | `dmath` and one `vehicle.step` slice bit-identical on macOS, Linux and an iPhone; native Rapier matches the WASM build over the vectors; the exported roadster draws at 120 Hz on the Duo simulator |
| 1 | **Core** ✅ (0152) | All of the sim plus the scorer in Swift; every vector bit-exact; 32 of 32 naive players land; 0 B/tick |
| 2 | **The Show drawn** | Course, car, plumes, mist, director; binary archive (no compile in a run); the governor; p95 ≤ 8.3 ms on the simulator bench |
| 3 | **Playable + haptics** (0149, 0161, 0162) ✅ first cut | Touch (one-thumb, classic), tilt, pad, keyboard; the HUD; audio; the full haptic track; a newcomer lands on Assist |
| 4 | **Results** | Judges streaming, the theatre, the receipt, the board (post with telemetry), medals, the daily jump, challenge payloads, share |
| 5 | **The Wall and the Lineup** | Both courses, drills, the coach, replays |
| 6 | **Duo and Pro Max pass** | Layout tests in every pose; hardware pass (120 Hz held, haptics felt, fold mid-run) |
| 7 | **TestFlight → App Store** | §9's preflight; an owner's yes |
