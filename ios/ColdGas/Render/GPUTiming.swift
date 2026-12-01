// Per-pass GPU time, encode signposts and the frame's attachment traffic (0400; docs/NATIVE-FREEDRIVE.md §9.9).
//
//   Counters  where the GPU samples timestamps at stage boundaries (Apple7+ phones: A14 on), every render and compute pass of a
//             frame gets a start-of-vertex and an end-of-fragment (or start/end of dispatch) sample in one
//             MTLCounterSampleBuffer, a ring of `Renderer.inFlight` frames × `maxPasses` passes. The frame stays ONE command
//             buffer; the samples are resolved in its completion handler and converted to ms with the device's own GPU↔CPU
//             clock pair (sampleTimestamps). On a TBDR GPU a pass's vertex work can overlap the previous pass's fragments, so
//             the spans can add up to a little more than the frame.
//   Split     where it can't (the simulator, older GPUs): under -bench / -perf / -gpu-timing each pass group is committed as
//             its own command buffer and timed by gpuStartTime/gpuEndTime (what -bench always did). The split costs a few
//             commits a frame; it's never on outside a measurement.
//   Off       otherwise: nothing is sampled and nothing is split. `cmd.pass(d, "name")` still counts the pass.
//
// Signposts: every pass group's encode is an os_signpost interval ("encode" category, the group's name), so Instruments'
// Points of Interest lines up the CPU's encode with Metal System Trace's GPU passes (which carry the same labels when
// -gpu-labels is on). A signpost costs well under a µs when Instruments isn't recording; no string is built per frame.
//
// Traffic: each render pass's attachments as a TBDR GPU moves them: a `.load` reads the texture in, a `.store` writes it
// out, a resolve writes the resolve texture, and a memoryless attachment moves nothing. Summed per frame (MB) under a
// measurement; it's the bandwidth the frame asks for at its attachments (texture sampling isn't counted).
import Metal
import os
import QuartzCore
import ColdGasQuality

final class GPUTiming: @unchecked Sendable {
    enum Source: String { case counters, split, off }
    static let maxPasses = 32
    /// What this device and launch measure with. Counters on a phone that has them; split on the simulator under a measurement.
    let source: Source
    let times = PassTimes()
    private let buffer: MTLCounterSampleBuffer?
    private let device: MTLDevice
    /// Each ring slot's pass names in order (StaticString: no allocation), and how many it used this frame.
    private var names: [[StaticString]]
    private var used: [Int]
    private var slot = 0
    private let lock = NSLock()
    /// GPU ticks → ns: two (cpu, gpu) pairs from sampleTimestamps, re-taken every few seconds.
    private var cal0: (cpu: MTLTimestamp, gpu: MTLTimestamp) = (0, 0), nsPerTick = 1.0, calFrames = 0
    /// The frame's last measured total (ms, from the samples' first start to last end; or the split buffers' sum).
    private(set) var lastFrameMs: Double {
        get { lock.lock(); defer { lock.unlock() }; return lastMs }
        set { lock.lock(); lastMs = newValue; lock.unlock() }
    }
    private var lastMs = 0.0
    /// -gpu-labels: encoders get their pass's name (Metal System Trace, a GPU capture). Off by default: a label is a string.
    static let labels = Launch.args.contains("-gpu-labels")
    /// The current frame's timing (set by the renderer while it encodes; main thread only).
    nonisolated(unsafe) static var current: GPUTiming?

    init(device: MTLDevice) {
        self.device = device
        // Counters cost a few samples a frame, so -perf takes them; a split changes the frame's CPU (a commit a group), so -perf
        // splits only when asked (-gpu-timing), and its CPU columns stay comparable with runs before 0400.
        let measuring = Launch.bench || PerfProbe.on || Launch.args.contains("-gpu-timing")
        let splitOK = Launch.bench || Launch.args.contains("-gpu-timing")
        names = Array(repeating: [], count: Renderer.inFlight)
        used = Array(repeating: 0, count: Renderer.inFlight)
        for i in 0..<Renderer.inFlight { names[i].reserveCapacity(GPUTiming.maxPasses) }
        var buf: MTLCounterSampleBuffer?
        if measuring && !Launch.args.contains("-gpu-split"), device.supportsCounterSampling(.atStageBoundary),
           let ts = device.counterSets?.first(where: { $0.name == MTLCommonCounterSet.timestamp.rawValue }) {
            let d = MTLCounterSampleBufferDescriptor()
            d.counterSet = ts; d.storageMode = .shared; d.label = "pass timestamps"
            d.sampleCount = Renderer.inFlight * GPUTiming.maxPasses * 2
            buf = try? device.makeCounterSampleBuffer(descriptor: d)
        }
        buffer = buf
        source = buf != nil ? .counters : splitOK ? .split : .off
        if buf != nil { calibrate() }
    }

