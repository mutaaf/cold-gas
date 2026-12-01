// The 3D stage: a CAMetalLayer-backed view driven by a CAMetalDisplayLink at up to 120 Hz (ProMotion needs
// CADisableMinimumFrameDurationOnPhone in Info.plist). The renderer is built off the main thread; the link
// starts only once every pipeline exists, so the first frame compiles nothing. A size change is applied at
// the start of the next frame, never between a draw and its presentation (LESSONS 0044: a black frame), and only once it
// has settled (0430, DrawableSettler: a fold passes through sizes no pose has). Nothing is drawn off screen (0434): the link
// pauses in the background, while the app is inactive (Control Center, a call's banner, the app switcher) and while the view
// has no window or is hidden; going to the background lets go of the frame-sized targets.
import UIKit
import QuartzCore
import Metal
import ColdGasLayout
import ColdGasQuality

final class StageView: UIView, CAMetalDisplayLinkDelegate {
    override class var layerClass: AnyClass { CAMetalLayer.self }
    private var metal: CAMetalLayer { layer as! CAMetalLayer }
    private(set) var renderer: Renderer?
    private var link: CAMetalDisplayLink?
    private var start = CACurrentMediaTime()
    private var stats = FrameStats()
    /// The drawable the layout wants (pixels), applied by the settler at the top of a frame (0430).
    private var wantSize = PixelSize(w: 0, h: 0)
    private var settler = DrawableSettler()
    /// The next frame applies the wanted size at once (back from the background: no stretched frame on the way in).
    private var forceSize = false
    /// Why the link is paused, if it is (0434).
    private var offscreen = (background: false, inactive: false)
    private var pausedWhy = ""
    /// The last presentation target, for the hitch signpost (0436).
    private var lastTarget: CFTimeInterval = 0
    #if DEBUG
    /// `-pose-cycle` (0430): the frame times between resizes, per posture.
    private var poseMeter = PoseMeter()
    #endif
    private var bench: Bench?
    /// `-perf` (0296, PerfProbe.swift): the window measured, when the first frame was drawn, and whether it has reported.
    private var perfBench: Bench?
    private var firstFrameAt: CFTimeInterval = 0, perfDone = false
    private var lastFrame: CFTimeInterval = 0
    #if DEBUG
    /// `-timescale ground,air` (Debug): the whole app on a slowed clock, so a screenshot's few seconds catch each camera shot.
    private let timescales = Launch.value("-timescale")?.split(separator: ",").compactMap { Double($0) } ?? []
    private var debugClock = 0.0
    #endif
    /// What the screens over the scene leave the camera: rebuilt when the layout or the control scheme changes.
    private var cameraLayout: (rows: Bool, scene: CGRect, controls: CGRect, safeTop: CGFloat)?
    private var framing = CameraFraming(), framingThumb: Bool?, framingRev = -1
    func setCameraLayout(rows: Bool, scene: CGRect, controls: CGRect, safeTop: CGFloat) { cameraLayout = (rows, scene, controls, safeTop); framingThumb = nil }

