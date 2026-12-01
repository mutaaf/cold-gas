// The adaptive quality governor (0432; docs/NATIVE.md §4). One place decides how much the stage draws: it reads the
// frame's measured cost (GPU and CPU, ms), the thermal state, Low Power Mode and the panel's pixel count, and sets the
// knobs every renderer pass reads (QualityKnobs). Pure: no UIKit, no Metal, no clock. The app feeds it once a frame.
//
// The rules (AGENTS.md §3.6, "pixels first, effects last"):
//  - One ladder of rungs, best first. Each rung costs less a second than the one above it (`load`: pixels × Hz × effects).
//    The governor stands on one rung; it steps down one when the frame runs over its budget and up one when the rung above
//    is predicted to fit with room to spare. Pixels go first (120 Hz, 1.0 → 0.8 of the drawable), then the cadence (80,
//    then 60, never a mix: the link is pinned min = max), then pixels again to 0.5, then the effects, one at a time.
//  - Hysteresis: down after `downAfter` frames over 85 % of the budget; up only when the rung above is PREDICTED under 70 %
//    of its own budget for `upAfter` frames, so a step up never lands over the step-down line. A step up that's pushed
//    back down within `bounceWindow` frames doubles that rung's wait (to `maxUpWait`): it can't oscillate.
//  - Heat and Low Power Mode are caps laid over the rung (scale, cadence, effects), never rungs: they bite at once and
//    let go only through the ordinary, slow climb.
//  - A posture change (the Duo folding, a rotation) carries the pixel load across: the new panel starts at the scale that
//    draws as many pixels as the old one did, on the same cadence and effects.
//  - Render only. Nothing here may reach the scored sim, a tick, an input or a collider (the scored sim is bit-exact
//    across devices; a knob that changed physics would make a hot phone score differently). `density` and `lodBias`
//    thin what's DRAWN; Free Drive's props keep their colliders whatever they're drawn with.

/// What the stage may draw this frame. Every renderer pass reads these (tracks A/B/C plug in here; see QualityConsumer).
public struct QualityKnobs: Equatable, Sendable, CustomStringConvertible {
    /// Of the drawable's pixels (each axis), 0.5…1; MetalFX brings it back up to the drawable.
    public var renderScale: Float
    /// The display link's fixed rate (Hz): 120, 80 or 60 on ProMotion; 60 elsewhere. The screen may ask for less (Game.stageHz).
    public var cadence: Int
    /// The optional passes still drawn.
    public var effects: Effects
    /// The key light's shadow map is redrawn every `shadowEvery` frames (1 every frame; 2 every other, the box still follows).
    public var shadowEvery: Int
    /// Instanced scatter, grass, particles' budget: 1 full … 0.5 (render only).
    public var density: Float
    /// Added to every LOD pick: 0 the finest the distance allows, 1 one level coarser (render only).
    public var lodBias: Float

    public struct Effects: OptionSet, Sendable, Hashable {
        public let rawValue: Int
        public init(rawValue: Int) { self.rawValue = rawValue }
        /// Screen-space ambient occlusion (track B).
        public static let ambientOcclusion = Effects(rawValue: 1 << 0)
        /// Screen-space reflections (track B).
        public static let reflections = Effects(rawValue: 1 << 1)
        /// The wet slab's quarter-size mirror pass (0163).
        public static let mirror = Effects(rawValue: 1 << 2)
        /// The lamps' lit air (0291) and the mist's full overdraw budget.
        public static let litAir = Effects(rawValue: 1 << 3)
        public static let all: Effects = [.ambientOcclusion, .reflections, .mirror, .litAir]
    }

