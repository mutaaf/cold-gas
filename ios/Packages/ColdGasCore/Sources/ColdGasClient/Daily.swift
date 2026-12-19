// src/daily.js: the daily jump, pure. One objective a day on the existing events, the same for everyone, picked from
// the UTC date by a seeded walk; judged from the run's scorecard; and a streak of consecutive UTC days, kept on this
// device. Pinned against the JS by Tests/Vectors/client.json (the walk over 1,500 days, every check on real and bent
// cards, each hint in each device's words). Times are milliseconds since the epoch, as the web's are.
import Foundation
import ColdGasCore

public enum Daily {
    public static let DAY_MS = 86_400_000.0
    public static let EPOCH = 20454             // 2026-01-01
    public static let COURSE_NAME = ["show": "The Show", "wall": "The Wall", "lineup": "The Lineup"]
    public static func courseName(_ id: String) -> String { COURSE_NAME[id] ?? id }

    /// The device and scheme a hint is worded for (src/pointer.js ctx).
    public struct Pilot: Equatable {
        public enum Device: String { case touch, pad, key }
        public enum Scheme: String { case thumb, classic }
        public var device: Device, scheme: Scheme, tier: String
        public init(device: Device = .touch, scheme: Scheme = .thumb, tier: String = "assist") { self.device = device; self.scheme = scheme; self.tier = tier }
        var thumbOn: Bool { device == .touch && scheme == .thumb }
        /// src/pointer.js coachWords, the four words the Daily's hint uses.
        func word(_ act: String) -> String {
            if thumbOn { return "the pad" }
            let adv = tier == "advanced"
            if act == "release" { return device == .touch ? "RELEASE" : device == .pad ? "RELEASE (A)" : "RELEASE (Space)" }   // 0452
            switch device {
            case .touch:
                switch act { case "land": return "LAND"; case "lift": return adv ? "the four down-jet pads" : "LIFT"; default: return "BOOST" }
            case .pad:
                switch act { case "land": return "LAND (B)"; case "lift": return "LIFT (A)"; default: return "BOOST (RB)" }
            case .key:
                switch act { case "land": return "LAND (Shift)"; case "lift": return "LIFT (Space)"; default: return "BOOST (F)" }
            }
        }
    }

    public struct Result: Equatable {
        public var ok: Bool, miss: String, fix: Bool
        /// 0198: one turn where the day asks two: the hint names the call (`turnsHint`), not the objective's own fix.
        public var turns = false
        /// 0452: the skim-and-mark day's miss off the mark: the hint names the aim (`aimHint`), not the let-go.
        public var aim = false
        static let done = Result(ok: true, miss: "", fix: false)
        static func missed(_ why: String, fix: Bool = false) -> Result { Result(ok: false, miss: why, fix: fix) }
    }
    public struct Objective {
        public let id: String, course: String, tier: String?
        let goalText: (Units) -> String
        let checkFn: (ScoreCard, Facts, Units) -> Result
        let hint: ((Pilot) -> String)?
        let titleHintFn: ((Pilot, Bool) -> String)?
        /// 0198: the hint for a `turns` miss (nil: `hint`).
        var turnsHint: ((Pilot) -> String)? = nil
        /// 0452: the hint for an `aim` miss (nil: `hint`).
        var aimMissHint: ((Pilot) -> String)? = nil
        /// 0218: the form keys, a pad and two thumbs fly (src/daily.js `hand`, formOf): its own goal and check.
        var hand: ((Pilot) -> Hand)? = nil
        /// The line the title shows, for the way it is flown (0218: nil is the one thumb's, as before).
        public func goal(_ units: Units, _ pilot: Pilot? = nil) -> String { (handFor(pilot)?.goalText ?? goalText)(units) }
        /// src/daily.js formOf: the hand form when there is one and the pilot isn't one thumb.
        func handFor(_ pilot: Pilot?) -> Hand? { guard let hand, let pilot, !pilot.thumbOn else { return nil }; return hand(pilot) }
    }
    /// 0218: an objective's form by hand.
    struct Hand {
        let goalText: (Units) -> String
        let checkFn: (ScoreCard, Facts, Units) -> Result
    }

