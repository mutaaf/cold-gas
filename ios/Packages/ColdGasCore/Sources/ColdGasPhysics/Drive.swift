// Free Drive's world near the car, for the engine (docs/NATIVE-FREEDRIVE.md §5): what src/sim/world.js streamFree does
// for the web's roads, done for the lattice world. Unscored: nothing here runs on a scored course (World.streamer is nil
// there), and nothing a drive does reaches a score.
//   - The ground in 16 m cells, as trimeshes of the exact ground (ColdGasWorld's carved land) on 2 m posts, split by
//     what's underfoot: asphalt, the gravel shoulder, the land (its material by biome and slope). Within ±WIN cells of
//     the car; the 3 × 3 round it built at once if they're missing, the rest built off the main thread and added two a
//     tick, nearest first.
//   - Tree trunks and boulders as solids (cylinders and balls) in the 128 m prop cells round the car.
//   - The origin (World.ox/oz) floats: 0 within NEAR of the centre (where the stage's own colliders are, the floor, the
//     Wall, the steel, the launch site, all built at 0), else the car's position snapped to a cell, moved when the car is
//     REBASE metres off it. A move takes the stage's colliders out (they're kilometres away), puts the parked bodies and
//     the car where they were, and rebuilds the cells round the car: the engine never sees a coordinate past ≈ 600 m.
#if canImport(CRapier)
import Foundation
import CRapier
import ColdGasCore
import ColdGasWorld

/// What streams things into a world near the car, once a tick before the car's forces (World.preStep).
public protocol WorldStreamer: AnyObject { func tick(_ w: World) }

public final class DriveStreamer: WorldStreamer {
    public static let cell = 16.0, posts = 8, win = 3, rebase = 512.0, near = 2200.0
    public let world: FreeWorld
    /// One cell's ground, built off the main thread: vertices relative to its corner, three index lists.
    struct CellData { let ix: Int, iz: Int; let v: [Float]; let asphalt: [UInt32], gravel: [UInt32], land: [UInt32]; let mat: Material; let lo: Double, hi: Double }
    private struct Built { var cols: [UInt64]; let solid: Solid }
    private var cells: [Int64: Built] = [:]
    private var data: [Int64: CellData] = [:]
    private var props: [Int64: Built] = [:]
    private var propData: [Int64: [PropSolid]] = [:]
    private var asked = Set<Int64>(), propAsked = Set<Int64>()
    private var done: [CellData] = [], propDone: [(Int64, [PropSolid])] = []
    private let lock = NSLock()
    private let queue = DispatchQueue(label: "coldgas.drive.cells", qos: .userInitiated, attributes: .concurrent)
    private var at = (Int.min, Int.min)
    public private(set) var rebases = 0
    /// The roadside near the car (0227): each breakable item's fixed collider, by the collider's handle.
    struct Item { let cell: Int64; let index: Int; let solid: PropSolid }
    private var items: [UInt64: Item] = [:]
    /// What's been broken loose, by cell and index, and the body it became; bodies put away for the next break.
    private var broken: [Int64: [Int: LooseBody]] = [:]
    private var spare: [LooseKind: [LooseBody]] = [:]
    /// Breaks and restorations since the app last asked (it hides and shows the drawn instances).
    public struct Change: Sendable { public let cx: Int, cz: Int, item: Int, broken: Bool, kind: PropSolid.Kind, x: Double, y: Double, z: Double, speed: Double }
    private var changes: [Change] = []
    public func drainChanges() -> [Change] { defer { changes.removeAll(keepingCapacity: true) }; return changes }
    /// 0423: a blow an item held (a trunk under its strength, a bend sign, a delineator bent over): where it stands, the push
    /// (unit x, z), how hard against what it holds (0…1). The app swings its instance (pixels only).
    public struct Hold: Sendable { public let x, z, nx, nz, k: Double; public let kind: PropSolid.Kind; public let radius: Double }
    private var holds: [Hold] = []
    private var recentHolds: [(x: Double, z: Double, tick: Int)] = []
    public func drainHolds() -> [Hold] { defer { holds.removeAll(keepingCapacity: true) }; return holds }
    /// 0425: where knocked-down pieces came to rest, by prop cell and item, laid back there when the cell comes round again.
    struct Pose { let x, y, z, qx, qy, qz, qw: Double }
    private var lying: [Int64: [Int: Pose]] = [:]
    private var lyingOrder: [(Int64, Int)] = []
    public static let lyingCap = 384
    /// 0424: delineators lying under the car, standing back up after `until` (ticks).
    private struct Bent { let item: Item; let until: Int }
    private var bent: [Bent] = []
    private var ticks = 0
    /// 0424: the standing delineators in the prop cells round the car (no colliders).
    private var postItems: [Int64: [Item]] = [:]
    /// Counters (tests, the stats line): pieces laid back down, posts bent over.
    public private(set) var relaid = 0, bends = 0
    /// Pieces remembered lying (tests).
    public var lyingCount: Int { lying.values.reduce(0) { $0 + $1.count } }
    public init(world: FreeWorld) { self.world = world }

