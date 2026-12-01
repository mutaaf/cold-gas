// The app's one quality governor (0432; ColdGasQuality's QualityGovernor, docs/NATIVE.md §4). The stage view feeds it a
// frame's cost (the GPU's, from the command buffer, or track A's timers through FrameTimeSource; the CPU's encode), the
// thermal state, Low Power Mode and the panel's pixels; every renderer reads `knobs` at the top of its frame. Consumers
// (QualityConsumer: track B's AO/SSR, C's scatter and LOD) are told when the knobs change, never per frame.
// Render only: nothing here reaches the sim, a tick or a collider.
import UIKit
import ColdGasQuality

@MainActor
final class QualityCenter {
    static let shared = QualityCenter()
    private(set) var governor: QualityGovernor
    var knobs: QualityKnobs { pinned ?? governor.knobs }
    /// `-rung N` (benches, 0439): the knobs held at the full ladder's rung N (the effects' rungs too, even on the simulator),
    /// whatever the frame costs, so each knob's pass cost shows in `-bench`'s pass times. Index past the end: the last rung.
    private let pinned: QualityKnobs?
    /// Track A's timers, when they're in: preferred over the command buffer's start-to-end.
    weak var timing: FrameTimeSource?
    private var consumers: [WeakConsumer] = []
    private var cpuMs = 0.0
    private var seeded = false
    private var panelPixels = 0.0

    private init() {
        #if targetEnvironment(simulator)
        let measured = false   // the simulator's GPU says nothing about a phone's: pixels and cadence only, as before (0280)
        #else
        let measured = true
        #endif
        let pinScale = Launch.value("-scale").flatMap(Float.init)
        let pinHz = Launch.value("-fps").flatMap(Int.init).map { $0 <= 60 ? 60 : 120 }
        governor = QualityGovernor(device: QualityCenter.deviceNow(), measuredEffects: measured, pinScale: pinScale, pinCadence: pinHz)
        pinned = Launch.value("-rung").flatMap(Int.init).map { n in
            let g = QualityGovernor(device: QualityCenter.deviceNow(), measuredEffects: true, pinScale: pinScale, pinCadence: pinHz)
            return g.effective(max(0, min(n, g.ladder.count - 1)))
        }
        if let p = pinned { print("QUALITY pinned by -rung: \(p)") }
        let nc = NotificationCenter.default
        nc.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { QualityCenter.shared.deviceChanged() } }
        nc.addObserver(forName: .NSProcessInfoPowerStateDidChange, object: nil, queue: .main) { _ in MainActor.assumeIsolated { QualityCenter.shared.deviceChanged() } }
    }

    static func deviceNow() -> DeviceState {
        let p = ProcessInfo.processInfo
        return DeviceState(thermal: p.thermalState.rawValue, lowPower: p.isLowPowerModeEnabled, maxHz: UIScreen.main.maximumFramesPerSecond >= 120 ? 120 : 60)
    }

    func add(_ c: QualityConsumer) { consumers.removeAll { $0.c == nil }; consumers.append(WeakConsumer(c: c)); c.apply(knobs) }

    /// The stage's drawable was (re)sized: the first size seeds the rung, a later one carries the pixel load across.
    func panel(pixels: Double) {
        let old = panelPixels
        panelPixels = pixels
        let before = knobs
        if pinned != nil { return }
        if !seeded { seeded = true; governor.seed(pixels: pixels) } else if old != pixels { governor.panelChanged(from: old, to: pixels) }
        if knobs != before { changed(from: before, why: "panel \(Int(pixels)) px") }
    }
    /// The main thread's encode for the frame just drawn.
    func noteCPU(ms: Double) { cpuMs = ms }
    /// A frame finished on the GPU (the command buffer's completion, hopped to the main thread).
    func sample(gpuMs: Double) {
        // Track A's timers when they measure (their GPU time, the main thread's encode beside it); else the command buffer's.
        let s = timing?.lastFrame.map { FrameSample(gpuMs: $0.gpuMs ?? gpuMs, cpuMs: max($0.cpuMs, cpuMs)) } ?? FrameSample(gpuMs: gpuMs, cpuMs: cpuMs)
        if pinned != nil { return }
        let before = knobs
        if governor.frame(s) { changed(from: before, why: String(format: "frame %.2f ms", s.ms)) }
    }
    private func deviceChanged() {
        if pinned != nil { return }
        let before = knobs
        governor.update(device: QualityCenter.deviceNow())
        if knobs != before { changed(from: before, why: "thermal \(governor.device.thermal) low power \(governor.device.lowPower ? 1 : 0)") }
    }
    private func changed(from old: QualityKnobs, why: String) {
        print("QUALITY \(knobs) (was \(old.cadence) Hz \(Int((old.renderScale * 100).rounded()))%): \(why)")
        Signs.event("quality", "\(knobs)")
        for w in consumers { w.c?.apply(knobs) }
    }
    private struct WeakConsumer { weak var c: QualityConsumer? }
}