    public init(renderScale: Float, cadence: Int, effects: Effects = .all, shadowEvery: Int = 1, density: Float = 1, lodBias: Float = 0) {
        self.renderScale = renderScale; self.cadence = cadence; self.effects = effects
        self.shadowEvery = shadowEvery; self.density = density; self.lodBias = lodBias
    }
    /// The old `shed` level the stage renderer's passes read (0 all; 1 no mirror; 2 no lit air either, half the mist).
    public var shed: Int { !effects.contains(.litAir) ? 2 : !effects.contains(.mirror) ? 1 : 0 }
    /// Free Drive's extras (grass): 2 full, 1 cut back, 0 off.
    public var worldQuality: Int { density >= 0.99 ? 2 : density >= 0.7 ? 1 : 0 }
    /// A frame's relative cost at this rung (the drawable's pixels at 1): pixels drawn, less what the shed effects saved.
    public var frameCost: Double {
        var e = 1.0
        if !effects.contains(.ambientOcclusion) { e -= 0.08 }
        if !effects.contains(.reflections) { e -= 0.08 }
        if !effects.contains(.mirror) { e -= 0.06 }
        if !effects.contains(.litAir) { e -= 0.06 }
        if shadowEvery > 1 { e -= 0.05 }
        e -= Double(1 - density) * 0.16
        e -= Double(lodBias) * 0.05
        return Double(renderScale * renderScale) * e
    }
    /// Work a second, the ladder's order.
    public var load: Double { frameCost * Double(cadence) }
    /// The frame's budget (ms) at this rung's cadence.
    public var budgetMs: Double { 1000 / Double(cadence) }
    /// Every knob no better than `o`'s: `self` is reachable from `o` by shedding only.
    func noBetter(than o: QualityKnobs) -> Bool {
        renderScale <= o.renderScale + 1e-4 && cadence <= o.cadence && o.effects.isSuperset(of: effects)
            && shadowEvery >= o.shadowEvery && density <= o.density + 1e-4 && lodBias >= o.lodBias - 1e-4
    }
    public var description: String {
        "\(cadence) Hz · \(Int((renderScale * 100).rounded()))% · fx \(effects.rawValue) · shadow 1/\(shadowEvery) · density \(density) · lod +\(lodBias)"
    }
}

/// What the device says (ProcessInfo, the screen). Thermal: 0 nominal, 1 fair, 2 serious, 3 critical.
public struct DeviceState: Equatable, Sendable {
    public var thermal: Int
    public var lowPower: Bool
    /// The screen's top rate: 120 on ProMotion, 60 elsewhere (and on the simulator).
    public var maxHz: Int
    public init(thermal: Int = 0, lowPower: Bool = false, maxHz: Int = 120) { self.thermal = thermal; self.lowPower = lowPower; self.maxHz = maxHz }

    /// What heat and Low Power Mode allow, laid over any rung.
    public var cap: QualityKnobs {
        var c = QualityKnobs(renderScale: 1, cadence: maxHz >= 120 ? 120 : 60)
        if lowPower { c.cadence = 60; c.renderScale = 0.75; c.effects.remove(.mirror) }   // iOS holds a Low Power phone at 60 anyway
        if thermal >= 2 { c.cadence = 60; c.renderScale = min(c.renderScale, 0.7); c.effects.subtract([.mirror, .reflections]) }
        if thermal >= 3 { c.renderScale = 0.55; c.effects = []; c.shadowEvery = 2; c.density = 0.5 }
        return c
    }
}

/// One frame's measured cost. `gpuMs` nil where nothing timed it (the simulator's says nothing about a phone's, but it's
/// still fed: the ladder behaves the same, the effects are held, `measuredEffects`).
public struct FrameSample: Equatable, Sendable {
    public var gpuMs: Double?
    public var cpuMs: Double
    public init(gpuMs: Double?, cpuMs: Double = 0) { self.gpuMs = gpuMs; self.cpuMs = cpuMs }
    /// The frame is bound by its slower stage (the CPU's encode and the GPU overlap across the three in flight).
    public var ms: Double { max(gpuMs ?? 0, cpuMs) }
}