    @inline(__always) static func key(_ i: Int, _ j: Int) -> Int64 { (Int64(Int32(truncatingIfNeeded: i)) << 32) | Int64(UInt32(bitPattern: Int32(truncatingIfNeeded: j))) }

    /// Aero downforce for the drive's car (0224): ½ρ·ClA·v² along the car's own down. ClA 0.35 m² is an ESTIMATE for a
    /// low two-seat roadster with a rear wing (road sports cars measure ≈ 0.1–0.6 m²; race cars several m²): about 340 N
    /// at 40 m/s, 2 % of its weight, enough to steady a fast sweeper and no more. Drive only: scored courses have no
    /// streamer, so their forces are untouched (the run vectors prove it).
    public static let clA = 0.35, rho = 1.225
    public var aero = true
    @inline(__always) public static func downforce(_ v: Double) -> Double { 0.5 * rho * clA * v * v }

    public func tick(_ w: World) {
        // A position that isn't a number (or is past any world) would trap converting to a cell index (0229): the
        // drive's safety net (FreeDrive) puts the car back; the streamer leaves the world as it is meanwhile.
        guard let p = w.carPos, p.x.isFinite, p.z.isFinite, abs(p.x) < 1e9, abs(p.z) < 1e9 else { return }
        ticks += 1
        origin(w, p.x, p.z)
        standBent(w, car: (p.x, p.z))
        if aero, let v = w.carVel, let q = w.carQuat {
            let f = DriveStreamer.downforce((v.x * v.x + v.y * v.y + v.z * v.z).squareRoot())
            // The car's up, from its rotation: −f along it.
            let ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x)
            w.carF.x -= f * ux; w.carF.y -= f * uy; w.carF.z -= f * uz
        }
        let C = DriveStreamer.cell, ix = Int((p.x / C).rounded(.down)), iz = Int((p.z / C).rounded(.down))
        lock.lock(); let fresh = done; done.removeAll(); let freshProps = propDone; propDone.removeAll(); lock.unlock()
        for d in fresh { data[DriveStreamer.key(d.ix, d.iz)] = d }
        for (k, s) in freshProps { propData[k] = s }
        let W = DriveStreamer.win
        if (ix, iz) != at {
            at = (ix, iz)
            for (k, c) in cells where cheb(k, ix, iz) > W + 1 { drop(w, c); cells[k] = nil }
            for k in data.keys where cheb(k, ix, iz) > W + 4 { data[k] = nil; asked.remove(k) }
        }
        // The cells round the car: now.
        for j in (iz - 1)...(iz + 1) { for i in (ix - 1)...(ix + 1) {
            let k = DriveStreamer.key(i, j)
            if cells[k] != nil || onFloor(w, i, j) { continue }
            let d = data[k] ?? DriveStreamer.build(world, i, j)
            data[k] = d
            cells[k] = add(w, d)
        } }
        // The rest of the window: what's been built, two a tick, nearest first; ask for what hasn't.
        var added = 0
        for r in 2...W { for j in (iz - r)...(iz + r) { for i in (ix - r)...(ix + r) where max(abs(i - ix), abs(j - iz)) == r {
            let k = DriveStreamer.key(i, j)
            if cells[k] != nil || onFloor(w, i, j) { continue }
            if let d = data[k] { if added < 2 { cells[k] = add(w, d); added += 1 } }
            else if !asked.contains(k) {
                asked.insert(k)
                let wd = world
                queue.async { [weak self] in
                    let d = DriveStreamer.build(wd, i, j)
                    guard let self else { return }
                    self.lock.lock(); self.done.append(d); self.lock.unlock()
                }
            }
        } } }
        // Trunks and boulders in the prop cells round the car.
        let P = PropSpec.cell, pi = Int((p.x / P).rounded(.down)), pj = Int((p.z / P).rounded(.down))
        for (k, c) in props where cheb(k, pi, pj) > 2 { drop(w, c); props[k] = nil; postItems[k] = nil; restore(w, k) }
        for b in spare.values.joined() { park(w, b) }
        for k in propData.keys where cheb(k, pi, pj) > 4 { propData[k] = nil; propAsked.remove(k) }
        for j in (pj - 1)...(pj + 1) { for i in (pi - 1)...(pi + 1) {
            let k = DriveStreamer.key(i, j)
            if props[k] != nil { continue }
            if let s = propData[k] { props[k] = addProps(w, s, cell: k); continue }
            if propAsked.contains(k) { continue }
            propAsked.insert(k)
            let wd = world
            queue.async { [weak self] in
                let s = wd.props(i, j).solids
                guard let self else { return }
                self.lock.lock(); self.propDone.append((k, s)); self.lock.unlock()
            }
        } }
    }

    @inline(__always) private func cheb(_ k: Int64, _ i: Int, _ j: Int) -> Int {
        let ki = Int(Int32(truncatingIfNeeded: k >> 32)), kj = Int(Int32(truncatingIfNeeded: k))
        return max(abs(ki - i), abs(kj - j))
    }
    /// Wholly on the stage's floor while the floor is there (the floor collider is the ground).
    private func onFloor(_ w: World, _ i: Int, _ j: Int) -> Bool {
        if w.centre.isEmpty { return false }
        let C = DriveStreamer.cell, x0 = Double(i) * C, z0 = Double(j) * C
        return abs(x0) < ColdGasWorld.Site.half && abs(x0 + C) < ColdGasWorld.Site.half && abs(z0) < ColdGasWorld.Site.half && abs(z0 + C) < ColdGasWorld.Site.half
    }

    // MARK: - Building

    /// The ground's material for the engine (0330: through GroundMatter, so snow is snow, not gravel, and water above the
    /// snow line is ice). `y`: the ground's height (freezing above GroundMatter.snowLine).
    static func material(_ s: Surface, y: Double = 0) -> Material {
        GroundMatter.of(s, freezing: y > GroundMatter.snowLine).material()
    }
    /// One cell's ground (pure: any thread).
    static func build(_ world: FreeWorld, _ ix: Int, _ iz: Int) -> CellData {
        let C = cell, N = posts, step = C / Double(N), x0 = Double(ix) * C, z0 = Double(iz) * C
        let q = world.roads.query(minX: x0, minZ: z0, maxX: x0 + C, maxZ: z0 + C)
        var v = [Float](repeating: 0, count: (N + 1) * (N + 1) * 3)
        var surf = [Surface](repeating: .grass, count: (N + 1) * (N + 1))
        var lo = Double.infinity, hi = -Double.infinity
        var mid = GroundPoint()
        for j in 0...N { for i in 0...N {
            let g = world.ground(x0 + Double(i) * step, z0 + Double(j) * step, q)
            let k = j * (N + 1) + i
            v[k * 3] = Float(Double(i) * step); v[k * 3 + 1] = Float(g.y); v[k * 3 + 2] = Float(Double(j) * step)
            surf[k] = g.surface
            lo = min(lo, g.y); hi = max(hi, g.y)
            if i == N / 2 && j == N / 2 { mid = g }
        } }
        // The land's material: the cell's middle, by its slope across the cell.
        let a = Double(v[1]), b = Double(v[N * 3 + 1]), c = Double(v[(N * (N + 1)) * 3 + 1])
        let sx = (b - a) / C, sz = (c - a) / C, slope = 1 - 1 / (sx * sx + 1 + sz * sz).squareRoot()
        var gm = mid; gm.surface = .grass
        let mat = material(FreeWorld.surface(gm, slope: slope), y: mid.y)
        var asphalt: [UInt32] = [], gravel: [UInt32] = [], land: [UInt32] = []
        func road(_ s: Surface) -> Int { s == .asphalt || s == .concrete ? 2 : s == .gravel ? 1 : 0 }
        for j in 0..<N { for i in 0..<N {
            let A = j * (N + 1) + i, B = A + 1, Cc = A + N + 1, D = Cc + 1
            // The split the renderer makes: (0,0)–(1,1).
            for t in [(A, D, B), (A, Cc, D)] {
                let r = road(surf[t.0]) + road(surf[t.1]) + road(surf[t.2])
                let tri = [UInt32(t.0), UInt32(t.1), UInt32(t.2)]
                if r >= 5 { asphalt += tri } else if r >= 2 { gravel += tri } else { land += tri }
            }
        } }
        return CellData(ix: ix, iz: iz, v: v, asphalt: asphalt, gravel: gravel, land: land, mat: mat, lo: lo, hi: hi)
    }
    private func add(_ w: World, _ d: CellData) -> Built {
        let C = DriveStreamer.cell, x0 = Double(d.ix) * C, z0 = Double(d.iz) * C
        var cols: [UInt64] = []
        for (idx, mat) in [(d.asphalt, MATERIALS.asphalt), (d.gravel, MATERIALS.gravel), (d.land, d.mat)] where !idx.isEmpty {
            let c = colliderFor(w, .trimesh(d.v, idx), DescOpts(t: (x0 - w.ox, 0 - w.oy, z0 - w.oz)), mat, GROUP.staticG)
            if c != CG_NONE { cols.append(c) }
        }
        let s = Solid((x0, d.lo - 0.5, z0, x0 + C, d.hi + 0.5, z0 + C))
        w.solids.append(s)
        return Built(cols: cols, solid: s)
    }
    private func addProps(_ w: World, _ list: [PropSolid], cell: Int64) -> Built {
        var cols: [UInt64] = []
        var b = (Double.infinity, Double.infinity, Double.infinity, -Double.infinity, -Double.infinity, -Double.infinity)
        for (idx, s) in list.enumerated() {
            let c: UInt64
            // 0425: what was knocked down here before and left lying stays down: its body laid back where it came to rest,
            // asleep (nothing re-simulated until something touches it), its instance still hidden.
            if s.breakable || s.kind == .trunk, broken[cell]?[idx] == nil, let pose = lying[cell]?[idx] { relay(w, s, pose, cell: cell, index: idx); continue }
            switch s.kind {
            case .post:
                // 0424: no collider: a delineator never pushes the car; breakCheck finds it under the car's footprint.
                if broken[cell]?[idx] == nil { postItems[cell, default: []].append(Item(cell: cell, index: idx, solid: s)) }
                continue
            case .fence, .sign, .rail:
                if broken[cell]?[idx] != nil { continue }
                // Fixed until something hits it harder than it holds (breakCheck); the wheels' rays leave it out.
                let (hx, hy, hz) = s.half, h = s.yaw / 2
                c = colliderFor(w, .cuboid(hx, hy, hz), DescOpts(t: (s.x - w.ox, s.y + hy - w.oy, s.z - w.oz), q: (0, DMath.dsin(h), 0, DMath.dcos(h))),
                                s.kind == .fence ? MATERIALS.wood : MATERIALS.steel, GROUP.loose)
                if c != CG_NONE { items[c] = Item(cell: cell, index: idx, solid: s) }
                if w.rayFilter == RAY_ALL { w.rayFilter = groupsOf(0xffff, 0xffff & ~GROUP.loose) }
                let r = (hx * hx + hz * hz).squareRoot()
                b = (min(b.0, s.x - r), min(b.1, s.y), min(b.2, s.z - r), max(b.3, s.x + r), max(b.4, s.y + 2 * hy), max(b.5, s.z + r))
            case .trunk:
                if broken[cell]?[idx] != nil { continue }   // 0334: felled, until its cell is left behind
                c = colliderFor(w, .cylinder(s.h / 2, s.r), DescOpts(t: (s.x - w.ox, s.y + s.h / 2 - w.oy, s.z - w.oz)), MATERIALS.wood, GROUP.staticG)
                // 0334: a trunk holds until the car's blow passes what it takes to snap it (strength(_:)).
                if c != CG_NONE { items[c] = Item(cell: cell, index: idx, solid: s) }
                b = (min(b.0, s.x - s.r), min(b.1, s.y), min(b.2, s.z - s.r), max(b.3, s.x + s.r), max(b.4, s.y + s.h), max(b.5, s.z + s.r))
            case .boulder:
                c = colliderFor(w, .ball(s.r), DescOpts(t: (s.x - w.ox, s.y - w.oy, s.z - w.oz)), MATERIALS.rock, GROUP.staticG)
                b = (min(b.0, s.x - s.r), min(b.1, s.y - s.r), min(b.2, s.z - s.r), max(b.3, s.x + s.r), max(b.4, s.y + s.r), max(b.5, s.z + s.r))
            }
            if c != CG_NONE { cols.append(c) }
        }
        let s = Solid(list.isEmpty ? (0, 0, 0, 0, 0, 0) : b)
        if !list.isEmpty { w.solids.append(s) }
        return Built(cols: cols, solid: s)
    }
    private func drop(_ w: World, _ b: Built) {
        for c in b.cols { w.info[c] = nil; items[c] = nil; cg_world_remove_collider(w.rw, c, false) }
        if let i = w.solids.firstIndex(where: { $0 === b.solid }) { w.solids.remove(at: i) }
    }

    // MARK: - The floating origin

    private func origin(_ w: World, _ x: Double, _ z: Double) {
        let N = DriveStreamer.near
        var ox = w.ox, oz = w.oz
        if abs(x) < N && abs(z) < N { ox = 0; oz = 0 }
        else if (ox == 0 && oz == 0) || abs(x - ox) > DriveStreamer.rebase || abs(z - oz) > DriveStreamer.rebase {
            ox = (x / DriveStreamer.cell).rounded() * DriveStreamer.cell; oz = (z / DriveStreamer.cell).rounded() * DriveStreamer.cell
        }
        if ox == w.ox && oz == w.oz { return }
        move(w, ox, oz)
    }
    /// Move the engine's origin to (x, 0, z): everything built here is rebuilt there; what moves on its own moves with it.
    public func move(_ w: World, _ x: Double, _ z: Double) {
        let dx = x - w.ox, dz = z - w.oz
        rebases += 1
        for c in cells.values { drop(w, c) }
        cells.removeAll()
        for c in props.values { drop(w, c) }
        props.removeAll(); postItems.removeAll()
        w.ox = x; w.oz = z
        var t = [Float](repeating: 0, count: 4)
        for b in w.bodies where b.rb != CG_NONE {
            cg_body_translation(w.rw, b.rb, &t)
            cg_body_set_translation(w.rw, b.rb, t[0] - Float(dx), t[1], t[2] - Float(dz), false)
        }
        for b in w.loose where b.rb != CG_NONE {
            cg_body_translation(w.rw, b.rb, &t)
            cg_body_set_translation(w.rw, b.rb, t[0] - Float(dx), t[1], t[2] - Float(dz), false)
        }
        if w.carRb != CG_NONE, let p = w.carPos { cg_body_set_translation(w.rw, w.carRb, Float(p.x - x), Float(p.y - w.oy), Float(p.z - z), false) }
        // The stage's own colliders live at the centre: out when the origin leaves it, back when it returns.
        if x != 0 || z != 0 {
            for c in w.centre { w.info[c] = nil; cg_world_remove_collider(w.rw, c, false) }
            for s in w.centreSolids { if let i = w.solids.firstIndex(where: { $0 === s }) { w.solids.remove(at: i) } }
            w.centre = []; w.centreSolids = []
        } else if w.centre.isEmpty { buildCentre(w) }
        at = (Int.min, Int.min)
    }
}