    private func calibrate() {
        let (c, g) = device.sampleTimestamps()
        if cal0.cpu != 0, g > cal0.gpu, c > cal0.cpu {
            nsPerTick = Double(c - cal0.cpu) / Double(g - cal0.gpu)
        } else if cal0.cpu == 0 { cal0 = (c, g); return }
        cal0 = (c, g)
    }

    /// A new frame in ring slot `fi`: its pass list starts over. (Main thread; the slot's previous frame has completed: the
    /// renderer's semaphore holds `inFlight`.)
    func begin(slot fi: Int) {
        guard source == .counters else { return }
        slot = fi
        lock.lock(); names[fi].removeAll(keepingCapacity: true); used[fi] = 0; lock.unlock()
        calFrames += 1
        if calFrames % 600 == 2 { calibrate() }
    }

    /// Sample this render pass's start and end (counters), and note it.
    func attach(_ d: MTLRenderPassDescriptor, _ name: StaticString) {
        guard source == .counters, let buffer else { return }
        let k = used[slot]
        guard k < GPUTiming.maxPasses else { return }
        let base = (slot * GPUTiming.maxPasses + k) * 2
        guard let a = d.sampleBufferAttachments[0] else { return }
        a.sampleBuffer = buffer
        a.startOfVertexSampleIndex = base; a.endOfVertexSampleIndex = MTLCounterDontSample
        a.startOfFragmentSampleIndex = MTLCounterDontSample; a.endOfFragmentSampleIndex = base + 1
        names[slot].append(name); used[slot] = k + 1
    }
    func attach(_ d: MTLComputePassDescriptor, _ name: StaticString) {
        guard source == .counters, let buffer else { return }
        let k = used[slot]
        guard k < GPUTiming.maxPasses else { return }
        let base = (slot * GPUTiming.maxPasses + k) * 2
        guard let a = d.sampleBufferAttachments[0] else { return }
        a.sampleBuffer = buffer
        a.startOfEncoderSampleIndex = base; a.endOfEncoderSampleIndex = base + 1
        names[slot].append(name); used[slot] = k + 1
    }

    /// The frame's samples, read when its command buffer has completed (any thread): each pass's span, summed by name.
    func resolve(slot fi: Int) {
        guard source == .counters, let buffer else { return }
        lock.lock(); let n = used[fi], list = names[fi]; lock.unlock()
        guard n > 0, let data = try? buffer.resolveCounterRange((fi * GPUTiming.maxPasses * 2)..<((fi * GPUTiming.maxPasses + n) * 2)) else { return }
        let k = nsPerTick
        var first = UInt64.max, last: UInt64 = 0
        var sums: [(StaticString, Double)] = []
        sums.reserveCapacity(n)
        data.withUnsafeBytes { raw in
            let ts = raw.bindMemory(to: MTLCounterResultTimestamp.self)
            for i in 0..<min(n, ts.count / 2) {
                let s = ts[i * 2].timestamp, e = ts[i * 2 + 1].timestamp
                // An unsampled or failed slot reads 0 or MTLCounterErrorValue: skip it.
                guard s != 0, e != 0, s != MTLCounterErrorValue, e != MTLCounterErrorValue, e >= s else { continue }
                first = min(first, s); last = max(last, e)
                let ms = Double(e - s) * k / 1e6
                if let j = sums.firstIndex(where: { $0.0.utf8Start == list[i].utf8Start }) { sums[j].1 += ms } else { sums.append((list[i], ms)) }
            }
        }
        for (name, ms) in sums { times.add(name.description, ms) }
        if last > first { lastFrameMs = Double(last - first) * k / 1e6; times.frame(lastFrameMs) }
    }

    /// Split mode: a pass group's buffer has completed (any thread; a frame's buffers complete in order). The last one returns
    /// the frame's sum and starts the slot over.
    private var splitSum = [Double](repeating: 0, count: Renderer.inFlight)
    @discardableResult func addSplit(_ name: String, slot fi: Int, ms: Double, last: Bool = false) -> Double {
        times.add(name, ms)
        lock.lock(); splitSum[fi] += ms; let total = splitSum[fi]; if last { splitSum[fi] = 0 }; lock.unlock()
        if last { times.frame(total); lastFrameMs = total }
        return total
    }

    // MARK: - Encode signposts (every mode)

