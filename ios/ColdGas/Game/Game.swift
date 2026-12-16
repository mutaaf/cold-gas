// The game (0154): a run flown live by the Swift sim (bit-exact with the web, 0152), as src/main.js liveStep flies it:
// the display link's frame time is cut into 240 Hz ticks, each tick's input sampled from the controls (one-thumb or
// classic touch, src/onethumb.js / src/input.js), wallAssist's fan and release added, stepped and logged. The renderer
// only reads (a track of the ticks, drawn one tick behind, between the last two), the haptics read a feed per tick, and
// the scorer reads the telemetry once the run is done. Nothing here writes the sim's state.
//
// Screens: the title (the reference run looping behind it), the countdown, the run, the results. The board and the
// settings are sheets over the title or the results.
import Foundation
import Metal
import QuartzCore
import SwiftUI
import simd
import ColdGasClient
import ColdGasCore
import ColdGasLayout
import ColdGasPhysics

enum Screen: Equatable { case title, run, results, drive }
enum Control: String, CaseIterable, Codable { case oneThumb, classic }

/// Free Drive's HUD: speed, how far from the apron, the heading.
struct DriveHud: Equatable {
    var speed = 0.0, km = 0.0, heading = 0.0
    var ready = false, line = ""
    var air = false, fan = false, cam = "chase", cue = "", sky = "golden"
    /// A roam's challenges (0274), in the set's order: what to try, done or not, the best so far.
    var challenges: [RoamChallengeRow] = []
    /// A challenge has been done this roam: Fly gets the eye.
    var flyLit = false
}
struct RoamChallengeRow: Equatable { let id: String; let text: String; let done: Bool; let best: String }

/// What the HUD shows, refreshed a few times a second (SwiftUI never sees the 240 Hz state).
struct HudState: Equatable {
    var speed = 0.0, alt = 0.0, sink = 0.0, gas = 1.0, phase: UInt8 = 0
    var cue = "", stage = "climb", held = false, released = false, aimLive = false
    /// The guided first jump's hint for this moment (0249), nil when nothing needs saying.
    var guide: String?
    var sinkBand = 0   // 0 on profile, 1 fast but stoppable, 2 past stopping
    var throttles = [Double](repeating: 0, count: 10)   // the live valves, for Advanced's pad
    var hardware = false                                 // a controller or keyboard is flying: the touch controls hide
    var markX = 0.0, markY = 0.0, hasMark = false   // the pad's sight: the mark from the predicted touchdown
    // The classic deck (0210, main.js syncTouchPhase): where the run is, the Wall's ledge, the Show's row behind the car,
    // and the control the cue names (the ghost ring).
    var touchPhase = TouchPhase.ground, ledge = false, rowDone = false, hint: String?
}

@MainActor
final class Game: ObservableObject {
    static let shared = Game()

    @Published var screen: Screen = .title
    @Published var course = Launch.value("-course") ?? UserDefaults.standard.string(forKey: "cg.course") ?? "show" { didSet { UserDefaults.standard.set(course, forKey: "cg.course"); showTitleLoop() } }
    @Published var tier = Launch.value("-tier") ?? UserDefaults.standard.string(forKey: "cg.tier") ?? "assist" { didSet { UserDefaults.standard.set(tier, forKey: "cg.tier") } }
    @Published var control = Control(rawValue: UserDefaults.standard.string(forKey: "cg.control") ?? "") ?? .oneThumb { didSet { UserDefaults.standard.set(control.rawValue, forKey: "cg.control") } }
    @Published private(set) var hud = HudState()
    @Published private(set) var countdown = 0
    @Published private(set) var result: RunResult?
    @Published var paused = false
    /// A sheet (Board, Settings, How to, Practice, the Club) covers the stage (GameUI). Not published: the stage view reads it.
    var sheetUp = false
    /// The most the stage needs drawing a second (0298), under the renderer's own cadence: a run, a drive, a replay or the
    /// encore move fast and get it all; the title's loop and the results' orbit are slow camera moves, 60 is smooth for them;
    /// a paused run is a held frame and a sheet (94 % opaque, `.large`) all but hides the stage, so 15 keeps it alive and no more.
    /// Before, the title and every sheet drew at 120 Hz on a ProMotion phone: the most frames for the least to see.
    var stageHz: Int {
        if sheetUp || (paused && screen == .run) { return 15 }
        switch screen {
        case .run, .drive: return 120
        case .title, .results: return replaying || encore ? 120 : 60
        }
    }
    /// 0293: one calm line over the screens when something failed that the player should know about (Report.swift).
    @Published var notice: Notice?
    /// The results are up and the flight is playing back behind them (the track the run recorded).
    @Published private(set) var replaying = false
    private var replayT = 0.0
    /// The encore (0271, Encore.swift): the run's moment again, slowed, before the card.
    @Published private(set) var encore = false
    private(set) var encorePlan: Encore?
    private var encoreBuzzT = 0.0

    /// The stage view the game draws through (set by the root).
    weak var stage: StageView?
    /// Free Drive (docs/NATIVE-FREEDRIVE.md), while it's up: unscored, its own world.
    private(set) var freeDrive: FreeDrive?
    /// The scored course a roam is on (nil in plain Free Drive): its HUD offers a scored run there.
    @Published private(set) var roamedFrom: String?
    /// A challenge done (or bettered) on this roam (0274).
    private var roamDidSomething = false
    @Published private(set) var driveHud = DriveHud()
    private var driveSettled = false, driveHudT = 0.0, driveLogT = 0.0, driveClock = 0.0, driveImpacts = 0, driveDropped = 0
    let controls = Controls()

    private(set) var live: LiveRun?
    private var track: Replay?
    private var acc = 0.0
    private var doneFor = 0.0, momentFor = 0.0
    private(set) var activeDrill: String?
    private var titleTracks: [String: Replay] = [:]
    private var haptics = HapticScore(course: "show"), seen = 0
    private let driveFeel = DriveFeel()
    /// The Wreck score's eyes on this run (0237, 0239), and the combo call on the HUD (cleared after a beat).
    private var wreck = WreckTracker()
    @Published private(set) var combo: ComboCall?
    private var comboFor = 0.0
    private var countT = 0.0
    private var lastHud = 0.0
    private var touched = false   // the touchdown has reached the camera (main.js: once per run, keyed on the touch tick)
    /// A car wedged before the jump (0229: steered hard into a set light, a lamp post or the Wall's steel, it stops dead on
    /// its wheels and no end of the run matches it, so it would sit there until the 90 s timeout): a cue after a second,
    /// then the attempt starts again from the mark. The frame clock's, not the sim's: nothing scored or logged changes.
    private var wedge = WedgeWatch(), wedged = false