// MARK: - The roadside breaks (0227)

extension DriveStreamer {
    /// What each roadside item holds before it breaks loose: the impulse (N·s) the car may put into it in one tick. ESTIMATE:
    /// a timber bay snaps at ≈ 2.5 m/s of this car's speed into it head-on (a walking-pace nudge leaves it); a bend marker
    /// stands on a breakaway post (≈ 1 m/s); a W-beam rail is built to hold a car glancing off it and gives way only to
    /// ≈ 10 m/s straight in.
    /// 0424: a delineator is a flexible post on a ground socket: it lies down under any car and stands back up (`bend`), and
    /// only a car faster than `postSnap` (≈ 30 km/h, ESTIMATE: flexible posts are rated to recover from impacts at up to
    /// ≈ 60–90 km/h a few times, and a worn socket shears well under that) breaks it off; the impulse it holds is token, so
    /// it never stops the car.
    public static func strength(_ k: PropSolid.Kind) -> Double { k == .rail ? 24_000 : k == .sign ? 2_500 : k == .post ? 150 : 6_000 }
    public static let postSnap = 8.5
    /// 0334: a solid's strength; a trunk's by its radius. ESTIMATE: green wood's modulus of rupture (≈ 40 MPa) at a bumper's
    /// height, with the car's crush spreading the blow, puts a 30 cm trunk's snap at ≈ 45 km/h of this car straight in and
    /// grows as r^1.5 (the section's modulus over the crush's stiffness): 44 cm at ≈ 76 km/h, 62 cm at ≈ 128 km/h (the
    /// forest's oldest stand). As the roadside's numbers, an impulse in one tick ≈ the car's mass × that speed.
    public static func strength(_ s: PropSolid) -> Double {
        guard s.kind == .trunk else { return strength(s.kind) }
        return (SPEC.dryMass + SPEC.gasMass) * snapSpeed(radius: s.r)
    }
    /// The speed (m/s) this car snaps a trunk of radius `r` (m) at, straight in.
    public static func snapSpeed(radius r: Double) -> Double { r.isFinite && r > 0 ? 12.5 * Foundation.pow(r / 0.15, 1.5) : .infinity }
    static func looseKind(_ k: PropSolid.Kind) -> LooseKind { k == .rail ? .rail : k == .sign ? .signpost : k == .trunk ? .log : k == .post ? .post : .fence }