/// Track A's GPU timers (or anything else that times a frame) hand their numbers over through this.
public protocol FrameTimeSource: AnyObject {
    /// The last completed frame's cost, or nil before one has completed.
    var lastFrame: FrameSample? { get }
}
/// A pass that reads the knobs (tracks A/B/C): told once when they change, never per frame.
public protocol QualityConsumer: AnyObject {
    func apply(_ knobs: QualityKnobs)
}
/// A pass with history across frames (TAA, temporal AO/SSR, motion vectors; track B). Told when it must start over: the
/// drawable was resized (a fold, a rotation), the render scale moved, or the stage went off screen and came back.
public protocol TemporalHistory: AnyObject {
    func resetHistory(_ why: HistoryReset)
}
public enum HistoryReset: String, Sendable { case resize, scale, resume }

public struct QualityGovernor: Sendable {
    /// The ladder, best first. Built once; `measuredEffects` false stops it before the effects (the simulator).
    public let ladder: [QualityKnobs]
    public private(set) var level = 0
    public private(set) var device: DeviceState
    /// The knobs in force: the rung, with the device's caps laid over it.
    public private(set) var knobs: QualityKnobs
    /// How many steps this session (down, up): a steady phone shows few.
    public private(set) var steps = (down: 0, up: 0)

    public static let downLine = 0.85, upLine = 0.70
    public static let downAfter = 6, settleFrames = 12, upAfter = 240, bounceWindow = 600, maxUpWait = 7200
    /// The pixels a phone is trusted to draw at 120 Hz by default: a 6.9-inch phone's 1320×2868 at 0.8 (the old default).
    public static let pixelBudget = 1320.0 * 2868 * 0.64

    private var ema = 0.0, over = 0, under = 0, sinceChange = 1_000_000, lastUpFrom = -1, sinceUp = 1_000_000
    private var upWait: [Int]
    private let pinnedScale: Float?, pinnedCadence: Int?

    /// `measuredEffects`: whether frame times may shed effects (false on the simulator: its GPU isn't a phone's).
    /// `pinScale` / `pinCadence`: the benches' `-scale` / `-fps`, held whatever the frame costs.
    public init(device: DeviceState = DeviceState(), measuredEffects: Bool = true, pinScale: Float? = nil, pinCadence: Int? = nil) {
        self.device = device
        pinnedScale = pinScale; pinnedCadence = pinCadence
        var l: [QualityKnobs] = []
        let top = device.maxHz >= 120
        for s: Float in [1, 0.95, 0.9, 0.85, 0.8] where top { l.append(QualityKnobs(renderScale: s, cadence: 120)) }
        for s: Float in [0.95, 0.9, 0.85, 0.8] where top { l.append(QualityKnobs(renderScale: s, cadence: 80)) }
        for s: Float in (top ? [0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5] : [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5]) {
            l.append(QualityKnobs(renderScale: s, cadence: 60))
        }
        if measuredEffects {
            // The effects, cheapest to lose first; each rung keeps the one before's losses.
            var k = l[l.count - 1]
            k.shadowEvery = 2; l.append(k)
            k.effects.remove(.reflections); l.append(k)
            k.effects.remove(.mirror); l.append(k)
            k.density = 0.75; l.append(k)
            k.effects.remove(.ambientOcclusion); l.append(k)
            k.lodBias = 1; l.append(k)
            k.effects.remove(.litAir); l.append(k)
            k.density = 0.5; l.append(k)
        }
        ladder = l
        upWait = Array(repeating: QualityGovernor.upAfter, count: l.count)
        knobs = l[0]
        level = 0
        knobs = effective(0)
    }

    /// Where a panel of `pixels` (the drawable's) starts: the 120 Hz rung that draws about `pixelBudget`, 0.8…1.
    public mutating func seed(pixels: Double) {
        let want = Double(min(1, max(0.8, (QualityGovernor.pixelBudget / max(1, pixels)).squareRoot())))
        let i = ladder.firstIndex { Double($0.renderScale) <= want + 1e-4 && $0.cadence == ladder[0].cadence } ?? 0
        move(to: i)
    }

