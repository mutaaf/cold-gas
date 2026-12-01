// The temporal pipeline and the screen-space light (0410–0419; ScreenSpace.metal has the passes, docs/NATIVE-FREEDRIVE.md §11
// the design and the numbers). The renderer owns one; it jitters Real's lens, keeps last frame's matrices, makes the motion
// vectors and the reactive mask, resolves the frames (MetalFX's temporal scaler on a phone that has it, else its own TAA),
// and adds ambient occlusion, contact shadows and screen-space reflections to the HDR frame. Render-only: nothing here reaches
// the sim, a log or a score. Nothing is allocated per frame (the object list keeps its capacity).
import Metal
#if canImport(MetalFX) && !targetEnvironment(simulator)
import MetalFX
#endif
import simd
import ColdGasQuality

/// What the one quality governor (Track D, QualityCenter → RenderQualityFeed) turns, read by the renderer at each frame's start. Set it on the main
/// thread; a stale read costs one frame. `-gpu-skip taa,ao,contact,ssr` turns the same off for a bench's attribution.
struct RenderQuality: Equatable {
    /// The render scale (of the display's pixels) the governor set (0432: QualityCenter); informational, the renderer reads the knobs.
    var renderScale: Float?
    /// Real's jitter and temporal resolve (MetalFX's temporal scaler, or the own TAA). Off: MSAA and the spatial scaler alone.
    var temporal = true
    /// Ground-truth-ish AO at half size, temporally accumulated (Real and Anime).
    var ao = true
    /// The key light's screen-space contact shadows (with the AO pass; nothing without it).
    var contactShadows = true
    /// Screen-space reflections on Free Drive's water and wet ground (Real and Anime).
    var ssr = true
    /// Everything on (the default), and the cheapest set that still looks finished (what a hot phone falls back to).
    static let full = RenderQuality()
    static let lean = RenderQuality(renderScale: nil, temporal: true, ao: false, contactShadows: false, ssr: false)
    nonisolated(unsafe) static var current = RenderQuality.full
}

extension RenderQuality {
    /// What the one governor's knobs allow (0432): AO and the contact shadows with `.ambientOcclusion`, SSR with
    /// `.reflections`; the temporal resolve stays on until the bottom rungs (density 0.5: the last rung, or a critical phone).
    /// The scale is the knobs' (the renderer reads `knobs.renderScale` itself; it's here so a reader sees the whole state).
    init(_ k: QualityKnobs) {
        self.init(renderScale: k.renderScale, temporal: k.density > 0.5, ao: k.effects.contains(.ambientOcclusion),
                  contactShadows: k.effects.contains(.ambientOcclusion), ssr: k.effects.contains(.reflections))
    }
}
/// Hands the governor's knobs to `RenderQuality.current` when they change (never per frame).
final class RenderQualityFeed: QualityConsumer {
    static let shared = RenderQualityFeed()
    func apply(_ knobs: QualityKnobs) { RenderQuality.current = RenderQuality(knobs) }
}

/// ScreenSpace.metal's TemporalU, field for field.
struct TemporalU {
    var curVP = matrix_identity_float4x4, prevVP = matrix_identity_float4x4, invVP = matrix_identity_float4x4, view = matrix_identity_float4x4
    var size = SIMD4<Float>(), jitter = SIMD4<Float>(), keyView = SIMD4<Float>(), ao = SIMD4<Float>(), ssr = SIMD4<Float>(), eye = SIMD4<Float>()
    var debug = SIMD4<Float>()
}
struct VelObj { var model = matrix_identity_float4x4, prevModel = matrix_identity_float4x4 }

