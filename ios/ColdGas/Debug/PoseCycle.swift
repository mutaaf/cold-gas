// `-pose-cycle <seconds>` (Debug, 0430): the Duo's postures in turn on any simulator, as the fold would move them, to measure
// what a posture change costs: each pose is laid out as its measured window (docs/NATIVE.md §5, `-window`'s emulation), and
// between two resizes the stage view's PoseMeter prints one line:
//   POSE <pose> drawable WxH px N knobs … · frames n interval mean/sd/p99 ms · hitches h · cpu mean ms · compiles-after-launch c
// The cycle: book → tabletop → closed → closed on its side → book, then it prints POSE done and (with -pose-cycle-exit) quits.
#if DEBUG
import UIKit
import ColdGasLayout
import ColdGasQuality

@MainActor
enum PoseCycle {
    /// The pose and the window in force (nil: the launch arguments').
    static var pose: String?
    static var window: CGSize?
    static let poses: [(String, CGSize)] = [
        ("book", CGSize(width: 951, height: 669)), ("tabletop", CGSize(width: 669, height: 951)),
        ("closed", CGSize(width: 466, height: 678)), ("closedSideways", CGSize(width: 678, height: 466)), ("book", CGSize(width: 951, height: 669)),
    ]
    static func startIfAsked(_ relayout: @escaping () -> Void) {
        guard let secs = Launch.value("-pose-cycle").flatMap(Double.init) else { return }
        func step(_ i: Int) {
            if i >= poses.count {
                print("POSE done"); Ready.mark("pose-cycle")
                if Launch.args.contains("-pose-cycle-exit") { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { exit(0) } }
                return
            }
            let (p, w) = poses[i]
            pose = p == "closedSideways" ? "closed" : p; window = w
            PoseMeter.next = p
            relayout()
            DispatchQueue.main.asyncAfter(deadline: .now() + secs) { step(i + 1) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + secs) { step(0) }
    }
}

/// The frames between two resizes.
struct PoseMeter {
    @MainActor static var next = "launch"
    private var name = "launch", size = PixelSize(w: 0, h: 0)
    private var intervals: [Double] = [], cpu: [Double] = [], hitches = 0, compiles = 0
    mutating func frame(intervalMs: Double, cpuMs: Double, period: Double) {
        guard intervals.count < 20000 else { return }
        intervals.append(intervalMs); cpu.append(cpuMs)
        if intervalMs > period * 1.5 { hitches += 1 }
    }
    /// `knobs`: the governor's as the pose ends (before the new panel's carry).
    @MainActor mutating func resized(to s: PixelSize, knobs k: QualityKnobs, compiles c: Int) {
        report(knobs: k, compilesNow: c)
        name = PoseMeter.next; size = s; compiles = c
        intervals.removeAll(keepingCapacity: true); cpu.removeAll(keepingCapacity: true); hitches = 0
    }
    /// One line for the pose that's ending.
    func report(knobs k: QualityKnobs, compilesNow: Int) {
        guard intervals.count > 10 else { return }
        let n = Double(intervals.count)
        let mean = intervals.reduce(0, +) / n
        let sd = (intervals.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / n).squareRoot()
        let p99 = intervals.sorted()[min(intervals.count - 1, Int(n * 0.99))]
        let rendered = Int(Double(size.w) * Double(k.renderScale)) * Int(Double(size.h) * Double(k.renderScale))
        print(String(format: "POSE %@ drawable %@ px %d rendered %d · %@ · frames %d interval mean %.2f sd %.2f p99 %.2f ms · hitches %d · cpu mean %.2f ms · compiles-after-launch %d → %d",
                     name, size.description, size.pixels, rendered, k.description, intervals.count, mean, sd, p99, hitches, cpu.reduce(0, +) / n, compiles, compilesNow))
    }
}
#endif