    /// The panel changed size (a fold, a rotation): the same pixels a second on the new panel, same cadence and effects.
    public mutating func panelChanged(from old: Double, to new: Double) {
        guard old > 0, new > 0, pinnedScale == nil else { return }
        let cur = ladder[level]
        let want = Double(cur.renderScale) * (old / new).squareRoot()
        let same = ladder.indices.filter { i in
            let k = ladder[i]
            return k.cadence == cur.cadence && k.effects == cur.effects && k.shadowEvery == cur.shadowEvery && k.density == cur.density && k.lodBias == cur.lodBias
        }
        guard let pick = same.first(where: { Double(ladder[$0].renderScale) <= want + 1e-4 }) ?? same.last else { return }
        move(to: pick)
    }

    /// Thermal state or Low Power Mode changed. A tighter cap bites now; a looser one lets go only through the climb.
    public mutating func update(device d: DeviceState) {
        guard d != device else { return }
        let before = knobs
        device = d
        let after = effective(level)
        if after.noBetter(than: before) { knobs = after; reset(); return }
        // Looser: stand on the first rung that costs no more a second than what's in force, so nothing jumps.
        let i = ladder.indices.first { $0 >= level && effective($0).load <= before.load + 1e-9 } ?? level
        level = i
        knobs = effective(i)
        reset()
    }

    /// Once a frame. Returns true when the knobs changed.
    @discardableResult
    public mutating func frame(_ s: FrameSample) -> Bool {
        let ms = s.ms
        guard ms > 0 else { return false }
        sinceChange += 1; sinceUp += 1
        ema = ema == 0 ? ms : ema * 0.9 + ms * 0.1
        guard sinceChange >= QualityGovernor.settleFrames else { return false }   // frames already in flight carry the old cost
        let budget = knobs.budgetMs
        if ema > budget * QualityGovernor.downLine { over += 1; under = 0 } else { over = 0 }
        if over >= QualityGovernor.downAfter, let d = next(from: level, by: 1) {
            // Pushed back down soon after a climb: that climb waits twice as long next time.
            if lastUpFrom == d && sinceUp < QualityGovernor.bounceWindow { upWait[d] = min(QualityGovernor.maxUpWait, upWait[d] * 2) }
            steps.down += 1
            return move(to: d)
        }
        guard let u = next(from: level, by: -1) else { under = 0; return false }
        let up = effective(u)
        let predicted = ema * up.frameCost / max(1e-6, knobs.frameCost)
        if predicted < up.budgetMs * QualityGovernor.upLine { under += 1 } else { under = 0 }
        if under >= upWait[level] {
            let from = level
            steps.up += 1
            let changed = move(to: u)
            lastUpFrom = from; sinceUp = 0
            return changed
        }
        return false
    }

    /// The rung `i` with the device's caps (and the benches' pins) laid over it.
    public func effective(_ i: Int) -> QualityKnobs {
        var k = ladder[i]
        let c = device.cap
        k.renderScale = min(k.renderScale, c.renderScale)
        k.cadence = min(k.cadence, c.cadence)
        k.effects.formIntersection(c.effects)
        k.shadowEvery = max(k.shadowEvery, c.shadowEvery)
        k.density = min(k.density, c.density)
        k.lodBias = max(k.lodBias, c.lodBias)
        if let p = pinnedScale { k.renderScale = p }
        if let p = pinnedCadence { k.cadence = p }
        return k
    }

    /// The next rung from `i` in direction `by` whose effective knobs differ (caps make some rungs the same).
    private func next(from i: Int, by d: Int) -> Int? {
        let here = effective(i)
        var j = i + d
        while j >= 0 && j < ladder.count {
            if effective(j) != here { return j }
            j += d
        }
        return nil
    }
    @discardableResult
    private mutating func move(to i: Int) -> Bool {
        let before = knobs
        level = i
        knobs = effective(i)
        reset()
        return knobs != before
    }
    private mutating func reset() { ema = 0; over = 0; under = 0; sinceChange = 0 }
}