final class ScreenSpace {
    static let velocityFormat = MTLPixelFormat.rg16Float, reactiveFormat = MTLPixelFormat.r8Unorm
    static let aoFormat = MTLPixelFormat.rg8Unorm, ssrFormat = MTLPixelFormat.rgba16Float
    /// Halton (2, 3), 8 phases, centred: the jitter's sub-pixel offsets (render pixels).
    static let halton: [SIMD2<Float>] = (1...8).map { i in
        func h(_ i: Int, _ b: Int) -> Float { var f: Float = 1, r: Float = 0, i = i; while i > 0 { f /= Float(b); r += f * Float(i % b); i /= b }; return r }
        return SIMD2(h(i, 2) - 0.5, h(i, 3) - 0.5)
    }

    private let device: MTLDevice
    let motionPipe, velocityPipe, taaPipe, aoPipe, aoAccumPipe, ssrPipe, composeMul, composeAdd: MTLRenderPipelineState
    /// The reactive mask's pipelines, one per effect's vertex function (its own footprint).
    let reactPlume, reactSpark, reactSoft, reactPuff, reactSpray: MTLRenderPipelineState
    let dsTest: MTLDepthStencilState
    private(set) var velocity, reactive, aoRaw, ssrTex: MTLTexture?
    private var history: [MTLTexture] = [], aoHist: [MTLTexture] = []
    private var hi = 0, ahi = 0
    private var size = (0, 0)

    // The frame's state.
    private(set) var u = TemporalU()
    private(set) var frameIndex = 0
    private var prevVP: simd_float4x4?, prevOrigin = SIMD3<Double>(), prevEye = SIMD3<Float>(), prevFwd = SIMD3<Float>()
    /// Last frame's render space into this one's (a drive's floating origin moved: everything was `shift` further along).
    private var unshift = matrix_identity_float4x4
    /// History is void this frame (a cut, a new size, a mode or posture change): the resolve shows this frame alone.
    private(set) var reset = true
    private var forceReset = true
    /// Last frame's and this frame's moving draws (mesh, its nth draw this frame, model): the objects pass's previous matrices.
    private var prevModels: [(ObjectIdentifier, Int, simd_float4x4)] = [], curModels: [(ObjectIdentifier, Int, simd_float4x4)] = []
    /// `-mfx-temporal`: MetalFX's temporal scaler (0411) where the phone has it. Off by default: it has never run on a phone, so
    /// Real resolves with the own TAA, then the spatial scaler, until a phone run verifies it (docs/NATIVE-FREEDRIVE.md §11).
    static let mfxTemporalOn = Launch.args.contains("-mfx-temporal")
    /// `-mfx-jitter-sign -1|1`: MetalFX's jitter convention, flippable on a device without a rebuild (docs §11).
    static let mfxJitterSign: Float = Launch.value("-mfx-jitter-sign").flatMap(Float.init) ?? -1
    /// `-ss-debug ao|ssr|motion|reactive`: the compose pass shows that buffer instead of the frame (shots of the passes' work).
    static let debugView: Float = ["ao": 1, "ssr": 2, "motion": 3, "reactive": 4][Launch.value("-ss-debug") ?? ""] ?? 0

