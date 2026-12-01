// 0432: the adaptive quality governor. It holds a steady rung on a steady frame, steps down fast and up slowly, never
// oscillates on a frame that sits on its line, lets heat and Low Power Mode bite at once and go slowly, carries the pixel
// load across a fold, and keeps pixels-first-effects-last.
import Testing
@testable import ColdGasQuality

@Suite("The adaptive quality governor")
struct QualityTests {
    /// A GPU whose frame costs `msAtFull` ms at the full drawable and every effect (cost ∝ the rung's frameCost).
    static func run(_ g: inout QualityGovernor, msAtFull: Double, frames: Int, record: ((QualityKnobs) -> Void)? = nil) {
        for _ in 0..<frames {
            g.frame(FrameSample(gpuMs: msAtFull * g.knobs.frameCost))
            record?(g.knobs)
        }
    }

    @Test func theLadderOnlyEverGetsCheaper() {
        let g = QualityGovernor()
        for (a, b) in zip(g.ladder, g.ladder.dropFirst()) { #expect(b.load < a.load, "\(a) → \(b)") }
        // Pixels first: every effect is still on at the last pixel rung (60 Hz, 0.5).
        let firstShed = g.ladder.firstIndex { $0.effects != .all || $0.shadowEvery > 1 || $0.density < 1 || $0.lodBias > 0 }!
        #expect(g.ladder[firstShed - 1] == QualityKnobs(renderScale: 0.5, cadence: 60))
        // The cadence never goes back up on the way down: 120, then 80, then 60.
        let hz = g.ladder.map(\.cadence)
        #expect(hz == hz.sorted(by: >))
        #expect(Set(hz) == [120, 80, 60])
    }

    @Test func aFrameWithRoomStaysOnTheTopRung() {
        var g = QualityGovernor()
        Self.run(&g, msAtFull: 4, frames: 3000)   // 4 ms of 8.3
        #expect(g.level == 0 && g.steps.down == 0)
    }

    @Test func anOverloadedFrameStepsDownUntilItFits() {
        var g = QualityGovernor()
        Self.run(&g, msAtFull: 14, frames: 3000)   // 14 ms at full: needs about half the pixel-hertz
        #expect(g.knobs.budgetMs * QualityGovernor.downLine >= 14 * g.knobs.frameCost)
        // It found the line and stayed: no climbs that came straight back.
        let k = g.knobs
        Self.run(&g, msAtFull: 14, frames: 6000)
        #expect(g.knobs == k)
    }

    @Test func aFrameOnTheLineNeverOscillates() {
        // The worst case for a governor without hysteresis: the cost sits just over the down line at one rung and
        // under the up line at the next. Count the changes over 60 s at 120 Hz.
        for ms in stride(from: 6.0, through: 22.0, by: 0.25) {
            var g = QualityGovernor()
            var changes = 0, last = g.knobs
            Self.run(&g, msAtFull: ms, frames: 7200) { k in if k != last { changes += 1; last = k } }
            // Down to its rung (at most the ladder's length), and then still.
            #expect(changes <= g.ladder.count, "\(ms) ms: \(changes) changes")
            let settled = g.knobs
            Self.run(&g, msAtFull: ms, frames: 7200)
            #expect(g.knobs == settled, "\(ms) ms moved after settling")
        }
    }

    @Test func noisyFramesAreHeldSteady() {
        // ±30 % frame noise around a load that fits one rung comfortably: the knobs hold.
        var g = QualityGovernor()
        var rng = SplitMix(seed: 7)
        var last = g.knobs, changes = 0
        for i in 0..<14400 {
            let noise = 1 + (rng.unit() - 0.5) * 0.6
            g.frame(FrameSample(gpuMs: 9 * g.knobs.frameCost * noise))
            if i > 2400 && g.knobs != last { changes += 1 }
            last = g.knobs
        }
        #expect(changes <= 2)
    }

    @Test func aClimbThatBouncesWaitsLongerEachTime() {
        // The model under-predicts the rung above (a cost that jumps by 60 % there, e.g. a pass that only exists at it):
        // the climb fails, and the next try waits twice as long.
        var g = QualityGovernor()
        var ups: [Int] = []
        for f in 0..<40000 {
            let k = g.knobs
            let ms = (k.cadence == 120 ? 7.2 * 1.6 : 7.2) * k.frameCost
            let before = g.steps.up
            g.frame(FrameSample(gpuMs: ms))
            if g.steps.up > before { ups.append(f) }
        }
        let gaps = zip(ups, ups.dropFirst()).map { $1 - $0 }
        #expect(gaps.count >= 2)
        for (a, b) in zip(gaps, gaps.dropFirst()) { #expect(b >= a) }
        // Doubling to a minute: after that, one try a minute (≈ 18 frames over budget each), never a flicker.
        #expect(gaps.first! < 600 && gaps.last! >= QualityGovernor.maxUpWait)
    }

    @Test func heatAndLowPowerBiteAtOnceAndLetGoSlowly() {
        var g = QualityGovernor()
        Self.run(&g, msAtFull: 3, frames: 100)
        g.update(device: DeviceState(thermal: 2))
        #expect(g.knobs.cadence == 60 && g.knobs.renderScale <= 0.7)
        #expect(!g.knobs.effects.contains(.mirror))
        g.update(device: DeviceState(thermal: 3))
        #expect(g.knobs.renderScale <= 0.55 && g.knobs.effects.isEmpty && g.knobs.density == 0.5)
        // Cooled: nothing jumps back; it climbs one rung at a time, each after its wait.
        let hot = g.knobs
        g.update(device: DeviceState(thermal: 0))
        #expect(g.knobs.load <= hot.load + 1e-9)
        Self.run(&g, msAtFull: 3, frames: QualityGovernor.upAfter - 1)
        #expect(g.knobs.load <= hot.load + 1e-9)
        Self.run(&g, msAtFull: 3, frames: 40000)
        #expect(g.level == 0)

        var lp = QualityGovernor(device: DeviceState(lowPower: true))
        #expect(lp.knobs.cadence == 60 && lp.knobs.renderScale <= 0.75 && !lp.knobs.effects.contains(.mirror))
        Self.run(&lp, msAtFull: 1, frames: 20000)
        #expect(lp.knobs.cadence == 60)   // never above Low Power Mode's 60 however light the frame
    }

    @Test func aFoldCarriesThePixelsAcross() {
        var g = QualityGovernor()
        // Book (951×669 pt at 3×: 2853×2007) to tabletop's top panel (669×455.5 pt: 2007×1367).
        g.seed(pixels: 2853 * 2007)
        #expect(g.knobs.renderScale == 0.8 && g.knobs.cadence == 120)
        let drawn = Double(g.knobs.renderScale * g.knobs.renderScale) * 2853 * 2007
        g.panelChanged(from: 2853 * 2007, to: 2007 * 1367)
        // The smaller panel gets the pixels back as sharpness, up to the full drawable (never more pixels than book drew).
        #expect(g.knobs.cadence == 120 && g.knobs.renderScale == 1)
        let now = Double(g.knobs.renderScale * g.knobs.renderScale) * 2007 * 1367
        #expect(now <= drawn * 1.0001, "\(drawn) → \(now) at \(g.knobs.renderScale)")
        // The other way, a panel with more pixels: the scale falls so the pixels a second stay where they were.
        var h = QualityGovernor()
        h.seed(pixels: 1398 * 2034)   // closed: 0.9
        let closed = Double(h.knobs.renderScale * h.knobs.renderScale) * 1398 * 2034
        h.panelChanged(from: 1398 * 2034, to: 2853 * 2007)
        let open = Double(h.knobs.renderScale * h.knobs.renderScale) * 2853 * 2007
        // 0.8 is 120 Hz's floor: a fold never drops the cadence on a guess; the frame times do, from there.
        #expect(h.knobs.renderScale == 0.8 && h.knobs.cadence == 120 && open > closed)
        // And back: the same rung it left.
        g.panelChanged(from: 2007 * 1367, to: 2853 * 2007)
        #expect(g.knobs.renderScale == 0.8)
    }

    @Test func theSeedFollowsThePanel() {
        var g = QualityGovernor()
        g.seed(pixels: 1320 * 2868); #expect(g.knobs.renderScale == 0.8)   // a 6.9-inch phone: the old default
        g.seed(pixels: 1206 * 2622); #expect(g.knobs.renderScale == 0.85)  // a 6.3-inch phone
        g.seed(pixels: 2007 * 1367); #expect(g.knobs.renderScale == 0.9)   // the Duo's tabletop panel
        g.seed(pixels: 2064 * 2752); #expect(g.knobs.renderScale == 0.8)   // an iPad: never under 0.8 at the start
        #expect(g.knobs.cadence == 120)
    }

    @Test func pinsHold() {
        var g = QualityGovernor(pinScale: 0.6, pinCadence: 60)
        Self.run(&g, msAtFull: 40, frames: 2000)
        #expect(g.knobs.renderScale == 0.6 && g.knobs.cadence == 60)
    }

    @Test func theSimulatorNeverShedsEffects() {
        var g = QualityGovernor(measuredEffects: false)
        Self.run(&g, msAtFull: 200, frames: 4000)
        #expect(g.knobs.effects == .all && g.knobs.renderScale == 0.5 && g.knobs.cadence == 60)
    }

    @Test func aSixtyHertzScreenHasNoProMotionRungs() {
        let g = QualityGovernor(device: DeviceState(maxHz: 60))
        #expect(Set(g.ladder.map(\.cadence)) == [60])
        #expect(g.ladder[0].renderScale == 1)
    }

    @Test func theOldShedLevelsReadTheSame() {
        #expect(QualityKnobs(renderScale: 1, cadence: 120).shed == 0)
        var k = QualityKnobs(renderScale: 1, cadence: 120); k.effects.remove(.mirror); #expect(k.shed == 1)
        k.effects.remove(.litAir); #expect(k.shed == 2)
        #expect(QualityKnobs(renderScale: 1, cadence: 120, density: 0.75).worldQuality == 1)
    }
}

struct SplitMix {
    var s: UInt64
    init(seed: UInt64) { s = seed }
    mutating func next() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) }
    mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
}