    // --- Challenge links (0253) ---------------------------------------------------------------------
    /// A link that opened the app: its card over the title (the sender's run, or "from an older version").
    struct Incoming: Equatable { var run: Challenge.Run?; var course: String?; var stale: Bool }
    @Published var incoming: Incoming?
    /// The run being raced, from Take the challenge until Home: its score to beat on the results.
    @Published private(set) var rival: Challenge.Run?
    private var pendingLink: ChallengeLink.Route?

    /// A universal link or a coldgas:// link. Mid-run it waits until the run is over.
    func open(url: URL) {
        let r = ChallengeLink.route(url, replayable: replayable)
        guard r != .none else { return }
        if screen == .run && result == nil { pendingLink = r; return }
        apply(r)
    }
    private func apply(_ r: ChallengeLink.Route) {
        pendingLink = nil
        switch r {
        case let .challenge(run):
            incoming = Incoming(run: run, course: run.course, stale: false)
            Usage.shared.track("challenge_open", ["course": .text(run.course), "stale": .num(0)])
        case let .stale(c):
            incoming = Incoming(run: nil, course: c, stale: true)
            Usage.shared.track("challenge_open", ["course": .text(c), "stale": .num(1)])
        case let .bad(c): incoming = Incoming(run: nil, course: c, stale: true)
        case let .play(c): if let c, screen == .title, course != c { course = c }; return
        case .none: return
        }
        if screen != .title { home() }
    }
    /// Take the challenge: the sender's course and tier, their score to beat.
    func takeChallenge() {
        guard let run = incoming?.run else { return }
        incoming = nil
        if course != run.course { course = run.course }
        tier = run.tier
        rival = run
        Usage.shared.track("challenge_play", ["course": .text(run.course), "stale": .num(0)])
        play()
    }
    /// An older version's link, or one that can't be read: fly its course, no rival.
    func flyIncomingCourse() {
        let c = incoming?.course
        incoming = nil
        if let c, course != c { course = c }
        play()
    }

    // --- The first run (0249) -----------------------------------------------------------------------
    /// Until the first landed jump: the title holds the car still on the mark (no reference loop to watch), one Fly on the
    /// Show, and a tap anywhere starts it. A tool or a test sees the normal title unless it asks with `-firstrun`.
    @Published private(set) var firstRun: Bool = Game.firstRunAtLaunch
    @Published private(set) var hintsSkipped = SaveStore.shared.data.counters.hintsSkipped ?? false
    static let firstRunAtLaunch: Bool = {
        #if DEBUG
        if Launch.args.contains("-firstrun") {
            SaveStore.shared.update { $0.progress = Progress() }   // a fresh install's counters (DEBUG, the shots and tests)
            return true
        }
        #endif
        let tool = WhatsNewGate.isQuiet(arguments: Launch.args, environment: ProcessInfo.processInfo.environment)
        return !tool && SaveStore.shared.data.counters.firstRun
    }()
    /// The guided first jump: the first run, on one thumb on the Show, and the hints not skipped.
    var guided: Bool { firstRun && !hintsSkipped && oneThumb && course == "show" && activeDrill == nil }
    /// "I've got it": the hints end, for good.
    func skipHints() {
        hintsSkipped = true
        SaveStore.shared.update { s in var p = s.counters; p.hintsSkipped = true; s.progress = p }
        UISelectionFeedbackGenerator().selectionChanged()
    }
    private var rollTicks = 0
    private var still: Replay?