    override init(frame: CGRect) {
        super.init(frame: frame)
        guard let device = MTLCreateSystemDefaultDevice() else { return }
        metal.device = device
        metal.pixelFormat = Renderer.drawableFormat
        #if targetEnvironment(simulator)
        metal.framebufferOnly = true
        #else
        metal.framebufferOnly = false   // 0297: MetalFX upscales straight into the drawable (Renderer), no copy pass after it
        #endif
        metal.maximumDrawableCount = 3
        isOpaque = true
        self.device = device
        if PerfProbe.on { PerfProbe.watchMainThread() }
        // `-replay <vector>`: a recorded run looping (the shots and the bench); otherwise the game sets the stage.
        if let which = Launch.value("-replay") { load(course: nil, vector: which) }

        // No GPU work off screen (iOS kills an app that encodes in the background); the run pauses as it loses the screen.
        // Heat and Low Power Mode go to the one governor (QualityCenter observes them itself).
        MainActor.assumeIsolated { QualityCenter.shared.add(RenderQualityFeed.shared) }   // 0419 x 0432: B's passes follow its knobs
        // Inactive (Control Center, a banner, the app switcher): the link pauses and the frame's own targets are volatile (0405:
        // iOS may take that memory back without asking; nothing is rebuilt on return). In the background they're released
        // outright (0434: the idle renderers too), and the first frame back remakes them.
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.offscreen.background = true; self?.updateRunning(); self?.releaseForBackground() }
        nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.offscreen.background = false; self?.updateRunning() }
        nc.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { Game.shared.resignActive() }
            self?.offscreen.inactive = true; self?.updateRunning()
            if let r = self?.renderer { let mb = Double(r.targetsVolatile(true)) / 1048576; if PerfProbe.on || Launch.bench { print(String(format: "MEMORY inactive: %.1f MB of frame targets volatile", mb)) } }
        }
        nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.renderer?.targetsVolatile(false)
            self?.offscreen.inactive = false; self?.updateRunning()
        }
        nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in self?.shed() }
    }
    required init?(coder: NSCoder) { nil }
    private var device: MTLDevice?
    /// One renderer per course, built once off the main thread (the binary archive makes the pipelines ≈20 ms) and kept.
    private var renderers: [String: Renderer] = [:]
    private var loading: String?
    /// Every kept renderer's GPU bytes (0296, `-perf`).
    private func residentBytes() -> Int { var seen = Set<ObjectIdentifier>(); return renderers.values.reduce(0) { $0 + $1.residentBytes(seen: &seen) } }

    /// Draw `course` with `track` (a live run, or a recorded run looping). The course's renderer is built on first use.
    func load(course: String, track: Replay?) {
        if let r = renderers[course] { show(r); r.setTrack(track); startLinkIfNeeded(); return }
        build(course) { [weak self] r in
            r.setTrack(track)
            self?.show(r)
            self?.startLinkIfNeeded()
        }
    }
    /// Draw `r` from the next frame; the renderer it replaces lets go of its targets, its track and its dents (0299, Renderer.idle).
    private func show(_ r: Renderer) {
        if let old = renderer, old !== r { old.idle(); (r as AnyObject as? TemporalHistory)?.resetHistory(.resume) }
        renderer = r
        MainActor.assumeIsolated { QualityCenter.shared.timing = r.timing }   // 0400 x 0432: the drawn renderer's pass timers
    }
    /// Start building `course`'s renderer if it isn't built or building (0302): the title's flight then overlaps the build.
    func prepare(course: String) { if renderers[course] == nil && pendingBuilds[course] == nil { build(course) { _ in } } }
    private func load(course: String?, vector: String) {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let replay = Replay(runVector: vector)
            if let rp = replay { print(String(format: "REPLAY %@ flown by the Swift sim in %.0f ms: %.1f %@", vector, rp.flownMs, rp.score, rp.verdict)) }
            DispatchQueue.main.async { self?.load(course: replay?.course ?? course ?? "show", track: replay) }
        }
    }
    private var pendingBuilds: [String: [(Renderer) -> Void]] = [:]
    /// The last ask that couldn't be drawn (0293): the title's note retries it.
    private var failedAsk: (course: String, then: (Renderer) -> Void)?
    private func build(_ course: String, retry: Bool = false, then: @escaping (Renderer) -> Void) {
        if pendingBuilds[course] != nil { pendingBuilds[course, default: []].append(then); return }
        pendingBuilds[course] = [then]
        guard let device else {
            pendingBuilds[course] = nil
            Report.error(.render, .error, "no Metal device")
            MainActor.assumeIsolated { Game.shared.notice = StageView.cantDraw }
            return
        }
        let sign = Signs.poster.beginInterval("stage", id: Signs.poster.makeSignpostID(), "\(course, privacy: .public)")   // 0300
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            // 0293: a renderer that can't be built is tried once more without the pipeline cache (the damaged-cache case).
            var r = Renderer(device: device, course: course, replay: nil)
            var retried = false
            if r == nil && !retry {
                PipelineArchive.purge()
                retried = true
                r = Renderer(device: device, course: course, replay: nil)
            }
            Signs.poster.endInterval("stage", sign, "\(r == nil ? "failed" : retried ? "retried" : "built", privacy: .public)")
            DispatchQueue.main.async {
                guard let self else { return }
                let waiting = self.pendingBuilds.removeValue(forKey: course) ?? []
                if retried || retry { Report.recovered(.webgl, ok: r != nil) }
                guard let r else {
                    print("RENDERER failed for \(course)")
                    if let last = waiting.last { self.failedAsk = (course, last) }
                    MainActor.assumeIsolated { Game.shared.notice = StageView.cantDraw }
                    return
                }
                self.renderers[course] = r
                // A later build that worked (the tap, or the next course) takes the "couldn't be drawn" note away.
                if self.failedAsk?.course == course { self.failedAsk = nil }
                MainActor.assumeIsolated { if Game.shared.notice?.action == .retryStage { Game.shared.notice = nil } }
                print(String(format: "PIPELINES built for %@ in %.1f ms (binary archive), %d lights; the stage loaded beside them in %.1f ms, %.1f ms waited for", course, r.launchCompileMs, r.nLights, r.stageLoadMs, r.stageWaitMs))
                for w in waiting.suffix(1) { w(r) }   // only the latest ask for this course draws
            }
        }
    }
    static let cantDraw = Notice(text: "The stage couldn\u{2019}t be drawn on this iPhone. Tap to try again.", action: .retryStage, seconds: nil)
    /// The note's tap: build the stage that failed again.
    func retryFailedBuild() {
        guard let ask = failedAsk else { return }
        failedAsk = nil
        build(ask.course, retry: true, then: ask.then)
    }
    /// A memory warning (0293): every renderer but the one drawing goes (one is rebuilt on demand from the archive, ≈20 ms).
    private func shed() {
        let before = renderers.count
        renderers = renderers.filter { $0.value === renderer }
        if before > renderers.count { print("MEMORY warning: dropped \(before - renderers.count) idle renderer(s)") }
        if link?.isPaused ?? true { renderer?.releaseTargets() }   // 0434: off screen, the drawn one's targets go too
        Signs.event("memory-warning", "\(before - renderers.count) renderers")
    }

    // --- Off screen (0434) ---------------------------------------------------------------------------
    /// The link runs only while the stage can be seen: a window, not hidden, the app active and in the foreground.
    private func updateRunning() {
        guard let l = link else { return }
        let run = window != nil && !isHidden && !offscreen.background && !offscreen.inactive
        let why = "\(offscreen.background ? " background" : "")\(offscreen.inactive ? " inactive" : "")\(window == nil ? " no-window" : "")\(isHidden ? " hidden" : "")"
        if run == !l.isPaused {
            if !run && why != pausedWhy { pausedWhy = why; print("STAGE paused\(why)") }
            return
        }
        pausedWhy = why
        l.isPaused = !run
        if run {
            lastFrame = 0; lastTarget = 0
            forceSize = true
            (renderer as AnyObject as? TemporalHistory)?.resetHistory(.resume)
        } else {
            MainActor.assumeIsolated { PerfCenter.shared.paused() }
        }
        print("STAGE \(run ? "drawing" : "paused")\(why)")
        Signs.event("stage", run ? "drawing" : "paused")
    }
    override func didMoveToWindow() { super.didMoveToWindow(); updateRunning() }
    override var isHidden: Bool { didSet { if isHidden != oldValue { updateRunning() } } }
    /// In the background (0434): the idle renderers and the drawn one's frame-sized targets go, so iOS keeps the app longer.
    /// They come back on the first frame (the pipelines, the meshes and the archive stay, so it's a few ms, once).
    private func releaseForBackground() {
        let before = PerfCenter.footprint() ?? 0, gpuBefore = residentBytes()
        let n = renderers.count
        renderers = renderers.filter { $0.value === renderer }
        renderer?.releaseTargets()
        let gpuAfter = residentBytes()
        // A moment of background time so the frames in flight finish and their targets really go before iOS suspends the
        // app (a main-queue timer alone wouldn't fire until it came back).
        var task = UIBackgroundTaskIdentifier.invalid
        task = UIApplication.shared.beginBackgroundTask(withName: "release-gpu") { UIApplication.shared.endBackgroundTask(task) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            let after = PerfCenter.footprint() ?? 0
            print(String(format: "MEMORY background: footprint %.0f MB → %.0f MB, Metal %.0f MB → %.0f MB (%d idle renderer(s) dropped, targets released)",
                         Double(before) / 1e6, Double(after) / 1e6, Double(gpuBefore) / 1e6, Double(gpuAfter) / 1e6, max(0, n - 1)))
            UIApplication.shared.endBackgroundTask(task)
        }
    }
    private func startLinkIfNeeded() { if link == nil { startLink() } }
    /// One fixed rate (0280): the governor's cadence, min = max, so every frame is shown for the same time (a 60–120 range
    /// let a frame that missed 120's deadline show for 16.7 ms between 8.3 ms ones: the judder).
    private static func range(_ hz: Int) -> CAFrameRateRange { let f = Float(hz); return CAFrameRateRange(minimum: f, maximum: f, preferred: f) }
    private var linkCadence = 120
    /// The tools (the turntable bench, a recorded run's shots, the haptics demo) draw at the governor's cadence, uncapped.
    private static let capped = !(Launch.bench && !Launch.freedrive) && Launch.value("-replay") == nil && !Launch.args.contains("-haptics")
    /// Free Drive's bench starts once the world near the car is built (Game.startDrive's `-bench`).
    func startBench(seconds: Double) { if bench == nil { bench = Bench(seconds: seconds) } }

    override func layoutSubviews() {
        super.layoutSubviews()
        let scale = window?.screen.nativeScale ?? UIScreen.main.nativeScale
        wantSize = PixelSize(w: Int((bounds.width * scale).rounded()), h: Int((bounds.height * scale).rounded()))
        metal.contentsScale = scale
    }

    private func startLink() {
        let l = CAMetalDisplayLink(metalLayer: metal)
        l.preferredFrameRateRange = StageView.range(renderer?.cadence ?? 120)
        linkCadence = renderer?.cadence ?? 120
        l.preferredFrameLatency = Launch.value("-frame-latency").flatMap(Float.init) ?? 2
        l.delegate = self
        l.add(to: .main, forMode: .common)
        link = l
        offscreen.background = UIApplication.shared.applicationState == .background
        updateRunning()   // started while off screen (launched behind the lock screen, a call): paused at once
        start = CACurrentMediaTime()
        if Launch.bench && !Launch.freedrive { bench = Bench(seconds: 10) }
    }

    func metalDisplayLink(_ link: CAMetalDisplayLink, needsUpdate update: CAMetalDisplayLink.Update) {
        guard let r = renderer else { return }
        // 0298: the governor's cadence, capped by what the screen needs (Game.stageHz: 60 on the title, 15 under a sheet or a pause).
        let hz = StageView.capped ? min(r.cadence, MainActor.assumeIsolated { Game.shared.stageHz }) : r.cadence
        if hz != linkCadence { linkCadence = hz; link.preferredFrameRateRange = StageView.range(hz) }
        let now0 = CACurrentMediaTime()
        let tc0 = PerfProbe.on ? PerfProbe.threadMs() : 0   // (0296: the main thread's own CPU time, which a loaded Mac's other work doesn't inflate)
        var dt = lastFrame == 0 ? 0 : now0 - lastFrame
        let k = r.slowK
        #if DEBUG
        if let g = timescales.first { dt *= MainActor.assumeIsolated { Game.shared.hud.phase >= 2 } ? (timescales.last ?? g) : g; debugClock += dt }
        #endif

        MainActor.assumeIsolated {   // the link runs on the main run loop
            Game.shared.frame(dt: dt, slowK: k)
            let thumb = Game.shared.oneThumb
            let rev = HudStore.shared.revision * 4 + (HudTier.allCases.firstIndex(of: HudTier(tier: Game.shared.tier)) ?? 0)
            if thumb != framingThumb || rev != framingRev, let l = cameraLayout {
                framingThumb = thumb; framingRev = rev
                framing = CameraFraming(rows: l.rows, scene: l.scene, controls: l.controls, safeTop: l.safeTop, oneThumb: thumb)
            }
        }
        r.cam.framing = framing
        lastFrame = now0
        // 0430: the drawable follows the layout once the size has settled; nothing but the frame-sized targets is remade.
        if let s = settler.want(wantSize, force: forceSize) {
            #if DEBUG
            poseMeter.resized(to: s, knobs: MainActor.assumeIsolated { QualityCenter.shared.knobs }, compiles: PipelineStats.summary.count)
            #endif
            metal.drawableSize = CGSize(width: s.w, height: s.h)
            MainActor.assumeIsolated { QualityCenter.shared.panel(pixels: Double(s.pixels)) }
            if settler.resizes > 0 { (r as AnyObject as? TemporalHistory)?.resetHistory(.resize) }
            Signs.event("resize", "\(s)")
            print("DRAWABLE \(s) (\(s.pixels) px) · \(MainActor.assumeIsolated { QualityCenter.shared.knobs }) · resizes \(settler.resizes)")
        }
        forceSize = false
        r.knobs = MainActor.assumeIsolated { QualityCenter.shared.knobs }
        let cpu0 = CACurrentMediaTime()
        let tcEnc = PerfProbe.on ? PerfProbe.threadMs() : 0
        let b = bench
        if PerfProbe.on && perfBench == nil && !perfDone && firstFrameAt > 0 && now0 - firstFrameAt >= PerfProbe.wait { perfBench = Bench(seconds: PerfProbe.seconds ?? 8) }
        let pb = perfBench
        var drawT = cpu0 - start
        #if DEBUG
        if !timescales.isEmpty { drawT = debugClock }
        #endif
        r.draw(into: update.drawable, time: drawT) { gpu in b?.gpu(gpu); pb?.gpu(gpu) }
        let now = CACurrentMediaTime()
        stats.add(interval: update.targetPresentationTimestamp, cpu: (now - cpu0) * 1000)
        MainActor.assumeIsolated { QualityCenter.shared.noteCPU(ms: (now - cpu0) * 1000) }
        // 0436: a hitch (a frame shown for more than 1.5 of the cadence's intervals) on the Points of Interest lane.
        let target = update.targetPresentationTimestamp
        if lastTarget > 0 {
            let gap = (target - lastTarget) * 1000, period = 1000 / Double(linkCadence)
            if gap > period * 1.5 { Signs.event("hitch", String(format: "%.1f ms at %d Hz", gap, linkCadence)) }
            #if DEBUG
            poseMeter.frame(intervalMs: gap, cpuMs: (now - cpu0) * 1000, period: period)
            #endif
        }
        lastTarget = target
        InputLag.frame(target: update.targetPresentationTimestamp)
        MainActor.assumeIsolated { PerfCenter.shared.frame(present: update.targetPresentationTimestamp, cadence: r.cadence, scale: r.scale) }   // 0300
        if stats.firstFrame {
            firstFrameAt = now; PerfProbe.launchMs = PerfProbe.sinceProcessStart(); PipelineStats.firstFrame = true
            Ready.mark("frame")
        }
        if let pb {
            let tc1 = PerfProbe.threadMs()
            pb.frame(target: update.targetPresentationTimestamp, cpu: tc1 - tc0, enc: tc1 - tcEnc)
            if pb.done {
                perfBench = nil; perfDone = true
                print(pb.perfLine(look: Look.current.rawValue, cadence: linkCadence, scale: r.scale, size: metal.drawableSize, gpuBytes: residentBytes(), timing: r.timing))
                fflush(stdout)
                Ready.mark("perf")
                exit(0)
            }
        }
        if stats.frames % 60 == 0 {
            var line = String(format: "%.0f fps · %.2f ms cpu\n%d×%d px · render %.0f%% · MSAA 4× · MetalFX · %d Hz · %@", stats.fps, stats.cpuAvg, Int(metal.drawableSize.width), Int(metal.drawableSize.height), r.scale * 100, r.cadence, Look.current.title)
            // 0400: under a measurement (-gpu-timing, -bench, -perf), the GPU's frame and its two biggest passes.
            if r.timing.source != .off { line += String(format: "\nGPU %.2f ms (%@) · %@", r.timing.times.frameAvg, r.timing.source.rawValue, r.timing.times.top(2)) }
            NotificationCenter.default.post(name: .frameStats, object: line)
        }
        if let b = bench {
            b.frame(target: update.targetPresentationTimestamp, cpu: (now - cpu0) * 1000)
            if b.done { bench = nil; b.report(compiles: PipelineStats.summary.count, launchMs: r.launchCompileMs, size: metal.drawableSize); if let fd = MainActor.assumeIsolated({ Game.shared.freeDrive }) { print("BENCH freedrive \(fd.statsLine)") }; print("BENCH look \(Look.current.rawValue) cadence \(r.cadence)"); print(String(format: "BENCH render-scale %.2f thermal %d lowpower %d · passes (ms, %@) %@", r.scale, ProcessInfo.processInfo.thermalState.rawValue, ProcessInfo.processInfo.isLowPowerModeEnabled ? 1 : 0, r.timing.source.rawValue, r.passTimes.report())) }
        }
    }
}

struct FrameStats {
    var frames = 0, last: CFTimeInterval = 0, fps = 0.0, cpuAvg = 0.0
    var firstFrame: Bool { frames == 1 }
    mutating func add(interval t: CFTimeInterval, cpu: Double) {
        frames += 1
        if last > 0 { let dt = t - last; if dt > 0 { fps = fps * 0.9 + (1 / dt) * 0.1 } }
        last = t
        cpuAvg = cpuAvg * 0.95 + cpu * 0.05
    }
}