    /// After a step: every roadside collider the car pressed on this tick. One pressed past its strength breaks loose, a
    /// free body with its real mass going on at the car's speed; the car gets back what the fixed collider took past that
    /// strength (it ploughs through, losing what breaking it cost). Returns how many broke.
    @discardableResult
    public func breakCheck(_ w: World, car s: Vehicle) -> Int {
        var nBroke = postCheck(w, car: s)
        guard !items.isEmpty, w.carCol != CG_NONE else { return nBroke }
        var pairs = [UInt64](repeating: 0, count: 16)
        let n = min(pairs.count, cg_contact_pairs_with(w.rw, w.carCol, &pairs, pairs.count))
        var normal = [Float](repeating: 0, count: 3)
        var ct = CgContact()
        for j in 0..<n {
            let other = pairs[j]
            guard let it = items[other] else { continue }
            var flipped = false
            let mc = cg_contact_pair(w.rw, w.carCol, other, &flipped)
            if mc <= 0 { continue }
            var J = 0.0, nx = 0.0, ny = 0.0, nz = 0.0
            for m in 0..<Int(mc) {
                let k = cg_manifold(w.rw, w.carCol, other, m, &normal)
                if k <= 0 { continue }
                let sg: Double = flipped ? 1 : -1
                for c in 0..<Int(k) where cg_manifold_contact(w.rw, w.carCol, other, m, c, &ct) {
                    let jc = Double(ct.impulse)
                    J += jc; nx += Double(normal[0]) * sg * jc; ny += Double(normal[1]) * sg * jc; nz += Double(normal[2]) * sg * jc
                }
            }
            let Jb = DriveStreamer.strength(it.solid)
            guard J > 0, J.isFinite else { continue }
            let l = (nx * nx + ny * ny + nz * nz).squareRoot()
            // A degenerate contact (its normals cancelling, or not numbers) breaks the item but hands nothing back.
            if l > 1e-6 && l.isFinite { nx /= l; ny /= l; nz /= l } else { nx = 0; ny = 0; nz = 0 }
            if J <= Jb {
                // 0423: a blow it held: a trunk shakes its crown, a bend sign whips on its post (pixels only, the app swings it).
                if (it.solid.kind == .trunk || it.solid.kind == .sign) && J > Jb * 0.03 {
                    hold(Hold(x: it.solid.x, z: it.solid.z, nx: -nx, nz: -nz, k: min(1, J / Jb), kind: it.solid.kind, radius: it.solid.r))
                }
                continue
            }
            // The car keeps what went past the item's strength (the impulse pushed it along n, out of the item); bounded,
            // so a wild contact can't fling it.
            let m = massOf(s), back = min(max(0, J - Jb) / m, 60)
            s.vel.x -= nx * back; s.vel.y -= max(0, ny) * back * 0.2; s.vel.z -= nz * back
            breakLoose(w, other, it, carVel: (s.vel.x, s.vel.y, s.vel.z))
            nBroke += 1
        }
        return nBroke
    }