    init() {
        if firstRun { course = "show"; tier = "assist" }   // the first jump: the Show, Assist, one thumb
        // 0301: a course or tier from a launch flag this build doesn't know (the stored ones were repaired by Prefs).
        if COURSES[course] == nil { course = "show" }
        if !Prefs.TIERS.contains(tier) { tier = "assist" }
        // 0301: under memory pressure the title's other flights go (each is flown again on demand); the stage drops its idle
        // renderers itself (0293).
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { Game.shared.shedMemory() }
        }
    }
    /// A memory warning (0301): keep only what's on screen.
    func shedMemory() {
        let c = course
        titleTracks = titleTracks.filter { $0.key == c }
        if screen != .title { still = nil }
    }

    /// One-thumb flies only Assist on the Show and the Wall (src/onethumb.js); everything else is classic touch.
    var oneThumb: Bool { control == .oneThumb && tier == "assist" && course != "lineup" }

    // --- Flow ----------------------------------------------------------------------------------
    func showTitleLoop() {
        guard screen == .title else { return }
        paintChanged()
        // The first run: the car waits on the mark, nothing to watch, so nothing holds a newcomer on the title (0249).
        if firstRun {
            if still == nil {
                let l = LiveRun(course: course, tier: .assist, oneThumb: true)
                let tr = Replay(live: course)
                tr.tickBase = l.run.tick
                tr.append(l.run)
                still = tr
            }
            if let tr = still { stage?.load(course: course, track: tr); stage?.renderer?.liveTime = 0 }
            return
        }
        // Flown once per course and kept: Home must never wait on a whole flight (and the sim stays on this one thread).
        // 0302: the course's renderer starts building on its own thread first, so the flight and the build overlap at launch.
        if titleTracks[course] == nil { stage?.prepare(course: course) }
        let t0 = CACurrentMediaTime()
        let tr = titleTracks[course] ?? Replay(runVector: "ref-\(course)")
        if tr == nil { Report.error(.app, .error, "reference run missing: \(course)") }   // 0301: the title stands still, said once
        if titleTracks[course] == nil, PerfProbe.on { print(String(format: "PERF-LAUNCH title flight %@ %.1f ms (main thread)", course, (CACurrentMediaTime() - t0) * 1000)) }
        titleTracks[course] = tr
        stage?.load(course: course, track: tr)
    }

    /// `drill`: practise one part of the flight, handed over mid-run (src/practice.js). A drill's id; nil is a whole run.
    func play(drill: String? = nil) {
        // The funnel (0246), before the countdown starts: this launch's first input, and a scored jump's number.
        Usage.shared.firstInput()
        if drill == nil {
            var n = 0
            SaveStore.shared.update { s in var p = s.counters; n = p.startJump(); s.progress = p }
            Usage.shared.track("jump_start", ["n": .num(Insights.nBucket(n)), "course": .text(course), "tier": .text(tier)])
        }
        let t: FlyTier = tier == "pro" ? .pro : tier == "advanced" ? .advanced : .assist
        var built: BuiltDrill?
        if let drill, let d = drillById(drill) { built = try? buildDrill(d, course) }
        activeDrill = built == nil ? nil : drill
        let l = built.map { LiveRun(drill: $0, tier: t, oneThumb: control == .oneThumb) } ?? LiveRun(course: course, tier: t, oneThumb: control == .oneThumb)
        if Launch.args.contains("-autopilot") { l.script = Game.referenceLog(course) }
        if let v = Launch.value("-script") { l.script = Game.vectorLog(v) }   // a recorded run flown live (store captures, a crash)
        #if DEBUG
        if let n = Launch.value("-script-end").flatMap(Int.init) { l.script = l.script?.filter { ($0.first ?? 0) < n } }   // hands off at that tick: a real crash
        #endif
        l.onRelease = { Sound.shared.release() }   // the haptic release is the HapticScore's (it reads the feed's lift)
        live = l; controls.live = l
        acc = 0; seen = 0; doneFor = 0; momentFor = 0; result = nil; paused = false; touched = false
        clearEncore()
        wedge.reset(); wedged = false
        haptics = HapticScore(course: course)
        wreck = WreckTracker(); combo = nil; comboFor = 0
        paintChanged()
        SoundFeed.shared.reset()
        let tr = Replay(live: course)
        tr.tickBase = l.run.tick
        tr.append(l.run)
        track = tr
        stage?.load(course: course, track: tr)
        // The guided first jump counts down one beat, not three (0249).
        countdown = guided ? 1 : 3; countT = 0; rollTicks = 0
        replaying = false
        Hardware.shared.startRun()
        Signs.begin(.run, course); PerfCenter.shared.noteRun()   // 0300: start → result (or home)
        screen = .run
        UISelectionFeedbackGenerator().selectionChanged()
    }
    func retry() { play(drill: activeDrill) }
    /// The next jump after a landing (0258): the next event in the playbill's order, Show, Wall, Lineup, Show.
    static func nextCourse(after c: String) -> String {
        let order = ["show", "wall", "lineup"]
        return order[((order.firstIndex(of: c) ?? -1) + 1) % order.count]
    }
    func next() {
        let n = Game.nextCourse(after: result?.course ?? course)
        if course != n { course = n }
        play()
    }
    func home() {
        if screen == .run { Usage.shared.runOver() }
        Signs.end(.run, "home"); Signs.end(.replay)   // 0300
        rival = nil
        // After the first landing the title is the normal one, with the reference loop behind it.
        if firstRun && !SaveStore.shared.data.counters.firstRun { firstRun = false; still = nil }
        clearEncore()
        live = nil; controls.live = nil; track = nil; result = nil; paused = false; activeDrill = nil
        HapticPlayer.shared.apply(HapticContinuous())
        screen = .title
        showTitleLoop()
        if let r = pendingLink { apply(r) }
    }

    // --- Free Drive ------------------------------------------------------------------------------
    /// Into Free Drive from the title (or `-freedrive`). `-fd-km <km>` starts on a road that far out, `-fd-cruise <m/s>`
    /// carries the car along the roads (the bench, the shots), `-fd-seed <text>` picks the world.
    /// `roam`: a scored course's id ("show", "wall", "lineup"): its set at the centre, the car on its mark (Roam, 0220).
    /// `-roam <course>` opens one straight away.
    func startDrive(roam: String? = nil) {
        roamDidSomething = false
        clearEncore()
        live = nil; controls.live = nil; track = nil; result = nil; paused = false; replaying = false
        let c = roam.map { driveCourse(on: $0) } ?? DRIVE_COURSE
        let fd = FreeDrive(seed: Launch.value("-fd-seed") ?? FreeDrive.seedDefault, course: c, onMark: roam != nil)
        roamedFrom = roam
        Signs.begin(roam == nil ? .drive : .roam, roam ?? "free"); PerfCenter.shared.note(roam == nil ? .drive : .roam); PerfCenter.shared.noteRun()   // 0300
        if let km = Launch.value("-fd-km").flatMap(Double.init), km > 0 {
            let a = 0.6   // a bearing out from the centre (radians from +z)
            fd.placeOnRoad(nearX: sin(a) * km * 1000, z: cos(a) * km * 1000)
        }
        // `-fd-at x,z,yaw°`: the car there, facing that way (shots).
        if let a = Launch.value("-fd-at")?.split(separator: ",").compactMap({ Double($0) }), a.count == 3 { fd.place(x: a[0], z: a[1], yaw: a[2] * .pi / 180) }
        if let v = Launch.value("-fd-cruise").flatMap(Double.init) { fd.cruise = v }
        #if DEBUG
        // `-fd-discs <°C>`: the brake discs at that temperature (shots of the glow; a hard stop from top speed gets there).
        if let t = Launch.value("-fd-discs").flatMap(Double.init) { for i in 0..<4 { fd.chassis.discT[i] = i < 2 ? t : t * 0.85 } }
        #endif
        if let v = Launch.value("-fd-pilot").flatMap(Double.init) { fd.pilot = v }
        controls.drive = fd.sampler
        if let c = Launch.value("-fd-cam"), let m = DriveCamera.Mode(rawValue: c) { fd.camera.mode = m }
        freeDrive = fd; driveSettled = false; driveImpacts = 0; driveDropped = 0
        controls.handbrake = false; driveFeel.reset(fd.chassis)
        SoundFeed.shared.reset()
        // 0403: the drive's world (its view, water and traces) is built off the main thread first; the drive's renderer is shown
        // once it's ready, and till then the screen before keeps drawing (as it does while a renderer is built).
        if let dev = MTLCreateSystemDefaultDevice() {
            stage?.prepare(course: c.id)   // the drive's renderer builds meanwhile, on its own thread
            fd.prepare(device: dev) { [weak self, weak fd] in
                guard let self, let fd, self.freeDrive === fd else { return }
                self.stage?.load(course: c.id, track: fd.track)
            }
        } else { stage?.load(course: c.id, track: fd.track) }
        screen = .drive
        HapticPlayer.shared.apply(HapticContinuous())
    }
    func endDrive() {
        if let r = stage?.renderer, isDrive(r.courseKey) { r.drive = nil }
        controls.drive = nil; controls.handbrake = false   // 0301: a lever held as the drive ends isn't held after it
        freeDrive?.car.world.free()
        freeDrive = nil
        roamedFrom = nil
        Signs.end(.roam, "home"); Signs.end(.drive, "home")   // 0300
        screen = .title
        showTitleLoop()
    }
    /// From a roam straight into a scored run on that course (the countdown, from the mark, as Fly does).
    func flyFromRoam() {
        let c = freeDrive.map { stageOf($0.course.id) } ?? course
        if let r = stage?.renderer, isDrive(r.courseKey) { r.drive = nil }
        controls.drive = nil; controls.handbrake = false   // 0301: a lever held as the drive ends isn't held after it
        freeDrive?.car.world.free()
        freeDrive = nil
        roamedFrom = nil
        Signs.end(.roam, "fly")   // 0300
        if COURSES[c] != nil && course != c { screen = .title; course = c }
        play()
    }
    private func driveFrame(dt: Double) {
        guard let fd = freeDrive else { return }
        // The drive's renderer is built off the main thread on first use: hook it up once it's the one drawing.
        if let r = stage?.renderer, r.courseKey == fd.course.id, r.drive !== fd, !fd.preparing {
            let t0 = CACurrentMediaTime()
            r.drive = fd; fd.attach(device: r.device)
            PerfProbe.noteStall((CACurrentMediaTime() - t0) * 1000)   // 0403: what hooking the drive up held the main thread for
        }
        fd.handbrake = controls.handbrake && !paused
        if !paused { fd.frame(dt: min(dt, 0.1)); driveClock += dt }
        stage?.renderer?.liveTime = fd.liveTime
        if paused { SoundFeed.shared.quiet(title: false) } else { SoundFeed.shared.drive(fd, dt: dt, grind: Double(stage?.renderer?.crash.grind ?? 0)) }
        // The hands (0223): each impact the sim records, scaled by its speed; under them, rough ground and a sliding tyre.
        let imps = fd.track.impacts
        // 0301: the track drops its oldest impacts past a cap; the cursor follows (it used to start over: a burst of old knocks).
        if fd.track.impactsDropped != driveDropped {
            driveImpacts = Guard.cursor(driveImpacts, count: imps.count, dropped: fd.track.impactsDropped - driveDropped); driveDropped = fd.track.impactsDropped
        }
        if driveImpacts > imps.count { driveImpacts = 0 }
        while driveImpacts < imps.count {
            let e = imps[driveImpacts]; driveImpacts += 1
            if e.kind == ImpactKind.SCRAPE && e.speed < 3 { continue }
            let k = min(1, max(0, (e.speed - 1) / 14))
            HapticPlayer.shared.play(HapticEvent(kind: e.kind == ImpactKind.CRUSH ? .crush : e.kind == ImpactKind.WHEEL ? .wheel : .hit, tick: 0, channel: 4,
                                                 intensity: 0.2 + 0.8 * k, sharpness: e.kind == ImpactKind.WHEEL ? 0.35 : 0.7))
        }
        // A roam's challenges (0274): each one done (or bettered) is said, felt once, and lights Fly.
        for e in fd.drainChallenges() {
            roamDidSomething = true; PerfCenter.shared.note(.roamChallenge)   // 0300's flag
            fd.announce(RoamText.cue(e))
            HapticPlayer.shared.play(HapticEvent(kind: .settle, tick: 0, channel: 4, intensity: e.first ? 0.8 : 0.5, sharpness: 0.5))
        }
        if HudStore.shared.prefs.mapShown {
            let q = fd.car.quat
            DriveMap.shared.update(world: fd.world, x: fd.car.pos.x, z: fd.car.pos.z, fx: 2 * (q.x * q.z + q.w * q.y), fz: 1 - 2 * (q.x * q.x + q.y * q.y), dt: dt)
        }
        let jets = fd.car.throttles.reduce(0, +)
        // ABS cycling (0225) is a sharp buzz through the pedal: here, through the phone.
        let absK = fd.ownCar && fd.chassis.absActive ? 1.0 : 0.0
        // Under it (0281): a locked wheel's judder, wheelspin's buzz, a slide's grain; ABS's pulses, the lever, a flat spot.
        let feel = paused ? SkidFeel() : SkidFeel.read(fd.car)
        HapticPlayer.shared.apply(feel.over(HapticContinuous(rumble: Float(min(0.6, fd.roughK * 0.4 + fd.slideK * 0.2 + absK * 0.3)), rumbleSharp: Float(0.3 + 0.45 * absK),
                                                   hiss: Float(min(0.6, jets * 0.12)), hissSharp: 0.6, grind: Float(min(0.5, fd.slideK * 0.35)))))
        if !paused && fd.ownCar { driveFeel.frame(fd, handbrake: fd.handbrake, dt: dt) }
        if PerfProbe.on { PerfProbe.worldLine = fd.perfLine }   // 0310
        if !driveSettled && Launch.args.contains("-fd-stats") { driveLogT += dt; if driveLogT > 2 { driveLogT = 0; print(fd.view?.waitLine ?? "WORLD no view") } }
        if !driveSettled, fd.view?.settled == true, (fd.view?.stats.tiles ?? 0) > 0 {
            driveSettled = true
            Ready.mark("drive")
            print("DRIVE settled · \(fd.statsLine)")
            if Launch.bench { stage?.startBench(seconds: 10) }
        }
        #if DEBUG
        driveLogT += dt
        if driveSettled && driveLogT > 2 && Launch.args.contains("-fd-stats") { driveLogT = 0; print("DRIVE \(fd.statsLine) · levels \(fd.view?.levels ?? []) · \(fd.groundLine)") }
        #else
        driveLogT += dt
        if driveSettled && driveLogT > 2 && Launch.args.contains("-fd-stats") { driveLogT = 0; print("DRIVE \(fd.statsLine) · levels \(fd.view?.levels ?? [])") }
        #endif
        driveHudT += dt
        if driveHudT > 1.0 / 10 {
            driveHudT = 0
            var h = DriveHud()
            h.speed = DMath.dhypot(fd.car.vel.x, fd.car.vel.y, fd.car.vel.z)
            h.km = fd.dist / 1000
            let q = fd.car.quat
            let fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y)
            h.heading = (atan2(fx, fz) * 180 / .pi + 360).truncatingRemainder(dividingBy: 360)
            h.ready = driveSettled
            h.air = fd.car.grounded == 0 && !fd.car.hullContact
            h.fan = fd.fan
            h.cam = fd.camera.mode.rawValue
            h.sky = fd.sky.preset.rawValue
            h.cue = fd.cue.isEmpty || driveClock - fd.cueT > 1.6 ? "" : fd.cue
            if let ch = fd.challenges {
                h.challenges = ch.kinds.map { k in
                    let st = ch.states[k] ?? SetChallengeState()
                    return RoamChallengeRow(id: k.rawValue, text: RoamText.task(k), done: st.done, best: st.best.map { RoamText.value(k, $0) } ?? "")
                }
                h.flyLit = roamDidSomething
            }
            h.line = fd.statsLine
            if h.cue.isEmpty && fd.dist < 400 && driveClock < 6 { h.cue = roamedFrom == nil ? "Roads leave the apron in every direction" : "Unscored · the set is yours, the roads go on" }
            if h != driveHud { driveHud = h }
        }
    }

    // --- The frame -----------------------------------------------------------------------------
    /// Once a display frame, before the draw: step the sim by the frame's time (scaled by the crash's slow motion).
    func frame(dt: Double, slowK: Double) {
        // 0301: the frame clock and the slow motion are numbers the sim and the replays index with (Int(t * hz) traps on NaN).
        let dt = Guard.step(dt), slowK = Guard.rate(slowK)
        stage?.renderer?.crash.audible = screen == .run || replaying || screen == .drive
        if screen == .drive { driveFrame(dt: dt); return }
        if encore, let tr = track { encoreFrame(dt: dt, tr); return }
        if replaying, let tr = track { replayFrame(dt: dt, slowK: slowK, tr); return }
        guard screen == .run, let l = live, let tr = track, !paused else {
            SoundFeed.shared.quiet(title: screen == .title)
            if paused { HapticPlayer.shared.apply(HapticContinuous()) }
            return
        }
        let r = l.run
        if countdown > 0 {
            countT += dt
            if countT >= 0.7 { countT = 0; countdown -= 1; UIImpactFeedbackGenerator(style: .light).impactOccurred(intensity: 0.5) }
            stage?.renderer?.liveTime = 0
            refreshHud(l)
            return
        }
        #if DEBUG
        thumbBot(l)
        // `-freeze <tick>`: the run stops there with its controls up (shots of the deck at a moment; no pause sheet).
        if let n = Game.freezeAt, r.tick >= n {
            if !frozen { frozen = true; refreshHud(l); Ready.mark("frozen") }
            return
        }
        #endif
        if !paused && r.phase != .done { Hardware.shared.poll(l) { self.paused = true } }
        acc += min(dt, 0.1) * slowK
        var atRest = false
        do {
            while acc >= DT && !atRest {
                let wasFlying = r.phase != .done, wasLanded = r.phase == .landed
                let ticked = try l.tick()
                acc -= DT
                if ticked == .rest { atRest = true; break }   // the world is freed: nothing to read
                tr.append(r)
                wreck.step(r)   // 0239: the Wreck score reads the tick (never writes it)
                if wasFlying { haptics.step(HapticFeed(run: r, input: l.input, seen: &seen)) }
                // 0340: the splash-down, heard (the hand feels it through HapticScore's .splash).
                if r.car.splashTick >= 0 && r.car.splashTick == r.car.tick { Sound.shared.splash(min(1, max(0.3, r.car.splashSpeed / 12)), seed: r.tick) }
                if !wasLanded && r.phase == .landed { Sound.shared.land(sink: r.t.sink, paved: 1, seed: r.tick); Sound.shared.cheer(r.t.sink < 4 ? 0.7 : 0.35) }
                if !touched && r.t.touchTick >= 0 { touched = true; stage?.renderer?.cam.touchdown(sink: r.t.sink) }
                if wasFlying && r.phase == .done { finished(l) }
            }
        } catch {
            // 0293: a trap ends the run cleanly (the web's physics trap → title), said once and reported.
            Report.error(.physics, .trap, "sim stopped: \(error)")
            Report.recovered(.physics, ok: true)
            if result == nil {
                home()
                notice = Notice(text: "That run stopped: the physics hit a snag. It\u{2019}s been noted.")
            }
            return
        }
        haptics.drain { HapticPlayer.shared.play($0) }
        wreck.drainCalls { call($0) }
        if combo != nil { comboFor += dt; if comboFor > 1.6 { combo = nil } }
        // The tyres under the run's own feel (0281): a locked wheel, wheelspin, a slide, read from the car (nothing written).
        HapticPlayer.shared.apply(r.phase == .done ? HapticContinuous() : SkidFeel.read(r.car).over(haptics.continuous))
        if !atRest && r.phase != .done && result == nil && l.script == nil {
            let state = wedge.step(r.car, dt: dt, eligible: r.phase == .drive)
            wedged = state != .clear
            if state == .act {
                print("RUN wedged at tick \(r.tick): again from the mark")
                UINotificationFeedbackGenerator().notificationOccurred(.warning)
                retry()
                return
            }
        }
        if !atRest && !(r.after?.done ?? false) {
            let g = Double(stage?.renderer?.crash.grind ?? 0) * slowK
            SoundFeed.shared.run(l, course: course, dt: dt * slowK, grind: g, done: r.phase == .done)
        } else { Sound.shared.update(speed: 0, throttles: Game.quiet, grounded: true, phase: .run) }
        // Drawn one tick behind the newest, between it and the one before (the fraction of a tick left in `acc`).
        stage?.renderer?.liveTime = (Double(max(0, tr.ticks - 2)) + min(1, acc / DT)) / Replay.hz
        // A drill that ends before its run does (the carry, past the row): half a second more of flight, then its card.
        if result == nil && l.drillMoment && r.phase != .done { momentFor += dt; if momentFor > 0.5 { l.endDrillMoment(); finished(l) } }
        // The results come up when the wreck is at rest, or after a few seconds of it rolling.
        if result != nil { doneFor += dt; if atRest || doneFor > 3.5 { endOfRun(l, tr) } }
        lastHud += dt
        if lastHud > 1.0 / 15, !(r.after?.done ?? false) { lastHud = 0; refreshHud(l) }
    }

    /// The finished run's flight, side on (along the course, up), for the share card (0252): read from the track, never the sim.
    func flightPath() -> [CGPoint] {
        guard let tr = track, tr.ticks > 1 else { return [] }
        let end = Double(tr.ticks - 1) / Replay.hz
        return stride(from: 0.0, through: end, by: 1.0 / 30).map { t in let p = tr.car(at: t).pos; return CGPoint(x: Double(p.z), y: Double(p.y)) }
    }

    // --- Watch it back -------------------------------------------------------------------------------
    /// The flight again from the top, at the speed it flew, with its sound and its crash, from the track it recorded. The sim
    /// isn't touched: the run is over.
    func watch() {
        guard track != nil else { return }
        stage?.renderer?.cam.orbit = false
        replayT = 0; replaying = true
        Signs.begin(.replay); PerfCenter.shared.note(.replay)   // 0300
        UISelectionFeedbackGenerator().selectionChanged()
    }
    func stopWatching() { Signs.end(.replay); replaying = false; stage?.renderer?.cam.orbit = screen == .results; if let tr = track { stage?.renderer?.liveTime = Double(max(0, tr.ticks - 1)) / Replay.hz }; Sound.shared.update(speed: 0, throttles: Game.quiet, grounded: true, phase: .quiet) }
    private func replayFrame(dt: Double, slowK: Double, _ tr: Replay) {
        replayT += min(dt, 0.1) * slowK
        let end = Double(tr.ticks) / Replay.hz
        if replayT >= end { stopWatching(); return }
        stage?.renderer?.liveTime = replayT
        let i = Int(replayT * Replay.hz), v = tr.velocity(at: i)
        var th = Game.quiet
        for k in 0..<10 { th[k] = Double(tr.nozzle(k, at: i)) }
        SoundFeed.shared.plain(speed: Double(simd_length(v)), throttles: th, grounded: tr.phase(at: i) != 2)
    }

    /// Leaving the screen: pause the run, let go of everything (a finger lifted while we weren't listening must not stay held).
    func resignActive() {
        if screen == .run && !paused && result == nil { paused = true }
        live?.thumb.up(); live?.touch.stickUp()
        freeDrive?.sampler.touch.reset()   // 0301: a drive's pedals and stick too (a call mid-roam left the throttle held)
        for k in [Controls.Key.go, .brake, .lift, .land] { controls.press(k, false) }
        HapticPlayer.shared.apply(HapticContinuous())
    }

    #if DEBUG
    private static let encoreStretch = Launch.value("-encore-rate").flatMap(Double.init) ?? 1
    private static let freezeAt = Launch.value("-freeze").flatMap(Int.init)
    private var frozen = false
    /// `-thumbbot`: a thumb on the one-thumb pad: hold to the ledge, a tap, hold to land (the path a touch takes, minus the glass).
    private var botWait = 0
    private func thumbBot(_ l: LiveRun) {
        guard Launch.args.contains("-thumbbot") else { return }
        switch thumbStage(l.run, l.released) {
        case .climb: if !l.thumb.held { controls.thumbDown() }
        case .ledge:
            botWait += 1
            if botWait == 30 { controls.thumbUp() }
            if botWait == 90 { controls.thumbDown() }
            if botWait == 96 { controls.thumbUp() }
        case .fly: if !l.thumb.held { controls.thumbDown() }
        default: if l.thumb.held { controls.thumbUp() }
        }
    }
    #endif

    // --- The encore (0271) --------------------------------------------------------------------------------------------
    /// The run is over and at rest: its moment once more (not for a drill, not with Reduce Motion), then the card.
    private func endOfRun(_ l: LiveRun, _ tr: Replay) {
        guard result?.drill == nil, activeDrill == nil, !UIAccessibility.isReduceMotionEnabled, let e = Encore.plan(tr) else { showResults(l); return }
        encorePlan = e; replayT = e.from; encore = true; encoreBuzzT = 0
        stage?.renderer?.cam.orbit = false
        stage?.renderer?.cam.encore(at: e.at, vel: e.vel)
        if Launch.args.contains("-cam-log") { print(String(format: "ENCORE %@ at %.2f s (%.2f to %.2f), %.1f s real", e.landing ? "landing" : "hit", e.moment, e.from, e.to, e.seconds)) }
        Ready.mark("encore")
    }
    /// A tap: straight to the card.
    func skipEncore() { if encore { finishEncore() } }
    private func finishEncore() {
        clearEncore()
        if let tr = track { stage?.renderer?.liveTime = Double(max(0, tr.ticks - 1)) / Replay.hz }
        if let l = live, result != nil, screen == .run { showResults(l) }
    }
    private func clearEncore() {
        if encore || encorePlan != nil { HapticPlayer.shared.apply(HapticContinuous()) }
        encore = false; encorePlan = nil
        stage?.renderer?.crash.directed = nil
        stage?.renderer?.cam.endEncore()
        stage?.renderer?.cam.orbit = false
    }
    private func encoreFrame(dt: Double, _ tr: Replay) {
        guard let e = encorePlan else { finishEncore(); return }
        var k = e.rate(replayT)
        #if DEBUG
        k *= Game.encoreStretch   // `-encore-rate 0.1`: the encore alone, slower still (screenshots on a shared machine)
        #endif
        stage?.renderer?.crash.directed = Float(k)
        let prev = replayT
        replayT += min(dt, 0.1) * k
        if replayT >= e.to { finishEncore(); return }
        stage?.renderer?.liveTime = replayT
        // The hands, in step with what the replay shows: each impact it reaches, and the touchdown.
        let i0 = Int(prev * Replay.hz), i1 = Int(replayT * Replay.hz)
        encoreBuzzT -= dt
        if i1 > i0 {
            let touch = tr.touchTick - tr.tickBase
            if tr.touchTick >= 0 && touch > i0 && touch <= i1 {
                Sound.shared.land(sink: Double(tr.sink), paved: 1, seed: tr.touchTick)
                stage?.renderer?.cam.touchdown(sink: Double(tr.sink))   // the dip and the punch, as it was live
                HapticPlayer.shared.play(HapticEvent(kind: .wheel, tick: 0, channel: 3, intensity: min(1, 0.5 + tr.sink / 6), sharpness: 0.5))
                encoreBuzzT = 0.08
            }
            for imp in tr.impacts {
                let li = imp.tick - tr.tickBase
                guard li > i0 && li <= i1, encoreBuzzT <= 0 else { continue }
                switch imp.kind {
                case ImpactKind.HIT where imp.speed > 1.6:
                    HapticPlayer.shared.play(HapticEvent(kind: .hit, tick: 0, channel: 4, intensity: min(1, max(0.3, imp.speed / 8)), sharpness: 0.75))
                case ImpactKind.CRUSH where imp.crush > 0.04:
                    HapticPlayer.shared.play(HapticEvent(kind: .crush, tick: 0, channel: 4, intensity: 1, sharpness: 0.4))
                case ImpactKind.WHEEL where imp.speed > 3:
                    HapticPlayer.shared.play(HapticEvent(kind: .wheel, tick: 0, channel: 3, intensity: min(1, imp.speed / 7), sharpness: 0.35))
                default: continue
                }
                encoreBuzzT = 0.06
            }
        }
        let g = Float(stage?.renderer?.crash.grind ?? 0)
        HapticPlayer.shared.apply(HapticContinuous(grind: min(0.8, g)))
        // The ears: the bed at the replay's speed, so the wind drops away as the clock slows.
        let i = min(tr.ticks - 1, max(0, i1)), v = tr.velocity(at: i)
        var th = Game.quiet
        for n in 0..<10 { th[n] = Double(tr.nozzle(n, at: i)) }
        SoundFeed.shared.plain(speed: Double(simd_length(v)) * k, throttles: th, grounded: tr.phase(at: i) != 2)
    }

    /// A combo call (0239): the HUD shows the multiplier and the step, and the phone plays the step's pattern then one tick
    /// per step of the multiplier. Off the frame loop's hot path: a call is a handful a run.
    private func call(_ c: ComboCall) {
        combo = c; comboFor = 0
        for p in comboPattern(c) {
            let e = HapticEvent(kind: .hit, tick: 0, channel: 4, intensity: p.intensity, sharpness: p.sharpness)
            if p.ms == 0 { HapticPlayer.shared.play(e) } else { DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(p.ms)) { HapticPlayer.shared.play(e) } }
        }
    }

    /// Wreck Club (0242): the run's feats into this device's book; what's new goes on the results.
    private func club(_ r: RunResult, _ w: WreckCard) {
        func n(_ k: String) -> Double? { if case let .n(v)? = r.card.flat.first(where: { $0.0 == "facts." + k })?.1 { return v }; return nil }
        let facts = WreckClub.RunFacts(course: r.course, landed: r.landed, verdict: r.card.verdict, rotations: n("rotations") ?? 0,
                                       padMiss: n("padMiss"), crashed: !r.landed, wreckTotal: w.total, bestCombo: w.bestMultiplier,
                                       rollovers: w.rollovers, toppled: w.toppled)
        var got: (new: [WreckClub.Feat], rankUp: WreckClub.Rank?) = ([], nil)
        SaveStore.shared.update { s in var b = s.club ?? WreckClub.Book(); got = WreckClub.record(facts, into: &b, now: SaveStore.nowMs); s.club = b }
        r.newFeats = got.new; r.rankUp = got.rankUp
    }
    /// The car's paint from Wreck Club's book (0242): cosmetic, read by the renderer.
    func paintChanged() {
        let p = (SaveStore.shared.data.club ?? WreckClub.Book()).currentPaint
        Renderer.carPaint = p.isFactory ? nil : SIMD3(p.r, p.g, p.b)
    }

    private func showResults(_ l: LiveRun) {
        stage?.renderer?.cam.orbit = true
        // The Wreck card (0237): every event up to now, read off the run and its aftermath. Never blended with the score.
        if let r = result, r.drill == nil {
            let w = wreck.card
            r.wreck = w.isEmpty ? nil : w
            r.crewWreck = w.isEmpty ? nil : w.crew
            club(r, w)
        }
        combo = nil
        // The coach re-flies the log on the sim's shared scratch: here, with no tick in flight, and the run stepping no more.
        let say = coachWords(pointerCtx(course: l.run.course, tier: l.card?.tier ?? "assist", touchScheme: l.oneThumb ? .thumb : .classic))
        result?.coach = (try? l.coachResult(say: say))?.items ?? []
        if let r = result {
            r.firstLanding = firstRun && r.drill == nil && r.landed && SaveStore.shared.data.counters.firstRun
            r.firstRun = firstRun && r.drill == nil
        }
        screen = .results
        Signs.end(.run, result?.landed == true ? "landed" : "wrecked")   // 0300
        // A landing and a crash feel different (0249); the first landing has its own swell into the settle.
        if let r = result {
            HapticPlayer.shared.moment(r.firstLanding ? .firstLanding : r.landed ? .landed : .wrecked)
            if r.firstLanding { for (i, d) in [0.0, 0.18, 0.36].enumerated() { DispatchQueue.main.asyncAfter(deadline: .now() + d) { Sound.shared.chime(i) } } }
            DispatchQueue.main.async { self.counted(r); if let p = self.pendingLink { self.apply(p) } }   // off the frame loop
        }
    }

    /// A scored run's end, counted on this device and named to the funnel (0246). Drills aren't jumps.
    private func counted(_ r: RunResult) {
        Usage.shared.runOver()
        guard r.drill == nil else { return }
        let now = Date().timeIntervalSince1970 * 1000
        var first = false, n = 0
        SaveStore.shared.update { s in var p = s.counters; first = p.endJump(landed: r.landed, at: now); n = p.jumpCount; s.progress = p }
        Usage.shared.track("jump_end", ["n": .num(Insights.nBucket(n)), "course": .text(r.course), "tier": .text(r.card.tier),
                                        "landed": .num(r.landed ? 1 : 0), "score": .num((r.card.total * 10).rounded() / 10)])
        if first { Usage.shared.track("first_landing", ["n": .num(Double(n))]) }
    }

    private func finished(_ l: LiveRun) {
        guard result == nil else { return }
        print(String(format: "RUN %@ %@ %.1f %@ end=%@ ticks=%d log=%d", l.run.course, l.tier == .pro ? "pro" : "assist", l.card?.total ?? -1, l.card?.verdict ?? "", l.run.t.endReason, l.run.tick, l.run.inputLog.count))
        guard let card = l.card else { return }
        track?.setScore(card.total, card.verdict)
        let res = RunResult(course: l.run.course, card: card, log: l.run.inputLog, telemetry: l.run.t, ticks: l.run.tick)
        if let snap = l.drillSnap, let d = l.drill {
            res.drill = (d.label, snap.result.pass, snap.result.headline, snap.result.stats.map(\.text))
        } else { Records.shared.note(res) }
        result = res
    }

    // --- The HUD ---------------------------------------------------------------------------------
    private let pr = Prediction()
    private func refreshHud(_ l: LiveRun) {
        let r = l.run, c = r.car
        var h = HudState()
        h.speed = DMath.dhypot(c.vel.x, c.vel.y, c.vel.z)
        h.alt = max(0, c.pos.y - SPEC.comHeight)
        h.sink = max(0, -c.vel.y)
        h.gas = max(0, min(1, c.air / CAR.airMass))
        h.phase = UInt8(r.phase.rawValue)
        h.released = l.released
        h.held = l.thumb.held
        h.stage = thumbStage(r, l.released).rawValue
        h.aimLive = l.thumb.aimLive
        h.throttles = c.throttles
        h.hardware = Hardware.shared.inUse
        if r.phase == .air && l.oneThumb {
            predict(c, h.alt, pr, land: l.thumb.landing)
            let m = markOffset(c, pr, r.course, l.thumb.ref, l.thumb.refA, l.thumb.canA, l.thumb.refF)
            h.markX = m.x; h.markY = m.y; h.hasMark = true
        }
        h.sinkBand = r.phase == .air && c.vel.y < 0 ? landingBand(l, h) : 0
        // main.js flying(): a hop off the ground swaps nothing until it has lasted AIR_HOLD (60 ticks); off the Wall at once.
        let flying = r.phase == .air && (l.released || Double(r.tick) - r.t.airStartTick >= 60)
        h.touchPhase = r.phase == .landed || r.phase == .done ? .landed : flying || (r.phase == .ramp && l.released) ? .air : r.phase == .ramp ? .ramp : .ground
        h.ledge = r.phase == .ramp && !l.released && r.t.progress >= 0.8
        h.rowDone = r.course == "show" && (r.t.crossedRow || r.t.contact)
        h.cue = cue(l, h)
        h.hint = Deck.hint(cue: h.cue)
        if guided { h.guide = guide(l, h) }
        if h != hud { hud = h }
    }
    private func landingBand(_ l: LiveRun, _ h: HudState) -> Int {
        predict(l.run.car, h.alt, pr, land: l.thumb.landing)
        return pr.status == "green" ? 0 : pr.status == "amber" ? 1 : 2
    }

    /// The guided first jump (0249): one short hint at the beat that needs it, gone the moment it's done. On Assist the
    /// computer rolls the car; the hint says to let it, and a tick at each half turn says it's happening.
    private func guide(_ l: LiveRun, _ h: HudState) -> String? {
        let r = l.run
        if wedged || r.phase == .done { return nil }
        let roll = abs(r.t.rollAccum)
        while rollTicks < 2 && roll >= Double.pi * Double(rollTicks + 1) {
            rollTicks += 1
            HapticPlayer.shared.play(HapticEvent(kind: .detent, tick: 0, channel: 5, intensity: rollTicks == 2 ? 0.7 : 0.45, sharpness: 0.85))
        }
        switch h.stage {
        case "climb", "idle": return h.held || h.speed > 2 ? nil : "Hold the pad to climb"
        case "ledge": return l.thumb.driving ? nil : "On the ledge. Tap once to let go"
        case "fly":
            if roll > 0.3 && roll < 2 * Double.pi - 0.3 && !h.held { return "Let it roll" }
            if r.course == "show" && !r.t.crossedRow && r.car.pos.z > SHOW.rowNear { return nil }   // it carries you over the row
            return h.held ? nil : "Hold the pad to land"
        default: return nil
        }
    }

    /// The cue line (src/main.js thumbCues / cues), in the app's words.
    private func cue(_ l: LiveRun, _ h: HudState) -> String {
        let r = l.run, released = l.released
        if r.phase == .done { return result?.card.verdict ?? "" }
        if wedged { return "Stuck · again from the mark" }
        let c = r.car, v = h.speed
        if l.oneThumb {
            let held = h.held
            if r.phase == .drive { return held || v > 2 ? "Climbing · let go to stop" : "Hold the pad to climb" }
            if r.phase == .ramp && !released && r.t.progress >= 0.92 && l.thumb.driving { return "Letting go · out to the lip" }
            if r.phase == .ramp && !released { return r.t.progress >= 0.92 ? "On the ledge · tap to let go" : "Up the curl on suction" }
            if r.phase == .air || released {
                if r.course == "show" && !r.t.crossedRow && c.pos.z > SHOW.rowNear { return "Carrying you over the row" }
                if !held && (c.autoLand > 0 || l.thumb.landing) { return "Auto-land · braking for you" }
                if !held { return "Hold to land: it rolls you out and brakes" }
            }
            if r.phase == .landed { return "Touchdown" }
            return ""
        }
        if r.phase == .drive && v < 2 { return "Hold GO to drive" }
        if r.course != "lineup" {
            if r.phase == .drive && c.pos.z > -40 { return "Fan spooling · crawl in, about 20 km/h" }
            if r.phase == .ramp && r.t.progress < 0.88 { return tier == "assist" ? "Hold GO: Assist holds a crawl on suction" : "Feather GO: crawl up on suction" }
            if r.phase == .ramp && !released && r.t.progress < 0.92 { return "Onto the ledge, then stop" }
            if r.phase == .ramp && !released { return "Upside down on the ledge · RELEASE to let go" }
            let vh = DMath.dhypot(c.vel.x, 0, c.vel.z)
            if r.course == "show" && r.phase == .air && !r.t.crossedRow && vh < 10 && c.pos.z > SHOW.rowNear { return tier == "assist" ? "Hold BOOST + LAND · over the row" : "BOOST · carry about 10 m/s over the row" }
            if tier == "assist" {
                if r.phase == .air && c.autoLand > 0 { return "Auto-LAND · braking for you · LAND next time" }
                if r.phase == .air { return "Hold LAND: it rolls you out and brakes" }
                return ""
            }
            if r.phase == .air { return "Brake: hold LIFT at the BRAKE line" }
            return ""
        }
        let lz = c.pos.z
        if r.phase == .drive && lz > -14 && lz < LINEUP.lineupZ0 { return "Hold LIFT at the line" }
        if r.phase == .air && abs(r.t.rollAccum) < 0.3 && c.vel.y < 4 { return "Stick sideways to roll" }
        if r.phase == .air && abs(r.t.rollAccum) > 5.6 && c.vel.y < 0 { return "Hold LAND" }
        return ""
    }

    static let quiet = [Double](repeating: 0, count: 10)

    static func referenceLog(_ course: String) -> [[Int]]? { vectorLog("ref-\(course)") }
    static func vectorLog(_ name: String) -> [[Int]]? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "json", subdirectory: "runs"),
              let d = try? Data(contentsOf: url), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let log = j["log"] as? [[NSNumber]] else { return nil }
        return log.map { $0.map(\.intValue) }
    }
}