    init?(device: MTLDevice, library lib: MTLLibrary, archive: PipelineArchive, hdr: MTLPixelFormat, ldr: MTLPixelFormat, depth: MTLPixelFormat) {
        self.device = device
        /// `blend`: 1 multiply (dst × src), 2 add (dst + src).
        func pipe(_ v: String, _ f: String, _ colors: [(MTLPixelFormat, MTLColorWriteMask)], depthFmt: MTLPixelFormat? = nil, vd: MTLVertexDescriptor? = nil, blend: Int = 0) -> MTLRenderPipelineState? {
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = lib.makeFunction(name: v); d.fragmentFunction = lib.makeFunction(name: f)
            guard d.vertexFunction != nil, d.fragmentFunction != nil else { Report.error(.shader, .shader, "screen-space \(v) \(f): missing from the library"); return nil }
            for (i, c) in colors.enumerated() { d.colorAttachments[i].pixelFormat = c.0; d.colorAttachments[i].writeMask = c.1 }
            if blend > 0, let a = d.colorAttachments[0] {
                a.isBlendingEnabled = true
                a.sourceRGBBlendFactor = blend == 1 ? .zero : .one; a.destinationRGBBlendFactor = blend == 1 ? .sourceColor : .one
                a.sourceAlphaBlendFactor = .zero; a.destinationAlphaBlendFactor = .one
            }
            if let depthFmt { d.depthAttachmentPixelFormat = depthFmt }
            d.vertexDescriptor = vd
            return archive.pipeline(d, name: f)
        }
        let vd = MTLVertexDescriptor()
        vd.attributes[0].format = .float3; vd.attributes[0].offset = 0; vd.attributes[0].bufferIndex = 0
        vd.layouts[0].stride = 44
        let mv: [(MTLPixelFormat, MTLColorWriteMask)] = [(ScreenSpace.velocityFormat, .all), (ScreenSpace.reactiveFormat, .all)]
        let velOnly: [(MTLPixelFormat, MTLColorWriteMask)] = [(ScreenSpace.velocityFormat, .all), (ScreenSpace.reactiveFormat, [])]
        let reactOnly: [(MTLPixelFormat, MTLColorWriteMask)] = [(ScreenSpace.velocityFormat, []), (ScreenSpace.reactiveFormat, .all)]
        guard let m = pipe("cg_post_vertex", "cg_motion_fragment", mv),
              let v = pipe("cg_velocity_vertex", "cg_velocity_fragment", velOnly, depthFmt: depth, vd: vd),
              let t = pipe("cg_post_vertex", "cg_taa_fragment", [(ldr, .all)]),
              let a = pipe("cg_post_vertex", "cg_ao_fragment", [(ScreenSpace.aoFormat, .all)]),
              let aa = pipe("cg_post_vertex", "cg_ao_accum_fragment", [(ScreenSpace.aoFormat, .all)]),
              let s = pipe("cg_post_vertex", "cg_ssr_fragment", [(ScreenSpace.ssrFormat, .all)]),
              let cm = pipe("cg_post_vertex", "cg_screenlight_mul_fragment", [(hdr, .all)], blend: 1),
              let ca = pipe("cg_post_vertex", "cg_screenlight_add_fragment", [(hdr, .all)], blend: 2),
              let rp = pipe("cg_plume_vertex", "cg_reactive_fragment", reactOnly, depthFmt: depth),
              let rs = pipe("cg_spark_vertex", "cg_reactive_fragment", reactOnly, depthFmt: depth),
              let rf = pipe("cg_soft_vertex", "cg_reactive_fragment", reactOnly, depthFmt: depth),
              let ru = pipe("cg_puff_vertex", "cg_reactive_fragment", reactOnly, depthFmt: depth),
              let ry = pipe("cg_setspray_vertex", "cg_reactive_fragment", reactOnly, depthFmt: depth) else { return nil }
        motionPipe = m; velocityPipe = v; taaPipe = t; aoPipe = a; aoAccumPipe = aa; ssrPipe = s; composeMul = cm; composeAdd = ca
        reactPlume = rp; reactSpark = rs; reactSoft = rf; reactPuff = ru; reactSpray = ry
        let dd = MTLDepthStencilDescriptor(); dd.isDepthWriteEnabled = false; dd.depthCompareFunction = .lessEqual
        guard let ds = device.makeDepthStencilState(descriptor: dd) else { return nil }
        dsTest = ds
        prevModels.reserveCapacity(96); curModels.reserveCapacity(96)
    }