    private func breakLoose(_ w: World, _ col: UInt64?, _ it: Item, carVel v: (Double, Double, Double)) {
        if let col { w.info[col] = nil; items[col] = nil; cg_world_remove_collider(w.rw, col, true) }
        let s = it.solid, kind = DriveStreamer.looseKind(s.kind)
        let body: LooseBody
        if var pool = spare[kind], let b = pool.popLast() {
            spare[kind] = pool
            body = b
            body.parked = false
            let (hx, hy, hz) = kind.half, h = s.yaw / 2
            cg_body_set_translation(w.rw, b.rb, Float(s.x - w.ox), Float(s.y + hy - w.oy), Float(s.z - w.oz), true)
            cg_body_set_rotation(w.rw, b.rb, 0, Float(DMath.dsin(h)), 0, Float(DMath.dcos(h)), true)
            b.col = colliderFor(w, kind == .fence || kind == .rail || kind == .signpost ? .cuboid(hx, hy, hz) : .cuboid(hx, hy, hz), DescOpts(density: 0), kind.material, GROUP.loose, extra: b.rb)
            b.x = s.x; b.y = s.y + hy; b.z = s.z; b.qx = 0; b.qy = DMath.dsin(h); b.qz = 0; b.qw = DMath.dcos(h)
        } else {
            body = addLoose(w, kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw)
        }
        // Thrown on at most the car's speed, with a little lift off the ground and a tumble.
        let sp = (v.0 * v.0 + v.2 * v.2).squareRoot()
        if kind == .log {
            // 0334: a snapped tree doesn't fly: its foot is shoved on, and it topples over away from the car (about the axis
            // across the car's path), its crown coming down a couple of seconds later.
            let k = sp > 1e-3 ? 1 / sp : 0, tip = min(1.4, sp / (2 * kind.half.1)) * 0.35
            cg_body_set_linvel(w.rw, body.rb, Float(v.0 * 0.3), 0.2, Float(v.2 * 0.3), true)
            cg_body_set_angvel(w.rw, body.rb, Float(v.2 * k * tip), 0, Float(-v.0 * k * tip), true)
        } else if kind == .post {
            // 0424: a snapped delineator is flicked up and spun away (a third of the car's speed), and never touches the car
            // again: 1.8 kg of plastic under the floor would jack the car up, and every knock would count as a hit.
            cg_body_set_linvel(w.rw, body.rb, Float(v.0 * 0.35), Float(min(3, 1 + sp * 0.08)), Float(v.2 * 0.35), true)
            cg_body_set_angvel(w.rw, body.rb, Float(-v.2 * 0.4), 0, Float(v.0 * 0.4), true)
            DriveStreamer.clearOfCar(w, body)
        } else {
            cg_body_set_linvel(w.rw, body.rb, Float(v.0 * 0.85), Float(min(3, 0.6 + sp * 0.06)), Float(v.2 * 0.85), true)
            cg_body_set_angvel(w.rw, body.rb, Float(-v.2 * 0.08), 0, Float(v.0 * 0.08), true)
        }
        body.asleep = false
        var cellBroken = broken[it.cell] ?? [:]
        cellBroken[it.index] = body
        broken[it.cell] = cellBroken
        let ci = Int(Int32(truncatingIfNeeded: it.cell >> 32)), cj = Int(Int32(truncatingIfNeeded: it.cell))
        changes.append(Change(cx: ci, cz: cj, item: it.index, broken: true, kind: s.kind, x: s.x, y: s.y, z: s.z, speed: sp))
    }