/// A finished run: what the results sheet, the board and the records read.
@MainActor
final class RunResult: Identifiable {
    let post = PostModel(), judges = JudgesModel()
    let id = UUID()
    let course: String
    let card: Card
    let log: [[Int]]
    let telemetry: Telemetry
    let ticks: Int
    init(course: String, card: Card, log: [[Int]], telemetry: Telemetry, ticks: Int) {
        self.course = course; self.card = card; self.log = log; self.telemetry = telemetry; self.ticks = ticks
    }
    private func flag(_ key: String) -> Bool? {
        guard let v = card.flat.first(where: { $0.0 == "facts." + key })?.1, case let .b(b) = v else { return nil }
        return b
    }
    /// Landed, as src/ui.js celebrates it: not a crash or a wreck, and a real jump.
    var landed: Bool { flag("crashed") != true && flag("jumped") != false }
    /// Eligible for the board: a scored run (the web's `eligible`).
    var eligible: Bool { card.total > 0 && drill == nil }
    var coach: [CoachItem] = []
    var drill: (label: String, pass: Bool, headline: String, stats: [String])?
    var dailyOK = false, dailyLine: String?
    /// The wreck, for the crew's lines (0237): nil until the Wreck card is read.
    var crewWreck: CrewWreck?
    /// The Wreck card (0237, 0239): nil for a clean run (nothing came apart) or a drill.
    var wreck: WreckCard?
    /// Wreck Club (0242): the feats this run earned for the first time, and the rank it reached if it rose.
    var newFeats: [WreckClub.Feat] = []
    var rankUp: WreckClub.Rank?
    /// This device's first landing (0249): the results open on its moment. `firstRun`: the run was flown on the first run.
    var firstLanding = false, firstRun = false
}