    private static func landed(_ f: Facts) -> Bool { f.b("jumped") && !f.b("crashed") }
    private static func cleanOver(_ f: Facts) -> Bool { landed(f) && f.b("crossedRow") && !f.b("contact") }
    /// src/daily.js cleanLineup (0198): the Lineup's facts carry no crossedRow; landed, no contact, not on its roof.
    private static func cleanLineup(_ f: Facts) -> Bool { landed(f) && !f.b("contact") && !f.b("flipped") }
    /// src/daily.js LINEUP_MARK (0198): the Lineup's mark day, two turns within this of the mark (m).
    static let LINEUP_MARK = 4.0
    /// src/daily.js HANG and SKIM_MARK (0452): the Wall's and (0454) the Show's hang day (s upside down); the Show's skim-and-mark day (m: the 2 m bullseye).
    static let HANG = 7
    static let SKIM_MARK = 2.0
    /// src/daily.js handMark (0218): by hand, one clean turn within this of the mark (m): keys and a pad 5, two thumbs 10.
    static func handMark(_ p: Pilot) -> Double { p.device == .touch ? 10 : 5 }
    /// src/daily.js handTurn (0218): a clean landing with at least one full turn; nil when it has both.
    private static func handTurn(_ f: Facts) -> Result? {
        if !cleanLineup(f) { return Result.missed("no clean landing yet") }
        return f.n("rotations") >= 1 ? nil : Result.missed("rolled \(f.s("rollDeg"))\u{B0}, need 360\u{B0}")
    }
    /// src/daily.js hangHint / hangTitle (0452 the Wall, 0454 the Show): the wait on the ledge before the tap.
    static func hangHint(_ p: Pilot) -> String { p.thumbOn ? "wait two seconds on the ledge before you tap" : "stay longer on the ledge before \(p.word("release"))" }
    static func hangTitle(_ p: Pilot, _ whole: Bool) -> String { !p.thumbOn ? "" : whole ? "Wait two seconds on the ledge before you tap" : "Wait on the ledge, then tap" }
    /// src/daily.js turnsMiss / twiceHint / twiceTitle (0198).
    private static func turnsMiss(_ f: Facts) -> Result { Result(ok: false, miss: "rolled \(f.s("rollDeg"))\u{B0}, need 720\u{B0}", fix: true, turns: true) }
    static func twiceHint(_ p: Pilot) -> String { p.thumbOn ? "slide up on the run-up for two turns" : "" }
    static func twiceTitle(_ p: Pilot, _ whole: Bool) -> String { !p.thumbOn ? "" : whole ? "Slide up on the run-up for two turns" : "Slide up on the run-up" }
    private static func r1(_ x: Double) -> String { jsToFixed(jsRound(x * 10) / 10, 1) }
    /// src/sim/aim-words.js AIM_LEAN (coachWords' `aim` off one thumb; ColdGasPhysics' COACH_AIM_LEAN, kept here so this module needn't import it).
    static let AIM_LEAN = "lean toward the pad (pitch or roll) above 5 m to walk the touchdown marker onto the rings, then level"
    /// src/daily.js aimHint (0150): onto the mark, in the device's words.
    static func aimHint(_ p: Pilot) -> String { p.thumbOn ? "hold the pad in the air and slide onto the amber dot, following it down" : AIM_LEAN }