    /// The targets at the render size (made again only when it changes); what the frame doesn't use is let go.
    func ensure(w: Int, h: Int, taa: Bool, ao: Bool, ssr: Bool, ldr: MTLPixelFormat) {
        func tex(_ f: MTLPixelFormat, _ w: Int, _ h: Int) -> MTLTexture? {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: max(1, w), height: max(1, h), mipmapped: false)
            d.usage = [.renderTarget, .shaderRead]; d.storageMode = .private
            return device.makeTexture(descriptor: d)
        }
        if size != (w, h) { release(); size = (w, h); forceReset = true }
        let hw = (w + 1) / 2, hh = (h + 1) / 2
        if velocity == nil { velocity = tex(ScreenSpace.velocityFormat, w, h); reactive = tex(ScreenSpace.reactiveFormat, w, h) }
        if taa && history.isEmpty { history = (0..<2).compactMap { _ in tex(ldr, w, h) }; forceReset = true }
        else if !taa && !history.isEmpty { history = [] }
        if ao && aoRaw == nil { aoRaw = tex(ScreenSpace.aoFormat, hw, hh); aoHist = (0..<2).compactMap { _ in tex(ScreenSpace.aoFormat, hw, hh) }; forceReset = true }
        else if !ao && aoRaw != nil { aoRaw = nil; aoHist = [] }
        if ssr && ssrTex == nil { ssrTex = tex(ScreenSpace.ssrFormat, hw, hh) } else if !ssr { ssrTex = nil }
    }
    func release() {
        velocity = nil; reactive = nil; aoRaw = nil; ssrTex = nil; history = []; aoHist = []
        size = (0, 0); prevVP = nil; forceReset = true
    }
    /// Void the history on the next frame (a new run, a mode, a look or a posture).
    func invalidate() { forceReset = true }

    /// This frame's jitter (render pixels), or zero.
    func jitter(on: Bool) -> SIMD2<Float> { on ? ScreenSpace.halton[frameIndex % ScreenSpace.halton.count] : .zero }
    /// The jittered view-projection: clip.xy moved by the jitter, in pixels (y down), times w.
    static func jittered(_ vp: simd_float4x4, by j: SIMD2<Float>, size: (Int, Int)) -> simd_float4x4 {
        guard j != .zero else { return vp }
        var t = matrix_identity_float4x4   // as Renderer.snap: clip.xy += (dx, dy) · clip.w
        t.columns.3 = SIMD4(2 * j.x / Float(max(1, size.0)), -2 * j.y / Float(max(1, size.1)), 0, 1)
        return t * vp
    }

    /// The frame begins: last frame's lens into this frame's render space, a cut seen and the uniform filled.
    func begin(vp: simd_float4x4, jitteredVP: simd_float4x4, view: simd_float4x4, eye: SIMD3<Float>, origin: SIMD3<Double>, jitter j: SIMD2<Float>,
               size: (Int, Int), key: SIMD3<Float>, look: Look, ao: Bool, contact: Bool, ssr: Bool, far: Float) {
        let shift = SIMD3<Float>(origin - prevOrigin)   // a point here was at p + shift in last frame's render space
        let fwd = -SIMD3(view.columns.0.z, view.columns.1.z, view.columns.2.z)
        var cut = forceReset || prevVP == nil
        if !cut {
            let moved = simd_length(eye + shift - prevEye), turned = simd_dot(fwd, prevFwd)
            if moved > 6 || turned < 0.94 { cut = true }   // a director's cut, a replay's, a mode's: never a smooth move
        }
        reset = cut; forceReset = false
        unshift = translate(-shift)
        u.curVP = vp
        u.prevVP = cut ? vp : (prevVP ?? vp) * translate(shift)
        u.invVP = jitteredVP.inverse
        u.view = view
        u.size = SIMD4(Float(size.0), Float(size.1), 1 / Float(max(1, size.0)), 1 / Float(max(1, size.1)))
        u.jitter = SIMD4(j.x, j.y, Float(frameIndex % 64), cut ? 1 : 0)
        let kv = view * SIMD4(simd_normalize(key), 0)
        u.keyView = SIMD4(simd_normalize(SIMD3(kv.x, kv.y, kv.z)), ao && contact && look != .pixel ? 1 : 0)
        u.ao = SIMD4(1.0, ao ? (look == .anime ? 1 : 0.85) : 0, 64, look.code)
        u.ssr = SIMD4(ssr ? 1 : 0, 90, 1, look.code)
        u.eye = SIMD4(eye, far)
        u.debug.x = ScreenSpace.debugView
        prevVP = vp; prevOrigin = origin; prevEye = eye; prevFwd = fwd
        frameIndex &+= 1
        swap(&prevModels, &curModels); curModels.removeAll(keepingCapacity: true)
    }
    /// A moving draw's previous model matrix (its mesh's nth draw this frame), and this one remembered for the next.
    func prevModel(_ mesh: ObjectIdentifier, _ model: simd_float4x4) -> simd_float4x4 {
        var nth = 0
        for e in curModels where e.0 == mesh { nth += 1 }
        curModels.append((mesh, nth, model))
        if reset { return model }
        for e in prevModels where e.0 == mesh && e.1 == nth { return unshift * e.2 }
        return model
    }

    // --- passes -----------------------------------------------------------------------------------------------------------
    /// Motion from the depth (every pixel), then the moving draws and the effects' reactive footprints over it.
    func encodeMotion(_ cmd: MTLCommandBuffer, depth: MTLTexture, frame: MTLBuffer, objects: (MTLRenderCommandEncoder) -> Void) {
        guard let velocity, let reactive else { return }
        let a = MTLRenderPassDescriptor()
        a.colorAttachments[0].texture = velocity; a.colorAttachments[0].loadAction = .dontCare; a.colorAttachments[0].storeAction = .store
        a.colorAttachments[1].texture = reactive; a.colorAttachments[1].loadAction = .dontCare; a.colorAttachments[1].storeAction = .store
        if let e = cmd.pass(a, "motion") {
            e.setRenderPipelineState(motionPipe); e.setFragmentTexture(depth, index: 0)
            e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
            e.tris(3); e.endEncoding()
        }
        let b = MTLRenderPassDescriptor()
        b.colorAttachments[0].texture = velocity; b.colorAttachments[0].loadAction = .load; b.colorAttachments[0].storeAction = .store
        b.colorAttachments[1].texture = reactive; b.colorAttachments[1].loadAction = .load; b.colorAttachments[1].storeAction = .store
        b.depthAttachment.texture = depth; b.depthAttachment.loadAction = .load; b.depthAttachment.storeAction = .store
        if let e = cmd.pass(b, "motion") {
            e.setDepthStencilState(dsTest); e.setCullMode(.none)
            e.setVertexBuffer(frame, offset: 0, index: 1)
            e.setVertexBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3); e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
            objects(e)
            e.endEncoding()
        }
    }
    /// AO and contact shadows at half size, then accumulated with last frames'.
    func encodeAO(_ cmd: MTLCommandBuffer, depth: MTLTexture, frame: MTLBuffer) {
        guard let aoRaw, aoHist.count == 2, let velocity else { return }
        let a = MTLRenderPassDescriptor()
        a.colorAttachments[0].texture = aoRaw; a.colorAttachments[0].loadAction = .dontCare; a.colorAttachments[0].storeAction = .store
        if let e = cmd.pass(a, "ao") {
            e.setRenderPipelineState(aoPipe); e.setFragmentTexture(depth, index: 0)
            e.setFragmentBuffer(frame, offset: 0, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
            e.tris(3); e.endEncoding()
        }
        let out = aoHist[ahi ^ 1], prev = aoHist[ahi]
        let b = MTLRenderPassDescriptor()
        b.colorAttachments[0].texture = out; b.colorAttachments[0].loadAction = .dontCare; b.colorAttachments[0].storeAction = .store
        if let e = cmd.pass(b, "ao") {
            e.setRenderPipelineState(aoAccumPipe)
            e.setFragmentTexture(aoRaw, index: 0); e.setFragmentTexture(prev, index: 1); e.setFragmentTexture(velocity, index: 2); e.setFragmentTexture(depth, index: 3)
            e.setFragmentBuffer(frame, offset: 0, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
            e.tris(3); e.endEncoding()
        }
        ahi ^= 1
    }
    /// Reflections traced at half size against this frame's HDR (Free Drive: the land's surface says where it's wet).
    func encodeSSR(_ cmd: MTLCommandBuffer, depth: MTLTexture, hdr: MTLTexture, frame: MTLBuffer, bindLand: (MTLRenderCommandEncoder) -> Void) {
        guard let ssrTex else { return }
        let a = MTLRenderPassDescriptor()
        a.colorAttachments[0].texture = ssrTex; a.colorAttachments[0].loadAction = .dontCare; a.colorAttachments[0].storeAction = .store
        if let e = cmd.pass(a, "ssr") {
            e.setRenderPipelineState(ssrPipe); e.setFragmentTexture(depth, index: 0); e.setFragmentTexture(hdr, index: 1)
            e.setFragmentBuffer(frame, offset: 0, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
            bindLand(e)
            e.tris(3); e.endEncoding()
        }
    }
    /// AO, contact shadows and reflections into the HDR frame: one pass, a multiply then an add (tile memory, no copy).
    func encodeCompose(_ cmd: MTLCommandBuffer, hdr: MTLTexture, depth: MTLTexture, frame: MTLBuffer, dummy: MTLTexture, ssrOn: Bool) {
        var cu = u
        if aoHist.count != 2 { cu.ao.y = 0; cu.keyView.w = 0 }
        if !ssrOn { cu.ssr.x = 0 }
        let a = MTLRenderPassDescriptor()
        a.colorAttachments[0].texture = hdr; a.colorAttachments[0].loadAction = .load; a.colorAttachments[0].storeAction = .store
        if let e = cmd.pass(a, "compose") {
            e.setFragmentTexture(aoHist.count == 2 ? aoHist[ahi] : dummy, index: 0); e.setFragmentTexture(ssrOn ? (ssrTex ?? dummy) : dummy, index: 1)
            e.setFragmentTexture(depth, index: 2); e.setFragmentTexture(velocity ?? dummy, index: 3); e.setFragmentTexture(reactive ?? dummy, index: 4)
            e.setFragmentBuffer(frame, offset: 0, index: 1); e.setFragmentBytes(&cu, length: MemoryLayout<TemporalU>.stride, index: 3)
            e.setRenderPipelineState(composeMul); e.tris(3)
            if cu.ssr.x > 0.5 || cu.debug.x > 0.5 { e.setRenderPipelineState(composeAdd); e.tris(3) }
            e.endEncoding()
        }
    }
    /// The own TAA: this frame (jittered, tone-mapped) and the history into the next history; returns it (what's shown).
    func encodeTAA(_ cmd: MTLCommandBuffer, ldr: MTLTexture, depth: MTLTexture) -> MTLTexture? {
        guard history.count == 2, let velocity, let reactive else { return nil }
        let out = history[hi ^ 1], prev = history[hi]
        let a = MTLRenderPassDescriptor()
        a.colorAttachments[0].texture = out; a.colorAttachments[0].loadAction = .dontCare; a.colorAttachments[0].storeAction = .store
        guard let e = cmd.pass(a, "taa") else { return nil }
        e.setRenderPipelineState(taaPipe)
        e.setFragmentTexture(ldr, index: 0); e.setFragmentTexture(prev, index: 1); e.setFragmentTexture(velocity, index: 2)
        e.setFragmentTexture(reactive, index: 3); e.setFragmentTexture(depth, index: 4)
        e.setFragmentBytes(&u, length: MemoryLayout<TemporalU>.stride, index: 3)
        e.tris(3); e.endEncoding()
        hi ^= 1
        return out
    }

    /// What it holds on the GPU (the perf line's Metal MB).
    var resources: [MTLResource?] { [velocity, reactive, aoRaw, ssrTex] + history + aoHist }
}
