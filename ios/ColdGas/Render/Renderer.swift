// The stage renderer (docs/NATIVE.md §4, 0153). A frame:
//   1. shadow     the key light's depth map, a 2048² box that follows the car
//   2. mirror     wet courses: the row, the car, the complex and what stands on the stage again, mirrored in y, at quarter size with
//                 no MSAA, then smeared; only the slab's material reads it (film.js's reflection, without its full pass, 0163)
//   3. main       HDR (rgba16Float), 4× MSAA in memoryless tile memory, resolved: the stage, the parked row, the car, the complex,
//                 the sky where it shows, then the transparent and additive layers (paint, glass, LEDs, the plumes) in the web's draw order
//   4. bloom      UnrealBloomPass's look: a high pass into a quarter-size chain, five halvings, one pass adds the levels
//   5. film       bloom, exposure and tone into an LDR target at the render size
//   3c. screen    (0410–0419, ScreenSpace.swift) motion vectors and the reactive mask; AO and contact shadows at half size,
//                 accumulated; Free Drive's reflections on water and wet ground; both composed into the HDR frame
//   6. MetalFX    Real: the jittered frames through MetalFX's temporal scaler (a phone that has it), else the own TAA then the
//                 spatial scaler (the simulator: a bilinear present); Anime: spatial; 8-bit: whole blocks. Then the present pass
// The render size is a scale of the display's, set by the governor: judged against the display's cadence (src/obs/
// ledger.js), pixels go first; thermal state and Low Power Mode cap it. Everything is built at launch, off the main
// thread, through the binary archive; nothing is allocated per frame (uniforms in a triple-buffered ring).
// The cadence (0280) is the governor's too: 120 Hz while it fits at a sharp scale, else an even 60 (never a mix of the two).
// Three looks (0280, 0290, Look.swift): Real; Anime (a cel ramp, a painted sky, ink from the depth's silhouettes and creases,
// speed lines and impact frames); 8-bit (≈ 160 columns, the ramp, 32 fixed colours, a 1 px outline, a lens snapped to whole
// pixels; no bloom, mirror or MetalFX). Render-only.
import Metal
#if canImport(MetalFX) && !targetEnvironment(simulator)
import MetalFX
#endif
import QuartzCore
import UIKit
import simd
import ColdGasCore
import ColdGasPhysics
import ColdGasQuality

struct FrameU {
    var viewProj = matrix_identity_float4x4, lightViewProj = matrix_identity_float4x4
    var eye = SIMD4<Float>(), keyDir = SIMD4<Float>(), keyColor = SIMD4<Float>(), fogColor = SIMD4<Float>(), fogRange = SIMD4<Float>()
    var invViewProj = matrix_identity_float4x4
    var proj = SIMD4<Float>(), misc = SIMD4<Float>()
    /// The look (0280): x Look.code; y the projection's z scale and z its z offset (the film's ink reads depth with them);
    /// w anime's speed lines (0…1).
    var style = SIMD4<Float>()
    /// 0290: x anime's impact frame (0…1); yz the moon's bearing (a unit xz), w 1 when it's set.
    var fx = SIMD4<Float>()
    /// 0310: Free Drive's cached world shadow (WorldProps): its view-projection (render space); x 1 when drawn, y its texel.
    var worldShadowVP = matrix_identity_float4x4
    var worldShadow = SIMD4<Float>()
    /// 0332: what the ground left on the car (Render/CarMatter.h); all zero (off) on a scored run.
    var matter = (SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>())
    /// 0353: a set's splash-down (xz, its age in s, how hard; w 0: none) and the car in a tank (xz, speed, w 1 while in).
    var splash = SIMD4<Float>(), wade = SIMD4<Float>()
}
struct LookU {
    var hemiSky = SIMD4<Float>(), hemiGround = SIMD4<Float>(), hazeCol = SIMD4<Float>(), sunCol = SIMD4<Float>(), sunDir = SIMD4<Float>(), fogExp = SIMD4<Float>()
    var skyZenith = SIMD4<Float>(), skyMid = SIMD4<Float>(), skyHorizon = SIMD4<Float>(), skySun = SIMD4<Float>(), bloom = SIMD4<Float>()
    /// Free Drive's physical sky (0231, 0310): x on, y haze, z the eye's height (km), w night; the sun's illuminance (rgb) and the time.
    var atmo = SIMD4<Float>(), sunE = SIMD4<Float>()
}
struct GlintGPU { var pos = SIMD4<Float>(), color = SIMD4<Float>() }
struct GlintGroup { var size: Float = 0, minPx: Float = 0, tint: Float = 1, pad: Float = 0 }
/// The lit air's view of the car (0291): world → the car's frame, and its box there (Shaders.metal GlowHero).
struct GlowHero { var toCar = matrix_identity_float4x4, lo = SIMD4<Float>(), hi = SIMD4<Float>() }
struct LightU { var posRange = SIMD4<Float>(), colorIntensity = SIMD4<Float>(), dirCos = SIMD4<Float>(), params = SIMD4<Float>() }
struct MaterialU { var color = SIMD4<Float>(), emissive = SIMD4<Float>(), pbr = SIMD4<Float>(), uvTransform = SIMD4<Float>(1, 1, 0, 0), flags = SIMD4<UInt32>(), effect = SIMD4<Float>(), effectKind = SIMD4<UInt32>() }
struct ObjectU { var model = matrix_identity_float4x4, normal = matrix_identity_float4x4 }
struct PlumeU { var origin = SIMD4<Float>(), dir = SIMD4<Float>(), extra = SIMD4<Float>() }

final class Renderer {
    /// The lit frame (0401): rg11b10Float, 4 bytes a pixel, where rgba16Float took 8. Nothing reads its alpha (the film, the bloom
    /// and the glows read rgb; blending reads the source's alpha only), so half of every byte the frame's resolve, the lamps'
    /// glow pass (a load and a store), bloom's bright pass and the film move was an alpha channel and half-floats' extra bits
    /// the tone curve never shows. The tile memory a 4× MSAA pixel takes drops from 48 to 32 bytes with depth. `-hdr16`
    /// draws the old way, for an A/B on a phone.
    static let hdrFormat: MTLPixelFormat = Launch.args.contains("-hdr16") ? .rgba16Float : .rg11b10Float
    static let ldrFormat = MTLPixelFormat.bgra8Unorm, depthFormat = MTLPixelFormat.depth32Float
    static let drawableFormat = MTLPixelFormat.bgra8Unorm
    static let samples = 4, inFlight = 3, shadowSize = 2048
    /// The key light's depth (0297): 16-bit unorm, half of depth32Float's 16 MB and its bandwidth. Its ortho box is 139 m deep, so a
    /// step is 2 mm, under the shader's 0.0015 bias (21 cm) by a hundred: no acne, the same edges.
    static let shadowFormat = MTLPixelFormat.depth16Unorm
    /// The mist's fragments a frame (Plumes.updateBudget), in screens of overdraw: 2.8 M at the floor's 660×1434.
    static let mistScreens: Float = 3

    let device: MTLDevice, queue: MTLCommandQueue
    private let library: MTLLibrary
    let stage: Stage
    /// The course this renderer was built for ("drive" for Free Drive, on the Show's stage).
    let courseKey: String
    var replay: Replay?
    private let opaque, opaqueCullNone, blend, additive, sky, film, present, shadowPipe, plume: MTLRenderPipelineState
    private let sparkPipe, puffPipe, chipPipe, flashPipe, mistPipe: MTLRenderPipelineState
    /// 0353: a set's splash drops (SetWater's WaterFX), lit by the set's lamps.
    private let setSprayPipe: MTLRenderPipelineState
    /// 0353: a set's splash-tank water (Shaders.metal cg_setwater_fragment), blended.
    private let setWaterPipe: MTLRenderPipelineState
    private let setSprayBufs: [MTLBuffer]
    private let glintPipe, glowPipe, mirrorPipe, mirrorGlintPipe, smearPipe, bloomBright, bloomDown, bloomCompose: MTLRenderPipelineState
    private var lookU = LookU(), stageLook = LookU()
    /// Free Drive (docs/NATIVE-FREEDRIVE.md): the lens, the floating origin, the look and the world's draw come from the drive.
    var drive: DriveScene?
    private var driveRepairs = 0
    private let lampBuf, beaconBuf, glowBuf: MTLBuffer
    private let nLamps, nBeacons, nGlows: Int
    private let heroBox: (lo: SIMD3<Float>, hi: SIMD3<Float>)
    private let dsMirror: MTLDepthStencilState
    private var mirrorDepth, mirrorRaw, mirrorTex: MTLTexture?
    private var bloomChain: [MTLTexture] = [], bloomOut: MTLTexture?
    private var frontFace = MTLWinding.counterClockwise
    /// What the governor allows this frame (0432, QualityCenter): set by the stage view before each draw.
    var knobs = QualityKnobs(renderScale: 0.8, cadence: 120)
    /// What's been shed to hold the frame once the resolution has nothing left to give (0 nothing; 1 the mirror; 2 and the lit air, half the
    /// mist's budget). The governor's, as the knobs say it. Pixels first, effects last.
    var shed: Int { knobs.shed }
    let crash = Crash()
    let mist = Plumes()
    let smoke = TyreSmoke()
    /// A set's water and mud in motion (0340): the splash, the wake, the mud off the tyres.
    let setWater = SetWater()
    /// The scored run's rubber on the set (0281; Free Drive's is the world view's).
    private(set) var skids: RunSkids?
    private let sparkBufs: [MTLBuffer], puffBufs: [MTLBuffer], chipBufs: [MTLBuffer], mistBufs: [MTLBuffer]
    /// The valves this frame, and whether this run's touchdown has shown yet (main.js touchdown).
    private var thr = [Float](repeating: 0, count: 10), touched = false
    private let anchors = wheelAnchors()
    private let plumeLocal: [(pos: SIMD3<Float>, jet: SIMD3<Float>)] = NOZZLE_SPEC.map { n in
        (SIMD3(Float(n.pos.0), Float(n.pos.1), Float(n.pos.2)), -SIMD3(Float(n.dir.0), Float(n.dir.1), Float(n.dir.2)))
    }
    // Where the car's own materials sit in stageMats (their colours change per frame: applyCarMaterials).
    private let partBase, sweepBase, complexMats, blobSplit: Int
    private let subAmber, subMarker, subPlate, subAmbient, subGlass: Int
    private let glassMat: MaterialU?, crazedMat: MaterialU?, shatteredMat: MaterialU?
    private var sweepM: [simd_float4x4]
    /// A drive's wheels (0225): each spinning part with the aero disc's flat face cut out (the barrel kept), so the rotor and
    /// caliper show between the spokes; the rotor's submesh in each steer part, for its glow.
    private var openSpin: [StageMesh] = []
    private var rotorSub = -1
    let fxLog = Launch.args.contains("-fx-log")
    private var fxFrames = 0
    /// The replay's own clock: real time scaled by the crash's slow-motion beat (crash.js timeScale).
    private var simClock = 0.0, lastT = -1.0
    private let dsWrite, dsRead, dsOff, dsShadow: MTLDepthStencilState
    private var stageMats: [[MaterialU]] = []
    private let lightsBuf: MTLBuffer
    private let frames: [MTLBuffer], mirrorFrames: [MTLBuffer]
    private let plumes: [MTLBuffer]
    private var fi = 0
    private let gate = DispatchSemaphore(value: Renderer.inFlight)
    private var msaa, depth, hdr, ldr, upscaled: MTLTexture?
    private var shadowMap: MTLTexture
    /// How the shadow map is made: again after an idle spell (0299, idle()).
    private let shadowDesc: MTLTextureDescriptor
    /// Anime's ink and 8-bit's outline read the main pass's depth (0280, 0290), and so does the lamps' lit air (0291): resolved (sample 0) into this.
    private var depthRes: MTLTexture?
    private let dummyDepth: MTLTexture
    /// The look this frame's targets were built for, and 8-bit's block (display pixels a texel).
    private var targetLook = Look.real, pixelBlock = 1
    #if canImport(MetalFX) && !targetEnvironment(simulator)
    private var scaler: MTLFXSpatialScaler?
    /// 0411: Real's temporal upscaler (jittered frames, motion, depth, the reactive mask), where the phone has one.
    private var temporalScaler: MTLFXTemporalScaler?
    #endif
    /// 0410–0419: the temporal pipeline and the screen-space light (nil if its pipelines couldn't be made: the frame draws without).
    private var screen: ScreenSpace?
    /// What the screen-space passes were built for (ensureTargets): the temporal scaler is made again when it changes.
    private var builtTemporal = false
    /// The objects pass of the motion vectors is drawing (drawMesh: last frame's model, one draw a mesh).
    private var velocityDraw = false
    /// `knobs.shadowEvery` (0432): frames since the key light's map was drawn, and the box, map and origin it was drawn with.
    private var shadowAge = 0, shadowVP = matrix_identity_float4x4, shadowOrigin = SIMD3<Double>()
    private weak var shadowDrawnInto: MTLTexture?
    private var renderSize = (0, 0), outSize = (0, 0)
    var hingeOpen: Float = 1
    /// A live run's draw time (s of sim time), set by the game each frame (0154).
    var liveTime = 0.0
    /// The drive's car this frame (0225, 0332): the glow, the pedal, the coat and the bent arms.
    private var driveLook: DriveCarLook?
    /// The crash's slow-motion factor, for the game's clock (a live run slows with the effects, as crash.js timeScale).
    var slowK: Double { Double(crash.slowK) }
    /// A new track (a new run, or back to the title's loop): effects and clocks start over.
    func setTrack(_ r: Replay?) { screen?.invalidate(); replay = r; simClock = 0; liveTime = 0; crash.reset(); mist.clear(); setWater.reset(); touched = false; crash.car.placed(); cam.restart(); skids?.clear(); moonBearing = nil }
    /// The drawn looks' moon (0290): fixed in the world for a run (or a drive), set from where the lens first looks, a little to
    /// its left, so it rises over the set the run is flown toward and turns with the camera like anything at infinity.
    private var moonBearing: SIMD2<Float>?
    private(set) lazy var dents = Dents(roadster: stage.roadster, parked: stage.parked)
    private var lastCarQ = simd_quatf(angle: 0, axis: [0, 1, 0]), lastDrawT = 0.0
    /// The car's speed this frame (m/s), for anime's speed lines.
    private var heroSpeed: Float = 0
    /// Anime's impact frame (0290): when the last one started (heroClock) and how long it holds; the crash's big hits seen so far.
    private var impactAt = -10.0, impactLen = 0.0, bigHitsSeen = 0
    /// `-impact-hold`: debug, Anime's impact frame stays up the whole time (shots of its look).
    private static let impactHold = Launch.args.contains("-impact-hold")
    private func impact(_ len: Double) {
        guard Look.current == .anime, Look.impactsAllowed, heroClock - impactAt > 0.6 else { return }
        impactAt = heroClock; impactLen = len
    }
    private func hookDents() {
        crash.onReset = { [unowned self] in self.dents.restore(); self.mist.clear(); self.touched = false; self.crash.car.placed() }   // a new run, or a recorded run looping
        crash.dentHero = { [unowned self] probe, crush, n, salt in self.dents.hero(probe: probe, crush: crush, normal: n, carQ: self.lastCarQ, salt: salt) }
        crash.dentParked = { [unowned self] i, p, n, depth, salt in self.dents.parked(i, at: p, normal: n, model: self.parkedModel(i, t: self.lastDrawT), depth: depth, salt: salt) }
    }
    /// The governor's render scale (of the display's pixels).
    var scale: Float { knobs.renderScale }
    let launchCompileMs: Double
    /// 0302: the stage's load (ms, on its own thread) and how long the pipelines then waited for it.
    let stageLoadMs: Double, stageWaitMs: Double
    let nLights: Int
    private let dummy: MTLTexture
    /// The sets' baked surface detail (0273, SetSurface.swift).
    private let setDetail: MTLTexture?
    /// The sets' dressing and floor paint (0273, SetDressing.swift); the dressing's static mesh only off a roam (a roam's are loose).
    private let dressing: SetDressing
    private let dressMats, paintMats: Int, dressStatic: Bool
    let cam = Director()
    /// 0400: each pass's GPU time (counters on a phone, split command buffers on the simulator, nothing outside a measurement).
    let timing: GPUTiming
    var passTimes: PassTimes { timing.times }
    /// `-holds 12.1,12.5`: debug, for shots on a loaded machine: the replay's clock stops at each of these sim times, marks
    /// `hold:<t>` in the ready file and waits for Caches/coldgas.go to appear (scratch tooling removes it and shoots).
    private var holds: [Double] = (Launch.value("-holds") ?? "").split(separator: ",").compactMap { Double($0) }
    private func holdFrozen() -> Bool {
        guard let h = holds.first, simClock >= h else { return false }
        let go = Ready.url.deletingLastPathComponent().appendingPathComponent("coldgas.go")
        if !holdMarked { holdMarked = true; Ready.mark("hold:\(h)") }
        if FileManager.default.fileExists(atPath: go.path) { try? FileManager.default.removeItem(at: go); holds.removeFirst(); holdMarked = false; return false }
        return true
    }
    private var holdMarked = false
    /// `-fx-cam rear|front|top`: debug, a camera fixed to the car, for what `-cam close` can't see (the tail bar, the DRL, the canopy).
    private let fxCam = Launch.value("-fx-cam")
    private var heroClock = 0.0
    /// `-gpu-skip shadow,lights,translucent,metalfx,parked,static,plumes,mist,beams` and 0163's `env,stars,haze,wet,mirror,complex,lattice,floodbeams,glints,glows,bloom` (bench attribution only).
    let skip: Set<String> = Set((Launch.value("-gpu-skip") ?? "").split(separator: ",").map(String.init))