    static let poster = OSSignposter(subsystem: ReportCenter.subsystem, category: "encode")
    private var openName: StaticString = "frame"
    private var openState: OSSignpostIntervalState?
    /// The encode moves on to pass group `name`: the previous group's interval closes, this one opens.
    func mark(_ name: StaticString) {
        if let s = openState { GPUTiming.poster.endInterval(openName, s) }
        openName = name
        openState = GPUTiming.poster.beginInterval(name, id: .exclusive)
    }
    func endMarks() {
        if let s = openState { GPUTiming.poster.endInterval(openName, s) }
        openState = nil
    }
}

/// 0432 x 0400: the governor (QualityCenter) prefers the passes' own GPU time to the command buffer's start-to-end when this
/// launch measures (counters on a phone, split buffers under a bench); otherwise nil, and the command buffer's is used.
extension GPUTiming: FrameTimeSource {
    var lastFrame: FrameSample? {
        guard source != .off else { return nil }
        let ms = lastFrameMs
        return ms > 0 ? FrameSample(gpuMs: ms) : nil
    }
}

/// Per-pass GPU milliseconds over a measurement (thread-safe: completion handlers run off the main thread). A name that runs
/// several passes a frame (bloom's seven) is summed within the frame by the caller, so each average is per frame.
final class PassTimes {
    private var sum: [String: Double] = [:], n: [String: Int] = [:]
    private var frameSum = 0.0, frames = 0
    private let lock = NSLock()
    func add(_ k: String, _ ms: Double) { lock.lock(); sum[k, default: 0] += ms; n[k, default: 0] += 1; lock.unlock() }
    func frame(_ ms: Double) { lock.lock(); frameSum += ms; frames += 1; lock.unlock() }
    /// Passes in the frame's order, then any other name seen (a layer's, the world's), each "name ms".
    static let order = ["world", "shadow", "mirror", "main", "motion", "ao", "ssr", "compose", "glow", "bloom", "film", "taa", "metalfx", "present"]
    private func ordered() -> [(String, Double)] {
        let keys = PassTimes.order.filter { n[$0] != nil } + n.keys.filter { !PassTimes.order.contains($0) }.sorted()
        return keys.map { k in (k, sum[k, default: 0] / Double(max(1, n[k] ?? 1))) }
    }
    /// "shadow 0.31 · main 1.20 · …" (the bench's passes line).
    func report() -> String {
        lock.lock(); defer { lock.unlock() }
        return ordered().map { String(format: "%@ %.2f", $0.0, $0.1) }.joined(separator: " · ")
    }
    /// "shadow:0.31/main:1.20/…" (the PERF line's gpupass=, no spaces), and the frame's own span when counters gave one.
    func compact() -> String {
        lock.lock(); defer { lock.unlock() }
        let s = ordered().map { String(format: "%@:%.3f", $0.0, $0.1) }.joined(separator: "/")
        return s.isEmpty ? "-" : s
    }
    var frameAvg: Double { lock.lock(); defer { lock.unlock() }; return frames > 0 ? frameSum / Double(frames) : 0 }
    /// The two biggest passes, for the HUD: "main 1.2 · shadow 0.3".
    func top(_ k: Int) -> String {
        lock.lock(); defer { lock.unlock() }
        return ordered().sorted { $0.1 > $1.1 }.prefix(k).map { String(format: "%@ %.1f", $0.0, $0.1) }.joined(separator: " · ")
    }
    func reset() { lock.lock(); sum = [:]; n = [:]; frameSum = 0; frames = 0; lock.unlock() }
}

/// 0403: pipelines compiled on the main thread once the first frame is up: each one is a hitch (a frame or several). The
/// archive makes a phone's quick after the first launch; the simulator has no archive, so every one there is a full compile.
/// `-perf`'s line reports the count and the milliseconds (`compiles=`, `compilems=`) over the whole process, not the window.
enum PipelineStats {
    nonisolated(unsafe) private static var count = 0, ms = 0.0
    nonisolated(unsafe) static var firstFrame = false
    private static let lock = NSLock()
    /// Make a pipeline (or anything that compiles one), counting it when it lands on the main thread after the first frame.
    @inline(__always) static func time<T>(_ work: () throws -> T) rethrows -> T {
        guard firstFrame && Thread.isMainThread else { return try work() }
        let t0 = CACurrentMediaTime()
        defer { let d = (CACurrentMediaTime() - t0) * 1000; lock.lock(); count += 1; ms += d; lock.unlock() }
        return try work()
    }
    static var summary: (count: Int, ms: Double) { lock.lock(); defer { lock.unlock() }; return (count, ms) }
}
