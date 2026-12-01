// 0337: the Lineup's parked row takes damage too (docs/NATIVE-MATTER.md §1.5): each parked vehicle's glass by side and its
// lamps by corner, from the hits the roadster lands on it. Pure and drawn only: it reads the impacts a run already records
// (the replay's HIT events on a body) and is never read by the sim or the scorer, so a scored run's bits can't move.
//
// The vehicle's own frame (the stage's mesh frame): x along its length (its front toward `front`, ±1), z across, y up;
// `cx` the middle of its length, `halfL` / `halfW` its half length and width, `top` its roof's height.
//   glass   four panes' worth, by which way the glass faces: 0 the −z side, 1 the +z side, 2 the windscreen, 3 the rear
//           screen. A hit from above (the roadster coming down on the roof, as the Lineup's short landings do) takes the
//           pane nearest it the same way. A flank hit past 5 m/s crazes that side's glass (milky, laced with cracks); past 9 m/s, or a second
//           crazing hit on that side, it's shattered (the frame dark and empty, its glass on the ground). An end hit
//           past 10 m/s crazes that end's screen, past 14 m/s shatters it. ESTIMATE: tempered side glass breaks at a sharp
//           blow (a few kN at a point), laminated screens craze long before they hole; the speeds are the closing speeds at
//           which the roadster's own canopy does (CarDamage: crazed > 5 m/s on a flank, shattered > 11).
//   lamps   four corners: 0 front −z, 1 front +z, 2 rear −z, 3 rear +z. An end hit below the roof past 4 m/s takes the lamp on its
//           corner, past 8 m/s both of that end's (crash.js's own thresholds for the roadster's ends).
public struct ParkedShape: Equatable, Sendable {
    public var cx: Float, halfL: Float, halfW: Float, front: Float, top: Float
    public init(cx: Float, halfL: Float, halfW: Float, front: Float, top: Float = 1.45) {
        self.cx = cx; self.halfL = halfL; self.halfW = halfW; self.front = front; self.top = top
    }
}

public struct ParkedDamage: Equatable, Sendable {
    public enum Glass: UInt8, Sendable { case intact, crazed, shattered }
    public var glass: [Glass] = [.intact, .intact, .intact, .intact]
    public var lampOut: [Bool] = [false, false, false, false]
    public var hits = 0
    public init() {}
    public var damaged: Bool { hits > 0 && (glass.contains { $0 != .intact } || lampOut.contains(true)) }

    /// What a hit changed (for the flakes and the crunch).
    public struct Change: Equatable, Sendable { public var shattered: Int? = nil; public var crazed: Int? = nil; public var lamps = 0 }

    /// A hit at `local` (the vehicle's frame, m) at `speed` m/s closing.
    @discardableResult
    public mutating func apply(local p: (Float, Float, Float), speed v: Float, shape s: ParkedShape) -> Change {
        var c = Change()
        guard v.isFinite, p.0.isFinite, p.2.isFinite, v > 1.6 else { return c }
        hits += 1
        let dx = (p.0 - s.cx) / max(0.1, s.halfL), dz = p.2 / max(0.1, s.halfW)
        let plus = dz >= 0
        let fromAbove = p.1 >= s.top * 0.72 && abs(dx) < 0.85
        if fromAbove || abs(dz) >= abs(dx) * 0.9 {   // a flank, or the glass from above
            let k = fromAbove && abs(dx) > 0.25 ? (dx * s.front > 0 ? 2 : 3) : (plus ? 1 : 0)
            if v > 9 || (glass[k] == .crazed && v > 5) { if glass[k] != .shattered { glass[k] = .shattered; c.shattered = k } }
            else if v > 5 && glass[k] == .intact { glass[k] = .crazed; c.crazed = k }
            return c
        }
        let front = dx * s.front > 0
        let base = front ? 0 : 2
        if v > 8 { for i in [base, base + 1] where !lampOut[i] { lampOut[i] = true; c.lamps += 1 } }
        else if v > 4 { let i = base + (plus ? 1 : 0); if !lampOut[i] { lampOut[i] = true; c.lamps += 1 } }
        let g = front ? 2 : 3
        if v > 14 { if glass[g] != .shattered { glass[g] = .shattered; c.shattered = g } }
        else if v > 10 && glass[g] == .intact { glass[g] = .crazed; c.crazed = g }
        return c
    }
}