    init?(device: MTLDevice, course: String = "show", replay: Replay?) {
        let t0 = CACurrentMediaTime()
        self.device = device
        // Free Drive ("drive") stands on the Show's stage, a roam ("drive-wall", "drive-lineup") on its course's, at the centre.
        // 0293: each step that can fail says which it was (Report), and StageView retries once without the archive.
        #if DEBUG
        if Renderer.failForTest() { Report.error(.render, .error, "renderer forced to fail (-obs-fail-render)"); return nil }
        #endif
        guard let q = device.makeCommandQueue() else { Report.error(.render, .error, "renderer: no command queue"); return nil }
        guard let lib = device.makeDefaultLibrary() else { Report.error(.shader, .shader, "renderer: no default library"); return nil }
        // 0302: the stage (its JSON, meshes, textures and environment) loads on another thread while this one makes the pipelines.
        let loading = StageLoad(device: device, course: stageOf(course))
        queue = q; self.replay = replay; courseKey = course; library = lib
        timing = GPUTiming(device: device)
        if timing.source != .off { print("RENDERER gpu-timing \(timing.source.rawValue) for \(course)") }
        if Launch.args.contains("-crash-log") || Launch.args.contains("-fx-log") { setvbuf(stdout, nil, _IOLBF, 0) }
        let archive = PipelineArchive(device: device)
        let vd = MTLVertexDescriptor()
        for (i, (fmt, off)) in [(MTLVertexFormat.float3, 0), (.float3, 12), (.float2, 24), (.float3, 32)].enumerated() {
            vd.attributes[i].format = fmt; vd.attributes[i].offset = off; vd.attributes[i].bufferIndex = 0
        }
        vd.layouts[0].stride = 44
        func pipe(_ v: String, _ f: String?, color: MTLPixelFormat?, depth: Bool = true, samples: Int = Renderer.samples, vertex: MTLVertexDescriptor? = vd, blend: Int = 0, depthFormat: MTLPixelFormat = Renderer.depthFormat) -> MTLRenderPipelineState? {
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = lib.makeFunction(name: v); d.fragmentFunction = f.flatMap { lib.makeFunction(name: $0) }
            d.vertexDescriptor = vertex
            if let color { d.colorAttachments[0].pixelFormat = color }
            if blend == 1 { d.colorAttachments[0].isBlendingEnabled = true; d.colorAttachments[0].sourceRGBBlendFactor = .sourceAlpha; d.colorAttachments[0].destinationRGBBlendFactor = .oneMinusSourceAlpha }
            if blend == 2 { d.colorAttachments[0].isBlendingEnabled = true; d.colorAttachments[0].sourceRGBBlendFactor = .one; d.colorAttachments[0].destinationRGBBlendFactor = .one
                d.colorAttachments[0].sourceAlphaBlendFactor = .zero; d.colorAttachments[0].destinationAlphaBlendFactor = .one }
            if depth { d.depthAttachmentPixelFormat = depthFormat }
            d.rasterSampleCount = samples
            guard d.vertexFunction != nil, f == nil || d.fragmentFunction != nil else {
                Report.error(.shader, .shader, "pipeline \(v) \(f ?? "-"): a function is missing from the library"); return nil
            }
            return archive.pipeline(d, name: v)
        }
        guard let o = pipe("cg_stage_vertex", "cg_stage_fragment", color: Renderer.hdrFormat),
              let on = pipe("cg_stage_vertex", "cg_stage_fragment", color: Renderer.hdrFormat),
              let b = pipe("cg_stage_vertex", "cg_stage_fragment", color: Renderer.hdrFormat, blend: 1),
              let a = pipe("cg_stage_vertex", "cg_stage_fragment", color: Renderer.hdrFormat, blend: 2),
              let sk = pipe("cg_sky_vertex", "cg_sky_fragment", color: Renderer.hdrFormat, vertex: nil),
              let fl = pipe("cg_full_vertex", "cg_film_fragment", color: Renderer.ldrFormat, depth: false, samples: 1, vertex: nil),
              let pr = pipe("cg_full_vertex", "cg_present_fragment", color: Renderer.drawableFormat, depth: false, samples: 1, vertex: nil),
              let sh = pipe("cg_shadow_vertex", nil, color: nil, samples: 1, depthFormat: Renderer.shadowFormat),
              let pl = pipe("cg_plume_vertex", "cg_plume_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 2) else { return nil }
        opaque = o; opaqueCullNone = on; blend = b; additive = a; sky = sk; film = fl; present = pr; shadowPipe = sh; plume = pl
        guard let spk = pipe("cg_spark_vertex", "cg_spark_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 2),
              let puf = pipe("cg_soft_vertex", "cg_puff_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 1),
              let mst = pipe("cg_mist_vertex", "cg_mist_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 1),
              let chp = pipe("cg_chip_vertex", "cg_chip_fragment", color: Renderer.hdrFormat, vertex: nil),
              let fla = pipe("cg_puff_vertex", "cg_flash_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 2),
              let ssp = pipe("cg_setspray_vertex", "cg_setspray_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 1),
              let swp = pipe("cg_stage_vertex", "cg_setwater_fragment", color: Renderer.hdrFormat, blend: 1) else { return nil }
        sparkPipe = spk; puffPipe = puf; chipPipe = chp; flashPipe = fla; mistPipe = mst; setSprayPipe = ssp; setWaterPipe = swp
        let lowHDR = MTLPixelFormat.rg11b10Float
        guard let gl = pipe("cg_glint_vertex", "cg_glint_fragment", color: Renderer.hdrFormat, vertex: nil, blend: 2),
              let gw = pipe("cg_glow_vertex", "cg_glow_fragment", color: Renderer.hdrFormat, depth: false, samples: 1, vertex: nil, blend: 2),   // over the resolved frame (0291)
              let mi = pipe("cg_stage_vertex", "cg_stage_fragment", color: lowHDR, samples: 1),
              let mg = pipe("cg_glint_vertex", "cg_glint_fragment", color: lowHDR, samples: 1, vertex: nil, blend: 2),
              let sm = pipe("cg_full_vertex", "cg_smear_fragment", color: lowHDR, depth: false, samples: 1, vertex: nil),
              let bb = pipe("cg_full_vertex", "cg_bloom_bright_fragment", color: lowHDR, depth: false, samples: 1, vertex: nil),
              let bd = pipe("cg_full_vertex", "cg_bloom_down_fragment", color: lowHDR, depth: false, samples: 1, vertex: nil),
              let bc = pipe("cg_full_vertex", "cg_bloom_compose_fragment", color: lowHDR, depth: false, samples: 1, vertex: nil) else { return nil }
        glintPipe = gl; glowPipe = gw; mirrorPipe = mi; mirrorGlintPipe = mg; smearPipe = sm; bloomBright = bb; bloomDown = bd; bloomCompose = bc
        guard let st = loading.wait() else { Report.error(.render, .error, "renderer: stage \(stageOf(course)) didn't load"); return nil }
        stage = st; stageLoadMs = loading.loadMs; stageWaitMs = loading.waitedMs
        // 0293: a buffer, a texture or a state the device can't give (memory pressure) fails the renderer cleanly, reported,
        // instead of crashing on a `!`; StageView retries and, failing that, says so on the title.
        func bufs(_ length: Int) -> [MTLBuffer]? {
            let b = (0..<Renderer.inFlight).compactMap { _ in device.makeBuffer(length: length, options: .storageModeShared) }
            return b.count == Renderer.inFlight ? b : nil
        }
        func ds(_ w: Bool, _ c: MTLCompareFunction) -> MTLDepthStencilState? { let d = MTLDepthStencilDescriptor(); d.isDepthWriteEnabled = w; d.depthCompareFunction = c; return device.makeDepthStencilState(descriptor: d) }
        let sd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: Renderer.shadowFormat, width: Renderer.shadowSize, height: Renderer.shadowSize, mipmapped: false)
        sd.usage = [.renderTarget, .shaderRead]; sd.storageMode = .private
        let dd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
        let zd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: Renderer.depthFormat, width: 1, height: 1, mipmapped: false)
        zd.usage = [.renderTarget, .shaderRead]; zd.storageMode = .private
        guard let sb = bufs(MemoryLayout<SparkGPU>.stride * Crash.NS), let pb = bufs(MemoryLayout<PuffGPU>.stride * (Crash.NM + 1)),
              let cb = bufs(MemoryLayout<ChipGPU>.stride * Crash.NC), let mb = bufs(MemoryLayout<PuffGPU>.stride * Plumes.maxMist),
              let ssb = bufs(MemoryLayout<SprayGPU>.stride * SetWater.dropCap),
              let fb = bufs(MemoryLayout<FrameU>.stride), let mfb = bufs(MemoryLayout<FrameU>.stride), let plb = bufs(MemoryLayout<PlumeU>.stride * 10),
              let dw = ds(true, .less), let dr = ds(false, .lessEqual), let doff = ds(false, .always), let dsh = ds(true, .less), let dmi = ds(true, .less),
              let smap = device.makeTexture(descriptor: sd), let dum = device.makeTexture(descriptor: dd), let dumZ = device.makeTexture(descriptor: zd) else {
            Report.error(.render, .error, "renderer: the device refused a buffer, texture or depth state"); return nil
        }
        sparkBufs = sb; puffBufs = pb; chipBufs = cb; mistBufs = mb; setSprayBufs = ssb
        // The scored run's rubber (0281): without it the run still draws, just with no marks; said once, not fatal.
        skids = RunSkids(device: device, library: lib, samples: Renderer.samples, color: Renderer.hdrFormat, depth: Renderer.depthFormat)
        if skids == nil { Report.error(.render, .shader, "skid marks: pipeline or buffer refused") }
        screen = ScreenSpace(device: device, library: lib, archive: archive, hdr: Renderer.hdrFormat, ldr: Renderer.ldrFormat, depth: Renderer.depthFormat)
        if screen == nil { Report.error(.render, .shader, "screen-space passes: a pipeline was refused (no TAA, AO or reflections)") }
        archive.save()
        dsWrite = dw; dsRead = dr; dsOff = doff; dsShadow = dsh; dsMirror = dmi
        shadowMap = smap
        shadowDesc = sd
        dummy = dum
        dummy.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [UInt8](repeating: 255, count: 4), bytesPerRow: 4)
        dummyDepth = dumZ
        // Lights: the course's spots and points (directional lights are the key, drawn with the shadow).
        var L: [LightU] = []
        for l in st.lights where l.kind == "SpotLight" || l.kind == "PointLight" || l.kind == "DirectionalLight" {
            var u = LightU()
            u.posRange = SIMD4(l.position, l.distance)
            u.colorIntensity = SIMD4(l.color, l.intensity)
            if l.kind == "DirectionalLight" { u.dirCos = SIMD4(simd_normalize(l.position - (l.target ?? .zero) + 1e-6), 0) }
            else if let t = l.target { u.dirCos = SIMD4(simd_normalize(t - l.position + 1e-6), cos(l.angle * (1 - l.penumbra))) }
            u.params = SIMD4(l.decay, cos(l.angle), l.kind == "SpotLight" ? 1 : l.kind == "DirectionalLight" ? 2 : 0, l.penumbra)
            L.append(u)
        }
        // A roam (0225): the Show's and the Wall's red is a run's signal; on a drive round the set it washed the frame (the
        // floor read red end to end). As the web's deck look (0187, 0193) does on the run-up: the red lights and the red
        // air at 30 %, the LED strips dimmed to a red their core keeps (Renderer.toneRoam below, for the materials).
        let roam = isDrive(course)
        if roam { for i in L.indices where L[i].colorIntensity.x > 0.9 && L[i].colorIntensity.y < 0.1 { L[i].colorIntensity.w *= 0.3 } }
        nLights = L.count
        lightsBuf = device.makeBuffer(bytes: L.isEmpty ? [LightU()] : L, length: MemoryLayout<LightU>.stride * max(1, L.count), options: .storageModeShared)!
        frames = fb
        mirrorFrames = mfb
        plumes = plb
        func mats(_ m: StageMesh) -> [MaterialU] { m.submeshes.map { s in
            let M = s.material; var u = MaterialU()
            u.color = SIMD4(M.color, M.transparent ? M.opacity : 1)
            u.emissive = SIMD4(M.emissive, M.unlit ? 1 : 0)
            u.pbr = SIMD4(M.metalness, M.roughness, M.clearcoat, M.clearcoatRoughness)
            if let t = M.map { let tx = st.textures[t]; u.uvTransform = SIMD4(tx.repeatUV.x, tx.repeatUV.y, tx.offset.x, tx.offset.y) }
            // 4: the car's own materials (the roadster's, and the forged car's), whose light from each set lamp is capped (0270, Shaders.metal HERO_LUX).
            let hero = M.name.hasPrefix("roadster-") || M.name.hasPrefix("drive-")
            u.flags = SIMD4(M.map != nil ? 1 : 0, M.roughnessMap != nil ? 1 : 0, M.emissiveMap != nil ? 1 : 0, (M.vertexColors ? 1 : 0) | (M.fog ? 2 : 0) | (hero ? 4 : 0))
            u.effect = SIMD4(M.effectColor, M.effectPower); u.effectKind = SIMD4(M.effect, M.alphaMap != nil ? 1 : 0, M.wet ? 1 : 0, M.additive ? 1 : 0)
            return u
        } }
        func toneRoam(_ list: [MaterialU]) -> [MaterialU] {
            guard roam else { return list }
            return list.map { u in
                var u = u
                let c = u.color, red = c.x > 0.8 && c.y < c.x * 0.2 && c.z < c.x * 0.3
                if u.emissive.w > 0.5 && red { u.color = SIMD4(SIMD3(c.x, c.y, c.z) * 0.35, c.w) }
                let e = u.effect, redFx = e.x > 0.8 && e.y < 0.2
                if (u.effectKind.x == 2 || u.effectKind.x == 3) && redFx { u.effect.w *= 0.3 }
                return u
            }
        }
        setDetail = SetSurface.load(device: device)
        var setMats = toneRoam(mats(st.staticMesh))
        if setDetail != nil { SetSurface.classify(&setMats, st.staticMesh, stage: stageOf(course)) }
        SetSurface.classifyWater(&setMats, st.staticMesh, stage: stageOf(course))   // 0353: the tanks' water, shaded as water
        stageMats = [setMats, mats(st.roadster)] + st.parked.map(mats) + st.wheels.flatMap { [mats($0.steerPart), mats($0.spinPart)] }
        partBase = stageMats.count
        stageMats += st.parts.map(mats)
        sweepBase = stageMats.count
        if let sw = st.sweep { stageMats += [mats(sw.beam), mats(sw.head), mats(sw.lens)] }
        complexMats = stageMats.count
        if let c = st.complex { stageMats.append(mats(c.mesh)) }
        dressing = SetDressing(device: device, stage: stageOf(course))
        dressStatic = !isDrive(course) && !Launch.args.contains("-flat-sets")
        dressMats = stageMats.count
        stageMats.append(dressing.props.map(mats) ?? [])
        paintMats = stageMats.count
        stageMats.append((dressing.paint.map(mats) ?? []).map { var u = $0; u.uvTransform = SIMD4(1, 1, 0, 0); return u })
        sweepM = [simd_float4x4](repeating: matrix_identity_float4x4, count: st.sweep?.pivots.count ?? 0)
        // scene.js BLOB_ORDER: the hero's contact shadow over the paint (order -3), under the glows and LEDs (-2 and up).
        blobSplit = st.staticMesh.submeshes.firstIndex { $0.renderOrder > -3 } ?? st.staticMesh.submeshes.count
        func sub(_ name: String) -> Int { st.roadster.submeshes.firstIndex { $0.material.name == name } ?? -1 }
        subAmber = sub("roadster-amber"); subMarker = sub("roadster-marker"); subPlate = sub("roadster-plateLamp"); subAmbient = sub("roadster-ambient"); subGlass = sub("roadster-glass")
        if subGlass >= 0 {
            glassMat = stageMats[1][subGlass]
            var cz = stageMats[1][subGlass]   // crash.js `crazed`: the glass gone milky
            cz.color = SIMD4(srgbHexToLinear(0x9a8a74), 0.9); cz.pbr = SIMD4(0.15, 0.55, 0, 0)
            crazedMat = cz
            var sh = stageMats[1][subGlass]   // 0333: shattered: the frame's few shards left, the cockpit open to the night
            sh.color = SIMD4(srgbHexToLinear(0x2a3036), 0.14); sh.pbr = SIMD4(0.2, 0.35, 0, 0)
            shatteredMat = sh
        } else { glassMat = nil; crazedMat = nil; shatteredMat = nil }
        // The look's constants. A skipped feature zeroes its switch, and the shader's branch takes its fetches out too.
        let off = Set((Launch.value("-gpu-skip") ?? "").split(separator: ",").map(String.init))
        var lk = LookU()
        lk.hemiSky = SIMD4(st.hemiSky, off.contains("env") || st.env == nil ? 0 : st.envIntensity)
        lk.hemiGround = SIMD4(st.hemiGround, st.dusk ? 1 : 0)
        lk.hazeCol = SIMD4(st.hazeColor, off.contains("haze") ? 0 : st.hazeA)
        lk.sunCol = SIMD4(st.sunColor, st.hazeB); lk.sunDir = SIMD4(simd_normalize(st.sunDir + SIMD3(0, 1e-6, 0)), st.vignette)
        lk.fogExp = SIMD4(st.fogDensity, off.contains("wet") || st.wetMask == nil ? 0 : 1, off.contains("stars") ? 0 : 1, off.contains("bloom") || st.bloomStrength <= 0 ? 0 : 1)
        lk.skyZenith = SIMD4(st.skyZenith, 0); lk.skyMid = SIMD4(st.skyMid, 0); lk.skyHorizon = SIMD4(st.skyHorizon, 0); lk.skySun = SIMD4(st.skySun, 0)
        // UnrealBloomPass composite: strength × lerp(factor, 1.2 − factor, radius) per mip.
        func factor(_ f: Float) -> Float { st.bloomStrength * (f + (1.2 - f - f) * st.bloomRadius) }
        lk.bloom = SIMD4(st.bloomThreshold, factor(0.9), factor(0.5), factor(0.2))
        lookU = lk; stageLook = lk
        func glintBuf(_ s: StageComplex.Spots?) -> (MTLBuffer, Int) {
            let list = s.map { sp in zip(sp.spots, sp.colors).map { GlintGPU(pos: $0, color: SIMD4($1, 0)) } } ?? []
            return (device.makeBuffer(bytes: list.isEmpty ? [GlintGPU()] : list, length: MemoryLayout<GlintGPU>.stride * max(1, list.count), options: .storageModeShared)!, list.count)
        }
        (lampBuf, nLamps) = glintBuf(st.complex?.lamps)
        (beaconBuf, nBeacons) = glintBuf(st.complex?.beacons)
        let gl2 = st.glows.map { GlintGPU(pos: SIMD4($0.pos, $0.radius), color: SIMD4($0.color * st.glowScale, 0)) }
        glowBuf = device.makeBuffer(bytes: gl2.isEmpty ? [GlintGPU()] : gl2, length: MemoryLayout<GlintGPU>.stride * max(1, gl2.count), options: .storageModeShared)!
        nGlows = gl2.count
        // The roadster's box in its own frame (stride 11 floats: pos, normal, uv, colour), down to the ground and out past the
        // tyres: where the lamps' lit air is kept off the car (0291).
        let rv = st.roadster.vertices.contents().bindMemory(to: Float.self, capacity: st.roadster.vertices.length / 4)
        var blo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), bhi = -blo
        for i in 0..<(st.roadster.vertices.length / 44) { let v = SIMD3(rv[i * 11], rv[i * 11 + 1], rv[i * 11 + 2]); blo = simd_min(blo, v); bhi = simd_max(bhi, v) }
        heroBox = (SIMD3(blo.x - 0.12, min(blo.y, 0) - 0.05, blo.z - 0.12), SIMD3(bhi.x + 0.12, bhi.y + 0.05, bhi.z + 0.12))
        launchCompileMs = (CACurrentMediaTime() - t0) * 1000
        crash.configure(layout: st.layout, paints: st.paints)
        // 0337: each parked vehicle's shape (its mesh's box, which end its white lamps are at) and its glass and lamp submeshes.
        // The parked meshes run along their own z (width x, ±1.4 m); ParkedDamage's frame is (length, up, across) = (z, y, x).
        parkedSubs = st.parked.map { m in
            func sub(_ n: String) -> Int { m.submeshes.firstIndex { $0.material.name == n } ?? -1 }
            return (sub("glass"), sub("lamp_white"), sub("lamp_red"))
        }
        crash.parkedShapes = st.parked.enumerated().map { i, m in
            let v = m.vertices.contents().bindMemory(to: Float.self, capacity: m.vertices.length / 4)
            var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), hi = -lo
            for k in 0..<(m.vertices.length / 44) { let p = SIMD3(v[k * 11], v[k * 11 + 1], v[k * 11 + 2]); lo = simd_min(lo, p); hi = simd_max(hi, p) }
            func meanZ(_ si: Int) -> Float? {
                guard si >= 0 else { return nil }
                let sm = m.submeshes[si]
                guard sm.vertexCount > 0 else { return nil }
                var x: Float = 0
                for k in sm.vertexStart..<(sm.vertexStart + sm.vertexCount) { x += v[k * 11 + 2] }
                return x / Float(sm.vertexCount)
            }
            let cz = (lo.z + hi.z) / 2
            let front: Float = (meanZ(parkedSubs[i].white) ?? cz + 1) >= (meanZ(parkedSubs[i].red) ?? cz - 1) ? 1 : -1
            return ParkedShape(cx: cz, halfL: max(0.5, (hi.z - lo.z) / 2), halfW: max(0.4, max(abs(lo.x), abs(hi.x))), front: front, top: hi.y)
        }
        parkedBase = st.parked.indices.map { stageMats[2 + $0] }
        crash.parkedModel = { [unowned self] i in self.parkedModel(i, t: self.lastDrawT) }
        if isDrive(course) {
            // A drive's car (0225): a full, glossy clear coat over the paint (the scored runs keep the web's satin), so the dusk
            // and the set's lights lie across its panels.
            if let i = st.roadster.submeshes.firstIndex(where: { $0.material.name == "roadster-paint" }) {
                stageMats[1][i].pbr = SIMD4(0.08, 0.3, 1.0, 0.05)
            }
            openSpin = st.wheels.map { Renderer.openFace(device: device, $0.spinPart) }
            rotorSub = st.wheels.first?.steerPart.submeshes.firstIndex { $0.material.name == "roadster-rotor" } ?? -1
            // 0403: the physical sky's LUTs and their four pipelines here, on the renderer's build thread, through the archive;
            // they were made on the first drive frame that wanted them, on the main thread (four compiles, a hitch).
            skyLUT = SkyLUT(device: device, library: lib, archive: archive)
            archive.save()
        }
    }
    /// The spinning part with the aero disc's flat face (normals along the axle, x) taken out of the disc's submesh.
    private static func openFace(device: MTLDevice, _ m: StageMesh) -> StageMesh {
        guard let di = m.submeshes.firstIndex(where: { $0.material.name == "roadster-disc" }) else { return m }
        let vf = m.vertices.contents().bindMemory(to: Float.self, capacity: m.vertices.length / 4)
        let ix = m.indices.contents().bindMemory(to: UInt32.self, capacity: m.indices.length / 4)
        var out: [UInt32] = [], subs: [StageSubmesh] = []
        for (k, s) in m.submeshes.enumerated() {
            let start = out.count
            for t in stride(from: 0, to: s.indexCount, by: 3) {
                let a = Int(ix[s.indexStart + t]), b = Int(ix[s.indexStart + t + 1]), c = Int(ix[s.indexStart + t + 2])
                if k == di {
                    let nx = abs(vf[(s.vertexStart + a) * 11 + 3]) + abs(vf[(s.vertexStart + b) * 11 + 3]) + abs(vf[(s.vertexStart + c) * 11 + 3])
                    if nx > 2.4 { continue }   // all three facing along the axle: the flat face
                }
                out += [UInt32(a), UInt32(b), UInt32(c)]
            }
            subs.append(StageSubmesh(material: s.material, renderOrder: s.renderOrder, vertexStart: s.vertexStart, vertexCount: s.vertexCount,
                                     indexStart: start, indexCount: out.count - start, top: s.top))
        }
        guard let ib = device.makeBuffer(bytes: out, length: max(4, out.count * 4), options: .storageModeShared) else { return m }
        return StageMesh(vertices: m.vertices, indices: ib, submeshes: subs)
    }

    // --- The governor (0432: QualityCenter, ColdGasQuality) ------------------------------------------
    /// The display cadence the governor holds (0280), read by the stage view each frame: 120 Hz while it fits at a sharp scale,
    /// then 80, then an even 60 (never a mix). `-fps 60|120` pins it.
    var cadence: Int { knobs.cadence }
    static let sharpScale: Float = 0.8
    /// After each frame's GPU time (on the main thread): the one governor decides.
    func govern(gpuMs: Double) { MainActor.assumeIsolated { QualityCenter.shared.sample(gpuMs: gpuMs) } }

    /// This renderer stops being drawn: another course's is (0299, StageView). Every course's renderer is kept, so coming back
    /// is instant, but each held its frame-sized targets and its own shadow map while it waited: the HDR and LDR frames, the
    /// resolved depth, the mirror, bloom's chain, MetalFX's output and a 2048² depth, ≈ 40–60 MB a renderer, three or four
    /// renderers after a session's courses and a drive. They go now, with the track (a drive's grows a tick at a time) and the
    /// dents (the stage's meshes are shared with any other renderer on the same set, Stage.shared); the next frame drawn
    /// makes them again (ensureTargets, a few ms, once).
    func idle() {
        replay = nil
        dents.restore()
        releaseTargets()
    }
    /// The frame-sized targets, the shadow map and MetalFX's scaler go; the track and the dents stay (0434: the app in the
    /// background, or a memory warning while the stage is off screen). The pipelines, meshes and rings are kept; the next
    /// frame drawn makes the targets again (ensureTargets, a few ms, once).
    func releaseTargets() {
        msaa = nil; depth = nil; hdr = nil; ldr = nil; upscaled = nil; depthRes = nil
        mirrorDepth = nil; mirrorRaw = nil; mirrorTex = nil; bloomChain = []; bloomOut = nil
        renderSize = (0, 0); outSize = (0, 0)
        shadowMap = dummyDepth
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        scaler = nil; temporalScaler = nil
        #endif
        screen?.release()
    }
    /// 0405: the frame's own targets (everything ensureTargets makes, and the key light's map: each frame draws them from scratch)
    /// volatile while the app is off screen, so iOS can take that memory without ending the app; non-volatile again before the
    /// next frame. Their contents never matter (a purged one comes back undefined and is drawn over), so nothing is rebuilt. The
    /// frames in flight finish first. Returns the bytes it marked.
    @discardableResult func targetsVolatile(_ v: Bool) -> Int {
        // (A frame that hasn't finished in 0.3 s isn't waited for: no hang on the way to the background. The link is paused
        // first, so nothing new is encoded meanwhile.)
        var held = 0
        for _ in 0..<Renderer.inFlight where gate.wait(timeout: .now() + 0.3) == .success { held += 1 }
        defer { for _ in 0..<held { gate.signal() } }
        var n = 0
        let list: [MTLTexture?] = [hdr, ldr, upscaled, depthRes, mirrorRaw, mirrorTex, bloomOut, shadowMap === dummyDepth ? nil : shadowMap] + bloomChain.map { $0 }
        for case let t? in list where t.storageMode != .memoryless {
            t.setPurgeableState(v ? .volatile : .nonVolatile); n += Renderer.bytes(t)
        }
        volatileBytes = v ? n : 0
        return n
    }
    /// What targetsVolatile last marked (0 while drawn).
    private(set) var volatileBytes = 0
    /// `screen`: the screen-space passes read the resolved depth; `temporal`: Real's frames are jittered and resolved over time.
    private func ensureTargets(outW: Int, outH: Int, look: Look, screen wantScreen: Bool = false, temporal: Bool = false) {
        // 8-bit draws a fixed grid of whole blocks (the last row and column cut by the screen's edge); the others the governor's scale.
        let px = look == .pixel ? Look.pixelBlock(outW: outW, outH: outH) : 1
        let rw = look == .pixel ? (outW + px - 1) / px : max(64, Int(Float(outW) * scale))
        let rh = look == .pixel ? (outH + px - 1) / px : max(64, Int(Float(outH) * scale))
        // The resolved depth: Anime's ink, and the lamps' lit air, which stops at the surface (0291).
        let wantDepth = look.readsDepth || nGlows > 0 || wantScreen
        if wantDepth && (depthRes == nil || depthRes?.width != rw || depthRes?.height != rh) {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: Renderer.depthFormat, width: rw, height: rh, mipmapped: false)
            d.usage = [.renderTarget, .shaderRead]; d.storageMode = .private
            depthRes = device.makeTexture(descriptor: d)
        } else if !wantDepth { depthRes = nil }
        if targetLook != look { screen?.invalidate() }
        targetLook = look; pixelBlock = px
        if renderSize == (rw, rh) && outSize == (outW, outH) && builtTemporal == temporal { return }
        renderSize = (rw, rh); outSize = (outW, outH); builtTemporal = temporal
        screen?.invalidate()   // a new size, a fold's posture, the temporal path on or off: last frames don't fit
        func tex(_ f: MTLPixelFormat, _ w: Int, _ h: Int, ms: Bool, usage: MTLTextureUsage, memoryless: Bool) -> MTLTexture? {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: w, height: h, mipmapped: false)
            if ms { d.textureType = .type2DMultisample; d.sampleCount = Renderer.samples }
            d.usage = usage; d.storageMode = memoryless ? .memoryless : .private
            return device.makeTexture(descriptor: d)
        }
        msaa = tex(Renderer.hdrFormat, rw, rh, ms: true, usage: .renderTarget, memoryless: true)
        depth = tex(Renderer.depthFormat, rw, rh, ms: true, usage: .renderTarget, memoryless: true)
        hdr = tex(Renderer.hdrFormat, rw, rh, ms: false, usage: [.renderTarget, .shaderRead], memoryless: false)
        ldr = tex(Renderer.ldrFormat, rw, rh, ms: false, usage: [.renderTarget, .shaderRead], memoryless: false)
        upscaled = nil   // 0297: made only if MetalFX can't write the drawable itself (upscaledTarget); the simulator has no MetalFX at all
        // Quarter size: the mirror, and bloom's chain from there down, halved five times.
        let qw = max(16, rw / 4), qh = max(16, rh / 4), low = MTLPixelFormat.rg11b10Float
        mirrorDepth = tex(Renderer.depthFormat, qw, qh, ms: false, usage: .renderTarget, memoryless: true)
        mirrorRaw = tex(low, qw, qh, ms: false, usage: [.renderTarget, .shaderRead], memoryless: false)
        mirrorTex = tex(low, qw, qh, ms: false, usage: [.renderTarget, .shaderRead], memoryless: false)
        bloomChain = (0..<6).compactMap { i in tex(low, max(4, qw >> i), max(4, qh >> i), ms: false, usage: [.renderTarget, .shaderRead], memoryless: false) }
        bloomOut = tex(low, qw, qh, ms: false, usage: [.renderTarget, .shaderRead], memoryless: false)
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        if look == .pixel { scaler = nil; temporalScaler = nil; return }   // 8-bit shows its blocks whole: no upscaler
        temporalScaler = nil
        // The temporal scaler has never run on a phone (0411): off unless `-mfx-temporal`; the own TAA then the spatial scaler
        // instead, until a phone run verifies it (docs/NATIVE-FREEDRIVE.md §11).
        if temporal && ScreenSpace.mfxTemporalOn && MTLFXTemporalScalerDescriptor.supportsDevice(device) {
            // 0411: the jittered, tone-mapped frame (perceptual, as the spatial scaler reads it), the resolved depth, the motion
            // in render pixels and the reactive mask; it resolves and upscales into the drawable in one encode.
            let td = MTLFXTemporalScalerDescriptor()
            td.inputWidth = rw; td.inputHeight = rh; td.outputWidth = outW; td.outputHeight = outH
            td.colorTextureFormat = Renderer.ldrFormat; td.depthTextureFormat = Renderer.depthFormat
            td.motionTextureFormat = ScreenSpace.velocityFormat; td.outputTextureFormat = Renderer.ldrFormat
            if #available(iOS 17.4, *) { td.isReactiveMaskTextureEnabled = true; td.reactiveMaskTextureFormat = ScreenSpace.reactiveFormat }
            temporalScaler = td.makeTemporalScaler(device: device)
            if let ts = temporalScaler {
                ts.motionVectorScaleX = 1; ts.motionVectorScaleY = 1; ts.isDepthReversed = false
                scaler = nil
                return
            }
            Report.error(.render, .error, "MetalFX: the temporal scaler was refused; the own TAA and the spatial scaler instead")
        }
        let sd = MTLFXSpatialScalerDescriptor()
        sd.inputWidth = rw; sd.inputHeight = rh; sd.outputWidth = outW; sd.outputHeight = outH
        sd.colorTextureFormat = Renderer.ldrFormat; sd.outputTextureFormat = Renderer.ldrFormat; sd.colorProcessingMode = .perceptual
        scaler = sd.makeSpatialScaler(device: device)
        #endif
    }

    /// One frame at time t (s) into `drawable`.
    func draw(into drawable: CAMetalDrawable, time t: Double, onGPU: ((Double) -> Void)? = nil) {
        gate.wait()
        RenderStats.reset()
        let out = drawable.texture
        if shadowMap.width != Renderer.shadowSize, let s = device.makeTexture(descriptor: shadowDesc) { shadowMap = s }   // back from idle() (0299)
        let look = Look.current
        // 0410–0419: what the screen-space passes do this frame (the governor's knobs, a bench's -gpu-skip, the look).
        let q = RenderQuality.current, ssOn = screen != nil && look != .pixel
        let wantTAA = ssOn && look == .real && q.temporal && !skip.contains("taa")
        let wantAO = ssOn && q.ao && !skip.contains("ao")
        let wantSSR = ssOn && q.ssr && drive != nil && !skip.contains("ssr")
        let wantScreen = wantTAA || wantAO || wantSSR
        ensureTargets(outW: out.width, outH: out.height, look: look, screen: wantScreen, temporal: wantTAA)
        var mfxTemporal = false
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        mfxTemporal = temporalScaler != nil && !skip.contains("metalfx")
        #endif
        if wantScreen { screen?.ensure(w: renderSize.0, h: renderSize.1, taa: wantTAA && !mfxTemporal, ao: wantAO, ssr: wantSSR, ldr: Renderer.ldrFormat) }
        guard let msaa, let depth, let hdr, let ldr else { gate.signal(); return }
        let fb = frames[fi], pb = plumes[fi], slot = fi; fi = (fi + 1) % Renderer.inFlight
        let timing = timing
        timing.begin(slot: slot); GPUTiming.current = timing
        defer { GPUTiming.current = nil }
        timing.mark("update")

        // The car (and the run) at t, looping with a 2 s pause.
        var carM = matrix_identity_float4x4, carPos = SIMD3<Float>(0, Float(SPEC.comHeight), -6), carQ = simd_quatf(angle: 0, axis: [0, 1, 0])
        var nPlumes = 0, tick = 0
        var phase: UInt8 = 0
        var dtReal = lastT < 0 ? 0 : min(0.1, max(0, t - lastT)); lastT = t
        if !holds.isEmpty && holdFrozen() { dtReal = 0 }
        heroClock += dtReal   // S.time: real seconds, each frame's capped at 0.1, as main.js adds them
        if let d = drive {
            if d.repairs != driveRepairs { driveRepairs = d.repairs; crash.repair() }
            d.effects(crash, dt: dtReal)
            let cl = d.carLook
            driveLook = cl
            if let dmg = d.carDamage { crash.adopt(dmg) }   // 0333: one damage for what's felt and what's drawn
            crash.car.pedal = cl.pedal
            if rotorSub >= 0 {
                for w in stage.wheels {
                    // Iron glowing: a deep red, toward orange as it heats; bright enough to bloom.
                    let g = cl.glow[w.index], hot = SIMD3<Float>(1, 0.06 + 0.22 * g, 0.01 + 0.03 * g) * (g * 3.2)
                    stageMats[2 + stage.parked.count + w.index * 2][rotorSub].emissive = SIMD4(hot, 0)
                }
            }
        }
        crash.update(Float(dtReal))
        simClock += dtReal * Double(crash.slowK)
        // A recorded run loops with a 2 s pause; a live one is drawn at the game's clock (one tick behind the sim, between
        // its last two ticks), never looped.
        var simT = simClock
        if let r = replay { simT = r.live ? liveTime : simClock.truncatingRemainder(dividingBy: r.seconds + 2) }
        if let r = replay, r.ticks > 0 {
            let tt = simT
            let c = r.car(at: tt)
            carPos = c.pos; carQ = c.quat; tick = c.tick; phase = r.phase(at: c.tick)
            lastCarQ = c.quat; lastDrawT = tt
            if crash.dentHero == nil { hookDents() }
            let vel = r.velocity(at: c.tick)
            for k in 0..<10 { thr[k] = r.nozzle(k, at: tick) }
            heroSpeed = simd_length(vel)
            var loaded = false
            for w in 0..<4 where r.wheel(w, at: tt).comp > 0.002 { loaded = true }
            if r.live { crash.car.setWing((simd_length(vel) - 20) / 20) }   // main.js liveStep
            crash.car.update(time: heroClock, carPos: carPos, carQuat: carQ, groundedNow: loaded, fanLevel: r.fan(at: tick), throttle: thr)
            crash.feed(r.impacts, tick: c.tick + r.tickBase, vel: vel, carPos: c.pos, carQuat: c.quat)
            if crash.bigHits != bigHitsSeen { if crash.bigHits > bigHitsSeen { impact(0.1) }; bigHitsSeen = crash.bigHits }
            if drive == nil {
                skids?.update(r, t: tt)
                smoke.update(r, t: tt, dt: Float(dtReal) * crash.slowK, carPos: carPos, carQuat: carQ, vel: vel, lateral: skids?.lateral ?? .zero, into: crash)
                setWater.update(r, t: tt, dt: Float(dtReal) * crash.slowK, carPos: carPos, carQuat: carQ, vel: vel, into: crash)
            }
            if r.touchTick >= 0 && tick >= r.touchTick && !touched { touched = true; touchdown(sink: r.sink, carPos: carPos, carQuat: carQ) }
            mist.update(dt: Float(dtReal) * crash.slowK, thr: thr, carPos: carPos, carQuat: carQ, carVel: vel)
            // plumes.js update: a cone from each nozzle over 2 % open, its length and width from the valve.
            let p = pb.contents().bindMemory(to: PlumeU.self, capacity: 10)
            for k in 0..<10 where thr[k] > 0.02 {
                let o = carQ.act(plumeLocal[k].pos) + carPos, d = carQ.act(plumeLocal[k].jet), th = thr[k]
                p[nPlumes] = PlumeU(origin: SIMD4(o, min(1, th * 1.3)), dir: SIMD4(d, 0.4 + th * 2.4), extra: SIMD4(0.6 + th * 0.7, Float(k) * 7.3, 0, 0)); nPlumes += 1
            }
        }
        carM = translate(carPos) * simd_float4x4(carQ) * translate(SIMD3(0, -Float(SPEC.comHeight), 0))

        applyCarMaterials()
        updateSweep(Float(heroClock))
        var aspect = Float(out.width) / Float(max(1, out.height))
        // Free Drive: positions are relative to the drive's origin (0 near the centre); away from it the stage's own lights,
        // glints, beams and mirror are kilometres off and aren't drawn.
        let dv = drive, O = dv?.origin ?? .zero, away = O != .zero
        let stageM = translate(SIMD3<Float>(-O))
        lookU = dv?.look(over: stageLook) ?? stageLook
        if look == .pixel { lookU.fogExp.w = 0 }   // 8-bit: no bloom (its passes and the film's read)
        if look == .anime { lookU.bloom.x = max(lookU.bloom.x, 1.6) }   // Anime: only the lamps themselves glow, never a lit panel
        if cam.shakeHook == nil {
            cam.shakeHook = true
            crash.shake = { [weak self, weak cam] a in if let d = self?.drive { d.shake(a) } else { cam?.shake(a) } }
            crash.kick = { [weak self, weak cam] n, a in if self?.drive == nil { cam?.kick(n, a) } }
            crash.cut = { [weak cam] p, v in cam?.crashCut(at: p, vel: v) }
        }
        cam.clockK = crash.directed ?? 1
        var view = dv?.frameCamera(aspect: aspect, dt: dtReal)
            ?? cam.update(course: replay?.course ?? "show", car: carPos, vel: replay.map { $0.ticks > 0 ? $0.velocity(at: tick) : .zero } ?? .zero, phase: phase, tick: tick, time: t, aspect: aspect)
        if let fc = fxCam {
            let off: SIMD3<Float> = fc == "rear" ? [0.8, 0.7, -5.5] : fc == "front" ? [0.8, 0.7, 6] : [3.5, 3.5, -1]
            view.eye = carPos + carQ.act(off); view.view = lookAt(eye: view.eye, target: carPos, up: [0, 1, 0])
        }
        Sound.shared.listen(eye: view.eye, view: view.view, dt: dtReal)   // the ears are the camera's (0250)
        let fx = crash.write(sparks: sparkBufs[fi].contents().bindMemory(to: SparkGPU.self, capacity: Crash.NS),
                             puffs: puffBufs[fi].contents().bindMemory(to: PuffGPU.self, capacity: Crash.NM + 1),
                             chips: chipBufs[fi].contents().bindMemory(to: ChipGPU.self, capacity: Crash.NC))
        let nMist = skip.contains("mist") ? 0 : mist.write(mistBufs[fi].contents().bindMemory(to: PuffGPU.self, capacity: Plumes.maxMist))
        let lens = view.proj.columns
        var nPuffs = fx.1
        let nSetDrops = dv == nil && !skip.contains("translucent") && !skip.contains("spray") ? setWater.writeDrops(into: setSprayBufs[fi], cap: SetWater.dropCap) : 0
        if let fl = crash.flash, nPuffs < Crash.NM + 1 {   // the flash rides at the end of the puff buffer
            puffBufs[fi].contents().bindMemory(to: PuffGPU.self, capacity: Crash.NM + 1)[nPuffs] = PuffGPU(pos: SIMD4(fl.pos, fl.size), color: SIMD4(1, 1, 1, fl.k)); nPuffs += 1
        }
        var camRight = SIMD4<Float>(view.view.columns.0.x, view.view.columns.1.x, view.view.columns.2.x, 0)
        var camUp = SIMD4<Float>(view.view.columns.0.y, view.view.columns.1.y, view.view.columns.2.y, 0)
        var u = FrameU()
        u.viewProj = view.proj * view.view
        if look == .pixel { u.viewProj = Renderer.snap(u.viewProj, on: carPos, size: renderSize) }
        // 0410: Real's lens moves by a sub-pixel Halton offset each frame; the resolve puts the frames back together.
        let vp0 = u.viewProj, jit = screen?.jitter(on: wantTAA) ?? .zero
        if wantTAA { u.viewProj = ScreenSpace.jittered(vp0, by: jit, size: renderSize) }
        u.invViewProj = u.viewProj.inverse
        u.proj = SIMD4(lens.0.x, lens.1.y, Float(renderSize.0), Float(renderSize.1))
        // The mist's budget: Renderer.mistScreens of overdraw (shed: half); -fx-log prints what it comes to.
        var mistK = SIMD4<Float>(1, 1, 0, 0)
        if nMist > 0 {
            mist.updateBudget(viewProj: u.viewProj, height: Float(renderSize.1), budget: Float(renderSize.0 * renderSize.1) * (shed >= 2 ? Renderer.mistScreens * 0.5 : Renderer.mistScreens))
            mistK = SIMD4(mist.budgetScale, min(2, 1 / max(mist.budgetScale, 0.1)), 0, 0)
        }
        if fxLog { fxFrames += 1; if fxFrames % 120 == 0 { print(String(format: "FX mist %d live, k %.2f, %.2f M fragments at %d×%d · cones %d · sparks %d, puffs %d, chips %d · marks %d", mist.live, mist.budgetScale, mist.fragments(viewProj: u.viewProj, height: Float(renderSize.1)) * mist.budgetScale * mist.budgetScale / 1e6, renderSize.0, renderSize.1, nPlumes, fx.0, nPuffs, fx.2, skids?.marks.count ?? 0))
            for (i, pc) in crash.pieces.list.enumerated() where pc.on { print(String(format: "PIECE %d at (%.2f, %.2f, %.2f) v %.2f w %.2f still %.2f", i, pc.pos.x, pc.pos.y, pc.pos.z, simd_length(pc.v), simd_length(pc.w), pc.still)) } } }
        // The key light: the stage's, or in Free Drive the sun (or the moon) of the hour (#365's DriveSky, 0310). Its box follows the car.
        let dk = dv?.key
        let keyDir = dk.map { simd_normalize($0.dir) } ?? simd_normalize(stage.keyOffset)
        let keyPos = dk != nil ? carPos + keyDir * 70 : carPos + stage.keyOffset
        let lv = lookAt(eye: keyPos, target: carPos, up: abs(keyDir.y) > 0.98 ? [0, 0, 1] : [0, 1, 0]), lp = ortho(-28, 28, -28, 28, 1, 140)
        u.lightViewProj = lp * lv
        // 0432: the governor's `shadowEvery`: the key light's map is redrawn every n-th frame; between, the frame reads the map
        // it has with the box it was drawn with (the world under it holds still; the car's own shadow trails by a frame). A new
        // map, a moved floating origin or a different set always redraws.
        let shadowDue = knobs.shadowEvery <= 1 || shadowAge + 1 >= knobs.shadowEvery || shadowDrawnInto !== shadowMap || shadowOrigin != O
        if shadowDue { shadowAge = 0; shadowVP = u.lightViewProj; shadowDrawnInto = shadowMap; shadowOrigin = O }
        else { shadowAge += 1; u.lightViewProj = shadowVP }
        u.eye = SIMD4(view.eye, Float(heroClock))
        u.keyDir = SIMD4(keyDir, dk?.intensity ?? stage.keyIntensity)
        u.keyColor = SIMD4(dk?.color ?? stage.keyColor, skip.contains("lights") || away ? 0 : Float(nLights))
        u.fogColor = SIMD4(stage.fogColor, dv == nil ? 1 : 0)
        u.fogRange = SIMD4(stage.fogNear, stage.fogFar, dk?.exposure ?? stage.exposure, 1 / Float(Renderer.shadowSize))
        if let ws = dv?.worldShadow, ws.on { u.worldShadowVP = ws.vp; u.worldShadow = SIMD4(1, 1 / Float(ws.map.width), 0, 0) }
        let wantMirror = look == .real && stage.wetMask != nil && !skip.contains("mirror") && !skip.contains("wet") && shed < 1 && view.eye.y > 0.05 && !away && lookU.fogExp.y > 0
        u.misc = SIMD4(0, wantMirror ? 1 : 0, 1 / Float(renderSize.0), 1 / Float(renderSize.1))
        // The look (0280, 0290). Anime's speed lines: fast (28 → 45 m/s), or the crash's slow motion; its impact frame.
        let lines = look == .anime ? min(1, max(smoothstepF(28, 45, heroSpeed), (1 - crash.slowK) * 2.5)) : 0
        u.style = SIMD4(look.code, lens.2.z, lens.3.z, lines)
        if moonBearing == nil {
            let fwd = SIMD2<Float>(-view.view.columns.0.z, -view.view.columns.2.z)   // the lens's forward, in xz
            if simd_length(fwd) > 0.2 {
                let f = simd_normalize(fwd), a: Float = 0.12   // ≈ 7° left of it (an upright phone sees ≈ ±17°)
                moonBearing = SIMD2(f.x * cos(a) + f.y * sin(a), -f.x * sin(a) + f.y * cos(a))
            }
        }
        let mb = moonBearing ?? SIMD2(0.6, 0.8)
        u.fx = SIMD4(look == .anime && (Renderer.impactHold || heroClock - impactAt < impactLen) ? 1 : 0, mb.x, mb.y, 1)
        if dv != nil, let cl = driveLook, cl.coated { u.matter = MatterLook.frame(cl, carPos: carPos, carQuat: carQ) }   // 0332
        else if dv == nil, let cl = setWater.look { u.matter = MatterLook.frame(cl, carPos: carPos, carQuat: carQ) }   // 0340 × 0332: a set's mud and water on the car
        if dv == nil { u.splash = setWater.splashU; u.wade = setWater.wadeU }   // 0353: the tank's rings and the car's ripples
        fb.contents().storeBytes(of: u, as: FrameU.self)
        if wantScreen, let ss = screen {
            let far = lens.3.z / (1 + lens.2.z)
            ss.begin(vp: vp0, jitteredVP: u.viewProj, view: view.view, eye: view.eye, origin: O, jitter: jit, size: renderSize, key: keyDir, look: look,
                     ao: wantAO, contact: q.contactShadows && !skip.contains("contact"), ssr: wantSSR, far: far)
        }
        // The mirror's frame: the same lens looking at the world flipped in y. Its fragments keep their real world position and
        // normal for the lights; only the eye and the clip position change, and the winding (frontFace).
        let flip = simd_float4x4(diagonal: SIMD4(1, -1, 1, 1))
        var mu = u
        mu.viewProj = u.viewProj * flip
        mu.eye.y = -u.eye.y
        mu.misc.x = 1; mu.misc.y = 0
        mirrorFrames[fi].contents().storeBytes(of: mu, as: FrameU.self)
        let complexOn = stage.complex != nil && !skip.contains("complex") && sphereVisible((stage.complex?.center ?? .zero) - SIMD3<Float>(O), stage.complex?.radius ?? 1, u.viewProj)
        let beaconT = sin(Float(heroClock) * 3.1), beaconK = 2.4 * smoothstepF(-0.35, 0.75, beaconT)   // rocket.js update

        // 0400: each pass's GPU time. With counters (a phone) the frame stays one command buffer and every pass is sampled; where
        // there are none (the simulator) a measurement commits each pass group as its own buffer (what -bench always did), timed
        // by its gpuStart/End. `cut` also moves the encode's signpost on to the next group.
        let split = timing.source == .split
        guard var cmd = queue.makeCommandBuffer() else { gate.signal(); return }
        func cut(_ name: String, _ next: StaticString) {
            timing.mark(next)
            guard split, let nextCmd = queue.makeCommandBuffer() else { return }
            cmd.addCompletedHandler { cb in timing.addSplit(name, slot: slot, ms: (cb.gpuEndTime - cb.gpuStartTime) * 1000) }
            cmd.commit(); cmd = nextCmd
        }
        timing.mark("world")
        // 0. Free Drive's world (0310): the tiles' surfaces baked, the props culled, the world's shadow when it's due, the sky's LUTs
        // when the sun or the eye has moved. Most frames this is the cull's two dispatches and nothing else.
        if let dv {
            if let rs = dv.residency, rs !== residentSet {
                if let old = residentSet { queue.removeResidencySet(old) }
                queue.addResidencySet(rs); residentSet = rs
            }
            dv.encodeWorld(cmd, ring: fi, keyDir: keyDir)
            if lookU.atmo.x > 0.5 {
                if skyLUT == nil { skyLUT = SkyLUT(device: device, library: library) }
                if let sl = skyLUT { sl.update(cmd, sun: SIMD3(lookU.skySun.x, lookU.skySun.y, lookU.skySun.z), eyeKm: lookU.atmo.z, sunE: SIMD3(lookU.sunE.x, lookU.sunE.y, lookU.sunE.z), time: lookU.sunE.w, night: lookU.atmo.w) } else { lookU.atmo.x = 0 }
            }
        } else if let old = residentSet { queue.removeResidencySet(old); residentSet = nil }
        skyTex = lookU.atmo.x > 0.5 ? skyLUT?.view : nil
        cut("world", "shadow")
        // 1. shadow
        let sp = MTLRenderPassDescriptor()
        sp.depthAttachment.texture = shadowMap; sp.depthAttachment.loadAction = .clear; sp.depthAttachment.clearDepth = 1; sp.depthAttachment.storeAction = .store
        if !skip.contains("shadow"), shadowDue, let e = cmd.pass(sp, "shadow") {
            e.setRenderPipelineState(shadowPipe); e.setDepthStencilState(dsShadow); e.setDepthBias(1.5, slopeScale: 2.5, clamp: 0.01); e.setCullMode(.none)
            e.setVertexBuffer(fb, offset: 0, index: 1)
            drawMesh(e, stage.staticMesh, matsIndex: 0, model: stageM, opaqueOnly: true, shadow: true)
            if dressStatic, let p = dressing.props { drawMesh(e, p, matsIndex: dressMats, model: stageM, opaqueOnly: true, shadow: true) }
            parkedDraw(e, t: simT, shadow: true, cull: u.lightViewProj)   // 0297: a parked car outside the key's box casts nothing on it
            drawMesh(e, stage.roadster, matsIndex: 1, model: carM, opaqueOnly: true, shadow: true)
            carPartsDraw(e, carM: carM, shadow: true)
            wheelsDraw(e, carM: carM, t: simT, opaqueOnly: true, shadow: true)
            e.endEncoding()
        }
        cut("shadow", "mirror")
        // 2. the mirror (wet courses)
        if wantMirror, let mirrorRaw, let mirrorTex, let mirrorDepth {
            let rp = MTLRenderPassDescriptor()
            rp.colorAttachments[0].texture = mirrorRaw; rp.colorAttachments[0].loadAction = .clear; rp.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1); rp.colorAttachments[0].storeAction = .store
            rp.depthAttachment.texture = mirrorDepth; rp.depthAttachment.loadAction = .clear; rp.depthAttachment.clearDepth = 1; rp.depthAttachment.storeAction = .dontCare
            if let e = cmd.pass(rp, "mirror") {
                let mfb = mirrorFrames[fi]
                e.setVertexBuffer(mfb, offset: 0, index: 1); e.setFragmentBuffer(mfb, offset: 0, index: 1)
                e.setFragmentBuffer(lightsBuf, offset: 0, index: 3); e.setFragmentBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
                e.setFragmentTexture(shadowMap, index: 3); e.setFragmentTexture(stage.wetMask ?? dummy, index: 5); e.setFragmentTexture(dummy, index: 6)
                setEnv(e)
                unbind()   // 0404: a new encoder: nothing drawMesh set is on it
                mirrorDraw = true; frontFace = .clockwise
                drawMesh(e, stage.staticMesh, matsIndex: 0, model: stageM, opaqueOnly: true, standingOnly: true)
                if dressStatic, let p = dressing.props { drawMesh(e, p, matsIndex: dressMats, model: stageM, opaqueOnly: true) }
                if !skip.contains("parked") { parkedDraw(e, t: simT, shadow: false, cull: mu.viewProj) }
                if sphereVisible(carPos, 5, mu.viewProj) {
                    drawMesh(e, stage.roadster, matsIndex: 1, model: carM, opaqueOnly: true)
                    carPartsDraw(e, carM: carM, shadow: false)
                    wheelsDraw(e, carM: carM, t: simT, opaqueOnly: true, shadow: false)
                }
                if let c = stage.complex, !skip.contains("complex"), sphereVisible(c.center, c.radius, mu.viewProj) {
                    drawMesh(e, c.mesh, matsIndex: complexMats, model: matrix_identity_float4x4, opaqueOnly: true)
                    if !skip.contains("glints") { glintsDraw(e, c, beaconK: beaconK, pipe: mirrorGlintPipe); unbind() }
                }
                frontFace = .counterClockwise; mirrorDraw = false
                e.endEncoding()
            }
            let sp2 = MTLRenderPassDescriptor()
            sp2.colorAttachments[0].texture = mirrorTex; sp2.colorAttachments[0].loadAction = .dontCare; sp2.colorAttachments[0].storeAction = .store
            if let e = cmd.pass(sp2, "mirror") {
                e.setRenderPipelineState(smearPipe); e.setFragmentTexture(mirrorRaw, index: 0)
                e.tris(3); e.endEncoding()
            }
        }
        cut("mirror", "main")
        // 3. main (HDR, MSAA, resolved)
        let mp = MTLRenderPassDescriptor()
        mp.colorAttachments[0].texture = msaa; mp.colorAttachments[0].resolveTexture = hdr
        mp.colorAttachments[0].loadAction = .dontCare; mp.colorAttachments[0].storeAction = .multisampleResolve
        mp.depthAttachment.texture = depth; mp.depthAttachment.loadAction = .clear; mp.depthAttachment.clearDepth = 1; mp.depthAttachment.storeAction = .dontCare
        let glowsOn = nGlows > 0 && shed < 2 && !skip.contains("glows") && !away && depthRes != nil && look == .real   // (#434: Anime and 8-bit draw no lit air)
        if let depthRes, glowsOn || targetLook.readsDepth || wantScreen { mp.depthAttachment.resolveTexture = depthRes; mp.depthAttachment.depthResolveFilter = .sample0; mp.depthAttachment.storeAction = .multisampleResolve }   // the drawn looks' ink and pixel edges, the lit air
        if let e = cmd.pass(mp, "main") {
            e.setVertexBuffer(fb, offset: 0, index: 1); e.setFragmentBuffer(fb, offset: 0, index: 1)
            e.setFragmentBuffer(lightsBuf, offset: 0, index: 3); e.setFragmentBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
            e.setVertexBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
            e.setFragmentTexture(shadowMap, index: 3); e.setFragmentTexture(stage.wetMask ?? dummy, index: 5); e.setFragmentTexture(wantMirror ? (mirrorTex ?? dummy) : dummy, index: 6)
            setEnv(e)
            unbind()   // 0404: drawMesh's state is kept across its calls until something else sets state on the encoder
            if !skip.contains("static") { drawMesh(e, stage.staticMesh, matsIndex: 0, model: stageM, opaqueOnly: true) }
            if dressStatic, let p = dressing.props { drawMesh(e, p, matsIndex: dressMats, model: stageM, opaqueOnly: true) }
            if !skip.contains("parked") { parkedDraw(e, t: simT, shadow: false, cull: u.viewProj) }
            drawMesh(e, stage.roadster, matsIndex: 1, model: carM, opaqueOnly: true)
            carPartsDraw(e, carM: carM, shadow: false)
            wheelsDraw(e, carM: carM, t: simT, opaqueOnly: true, shadow: false)
            if !away { sweepDraw(e, opaqueOnly: true) }
            if complexOn, let c = stage.complex { drawMesh(e, c.mesh, matsIndex: complexMats, model: stageM, opaqueOnly: true) }
            if let dv { dv.drawWorld(e, frame: fb, look: &lookU, shadow: shadowMap, sky: skyTex ?? dummy, viewProj: u.viewProj, quality: knobs.worldQuality); setEnv(e) }
            else if !skip.contains("marks") { skids?.draw(e, frame: fb, look: &lookU) }
            unbind()   // (the world's or the marks' own pipelines, buffers and textures)
            // The sky where nothing opaque stands (far plane, depth read).
            e.setCullMode(.none); e.setDepthStencilState(dsRead); e.setDepthBias(0, slopeScale: 0, clamp: 0); e.setRenderPipelineState(sky)
            e.setFragmentTexture(skyTex ?? dummy, index: 15); e.setFragmentTexture(skyTex != nil ? (skyLUT?.clouds ?? dummy) : dummy, index: 16)
            e.tris(3)
            if let dv { dv.drawWorldLate(e, frame: fb, look: &lookU, shadow: shadowMap, sky: skyTex ?? dummy, viewProj: u.viewProj); setEnv(e); e.setVertexBuffer(fb, offset: 0, index: 1); e.setFragmentBuffer(fb, offset: 0, index: 1) }
            unbind()   // (the sky's state, and the late layers')
            if complexOn, let c = stage.complex, !skip.contains("translucent") {
                // rocket.js's draw order: the lattice, the beams, then the lamps over them.
                for (k, s) in c.mesh.submeshes.enumerated() where s.material.transparent {
                    if s.material.effect == 4 ? skip.contains("floodbeams") : skip.contains("lattice") { continue }
                    drawMesh(e, c.mesh, matsIndex: complexMats, model: stageM, opaqueOnly: false, from: k, to: k + 1)
                }
                if !skip.contains("glints") && !away { glintsDraw(e, c, beaconK: beaconK, pipe: glintPipe); unbind() }
            }
            if !skip.contains("translucent") {
                if !away, !Launch.args.contains("-flat-sets"), let p = dressing.paint { drawMesh(e, p, matsIndex: paintMats, model: stageM, opaqueOnly: false, textures: dressing.textures) }
                drawMesh(e, stage.staticMesh, matsIndex: 0, model: stageM, opaqueOnly: false, to: blobSplit)
                // The contact shadow lies on the slab: in Free Drive only while the car is on it.
                if dv == nil || (!away && abs(carPos.x) < Float(700) && abs(carPos.z) < Float(700) && carPos.y < 3) { blobDraw(e, carPos: carPos, carQuat: carQ) }
                drawMesh(e, stage.staticMesh, matsIndex: 0, model: stageM, opaqueOnly: false, from: blobSplit)
                if !skip.contains("beams") && !away { sweepDraw(e, opaqueOnly: false) }
                drawMesh(e, stage.roadster, matsIndex: 1, model: carM, opaqueOnly: false)
                nozzleStatesDraw(e, carM: carM)
            }
            if nPlumes > 0 && !skip.contains("plumes") {
                e.setRenderPipelineState(plume); e.setDepthStencilState(dsRead); e.setCullMode(.none)
                e.setVertexBuffer(pb, offset: 0, index: 2)
                e.tris(24 * 3, instances: nPlumes)
            }
            if nMist > 0 {   // condensation (plumes.js), behind the crash's effects
                e.setRenderPipelineState(mistPipe); e.setDepthStencilState(dsRead); e.setCullMode(.none)
                e.setVertexBuffer(mistBufs[fi], offset: 0, index: 2); e.setVertexBytes(&mistK, length: 16, index: 3)
                e.tris(6, instances: nMist)
            }
            // crash.js's effects: chips (lit-ish solids), dust and smoke (blended), sparks and the flash (additive).
            if fx.2 > 0 { e.setRenderPipelineState(chipPipe); e.setDepthStencilState(dsWrite); e.setCullMode(.none); e.setVertexBuffer(chipBufs[fi], offset: 0, index: 2)
                e.tris(36, instances: fx.2) }
            let hasFlash = crash.flash != nil
            let nDust = hasFlash ? nPuffs - 1 : nPuffs
            if nDust > 0 { e.setRenderPipelineState(puffPipe); e.setDepthStencilState(dsRead); e.setVertexBuffer(puffBufs[fi], offset: 0, index: 2)
                e.setVertexBytes(&aspect, length: 4, index: 3)
                e.tris(6, instances: nDust) }
            if nSetDrops > 0 {   // 0353: the splash's drops, lit by the set (vertex: frame 1, drops 2, lights 3, look 4)
                e.setRenderPipelineState(setSprayPipe); e.setDepthStencilState(dsRead); e.setCullMode(.none)
                e.setVertexBuffer(setSprayBufs[fi], offset: 0, index: 2); e.setVertexBuffer(lightsBuf, offset: 0, index: 3)
                e.tris(6, instances: nSetDrops)
            }
            if fx.0 > 0 { e.setRenderPipelineState(sparkPipe); e.setDepthStencilState(dsRead); e.setVertexBuffer(sparkBufs[fi], offset: 0, index: 2)
                e.tris(6, instances: fx.0) }
            if hasFlash { e.setRenderPipelineState(flashPipe); e.setDepthStencilState(dsOff); e.setVertexBuffer(puffBufs[fi], offset: MemoryLayout<PuffGPU>.stride * nDust, index: 2)
                e.setVertexBytes(&camRight, length: 16, index: 3); e.setVertexBytes(&camUp, length: 16, index: 4)
                e.tris(6, instances: 1) }
            e.endEncoding()
        }
        // 3c. the screen-space passes (0410–0419): motion and the reactive mask; AO and contact shadows; reflections; composed.
        if wantScreen, let ss = screen, let depthRes {
            cut("main", "motion")
            ss.encodeMotion(cmd, depth: depthRes, frame: fb) { e in
                // What moves on its own, with last frame's model matrices (one draw a mesh).
                velocityDraw = true
                e.setRenderPipelineState(ss.velocityPipe)
                drawMesh(e, stage.roadster, matsIndex: 1, model: carM, opaqueOnly: true)
                carPartsDraw(e, carM: carM, shadow: false)
                wheelsDraw(e, carM: carM, t: simT, opaqueOnly: true, shadow: false)
                if !skip.contains("parked") { parkedDraw(e, t: simT, shadow: false, cull: u.viewProj) }
                if !away { sweepDraw(e, opaqueOnly: true) }
                velocityDraw = false; unbind()   // 0404: the objects pass set its own state on its own encoder
                // The transparent effects' footprints: how much of this frame the resolve takes there (sparks and the flash all of it).
                var k: Float = 0.75
                e.setFragmentBytes(&k, length: 4, index: 0)
                if nPlumes > 0 && !skip.contains("plumes") { e.setRenderPipelineState(ss.reactPlume); e.setVertexBuffer(pb, offset: 0, index: 2); e.tris(24 * 3, instances: nPlumes) }
                let hasFlash = crash.flash != nil, nDust = hasFlash ? nPuffs - 1 : nPuffs
                if nDust > 0 { e.setRenderPipelineState(ss.reactSoft); e.setVertexBuffer(puffBufs[fi], offset: 0, index: 2); e.setVertexBytes(&aspect, length: 4, index: 3); e.tris(6, instances: nDust) }
                if nSetDrops > 0 {
                    e.setRenderPipelineState(ss.reactSpray); e.setVertexBuffer(setSprayBufs[fi], offset: 0, index: 2); e.setVertexBuffer(lightsBuf, offset: 0, index: 3)
                    e.setVertexBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4); e.tris(6, instances: nSetDrops)
                }
                k = 1; e.setFragmentBytes(&k, length: 4, index: 0)
                if fx.0 > 0 { e.setRenderPipelineState(ss.reactSpark); e.setVertexBuffer(sparkBufs[fi], offset: 0, index: 2); e.tris(6, instances: fx.0) }
                if hasFlash { e.setRenderPipelineState(ss.reactPuff); e.setVertexBuffer(puffBufs[fi], offset: MemoryLayout<PuffGPU>.stride * nDust, index: 2)
                    e.setVertexBytes(&camRight, length: 16, index: 3); e.setVertexBytes(&camUp, length: 16, index: 4); e.tris(6, instances: 1) }
            }
            cut("motion", "ao")
            if wantAO { ss.encodeAO(cmd, depth: depthRes, frame: fb); cut("ao", "ssr") }
            if wantSSR, let dv { ss.encodeSSR(cmd, depth: depthRes, hdr: hdr, frame: fb) { dv.bindLand($0) }; cut("ssr", "compose") }
            if wantAO || wantSSR { ss.encodeCompose(cmd, hdr: hdr, depth: depthRes, frame: fb, dummy: dummy, ssrOn: wantSSR); cut("compose", "glow") }
        } else { cut("main", "glow") }
        // 3b. film.js's lit air round the lamps, over the resolved frame: each pixel's ray integrated up to its surface (0291).
        if glowsOn, let depthRes {
            let gp = MTLRenderPassDescriptor()
            gp.colorAttachments[0].texture = hdr; gp.colorAttachments[0].loadAction = .load; gp.colorAttachments[0].storeAction = .store
            if let e = cmd.pass(gp, "glow") {
                e.setRenderPipelineState(glowPipe); e.setCullMode(.none)
                e.setVertexBuffer(fb, offset: 0, index: 1); e.setFragmentBuffer(fb, offset: 0, index: 1)
                e.setVertexBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
                e.setVertexBuffer(glowBuf, offset: 0, index: 2); e.setFragmentTexture(depthRes, index: 0)
                var hero = GlowHero(toCar: carM.inverse, lo: SIMD4(heroBox.lo, 0), hi: SIMD4(heroBox.hi, 0))
                e.setFragmentBytes(&hero, length: MemoryLayout<GlowHero>.stride, index: 2)
                e.tris(6, instances: nGlows)
                e.endEncoding()
            }
        }
        cut("glow", "bloom")
        // 4. bloom
        let bloomOn = lookU.fogExp.w > 0 && bloomChain.count == 6
        if bloomOn, let bloomOut {
            func small(_ tex: MTLTexture, _ pipe: MTLRenderPipelineState, _ set: (MTLRenderCommandEncoder) -> Void) {
                let rp = MTLRenderPassDescriptor()
                rp.colorAttachments[0].texture = tex; rp.colorAttachments[0].loadAction = .dontCare; rp.colorAttachments[0].storeAction = .store
                guard let e = cmd.pass(rp, "bloom") else { return }
                e.setRenderPipelineState(pipe); set(e); e.setFragmentBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
                e.tris(3); e.endEncoding()
            }
            small(bloomChain[0], bloomBright) { $0.setFragmentTexture(hdr, index: 0) }
            for i in 1..<6 { let src = bloomChain[i - 1]; small(bloomChain[i], bloomDown) { $0.setFragmentTexture(src, index: 0) } }
            small(bloomOut, bloomCompose) { e in for i in 0..<6 { e.setFragmentTexture(bloomChain[i], index: i) } }
        }
        cut("bloom", "film")
        // 5. film
        let fp = MTLRenderPassDescriptor()
        fp.colorAttachments[0].texture = ldr; fp.colorAttachments[0].loadAction = .dontCare; fp.colorAttachments[0].storeAction = .store
        if let e = cmd.pass(fp, "film") {
            e.setRenderPipelineState(film); e.setFragmentTexture(hdr, index: 0); e.setFragmentTexture(bloomOut ?? dummy, index: 1); e.setFragmentBuffer(fb, offset: 0, index: 1)
            e.setFragmentTexture(depthRes ?? dummyDepth, index: 2)
            e.setFragmentBytes(&lookU, length: MemoryLayout<LookU>.stride, index: 4)
            e.tris(3); e.endEncoding()
        }
        #if DEBUG
        LumaProbe.shared?.capture(cmd, ldr: ldr, t: simClock, car: stage.roadster, carM: carM, viewProj: u.viewProj)   // `-luma` (0270)
        #endif
        // 6. MetalFX, then present
        var shown: MTLTexture = ldr   // (the simulator has no MetalFX: the present pass upsamples bilinearly)
        var presented = false
        // 0410: without MetalFX's temporal scaler, the own TAA resolves Real's jittered frames at the render size first.
        if wantTAA && !mfxTemporal, let ss = screen, let depthRes {
            cut("film", "taa")
            if let t = ss.encodeTAA(cmd, ldr: ldr, depth: depthRes) { shown = t }
            cut("taa", "metalfx")
        } else { cut("film", "metalfx") }
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        if mfxTemporal && wantTAA, let ts = temporalScaler, let ss = screen, let vel = ss.velocity, let depthRes {
            ts.colorTexture = ldr; ts.depthTexture = depthRes; ts.motionTexture = vel
            if #available(iOS 17.4, *) { ts.reactiveMaskTexture = ss.reactive }
            ts.jitterOffsetX = jit.x * ScreenSpace.mfxJitterSign; ts.jitterOffsetY = jit.y * ScreenSpace.mfxJitterSign
            ts.reset = ss.reset
            if out.width == ts.outputWidth && out.height == ts.outputHeight && out.pixelFormat == ts.outputTextureFormat && out.usage.isSuperset(of: ts.outputTextureUsage) {
                ts.outputTexture = out; ts.encode(commandBuffer: cmd); presented = true
            } else if let up = upscaledTarget(out.width, out.height) {
                ts.outputTexture = up; ts.encode(commandBuffer: cmd); shown = up
            }
            RenderStats.passes += 1
        } else if look != .pixel && !skip.contains("metalfx"), let sc = scaler {
            sc.colorTexture = shown
            // 0297: MetalFX writes the drawable itself when the drawable allows it (StageView leaves it writable on a phone): the
            // present pass was a straight copy of a full-screen texture (1206×2622, 12.6 MB) the same size as the drawable.
            if out.width == sc.outputWidth && out.height == sc.outputHeight && out.pixelFormat == sc.outputTextureFormat && out.usage.isSuperset(of: sc.outputTextureUsage) {
                sc.outputTexture = out; sc.encode(commandBuffer: cmd); presented = true
            } else if let up = upscaledTarget(out.width, out.height) {
                sc.outputTexture = up; sc.encode(commandBuffer: cmd); shown = up
            }
            RenderStats.passes += 1
        }
        #endif
        cut("metalfx", "present")
        let pp = MTLRenderPassDescriptor()
        pp.colorAttachments[0].texture = out; pp.colorAttachments[0].loadAction = .dontCare; pp.colorAttachments[0].storeAction = .store
        if !presented, let e = cmd.pass(pp, "present") {
            e.setRenderPipelineState(present); e.setFragmentTexture(shown, index: 0)
            var pk = SIMD4<Float>(look == .pixel ? Float(pixelBlock) : 0, 0, 0, 0)   // 8-bit: whole blocks, nearest neighbour
            e.setFragmentBytes(&pk, length: 16, index: 0)
            e.tris(3); e.endEncoding()
        }
        cmd.present(drawable)
        timing.endMarks()
        let g = gate
        cmd.addCompletedHandler { [weak self] cb in
            // The frame's GPU time: its buffer's span, or (split) the sum of its buffers' spans, not the gaps a split puts between
            // them. (Before 0400 a split bench handed the governor and BENCH's gpu the present buffer's time alone.)
            let own = (cb.gpuEndTime - cb.gpuStartTime) * 1000
            let ms = split ? timing.addSplit("present", slot: slot, ms: own, last: true) : own
            if !split { timing.resolve(slot: slot) }
            onGPU?(ms)
            DispatchQueue.main.async { self?.govern(gpuMs: ms) }
            g.signal()
        }
        cmd.commit()
    }

    /// MetalFX's own output, made the first time the drawable can't take it directly (0297).
    private func upscaledTarget(_ w: Int, _ h: Int) -> MTLTexture? {
        if let u = upscaled, u.width == w, u.height == h { return u }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: Renderer.ldrFormat, width: w, height: h, mipmapped: false)
        d.usage = [.renderTarget, .shaderRead, .shaderWrite]; d.storageMode = .private
        upscaled = device.makeTexture(descriptor: d)
        return upscaled
    }
    private func setEnv(_ e: MTLRenderCommandEncoder) {
        e.setFragmentTexture(stage.env, index: 7); e.setFragmentTexture(setDetail ?? dummy, index: 8)
        e.setFragmentTexture(drive?.worldShadow.map(\.map) ?? dummyDepth, index: 14)   // 0310: the world's cached shadow (or none)
    }
    /// Free Drive's physical sky (0231, 0310): its LUTs, made on first use; the sky-view this frame (nil: the painted sky).
    private var skyLUT: SkyLUT?
    private var skyTex: MTLTexture?
    /// The drive world's residency set, on this queue while a drive is drawn (0310).
    private var residentSet: MTLResidencySet?
    /// 8-bit (0290): the lens nudged by under a pixel so `p` (the car) lands on a pixel's centre every frame. A camera that follows
    /// the car then moves the world in whole pixels round a car that stays put on the grid: no swimming on the car, and the
    /// set steps instead of crawling.
    static func snap(_ vp: simd_float4x4, on p: SIMD3<Float>, size: (Int, Int)) -> simd_float4x4 {
        let c = vp * SIMD4(p, 1)
        guard c.w > 1e-3, size.0 > 0, size.1 > 0 else { return vp }
        let w = Float(size.0), h = Float(size.1)
        let px = (c.x / c.w * 0.5 + 0.5) * w, py = (0.5 - c.y / c.w * 0.5) * h
        let dx = ((px - 0.5).rounded() + 0.5 - px) / w * 2, dy = -((py - 0.5).rounded() + 0.5 - py) / h * 2
        var t = matrix_identity_float4x4
        t.columns.3 = SIMD4(dx, dy, 0, 1)   // clip.xy += (dx, dy) · clip.w
        return t * vp
    }
    /// rocket.js's lamps and beacons (they pulse together, eased).
    private func glintsDraw(_ e: MTLRenderCommandEncoder, _ c: StageComplex, beaconK: Float, pipe: MTLRenderPipelineState) {
        e.setRenderPipelineState(pipe); e.setDepthStencilState(dsRead); e.setCullMode(.none); e.setDepthBias(0, slopeScale: 0, clamp: 0)
        // Its minimum in the web's 1912-row buffer; the same share of the screen in this one's rows, and never under what a gaussian can draw.
        let pxK = Float(renderSize.1) / 1912
        var g = GlintGroup(size: c.lamps.size, minPx: max(2.5, c.lamps.minPx * pxK), tint: 1)
        e.setVertexBytes(&g, length: MemoryLayout<GlintGroup>.stride, index: 3); e.setVertexBuffer(lampBuf, offset: 0, index: 2)
        e.tris(6, instances: nLamps)
        if beaconK > 0.001 && nBeacons > 0 {
            g = GlintGroup(size: c.beacons.size, minPx: max(2.5, c.beacons.minPx * pxK), tint: beaconK)
            e.setVertexBytes(&g, length: MemoryLayout<GlintGroup>.stride, index: 3); e.setVertexBuffer(beaconBuf, offset: 0, index: 2)
            e.tris(6, instances: nBeacons)
        }
    }
    /// A sphere against the frustum's sides (Gribb–Hartmann on the view-projection's rows).
    private func sphereVisible(_ c: SIMD3<Float>, _ r: Float, _ m: simd_float4x4) -> Bool {
        let t = m.transpose
        let row0 = t.columns.0, row1 = t.columns.1, row3 = t.columns.3
        // (four planes unrolled: an array literal here was a heap allocation per call, several a frame)
        func outside(_ p: SIMD4<Float>) -> Bool { let n = SIMD3(p.x, p.y, p.z), len = simd_length(n); return len > 1e-6 && (simd_dot(n, c) + p.w) / len < -r }
        return !(outside(row3 + row0) || outside(row3 - row0) || outside(row3 + row1) || outside(row3 - row1))
    }

    // --- The car's own states (roadster.js), the searchlights (wall.js), the touchdown (main.js) ------------------------
    /// main.js touchdown, keyed to the sim's touch tick: mist from each tyre and a shake, scaled by sink rate
    /// (src/render/impact.js landingImpact). The camera's dip and punch-in are the director's.
    private func touchdown(sink: Float, carPos: SIMD3<Float>, carQuat: simd_quatf) {
        let r = max(0, sink) / 5, s = r >= 1 ? 1 : r * r
        func contact(_ i: Int) -> SIMD3<Float> {
            let a = anchors[i], w = carQuat.act(SIMD3(Float(a.0), Float(a.1), Float(a.2))) + carPos
            return SIMD3(w.x, max(0, w.y - 0.24 - Float(SPEC.wheelRadius)), w.z)
        }
        mist.burst((contact(0), contact(1), contact(2), contact(3)), perPoint: Int((6 + 34 * s).rounded()), speed: 1.5 + 6.5 * s)
        if s > 0.12 { impact(0.05 + 0.05 * Double(s)) }   // Anime: the landing's impact frame
        if !crash.reduced { crash.shake?(s) }
    }
    private func setLamp(_ p: CarPart, _ c: SIMD3<Float>) { stageMats[partBase + p.rawValue][0].color = SIMD4(c, 1) }
    private func setBodyLamp(_ sub: Int, _ c: SIMD3<Float>) { if sub >= 0 { stageMats[1][sub].color = SIMD4(c, 1) } }
    /// Each lamp's level this frame, and the canopy's glass or its crazing.
    private func applyCarMaterials() {
        let c = crash.car
        setLamp(.drl, c.drl); setLamp(.heads, c.headC); setLamp(.tailBar, c.tail); setLamp(.tailDim, c.tailDim); setLamp(.brake, c.brakeC)
        setBodyLamp(subAmber, c.amber); setBodyLamp(subMarker, c.marker); setBodyLamp(subPlate, c.plate); setBodyLamp(subAmbient, c.ambient)
        if subGlass >= 0, let m = c.shattered ? shatteredMat : c.crazed ? crazedMat : glassMat { stageMats[1][subGlass] = m }
        applyPaint()
    }
    /// Wreck Club's paint (0242), cosmetic only: the body panels' base colour, or the factory's when none is chosen.
    nonisolated(unsafe) static var carPaint: SIMD3<Float>?   // set on the main thread between frames; a stale read costs one frame
    private var paintSub = -2, paintBase = SIMD4<Float>()
    private func applyPaint() {
        if paintSub == -2 {
            paintSub = stage.roadster.submeshes.firstIndex { $0.material.name == "roadster-paint" } ?? -1
            if paintSub >= 0 { paintBase = stageMats[1][paintSub].color }
        }
        guard paintSub >= 0 else { return }
        let want = Renderer.carPaint.map { SIMD4($0, paintBase.w) } ?? paintBase
        if stageMats[1][paintSub].color != want { stageMats[1][paintSub].color = want }
    }
    /// wall.js searchlights update: each pivot swings on its own slow sines.
    private func updateSweep(_ t: Float) {
        guard let sw = stage.sweep else { return }
        for (i, b) in sw.pivots.enumerated() {
            let rz = -b.tilt * 0.55 + sin(t * b.speed + b.phase) * 0.18, rx = b.lean + cos(t * b.speed * 0.8 + b.phase) * 0.12
            sweepM[i] = translate(b.pos) * rotX(rx) * rotZ(rz)
        }
    }
    private func sweepDraw(_ e: MTLRenderCommandEncoder, opaqueOnly: Bool) {
        guard let sw = stage.sweep else { return }
        for m in sweepM {
            if opaqueOnly {
                drawMesh(e, sw.head, matsIndex: sweepBase + 1, model: m, opaqueOnly: true)
                drawMesh(e, sw.lens, matsIndex: sweepBase + 2, model: m, opaqueOnly: true)
            } else { drawMesh(e, sw.beam, matsIndex: sweepBase, model: m, opaqueOnly: false) }
        }
    }
    private func part(_ e: MTLRenderCommandEncoder, _ p: CarPart, _ model: simd_float4x4, shadow: Bool, opaqueOnly: Bool = true, tint: SIMD4<Float>? = nil) {
        drawMesh(e, stage.parts[p.rawValue], matsIndex: partBase + p.rawValue, model: model, opaqueOnly: opaqueOnly, shadow: shadow, tint: tint)
    }
    /// The wing from its own frame (on the car, or flying in the pose it left in): applyWing.
    private func wingDraw(_ e: MTLRenderCommandEncoder, base: simd_float4x4, k: Float, air: Float, shadow: Bool) {
        let c = crash.car, r = c.rise(k, air), pv = base * c.wingPivot(k, air)
        part(e, .wingBlade, pv, shadow: shadow)
        if r > 0.003 {
            part(e, .wingStruts, pv * scaleM(1, max(0.001, r), 1), shadow: shadow)
            part(e, .wingPlates, pv * scaleM(1, max(0.001, r * 0.45), 1), shadow: shadow)
        }
        if r > 0.02 { part(e, .wingLower, base * translate(SIMD3(0, r * 0.45, 0)), shadow: shadow) }
    }
    /// Everything on the car that moves on its own or can tear off, then what has torn off.
    private func carPartsDraw(_ e: MTLRenderCommandEncoder, carM: simd_float4x4, shadow: Bool) {
        let c = crash.car, L = stage.layout
        // 0333: a hanging panel drops on one side, round its other end's last mount, and swings (CarState.swing).
        func hung(_ a: Float, _ halfX: Float, _ sign: Float) -> simd_float4x4 { a == 0 ? matrix_identity_float4x4 : translate(SIMD3(sign * halfX, 0, 0)) * rotZ(sign * a) * translate(SIMD3(-sign * halfX, 0, 0)) }
        if !c.isBroken(.wing) { wingDraw(e, base: carM * translate(L.wingPos) * rotX(L.wingRotX) * hung(c.hangAngle[1], L.wingHalf.x, -1), k: c.wing, air: c.airbrake, shadow: shadow) }
        if !c.isBroken(.vanes) { part(e, .vanes, carM * translate(L.vanesPos) * rotX(c.vanesRotX) * hung(c.hangAngle[0], L.vanesHalf.x, 1), shadow: shadow) }
        if !c.isBroken(.barge) { part(e, .barge, carM * scaleM(c.bargeX, 1, 1), shadow: shadow) }
        if c.sideSkirtsShown { part(e, .sideSkirts, carM * translate(SIMD3(0, -0.11 * c.skirtSide, 0)), shadow: shadow) }
        if c.endSkirtsShown { part(e, .endSkirts, carM * translate(SIMD3(0, -0.11 * c.skirtEnd, 0)), shadow: shadow) }
        if !shadow {
            // Lamps (applyLights): the DRL and tail bar sweep out from the centre on wake; the covers drop and the heads come up.
            let sx = scaleM(max(0.001, c.sweep), 1, 1)
            if c.sweep > 0.002 {
                part(e, .drl, carM * translate(L.drlPos) * sx, shadow: false)
                part(e, .tailBar, carM * sx, shadow: false)
                part(e, .tailDim, carM * sx, shadow: false)
            }
            if c.lampsOn < 0.98 { part(e, .covers, carM * translate(SIMD3(0, -0.02 * c.lampsOn, -0.012 * c.lampsOn)), shadow: false) }
            if c.lampsOn > 0.01 { part(e, .heads, carM, shadow: false) }
            if c.brake > 0.02 && c.sweep > 0.5 { part(e, .brake, carM * translate(L.brakePos), shadow: false) }
            for f in L.fans { part(e, .rotor, carM * translate(f.pos) * rotX(f.rotX) * rotZ(c.fanAngle), shadow: false) }
        }
        // Torn-off parts (debris.js): each at its rigid body's pose.
        for b in crash.breakable {
            let pc = crash.pieces.list[b.piece]
            guard pc.on else { continue }
            let m = translate(pc.pos) * simd_float4x4(pc.quat)
            switch b.source {
            case .wing: wingDraw(e, base: m * translate(-b.center), k: c.tornK, air: c.tornAir, shadow: shadow)
            case .vanes: part(e, .vanes, m * translate(-b.center), shadow: shadow)
            case .sideSkirts: part(e, .pieceSkirtSide, m, shadow: shadow)
            case .endSkirts: part(e, .pieceSkirtEnd, m, shadow: shadow)
            case .barge: part(e, .pieceBarge, m, shadow: shadow)
            }
        }
    }
    /// scene.js heroBlob: the contact shadow follows the car on the slab and fades as it leaves the ground.
    private func blobDraw(_ e: MTLRenderCommandEncoder, carPos: SIMD3<Float>, carQuat: simd_quatf) {
        let g = carPos + carQuat.act(SIMD3(0, -Float(SPEC.comHeight), 0)), k = min(1, max(0, (g.y - 0.15) / 2.05)), up = k * k * (3 - 2 * k)
        if up >= 1 { return }
        let fwd = carQuat.act(SIMD3(0, 0, 1)), s = 1 + up * 0.6, i = partBase + CarPart.blob.rawValue
        stageMats[i][0].color.w = 0.7 * (1 - up)
        part(e, .blob, translate(SIMD3(g.x, 0.012, g.z)) * rotY(atan2(fwd.x, fwd.z)) * scaleM(s, 1, s), shadow: false, opaqueOnly: false)
    }
    /// applyNozzles: a bright core in each open throat, rime on its lip; black is invisible, so they're skipped.
    private func nozzleStatesDraw(_ e: MTLRenderCommandEncoder, carM: simd_float4x4) {
        let c = crash.car, L = stage.layout
        for i in 0..<min(10, L.nozzleCore.count, L.nozzleFrost.count) {
            let p = c.core[i], f = c.frost[i]
            if p > 0.01 { part(e, .jetCore, carM * L.nozzleCore[i], shadow: false, opaqueOnly: false, tint: SIMD4(0.7 * p * 0.55, 0.82 * p * 0.55, p * 0.55, 1)) }
            if f > 0.01 { part(e, .frost, carM * L.nozzleFrost[i], shadow: false, opaqueOnly: false, tint: SIMD4(0.5 * f, 0.55 * f, 0.6 * f, 1)) }
        }
    }

    /// The wheels, as main.js syncCar places them: pivot y = wheelCenterY(compression) (ANCHOR_Y − restLen + c), the fronts
    /// turned by the steer, the spinning part turned about its axle by the wheel's spin.
    private func wheelsDraw(_ e: MTLRenderCommandEncoder, carM: simd_float4x4, t: Double, opaqueOnly: Bool, shadow: Bool) {
        for w in stage.wheels {
            var comp: Float = Float(CAR.restLen - CAR.mountToCentre), spin: Float = 0, steer: Float = 0
            if let r = replay, r.ticks > 0 { let ws = r.wheel(w.index, at: t); comp = ws.comp; spin = ws.spin; steer = w.steers ? ws.steer : 0 }
            let anchorY = Float(anchors[w.index].1 + SPEC.comHeight)
            let y = anchorY - Float(CAR.restLen) + comp
            var pivot = carM * translate(SIMD3(w.x, y, w.z)) * simd_float4x4(simd_quatf(angle: steer, axis: [0, 1, 0]))
            // 0333: a bent arm in a drive (the fronts' toe is in their steer already), its camber leaning the wheel's top in.
            if drive != nil, let l = driveLook, w.index < 4 { pivot = pivot * MatterLook.bent(toe: w.steers ? 0 : l.toe[w.index], camber: l.camber[w.index], left: w.x < 0) }
            let spinM = pivot * simd_float4x4(simd_quatf(angle: spin, axis: [1, 0, 0]))
            let base = 2 + stage.parked.count + w.index * 2
            drawMesh(e, w.steerPart, matsIndex: base, model: pivot, opaqueOnly: opaqueOnly, shadow: shadow)
            drawMesh(e, w.index < openSpin.count ? openSpin[w.index] : w.spinPart, matsIndex: base + 1, model: spinM, opaqueOnly: opaqueOnly, shadow: shadow)
        }
    }

    /// A parked vehicle's model matrix at t: its body's pose, the mesh turned a quarter (built along x, parked along z).
    private func parkedModel(_ i: Int, t: Double) -> simd_float4x4 {
        let quarter = simd_float4x4(simd_quatf(angle: .pi / 2, axis: [0, 1, 0]))
        if let r = replay, r.ticks > 0, i < r.bodyCount {
            let b = r.body(i, at: t)
            return translate(b.pos) * simd_float4x4(b.quat) * quarter
        }
        return translate(SIMD3(0, 0, Float(SHOW_BOXES[min(i, SHOW_BOXES.count - 1)].cz))) * quarter
    }

    /// 0337: each parked vehicle's glass and lamp submeshes, its materials as loaded, and whether they're drawn damaged now.
    private var parkedSubs: [(glass: Int, white: Int, red: Int)] = []
    private var parkedBase: [[MaterialU]] = []
    private var parkedShown: [Bool] = []
    /// A struck vehicle's glass and lamps by state (Shaders.metal's effects 11 and 12), its axes and middle where it stands now;
    /// put back as loaded when it's whole again. Nothing for a vehicle never hit.
    private func parkedMaterials(_ i: Int, model: simd_float4x4) {
        guard i < parkedSubs.count, i < parkedBase.count else { return }
        if parkedShown.count != parkedSubs.count { parkedShown = Array(repeating: false, count: parkedSubs.count) }
        let d = i < crash.parkedDamage.count ? crash.parkedDamage[i] : ParkedDamage()
        let subs = parkedSubs[i]
        if !d.damaged {
            guard parkedShown[i] else { return }
            parkedShown[i] = false
            if subs.glass >= 0 { stageMats[2 + i][subs.glass] = parkedBase[i][subs.glass] }
            if subs.white >= 0 { stageMats[2 + i][subs.white] = parkedBase[i][subs.white] }
            if subs.red >= 0 { stageMats[2 + i][subs.red] = parkedBase[i][subs.red] }
            return
        }
        parkedShown[i] = true
        guard i < crash.parkedShapes.count else { return }
        let sh = crash.parkedShapes[i]
        let lat4 = model * SIMD4<Float>(1, 0, 0, 0), fwd4 = model * SIMD4<Float>(0, 0, sh.front, 0), mid4 = model * SIMD4<Float>(0, 0, sh.cx, 1)
        let lat = simd_normalize(SIMD2(lat4.x, lat4.z) + 1e-6), fwd = simd_normalize(SIMD2(fwd4.x, fwd4.z) + 1e-6)
        if subs.glass >= 0 {
            var u = parkedBase[i][subs.glass]
            u.effectKind.x = 11
            u.effect = SIMD4(Float(d.glass[0].rawValue), Float(d.glass[1].rawValue), Float(d.glass[2].rawValue), Float(d.glass[3].rawValue))
            u.uvTransform = SIMD4(lat.x, lat.y, fwd.x, fwd.y)
            stageMats[2 + i][subs.glass] = u
        }
        func lamps(_ k: Int, _ base: Int) {   // the white lamps' end (0, 1), the red's (2, 3)
            guard k >= 0 else { return }
            var u = parkedBase[i][k]
            u.effectKind.x = 12
            u.effect = SIMD4(d.lampOut[base] ? 1 : 0, d.lampOut[base + 1] ? 1 : 0, 0, 0)
            u.uvTransform = SIMD4(lat.x, lat.y, mid4.x, mid4.z)
            stageMats[2 + i][k] = u
        }
        lamps(subs.white, 0); lamps(subs.red, 2)
    }

    private func parkedDraw(_ e: MTLRenderCommandEncoder, t: Double, shadow: Bool, cull: simd_float4x4? = nil) {
        for (i, m) in stage.parked.enumerated() {
            let model = parkedModel(i, t: t)
            if !shadow { parkedMaterials(i, model: model) }
            if let cull { let p = model.columns.3; if !sphereVisible(SIMD3(p.x, p.y, p.z), 7, cull) { continue } }   // (the tallest vehicle reaches 6 m from its origin)
            drawMesh(e, m, matsIndex: 2 + i, model: model, opaqueOnly: true, shadow: shadow)
            if !shadow { drawMesh(e, m, matsIndex: 2 + i, model: model, opaqueOnly: false) }
        }
    }

    private var mirrorDraw = false
    /// 0404: what drawMesh last set on the encoder being drawn, kept across its calls. Anything else that sets state between
    /// drawMesh calls (the world, the sky, the marks, the glints, a new pass) calls unbind() after, and the next call sets
    /// everything again. (Buffers 1, 3, 4 and textures 3, 5–8, 14 belong to the pass's setup, not to this.)
    private struct Bound {
        var pipe: MTLRenderPipelineState?, ds: MTLDepthStencilState?, cull = -1, bias = SIMD2<Float>(.nan, .nan)
        var t0: MTLTexture?, t1: MTLTexture?, t2: MTLTexture?, t4: MTLTexture?
        var vertices: MTLBuffer?, front: MTLWinding?
    }
    private var bound = Bound()
    private func unbind() { bound = Bound() }
    /// `-no-bindcache`: every drawMesh call sets its state again (before 0404), for an A/B.
    private static let bindCacheOff = Launch.args.contains("-no-bindcache")
    /// Each mesh's shadow casters as one draw (0297): its opaque, lit submeshes' indices, made absolute, in one buffer. Depth
    /// alone doesn't care which material a triangle has, so the shadow pass draws a mesh once instead of once a submesh (a
    /// parked car's dozen). Built the first time a mesh casts; keyed by its index buffer (dents move vertices, never indices).
    private var shadowIndex: [ObjectIdentifier: (buf: MTLBuffer?, count: Int)] = [:], velocityIndex: [ObjectIdentifier: (buf: MTLBuffer?, count: Int)] = [:]
    /// `unlit`: the motion vectors' version (0410), with the unlit opaque submeshes (the lamps) too.
    private func shadowCasters(_ m: StageMesh, unlit: Bool = false) -> (buf: MTLBuffer?, count: Int) {
        let key = ObjectIdentifier(m.indices)
        if let c = unlit ? velocityIndex[key] : shadowIndex[key] { return c }
        let src = m.indices.contents().bindMemory(to: UInt32.self, capacity: m.indices.length / 4)
        var out: [UInt32] = []
        for s in m.submeshes {
            let M = s.material
            if M.transparent || M.additive || (M.unlit && !unlit) || M.effect == 9 { continue }   // the per-submesh shadow filter it replaces
            out.reserveCapacity(out.count + s.indexCount)
            for i in s.indexStart..<(s.indexStart + s.indexCount) { out.append(src[i] &+ UInt32(s.vertexStart)) }
        }
        let c = (buf: out.isEmpty ? nil : device.makeBuffer(bytes: out, length: out.count * 4, options: .storageModeShared), count: out.count)
        if unlit { velocityIndex[key] = c } else { shadowIndex[key] = c }
        return c
    }
    private func drawMesh(_ e: MTLRenderCommandEncoder, _ m: StageMesh, matsIndex: Int, model: simd_float4x4, opaqueOnly: Bool, shadow: Bool = false, tint: SIMD4<Float>? = nil, from: Int = 0, to: Int = .max, standingOnly: Bool = false, textures: [StageTexture]? = nil) {
        if velocityDraw {   // 0410: the objects pass: every opaque triangle (lamps too) in one draw, with last frame's model
            guard opaqueOnly, let ss = screen else { return }
            let c = shadowCasters(m, unlit: true)
            guard let ib = c.buf, c.count > 0 else { return }
            var o = VelObj(model: model, prevModel: ss.prevModel(ObjectIdentifier(m.vertices), model))
            e.setVertexBytes(&o, length: MemoryLayout<VelObj>.stride, index: 2)
            e.setVertexBuffer(m.vertices, offset: 0, index: 0)
            RenderStats.draw(indices: c.count)
            e.drawIndexedPrimitives(type: .triangle, indexCount: c.count, indexType: .uint32, indexBuffer: ib, indexBufferOffset: 0)
            return
        }
        if shadow {   // (every shadow call is opaque-only and whole: from, to and standing don't apply)
            let c = shadowCasters(m)
            guard let ib = c.buf, c.count > 0 else { return }
            var o = ObjectU(model: model, normal: matrix_identity_float4x4)   // (the shadow vertex reads the model alone)
            e.setVertexBytes(&o, length: MemoryLayout<ObjectU>.stride, index: 2)
            e.setVertexBuffer(m.vertices, offset: 0, index: 0)
            // (cull mode: none, set once by the shadow pass, 0404)
            RenderStats.draw(indices: c.count); RenderStats.binds += 2
            e.drawIndexedPrimitives(type: .triangle, indexCount: c.count, indexType: .uint32, indexBuffer: ib, indexBufferOffset: 0)
            return
        }
        var o = ObjectU(model: model, normal: model.inverse.transpose)
        e.setVertexBytes(&o, length: MemoryLayout<ObjectU>.stride, index: 2)
        var binds = 1, b = Renderer.bindCacheOff ? Bound() : bound
        defer { RenderStats.binds += binds; bound = b }
        // The state each submesh asks for, set only when it differs from what's on the encoder (0297 within a call; 0404 across
        // consecutive calls: the car's parts, the wheels and the parked row share their pipelines, depth state and dummy textures).
        // `bound` is forgotten (unbind) at each pass and wherever other code sets state between drawMesh calls.
        if b.vertices !== m.vertices { e.setVertexBuffer(m.vertices, offset: 0, index: 0); b.vertices = m.vertices; binds += 1 }
        if b.front != frontFace { e.setFrontFacing(frontFace); b.front = frontFace; binds += 1 }
        let texs = textures ?? stage.textures, dummy = dummy   // a set's dressing brings its own (0273)
        func tex(_ i: Int?) -> MTLTexture { i.flatMap { texs[$0].texture } ?? dummy }
        let mats = stageMats[matsIndex]
        let subs = m.submeshes, lo = max(0, from), hi = min(to, subs.count)
        guard lo < hi else { return }
        for k in lo..<hi {
            let s = subs[k], M = s.material
            let translucent = M.transparent || M.additive
            if opaqueOnly == translucent { continue }
            if M.effect == 9 { continue }   // the web's sky dome: the native sky pass draws it
            if standingOnly && s.top < 0.12 { continue }   // film.js tag(): the slab, its paint and the glows lying on it aren't in the mirror
            let pipe: MTLRenderPipelineState, ds: MTLDepthStencilState
            if mirrorDraw {
                if translucent { continue }
                pipe = mirrorPipe; ds = dsMirror
            } else {
                pipe = M.additive ? additive : translucent ? (k < mats.count && mats[k].flags.w & SetSurface.water != 0 ? setWaterPipe : blend) : (M.doubleSided ? opaqueCullNone : opaque)
                ds = translucent || !M.depthWrite ? dsRead : dsWrite
            }
            if pipe !== b.pipe { e.setRenderPipelineState(pipe); b.pipe = pipe; binds += 1 }
            if ds !== b.ds { e.setDepthStencilState(ds); b.ds = ds; binds += 1 }
            let cull = M.doubleSided ? 0 : 1
            if cull != b.cull { e.setCullMode(M.doubleSided ? .none : .back); b.cull = cull; binds += 1 }
            let bias = M.polygonOffset.map { SIMD2($0.1 * 1e-5, $0.0) } ?? SIMD2<Float>(0, 0)
            if bias != b.bias { e.setDepthBias(bias.x, slopeScale: bias.y, clamp: 0); b.bias = bias; binds += 1 }
            var mu = mats[k]
            if let tint { mu.color = tint }
            e.setFragmentBytes(&mu, length: MemoryLayout<MaterialU>.stride, index: 2); binds += 1
            let t0 = tex(M.map), t1 = tex(M.roughnessMap), t2 = tex(M.emissiveMap), t4 = tex(M.alphaMap)
            if t0 !== b.t0 { e.setFragmentTexture(t0, index: 0); b.t0 = t0; binds += 1 }
            if t1 !== b.t1 { e.setFragmentTexture(t1, index: 1); b.t1 = t1; binds += 1 }
            if t2 !== b.t2 { e.setFragmentTexture(t2, index: 2); b.t2 = t2; binds += 1 }
            if t4 !== b.t4 { e.setFragmentTexture(t4, index: 4); b.t4 = t4; binds += 1 }
            RenderStats.draw(indices: s.indexCount)
            e.drawIndexedPrimitives(type: .triangle, indexCount: s.indexCount, indexType: .uint32, indexBuffer: m.indices,
                                    indexBufferOffset: s.indexStart * 4, instanceCount: 1, baseVertex: s.vertexStart, baseInstance: 0)
        }
    }
}