    public static let OBJECTIVES: [Objective] = [
        Objective(id: "mark-show", course: "show", tier: nil, goalText: { "Land within \($0.one(.len, 3.5, 1)) of the mark" },
                  checkFn: { _, f, u in !landed(f) ? .missed("no clean landing yet") : f.n("padMiss") <= 3.5 ? .done : .missed("\(u.one(.len, f.n("padMiss"), 1)) off the mark", fix: true) }, hint: aimHint, titleHintFn: nil),
        // 0454: the Show's hang replaces the gas day (0200–0478), which split the careful thumbs on a rounding.
        Objective(id: "hang-show", course: "show", tier: nil, goalText: { _ in "Hang upside down \(HANG) s, clear the row clean" },
                  checkFn: { _, f, _ in !cleanOver(f) ? .missed("clear the row and land clean first") : f.n("invertedS") >= Double(HANG) ? .done : .missed("\(r1(f.n("invertedS"))) s upside down, need \(HANG) s", fix: true) },
                  hint: hangHint, titleHintFn: hangTitle),
        // 0452: the hang (the wait on the ledge before the tap), not the computer's set-down.
        Objective(id: "hang-wall", course: "wall", tier: nil, goalText: { _ in "Hang upside down \(HANG) s, then land clean" },
                  checkFn: { _, f, _ in !landed(f) ? .missed("no clean landing yet") : f.n("invertedS") >= Double(HANG) ? .done : .missed("\(r1(f.n("invertedS"))) s upside down, need \(HANG) s", fix: true) },
                  hint: hangHint, titleHintFn: hangTitle),
        Objective(id: "pro-wall", course: "wall", tier: "pro", goalText: { _ in "Score 72+ on Pro or Advanced" },   // 0182
                  checkFn: { c, _, _ in c.tier == "assist" ? .missed("fly it on Pro or Advanced") : c.total >= 72 ? .done : .missed("\(r1(c.total)), need 72") }, hint: nil, titleHintFn: nil),
        Objective(id: "skim-show", course: "show", tier: nil, goalText: { "Clear the roofs by under \($0.one(.len, 1.5, 1)) and land clean" },
                  checkFn: { _, f, u in !cleanOver(f) ? .missed("clear the row and land clean first") : f.n("clearance") < 1.5 ? .done : .missed("cleared by \(u.one(.len, f.n("clearance"), 1))", fix: true) },
                  // 0150: one thumb lets go right after the tap (held, the computer carries the car 4.5 m over the roofs).
                  hint: { p in p.thumbOn ? "let go of the pad right after the tap and stay off it; held, it carries you high"
                      : "one short \(p.word("boost")) burst, not to the cue, and \(p.tier == "assist" ? p.word("land") : p.word("lift")) late, once you\u{2019}re low over the pad" },
                  titleHintFn: { p, whole in !p.thumbOn ? "" : whole ? "Let go right after the tap and stay off the pad" : "Let go right after the tap" }),
        Objective(id: "roll-lineup", course: "lineup", tier: nil, goalText: { _ in "Roll two turns over the row and land clean" },
                  checkFn: { _, f, _ in !cleanLineup(f) ? .missed("no clean landing yet") : f.n("rotations") >= 2 ? .done : turnsMiss(f) },
                  hint: twiceHint, titleHintFn: twiceTitle, turnsHint: twiceHint,
                  hand: { _ in Hand(goalText: { _ in "Roll a full turn over the row and land clean" }, checkFn: { _, f, _ in handTurn(f) ?? Result.done }) }),
        Objective(id: "stick-wall", course: "wall", tier: nil, goalText: { _ in "Land on the mark: score 94+" },   // 0200: off the bullseye, the miss names the aim; 0453: "the mark", never "stick" (the sheet's verdict)
                  checkFn: { c, f, _ in c.total >= 94 && landed(f) ? .done
                      : .missed("\(r1(c.total)), need 94", fix: landed(f) && c.total >= 82 && f.n("padMiss") > 2.0 && !(f.n("sink") > 1.5) && !(f.n("tiltDeg") > 15)) }, hint: aimHint, titleHintFn: nil),
        Objective(id: "ninety-show", course: "show", tier: nil, goalText: { _ in "Score 90 or more" },
                  checkFn: { c, f, _ in c.total >= 90 ? .done : .missed("\(r1(c.total)), need 90", fix: cleanOver(f) && f.n("padMiss") > 2.0 && !(f.n("sink") > 1.5) && !(f.n("tiltDeg") > 15)) }, hint: aimHint, titleHintFn: nil),   // 0360: outside the 2 m bullseye the mark costs points
        Objective(id: "mark-lineup", course: "lineup", tier: nil, goalText: { "Roll two turns and land within \($0.one(.len, LINEUP_MARK)) of the mark" },
                  checkFn: { _, f, u in !cleanLineup(f) ? .missed("no clean landing yet") : !(f.n("rotations") >= 2) ? turnsMiss(f)
                      : f.n("padMiss") <= LINEUP_MARK ? .done : .missed("\(u.one(.len, f.n("padMiss"), 1)) off the mark", fix: true) },
                  hint: aimHint, titleHintFn: { p, whole in !p.thumbOn ? "" : whole ? "Slide up on the run-up, then onto the amber dot" : "Slide up on the run-up" },
                  turnsHint: twiceHint,
                  hand: { p in
                      let m = handMark(p)
                      return Hand(goalText: { "Roll a full turn and land within \($0.one(.len, m)) of the mark" },
                                  checkFn: { _, f, u in handTurn(f) ?? (f.n("padMiss") <= m ? Result.done : Result.missed("\(u.one(.len, f.n("padMiss"), 1)) off the mark", fix: true)) })
                  }),
        // 0452: the let-go (skim the roofs) and the slide (onto the mark) in one flight; each miss names its own choice.
        Objective(id: "skim-mark-show", course: "show", tier: nil, goalText: { "Skim the roofs under \($0.one(.len, SKIM_MARK, 1)), land within \($0.one(.len, SKIM_MARK, 1)) of the mark" },
                  checkFn: { _, f, u in
                      if !cleanOver(f) { return .missed("clear the row and land clean first") }
                      if !(f.n("clearance") < SKIM_MARK) { return .missed("cleared by \(u.one(.len, f.n("clearance"), 1))", fix: true) }
                      if f.n("padMiss") <= SKIM_MARK { return .done }
                      var r = Result.missed("\(u.one(.len, f.n("padMiss"), 1)) off the mark", fix: true); r.aim = true; return r
                  },
                  hint: { p in p.thumbOn ? "let go of the pad right after the tap, then press again as it falls and slide onto the amber dot"
                      : "one short \(p.word("boost")) burst, not to the cue, and \(p.tier == "assist" ? p.word("land") : p.word("lift")) late, once you\u{2019}re low over the pad" },
                  titleHintFn: { p, whole in !p.thumbOn ? "" : whole ? "Let go right after the tap, then press again onto the amber dot" : "Let go, then onto the dot" },
                  aimMissHint: aimHint),
    ]