    /// A prop cell left behind: what broke there is put away. 0425: what lies on the ground is remembered where it came to rest
    /// (`lying`, up to `lyingCap` pieces, the oldest forgotten first) and laid back there, asleep, when the cell comes round
    /// again: a felled tree, a fence bay, a sign, a post stay down for the drive. Only what can't be laid (past the cap, or
    /// lost under the ground) stands again (the app shows its instance).
    private func restore(_ w: World, _ cell: Int64) {
        guard let list = broken[cell] else { return }
        broken[cell] = nil
        let ci = Int(Int32(truncatingIfNeeded: cell >> 32)), cj = Int(Int32(truncatingIfNeeded: cell))
        for (idx, b) in list {
            if b.col != CG_NONE { w.info[b.col] = nil; cg_world_remove_collider(w.rw, b.col, false); b.col = CG_NONE }
            let s = propData[cell].flatMap { idx < $0.count ? $0[idx] : nil }
            let kept = !b.parked && b.y.isFinite && b.x.isFinite && b.z.isFinite && b.y > (s?.y ?? b.y) - 3
            if kept {
                var l = lying[cell] ?? [:]
                l[idx] = Pose(x: b.x, y: b.y, z: b.z, qx: b.qx, qy: b.qy, qz: b.qz, qw: b.qw)
                lying[cell] = l
                lyingOrder.append((cell, idx))
                trimLying()
            }
            b.parked = true
            park(w, b)
            spare[b.kind, default: []].append(b)
            if kept && lying[cell]?[idx] != nil { continue }   // stays hidden: it's lying where it fell
            // (where it stood, so the app can show it again: a felled tree is found by its place, 0334)
            changes.append(Change(cx: ci, cz: cj, item: idx, broken: false, kind: s?.kind ?? .fence, x: s?.x ?? b.x, y: s?.y ?? b.y, z: s?.z ?? b.z, speed: 0))
        }
    }
    /// The pieces lying remembered past the cap: the oldest stands again (its instance shown when the app hears of it).
    private func trimLying() {
        while lying.values.reduce(0, { $0 + $1.count }) > DriveStreamer.lyingCap, let (cell, idx) = lyingOrder.first {
            lyingOrder.removeFirst()
            guard lying[cell]?[idx] != nil else { continue }
            lying[cell]?[idx] = nil
            if lying[cell]?.isEmpty == true { lying[cell] = nil }
            let ci = Int(Int32(truncatingIfNeeded: cell >> 32)), cj = Int(Int32(truncatingIfNeeded: cell))
            let s = propData[cell].flatMap { idx < $0.count ? $0[idx] : nil }
            if let s { changes.append(Change(cx: ci, cz: cj, item: idx, broken: false, kind: s.kind, x: s.x, y: s.y, z: s.z, speed: 0)) }
        }
    }
    /// 0425: a piece remembered lying, laid back where it rested: a body from the pool (or a new one), posed, asleep.
    private func relay(_ w: World, _ s: PropSolid, _ p: Pose, cell: Int64, index idx: Int) {
        let kind = DriveStreamer.looseKind(s.kind)
        let body: LooseBody
        if var pool = spare[kind], let b = pool.popLast() {
            spare[kind] = pool
            body = b
            body.parked = false
            let (hx, hy, hz) = kind.half
            cg_body_set_translation(w.rw, b.rb, Float(p.x - w.ox), Float(p.y - w.oy), Float(p.z - w.oz), false)
            cg_body_set_rotation(w.rw, b.rb, Float(p.qx), Float(p.qy), Float(p.qz), Float(p.qw), false)
            cg_body_set_linvel(w.rw, b.rb, 0, 0, 0, false); cg_body_set_angvel(w.rw, b.rb, 0, 0, 0, false)
            b.col = colliderFor(w, .cuboid(hx, hy, hz), DescOpts(density: 0), kind.material, GROUP.loose, extra: b.rb)
        } else {
            body = addLoose(w, kind, x: p.x, y: p.y - kind.half.1, z: p.z, yaw: 0)
            cg_body_set_rotation(w.rw, body.rb, Float(p.qx), Float(p.qy), Float(p.qz), Float(p.qw), false)
        }
        body.x = p.x; body.y = p.y; body.z = p.z; body.qx = p.qx; body.qy = p.qy; body.qz = p.qz; body.qw = p.qw
        body.asleep = true
        if kind == .post { DriveStreamer.clearOfCar(w, body) }
        var cellBroken = broken[cell] ?? [:]
        cellBroken[idx] = body
        broken[cell] = cellBroken
        // (live again: remembered afresh where it rests when this cell is left)
        lying[cell]?[idx] = nil
        if lying[cell]?.isEmpty == true { lying[cell] = nil }
        if lyingOrder.count > 4 * DriveStreamer.lyingCap { lyingOrder.removeAll { lying[$0.0]?[$0.1] == nil } }
        relaid += 1
    }
    /// 0424: the delineators under the car's footprint this tick (no collider: they never push it). Under `postSnap` one lies
    /// down while the car is over it and stands back up 1.25 s after the car is 3.2 m clear (the app swings it flat and
    /// back); faster, it snaps off its socket as a loose post. Returns how many snapped.
    func postCheck(_ w: World, car s: Vehicle) -> Int {
        guard !postItems.isEmpty, let p = w.carPos, let q = w.carQuat else { return 0 }
        // the car's heading on the ground, from its rotation
        let fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y)
        let fl = (fx * fx + fz * fz).squareRoot()
        guard fl > 1e-6 else { return 0 }
        let hx = fx / fl, hz = fz / fl
        let sp = (s.vel.x * s.vel.x + s.vel.z * s.vel.z).squareRoot()
        var n = 0
        for (cell, list) in postItems {
            for it in list {
                let dx = it.solid.x - p.x, dz = it.solid.z - p.z
                if dx * dx + dz * dz > 9 { continue }
                let along = dx * hx + dz * hz, across = dx * hz - dz * hx
                if abs(along) > DriveStreamer.carHalf.1 + 0.06 || abs(across) > DriveStreamer.carHalf.0 + 0.06 { continue }
                if p.y - SPEC.comHeight > it.solid.y + 2 * it.solid.half.1 { continue }   // (flying over it)
                if bent.contains(where: { $0.item.cell == cell && $0.item.index == it.index }) { continue }
                let push = sp > 0.3 ? (s.vel.x / sp, s.vel.z / sp) : (hx, hz)
                if sp >= DriveStreamer.postSnap {
                    postItems[cell]?.removeAll { $0.index == it.index }
                    breakLoose(w, nil, it, carVel: (s.vel.x, s.vel.y, s.vel.z))
                    n += 1
                } else if sp > 0.4 {
                    bent.append(Bent(item: it, until: ticks + 300))
                    hold(Hold(x: it.solid.x, z: it.solid.z, nx: push.0, nz: push.1, k: 1, kind: .post, radius: 0))
                    bends += 1
                }
            }
        }
        return n
    }
    /// The car's half width and half length (m) for the posts' footprint test (the body, ESTIMATE from the roadster's mesh).
    static let carHalf = (0.95, 2.25)
    /// Bent posts stand back up once their time is past and the car is clear of them.
    func standBent(_ w: World, car p: (x: Double, z: Double)) {
        guard !bent.isEmpty else { return }
        bent.removeAll { b in
            let dx = b.item.solid.x - p.x, dz = b.item.solid.z - p.z
            return postItems[b.item.cell] == nil || (ticks >= b.until && dx * dx + dz * dz > 3.2 * 3.2)
        }
    }
    /// 0424: a loose piece that collides with everything but the car.
    static func clearOfCar(_ w: World, _ b: LooseBody) {
        if b.col != CG_NONE { cg_collider_set_collision_groups(w.rw, b.col, groupsOf(GROUP.loose, 0xffff & ~GROUP.car)) }
    }
    /// A blow held, for the app; one per item per half second (a car leaning on a trunk is one shake, not one a tick).
    private func hold(_ h: Hold) {
        for k in recentHolds.indices where abs(recentHolds[k].x - h.x) < 0.05 && abs(recentHolds[k].z - h.z) < 0.05 && ticks - recentHolds[k].tick < 120 { return }
        recentHolds.append((h.x, h.z, ticks))
        if recentHolds.count > 8 { recentHolds.removeFirst() }
        if holds.count < 16 { holds.append(h) }
    }
    /// A put-away body, held still well under the ground near the engine's origin (it has no collider).
    func park(_ w: World, _ b: LooseBody) {
        cg_body_set_translation(w.rw, b.rb, 0, -500, 0, false)
        cg_body_set_linvel(w.rw, b.rb, 0, 0, 0, false)
        b.y = -500 + w.oy
    }
    /// Broken items standing loose now (tests).
    public var brokenCount: Int { broken.values.reduce(0) { $0 + $1.count } }
    /// Fixed roadside colliders near the car now (tests).
    public var standingCount: Int { items.count }
}
#endif