#if DEBUG
extension Renderer {
    /// `-obs-fail-render N` (Debug): the first N renderer builds fail, to see the stage's retry and its calm note (0293).
    nonisolated(unsafe) private static var forcedFailures = Launch.value("-obs-fail-render").flatMap(Int.init) ?? 0
    private static let failLock = NSLock()
    static func failForTest() -> Bool {
        failLock.lock(); defer { failLock.unlock() }
        guard forcedFailures > 0 else { return false }
        forcedFailures -= 1
        return true
    }
}
#endif

/// Pipelines through an MTLBinaryArchive in Caches (device only: the simulator can't build archives).
final class PipelineArchive {
    private let device: MTLDevice
    private var archive: MTLBinaryArchive?
    private let url: URL
    private var dirty = false
    static var cacheDir: URL? { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first }
    /// `name`: a second archive beside the renderer's (0310: Free Drive's world keeps its own, so the two never overwrite each other).
    init(device: MTLDevice, name: String = "") {
        self.device = device
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
        url = (PipelineArchive.cacheDir ?? FileManager.default.temporaryDirectory).appendingPathComponent("pipelines-v2-\(name.isEmpty ? "" : name + "-")\(build).metallib")
        #if targetEnvironment(simulator)
        archive = nil
        #else
        let d = MTLBinaryArchiveDescriptor()
        if FileManager.default.fileExists(atPath: url.path) { d.url = url }
        archive = (try? device.makeBinaryArchive(descriptor: d)) ?? (try? device.makeBinaryArchive(descriptor: MTLBinaryArchiveDescriptor()))
        #endif
    }
    /// A pipeline through the archive; if that fails (a damaged archive), the same pipeline compiled without it (0293).
    func pipeline(_ d: MTLRenderPipelineDescriptor, name: String = "") -> MTLRenderPipelineState? {
        if let a = archive { d.binaryArchives = [a]; if (try? a.addRenderPipelineFunctions(descriptor: d)) != nil { dirty = true } }
        do { return try PipelineStats.time { try device.makeRenderPipelineState(descriptor: d) } } catch {
            guard d.binaryArchives != nil else { Report.error(.shader, .shader, "pipeline \(name) failed: \((error as NSError).domain) \((error as NSError).code)"); return nil }
            Report.error(.shader, .shader, "pipeline \(name) failed through the archive: compiled without it")
            d.binaryArchives = nil
            archive = nil; dirty = false
            do { return try PipelineStats.time { try device.makeRenderPipelineState(descriptor: d) } } catch {
                Report.error(.shader, .shader, "pipeline \(name) failed: \((error as NSError).domain) \((error as NSError).code)"); return nil
            }
        }
    }
    func save() {
        guard dirty, let a = archive else { return }
        do { try a.serialize(to: url) } catch { Report.error(.shader, .error, "pipeline archive not saved: \((error as NSError).code)") }
    }
    /// Delete every pipeline archive in Caches: StageView's retry builds without a cache that may be what's damaged.
    static func purge() {
        guard let dir = cacheDir, let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for f in files where f.lastPathComponent.hasPrefix("pipelines-") && f.pathExtension == "metallib" { try? FileManager.default.removeItem(at: f) }
    }
}