    /// missLine: the results' line for a missed Daily: the reason with its number, then what to change in this device's words.
    public static func missLine(_ obj: Objective, _ r: Result, _ pilot: Pilot) -> String {
        if r.fix, let h = (r.turns ? obj.turnsHint ?? obj.hint : r.aim ? obj.aimMissHint ?? obj.hint : obj.hint)?(pilot), !h.isEmpty { return "Daily: \(r.miss) \u{B7} \(h)" }
        return "Daily: \(r.miss) \u{2014} try again"
    }
    /// titleHint: the title card's hint for today's objective on this device ("" when there is none).
    public static func titleHint(_ obj: Objective, _ pilot: Pilot, whole: Bool = false) -> String { obj.titleHintFn?(pilot, whole) ?? "" }

    // --- dates (UTC) ---------------------------------------------------------------------------------
    public static func dayNumber(_ ms: Double) -> Int { Int((ms / DAY_MS).rounded(.down)) }
    /// Days from 1970-01-01 to a civil date (proleptic Gregorian; month 1–12, a day past the month's end overflows, as Date.parse does).
    static func daysFromCivil(_ y0: Int, _ m: Int, _ d: Int) -> Int {
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097 + doe - 719468
    }
    static func civilFromDays(_ z0: Int) -> (y: Int, m: Int, d: Int) {
        let z = z0 + 719468
        let era = (z >= 0 ? z : z - 146096) / 146097
        let doe = z - era * 146097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp + (mp < 10 ? 3 : -9)
        return (yoe + era * 400 + (m <= 2 ? 1 : 0), m, d)
    }
    /// "YYYY-MM-DD" (UTC) for a time.
    public static func dayKey(_ ms: Double) -> String {
        let (y, m, d) = civilFromDays(dayNumber(ms))
        func p(_ v: Int, _ n: Int) -> String { let s = String(v); return String(repeating: "0", count: Swift.max(0, n - s.count)) + s }
        return "\(p(y, 4))-\(p(m, 2))-\(p(d, 2))"
    }
    /// The day number of "YYYY-MM-DD", or nil if it isn't one. V8's parser takes any day 1–31 for any month and overflows.
    public static func keyToDay(_ key: String?) -> Int? {
        guard let key else { return nil }
        let b = Array(key.utf8)
        guard b.count == 10, b[4] == 45, b[7] == 45,
              b.enumerated().allSatisfy({ ($0.offset == 4 || $0.offset == 7) || ($0.element >= 48 && $0.element <= 57) }) else { return nil }
        func int(_ r: Range<Int>) -> Int { r.reduce(0) { $0 * 10 + Int(b[$1]) - 48 } }
        let y = int(0..<4), m = int(5..<7), d = int(8..<10)
        guard m >= 1 && m <= 12 && d >= 1 && d <= 31 else { return nil }
        return daysFromCivil(y, m, d)
    }