extension Renderer {
    /// What this renderer holds on the GPU (0296, `-perf`'s Metal MB): the stage's meshes and textures, the targets, the
    /// shadow map and the rings. `seen` dedupes what renderers share. (The simulator's device reports no allocated size.)
    /// A resource's size: Metal's own where it says (a phone), else from its shape (the simulator reports 0): a buffer's length; a
    /// texture's texels × bytes a texel × samples × slices over its mips; nothing for memoryless (tile memory only).
    static func bytes(_ r: MTLResource) -> Int {
        if r.allocatedSize > 0 { return r.allocatedSize }
        if let b = r as? MTLBuffer { return b.length }
        guard let t = r as? MTLTexture, t.storageMode != .memoryless else { return 0 }
        let slices = (t.textureType == .typeCube ? 6 : 1) * max(1, t.arrayLength) * max(1, t.depth)
        if let bs = blockBytes(t.pixelFormat) {   // 0402: a block-compressed texture, a 4 × 4 block a 16 bytes at each level
            var n = 0, w = t.width, h = t.height
            for _ in 0..<max(1, t.mipmapLevelCount) { n += ((w + 3) / 4) * ((h + 3) / 4) * bs; w = max(1, w / 2); h = max(1, h / 2) }
            return n * slices
        }
        let bpp = bytesPerTexel(t.pixelFormat)
        var texels = 0, w = t.width, h = t.height
        for _ in 0..<max(1, t.mipmapLevelCount) { texels += w * h; w = max(1, w / 2); h = max(1, h / 2) }
        return texels * bpp * max(1, t.sampleCount) * slices
    }
    static func bytesPerTexel(_ f: MTLPixelFormat) -> Int {
        switch f {
        case .rgba16Float, .rgba16Unorm, .rg32Float: return 8
        case .depth16Unorm, .r16Float, .rg8Unorm, .r16Unorm: return 2
        case .r8Unorm, .a8Unorm: return 1
        case .rgba32Float: return 16
        default: return 4   // bgra8, rgba8 (sRGB or not), rg11b10Float, depth32Float, r32
        }
    }
    /// Bytes per 4 × 4 block of a block-compressed format (ASTC 4 × 4: 16), nil for an uncompressed one.
    static func blockBytes(_ f: MTLPixelFormat) -> Int? {
        switch f {
        case .astc_4x4_ldr, .astc_4x4_srgb, .astc_4x4_hdr: return 16
        default: return nil
        }
    }
    func residentBytes(seen: inout Set<ObjectIdentifier>) -> Int {
        var n = 0
        func add(_ r: MTLResource?) { guard let r, seen.insert(ObjectIdentifier(r)).inserted else { return }; n += Renderer.bytes(r) }
        func mesh(_ m: StageMesh) { add(m.vertices); add(m.indices) }
        let s = stage
        ([s.staticMesh, s.roadster] + s.parked + s.parts + s.wheels.flatMap { [$0.steerPart, $0.spinPart] } + openSpin).forEach(mesh)
        if let sw = s.sweep { [sw.beam, sw.head, sw.lens].forEach(mesh) }
        if let c = s.complex { mesh(c.mesh) }
        s.textures.forEach { add($0.texture) }
        add(s.env); add(s.wetMask)
        [msaa, depth, hdr, ldr, upscaled, depthRes, mirrorDepth, mirrorRaw, mirrorTex, bloomOut, shadowMap, dummy, dummyDepth].forEach(add)
        bloomChain.forEach(add)
        screen?.resources.forEach(add)
        (frames + mirrorFrames + plumes + sparkBufs + puffBufs + chipBufs + mistBufs + setSprayBufs + [lightsBuf, lampBuf, beaconBuf, glowBuf]).forEach(add)
        return n
    }
}

func smoothstepF(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
func translate(_ t: SIMD3<Float>) -> simd_float4x4 { var m = matrix_identity_float4x4; m.columns.3 = SIMD4(t, 1); return m }
func perspective(fovy: Float, aspect: Float, near: Float, far: Float) -> simd_float4x4 {
    let y = 1 / tan(fovy / 2), x = y / aspect, z = far / (near - far)
    return simd_float4x4(columns: (SIMD4(x, 0, 0, 0), SIMD4(0, y, 0, 0), SIMD4(0, 0, z, -1), SIMD4(0, 0, z * near, 0)))
}
func ortho(_ l: Float, _ r: Float, _ b: Float, _ t: Float, _ n: Float, _ f: Float) -> simd_float4x4 {
    simd_float4x4(columns: (SIMD4(2 / (r - l), 0, 0, 0), SIMD4(0, 2 / (t - b), 0, 0), SIMD4(0, 0, 1 / (n - f), 0),
                            SIMD4((l + r) / (l - r), (t + b) / (b - t), n / (n - f), 1)))
}
func lookAt(eye: SIMD3<Float>, target: SIMD3<Float>, up: SIMD3<Float>) -> simd_float4x4 {
    let f = simd_normalize(target - eye), s = simd_normalize(simd_cross(f, up)), u = simd_cross(s, f)
    return simd_float4x4(columns: (SIMD4(s.x, u.x, -f.x, 0), SIMD4(s.y, u.y, -f.y, 0), SIMD4(s.z, u.z, -f.z, 0),
                                   SIMD4(-simd_dot(s, eye), -simd_dot(u, eye), simd_dot(f, eye), 1)))
}

/// 0432 x 0410: the screen-space passes' history (the own TAA, the AO's accumulation, MetalFX's temporal state) starts over when
/// the stage view says so: a resize (a fold, a rotation), a renderer swap or a return from off screen. A governor scale change
/// is a new render size, which ScreenSpace.ensure already treats as a cut.
extension Renderer: TemporalHistory {
    func resetHistory(_ why: HistoryReset) { screen?.invalidate() }
}