    // --- the walk ------------------------------------------------------------------------------------
    /// The 32-bit integer mix (integer ops only: the same in every engine).
    static func mix(_ n: Int) -> UInt32 {
        var h = UInt32(truncatingIfNeeded: n) ^ 0x9E3779B9
        h = h &* 0x85EBCA6B
        h ^= h >> 13
        h = h &* 0xC2B2AE35
        h ^= h >> 16
        return h
    }
    /// The objective for a UTC day: a seeded walk from EPOCH that never gives the same objective two days running.
    /// Days before EPOCH take the plain hash.
    public static func objectiveIndex(_ day: Int) -> Int {
        let N = UInt32(OBJECTIVES.count)
        if day <= EPOCH { return Int(mix(day) % N) }
        var i = mix(EPOCH) % N, d = EPOCH
        while d < day { d += 1; i = (i + 1 + mix(d) % (N - 1)) % N }
        return Int(i)
    }
    public static func objectiveFor(_ ms: Double) -> Objective { OBJECTIVES[objectiveIndex(dayNumber(ms))] }
    /// Judge a run against an objective. Only a run on the objective's course counts. `pilot`: how it was flown (0218: picks
    /// the objective's form; nil is the one thumb's).
    public static func evaluate(_ obj: Objective, _ card: ScoreCard, course: String, units: Units, pilot: Pilot? = nil) -> Result? {
        guard course == obj.course else { return nil }
        return (obj.handFor(pilot)?.checkFn ?? obj.checkFn)(card, Facts(card), units)
    }

    // --- the streak ------------------------------------------------------------------------------------
    /// What's stored: the last UTC day completed, the streak and the best. Alive while the last day is today or yesterday.
    public struct Streak: Codable, Equatable {
        public var last: String, streak: Int, best: Int
        public init(last: String = "", streak: Int = 0, best: Int = 0) { self.last = last; self.streak = streak; self.best = best }
        enum CodingKeys: String, CodingKey { case last, streak, best }
        // Merge rule: whatever's stored goes through readStreak, so a junk field never fails a save.
        public init(from decoder: Decoder) throws { self = readStreak(try JSValue(from: decoder)) }
    }
    public static func readStreak(_ raw: JSValue?) -> Streak {
        guard let o = raw, keyToDay(o["last"]?.stringValue) != nil, let last = o["last"]?.stringValue else { return Streak() }
        func n(_ x: JSValue?) -> Int {
            guard let v = x?.numberValue, v == v.rounded(), v >= 0, v < 100000 else { return 0 }
            return Int(v)
        }
        return Streak(last: last, streak: n(o["streak"]), best: Swift.max(n(o["best"]), n(o["streak"])))
    }
    public static func readStreak(json: String?) -> Streak { readStreak(json.flatMap { JSValue.parse($0) }) }

    public struct StreakNow: Equatable { public var streak: Int, doneToday: Bool, best: Int }
    public static func streakNow(_ s: Streak, _ ms: Double) -> StreakNow {
        let today = dayNumber(ms), last = keyToDay(s.last)
        let doneToday = last == today
        return StreakNow(streak: doneToday || last == today - 1 ? s.streak : 0, doneToday: doneToday, best: s.best)
    }
    /// Today completed: counted once a day; yesterday's streak carries on, a gap starts again at 1.
    public static func complete(_ s: Streak, _ ms: Double) -> Streak {
        let today = dayNumber(ms), last = keyToDay(s.last)
        if last == today { return s }
        let streak = last == today - 1 ? s.streak + 1 : 1
        return Streak(last: dayKey(ms), streak: streak, best: Swift.max(s.best, streak))
    }
}
