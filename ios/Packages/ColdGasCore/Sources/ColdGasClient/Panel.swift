// src/panel.js, the parts with no network: the judges' local lines (localWords, the receipt's reasons), the board's row
// and the player's words for a post, and the Worker's parseWords (the live strip reads the words out of the stream).
// The network half is ios/ColdGas/Net. Pinned by Tests/Vectors/client.json.
import Foundation
import ColdGasCore

public let COURSE_IDS = ["show", "wall", "lineup"]

/// What the panel said. `source`: "ai" (the model's) or "local" (the game's own lines).
public struct JudgeWords: Codable, Equatable, Sendable {
    public var headline: String, engineer: String, coordinator: String, designer: String
    public var source: String?
    public init(headline: String = "", engineer: String = "", coordinator: String = "", designer: String = "", source: String? = nil) {
        self.headline = headline; self.engineer = engineer; self.coordinator = coordinator; self.designer = designer; self.source = source
    }
}

// --- the local lines ---------------------------------------------------------------------------------
/// Why the panel spoke from local lines (invariant 5½: they're never passed off as the judges').
public enum LocalReason: String, Codable { case stale, chunk, breaker }
public let LOCAL_WHY: [String: String] = [
    "stale": "A new version is live: the AI judges come back from the title",
    "chunk": "The judges\u{2019} chunk didn\u{2019}t load",
    "breaker": "The judges are resting",
]
/// `Math.abs(Math.round(seed * 997)) % arr.length`: which line, from the same facts.
func pick(_ arr: [String], _ seed: Double) -> String {
    let r = abs(jsRound(seed * 997))
    guard r.isFinite else { return arr[0] }
    return arr[Int(r.truncatingRemainder(dividingBy: Double(arr.count)))]
}
// 0379 (panel.js ownHeadline): a landed card's own headline is what was flown, src/stunt-name.js stuntName's short landed
// form plus "on the mark" (never the finish "stuck it": that is the verdict again), never the verdict the sheet already
// prints under it. A verdict that names a miss stays. Pinned by the words vectors.
private let STUNT_EVENT = ["show": "The Show", "wall": "The Wall", "lineup": "The Lineup"]
private let STUNT_CAUSE: Set<String> = ["Fell off the wall", "Wrecked", "Contact", "Stalled on the wall", "No climb", "Came down on the deck",
                                        "Rolled over", "Crash", "Short of the row", "No jump", "Splash"]
/// courseOf: card.course || facts.course || (Number.isFinite(facts.apexOverRoof) ? 'lineup' : '')
private func courseOf(_ card: ScoreCard, _ f: Facts) -> String {
    var course = card.course ?? ""
    if course.isEmpty, case let .string(c)? = f.v("course") { course = c }
    if course.isEmpty, let a = f.v("apexOverRoof")?.numberValue, a.isFinite { course = "lineup" }
    return course
}
// 0442 (panel.js `at`): every other local headline is the event and what happened ("The Show · hung at the ledge"),
// never the verdict the sheet prints under it.
private func at(_ card: ScoreCard, _ f: Facts, _ what: String) -> String { "\(STUNT_EVENT[courseOf(card, f)] ?? "The range") \u{00B7} \(what)" }
private let MISSED: [String: String] = [
    "Rolled over": "off its wheels at the end", "Crash": "down too hard", "Contact": "into the row", "Wrecked": "written off",
    "Fell off the wall": "off the side of the deck", "Stalled on the wall": "stopped on the curl", "No climb": "never reached the curl",
    "Came down on the deck": "let go too low", "Short of the row": "didn\u{2019}t carry the row", "No jump": "never left the ground",
    "Splash": "into the tank",
]
/// The wreck's place where no verdict names it (stunt-name.js cause()).
private func wreckedWhere(_ card: ScoreCard, _ f: Facts) -> String {
    f.b("jumped") ? "wrecked on landing" : courseOf(card, f) == "lineup" ? "wrecked on the run-up" : "wrecked on the wall"
}
private func ownHeadline(_ card: ScoreCard, _ f: Facts) -> String {
    guard f.b("jumped"), !f.b("crashed"), !STUNT_CAUSE.contains(card.verdict) else { return at(card, f, MISSED[card.verdict] ?? wreckedWhere(card, f)) }
    let course = courseOf(card, f)
    var parts = [STUNT_EVENT[course] ?? "The range"]
    // trick: whole turns of the larger of roll and pitch (`|| 0`), the Wall's hang, the Show's carry.
    let roll = f.n("rollDeg"), pitch = f.n("pitchDeg")
    let turned = jsMax(roll.isNaN ? 0 : roll, pitch.isNaN ? 0 : pitch)
    let turns = turned >= 300 ? jsRound(turned / 360) : 0
    let spin = turns != 0 ? jsNumberString(turns * 360) : ""
    if course == "lineup" { parts += [spin, "over five"].filter { !$0.isEmpty } }
    else if course == "wall" { let h = f.n("invertedS"); parts += [h > 0 ? "hang \(jsToFixed(h, 1)) s" : spin].filter { !$0.isEmpty } }
    else { parts.append(spin.isEmpty ? "over the row" : spin) }
    if let m = f.v("padMiss")?.numberValue, m.isFinite, m <= 2 { parts.append("on the mark") }
    return parts.joined(separator: " \u{00B7} ")
}
private func local(_ h: String, _ e: String, _ c: String, _ d: String) -> JudgeWords { JudgeWords(headline: h, engineer: e, coordinator: c, designer: d, source: "local") }

public func localWords(_ card: ScoreCard) -> JudgeWords {
    let f = Facts(card)
    // A set's splash tank (0340, panel.js): the run ended in the water, whatever else happened on the way.
    if f.b("splash") {
        return local(at(card, f, "into the tank"), "Into the tank at \(f.s("splashKmh")) km/h. Water in the fans, the ducts and the battery bay: that car dries out for a week.",
                     f.b("jumped") ? "\(f.s("padMiss")) m past the mark and into the water. The crowd loved it. I did not." : "You drove it into the tank. Nobody asked for that one.",
                     "A beautiful arc, into the wrong element.")
    }
    if f.n("damagePct") >= 60 {
        return local(at(card, f, f.b("jumped") ? "written off on landing" : courseOf(card, f) == "lineup" ? "written off on the run-up" : courseOf(card, f) == "show" ? "written off on the curl" : "written off on the wall"), "The damage sensor reads \(f.s("damagePct"))%. That car does not drive home: it goes back on a flatbed.", "Big, brave, and expensive. Land the next one in one piece.", "The shape was the point. You bent it.")
    }
    if f.v("course") == .string("wall") { return wallWords(card, f) }
    if f.v("course") == .string("show") { return showWords(card, f) }
    let s = f.n("sink") + f.n("tiltDeg") + f.n("padMiss")
    // 0369 (panel.js): a car that left the ground and ended on the row before its wheels came down (verdict Contact, not
    // No jump) hit the row; never "never left the ground", and no word on the height.
    if !f.b("jumped") && f.b("contact") && card.verdict != "No jump" {
        return local(at(card, f, "into the row"), "Hull contact with the parked row\(f.n("launchKmh") > 0 ? " after a take-off at \(f.s("launchKmh")) km/h" : ""), before the wheels came down. That ends the evaluation.", "The row is there to be cleared, not hit. Go again.", "The row was the frame. You hit the frame.")
    }
    if !f.b("jumped") {
        return local(at(card, f, "never left the ground"), "The car never left the ground long enough to measure. Nothing to grade.", "The ramp is right there. Hit it with intent and give me something.", "Restraint is a virtue. This was too much of it.")
    }
    if f.b("contact") {
        return local(at(card, f, "clipped the row"), "Hull contact with a parked vehicle at \(f.s("apex")) m apex. That ends the evaluation.", "You had the nerve. You needed another metre of altitude.", "The line was there. The clearance was not.")
    }
    if f.b("flipped") || f.b("crashed") {
        return local(at(card, f, "over the bar, off its wheels"), "Touchdown at \(f.s("sink")) m/s with \(f.s("tiltDeg"))\u{B0} of tilt. The suspension never had a chance.", "Big air, big rotation, and then gravity collected its fee.", "Everything before the ground was beautiful.")
    }
    let engineer = f.n("sink") < 1.5 && f.n("wheelSpreadMs") < 40
        ? pick(["Four wheels inside \(f.s("wheelSpreadMs")) ms at \(f.s("sink")) m/s. That is a production-grade landing.", "Sink rate \(f.s("sink")) m/s, tilt \(f.s("tiltDeg"))\u{B0}. I would sign that off."], s)
        : pick(["Touchdown at \(f.s("sink")) m/s with \(f.s("wheelSpreadMs")) ms between first and last wheel. Tighten the retro burn.", "\(f.s("tiltDeg"))\u{B0} of tilt at contact. Level earlier and let the computer settle it."], s)
    let coordinator = f.n("rotations") >= 2
        ? "A \(f.s("rollDeg"))\u{B0} double over a semi. I have waited my whole career for that."
        : f.v("rotations") == .number(1)
            ? pick(["\(f.s("apex")) metres and a full \(f.s("rollDeg"))\u{B0} roll. That is the shot.", "Clean roll, \(f.s("clearance")) m over the roofs. The crowd felt that one."], s)
            : "You flew it, but you did not roll it. Give me the rotation."
    let designer = f.n("airPct") > 40
        ? pick(["\(f.s("airPct"))% of the air still in the tanks. Nothing wasted, nothing missing.", "Quiet, exact, \(f.s("airPct"))% in reserve. That is how it should feel."], s)
        : pick(["Effective, but \(f.s("airPct"))% left in the tanks tells me it was loud in places.", "The shape was right. The burn was heavy."], s)
    return muddy(JudgeWords(headline: ownHeadline(card, f), engineer: engineer, coordinator: coordinator, designer: designer, source: "local"), f)
}
/// A set's mud (0340, panel.js muddy): a roll-out that ploughed through it gets the Designer's word on it.
public let MUD_SAID = 0.5
private func muddy(_ w: JudgeWords, _ f: Facts) -> JudgeWords {
    guard f.n("mudS") >= MUD_SAID, !f.b("crashed") else { return w }
    var o = w
    o.designer = "Then \(f.s("mudS")) s ploughing through the mud. Somebody fetch a hose."
    return o
}

private func wallWords(_ card: ScoreCard, _ f: Facts) -> JudgeWords {
    let s = f.n("height") + f.n("sink") + f.n("padMiss")
    if f.b("fellOff") { return local(at(card, f, "off the side of the deck"), "Lateral drift exceeded the deck width at height. Keep it on the centreline before you add speed.", "The wall doesn\u{2019}t forgive a wandering line. Straighten up and go again.", "Symmetry first. Everything else follows.") }
    // 0442 (panel.js): a climb that got to the ledge (HANG_AT 0.92, Run.swift) and never let go is a hang, not a hesitation.
    if !f.b("jumped") && f.n("progressPct") >= 92 {
        return local(at(card, f, "hung at the ledge"), "\(f.s("progressPct"))% of the curl, \(f.s("height")) m up\(f.n("invertedS") > 0 ? " and \(f.s("invertedS")) s upside down" : ""). The climb was done; the release never came.", "Let go at the ledge. Holding on is where the run ends.", "The hang is the setup. Nobody remembers a setup.")
    }
    if !f.b("jumped") { return local(at(card, f, f.n("progressPct") >= 5 ? "stopped at \(f.s("progressPct"))% of the curl" : "never reached the curl"), "\(f.s("progressPct"))% of the curl at \(f.s("entryKmh")) km/h entry. The fan holds you; the motors have to lift you.", "Commit to the climb. Hold GO all the way to the ledge.", "Hesitation reads from the grandstand.") }
    if f.b("landedOnRamp") { return local(at(card, f, "let go too low"), "You released too low; the car fell back onto the curl. Release at the ledge.", "So close. Ride it higher before you let go.", "The landing belongs on the pad, not the ramp.") }
    if f.b("flipped") || f.b("crashed") { return local(at(card, f, "down, not done"), "Touchdown at \(f.s("sink")) m/s with \(f.s("tiltDeg"))\u{B0} of tilt. Finish the roll before you land.", "\(f.s("height")) m up and \(f.s("invertedS")) s inverted. The hard part was right.", "Everything before the ground was beautiful.") }
    let engineer = f.n("sink") < 1.5 && f.n("wheelSpreadMs") < 60
        ? pick(["\(f.s("sink")) m/s at contact after a \(f.s("launchHeight")) m drop. That is a controlled descent.", "Four wheels inside \(f.s("wheelSpreadMs")) ms, \(f.s("maxG")) g peak on the curl. Clean."], s)
        : pick(["Touchdown at \(f.s("sink")) m/s, \(f.s("tiltDeg"))\u{B0} of tilt. Hold LAND longer and let it level.", "\(f.s("wheelSpreadMs")) ms between first and last wheel. Level before contact."], s)
    let coordinator = f.n("invertedS") > 0.8
        ? "\(f.s("invertedS")) seconds upside down at \(f.s("height")) metres. That is the shot."
        : pick(["Up the curl, over the ledge, \(jsNumberString(jsMax(f.n("rollDeg"), f.n("pitchDeg"))))\u{B0} to upright. The crowd felt that.", "Hang it longer under the ledge next time. Make them wait."], s)
    let designer = f.n("airPct") > 30
        ? "\(f.s("airPct"))% of the nitrogen left. Restraint, not panic."
        : "\(f.s("airPct"))% gas left. Effective, but the burn was heavy."
    return JudgeWords(headline: ownHeadline(card, f), engineer: engineer, coordinator: coordinator, designer: designer, source: "local")
}

/// The Show: the Wall's lines, plus the carry over the row.
private func showWords(_ card: ScoreCard, _ f: Facts) -> JudgeWords {
    var words = wallWords(card, f)
    if !f.b("jumped") || f.b("fellOff") || f.b("landedOnRamp") { return words }
    if f.b("contact") {
        words.headline = at(card, f, "onto the roofs")
        words.engineer = "Released at \(f.s("launchHeight")) m, but the car came down on a parked vehicle. Boost harder off the ledge."
        words.coordinator = "\(f.s("invertedS")) s inverted, then into the roofs. The carry is the stunt."
        words.designer = "The row was the frame. You hit the frame."
        return words
    }
    if !f.b("crossedRow") {
        words.headline = at(card, f, "didn\u{2019}t carry the row")
        words.coordinator = "Let go, then light the rear jets: you have to carry out over all five."
        return words
    }
    words.coordinator = pick(["\(f.s("invertedS")) seconds upside down at \(f.s("height")) metres, then \(f.s("clearance")) m over the roofs. That is the show.",
                              "Off the ledge and over the semi in one flight. The crowd got all of it."], f.n("height") + f.n("sink"))
    return muddy(words, f)
}

// --- parseWords (src/worker/ai/prompt.js) ------------------------------------------------------------------
private let WORD_LABELS: [(WritableKeyPath<JudgeWords, String>, String, Int)] = [(\.headline, "HEADLINE", 60), (\.engineer, "ENGINEER", 200), (\.coordinator, "COORDINATOR", 200), (\.designer, "DESIGNER", 200)]
private let WORD_RES: [NSRegularExpression] = WORD_LABELS.map {
    // JS's `\s` spans lines here too; `[^\n]+` is the rest of the label's line.
    try! NSRegularExpression(pattern: "(?:^|\\n)\\s*[-*]?\\s*\($0.1)\\s*[:\\-\u{2013}]\\s*([^\\n]+)", options: [.caseInsensitive])
}
/// The words in a model's raw text (tolerant: labels may be bolded or lower-case; missing parts come back empty).
public func parseWords(_ text: String) -> JudgeWords {
    var out = JudgeWords()
    let clean = text.replacingOccurrences(of: "\r", with: "").replacingOccurrences(of: "**", with: "")
    let ns = clean as NSString
    for (i, (path, _, cap)) in WORD_LABELS.enumerated() {
        guard let m = WORD_RES[i].firstMatch(in: clean, range: NSRange(location: 0, length: ns.length)) else { continue }
        var s = jsTrim(ns.substring(with: m.range(at: 1)))
        if s.hasPrefix("\"") || s.hasPrefix("\u{201C}") { s.removeFirst() }
        if s.hasSuffix("\"") || s.hasSuffix("\u{201D}") { s.removeLast() }
        out[keyPath: path] = jsSlice(s, cap)
    }
    return out
}
/// `s.slice(0, n)`: UTF-16 code units, as JS counts.
func jsSlice(_ s: String, _ n: Int) -> String {
    let u = s.utf16
    return u.count <= n ? s : String(decoding: Array(u.prefix(n)), as: UTF16.self)
}

// --- the board ---------------------------------------------------------------------------------------
/// A row as the board draws it.
public struct BoardRow: Equatable {
    public var initials: String, verdict: String, rollDeg: Double, sink: Double, total: Double
    public var tier: String?, course: String?
}
private func num(_ v: JSValue?) -> Double? { let n = jsNumber(v); return n.isFinite ? n : nil }
/// `v ?? …`'s test: null and undefined are both "nothing".
private func present(_ v: JSValue?) -> JSValue? { if let v, v != .null { return v }; return nil }
private let TIER_LABEL = ["assist": "Assist", "pro": "Pro", "advanced": "Advanced"]
/// boardRow: a row, or nil if it can't be drawn. One malformed row from the server never blanks the whole list.
public func boardRow(_ r: JSValue?) -> BoardRow? {
    guard let r, r.isObject || r.isArray, let total = num(r["total"]) else { return nil }
    let fv = r["facts"], f: JSValue = truthy(fv) && (fv?.isObject == true || fv?.isArray == true) ? fv! : .object([])
    let rawIni = present(r["initials"]) ?? .string("???")
    let letters = String(String.UnicodeScalarView(jsString(rawIni).unicodeScalars.filter { ($0.value >= 65 && $0.value <= 90) || ($0.value >= 97 && $0.value <= 122) }))
    let ini = String(letters.prefix(3)).uppercased()
    let rawV = present(r["verdict"]) ?? .string("")
    let verdict = jsSlice(jsString(rawV), 40)
    return BoardRow(initials: ini.isEmpty ? "???" : ini, verdict: verdict.isEmpty ? "Judged" : verdict,
                    rollDeg: num(f["rollDeg"]) ?? 0, sink: num(f["sink"]) ?? 0, total: total,
                    tier: TIER_LABEL[jsString(r["tier"])], course: r["course"]?.stringValue.flatMap { COURSE_IDS.contains($0) ? $0 : nil })
}

/// GET /scores: `rows` may be anything; each is checked by boardRow.
public struct BoardResponse: Codable {
    public var board: String?, course: String?
    public var rows: JSValue?
    enum CodingKeys: String, CodingKey { case board, course, rows }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        board = try? c.decodeIfPresent(String.self, forKey: .board)
        course = try? c.decodeIfPresent(String.self, forKey: .course)
        rows = try? c.decodeIfPresent(JSValue.self, forKey: .rows)
    }
    /// The drawable rows, or nil when `rows` isn't a list (as if offline).
    public var boardRows: [BoardRow]? { rows?.arrayValue?.compactMap { boardRow($0) } }
}

/// POST /scores' body: { card, course, tier, rank, dry } or { error[, why] }.
public struct ScoresResponse: Codable, Equatable {
    public var card: ScoreCard?, course: String?, tier: String?, rank: Double?, dry: Bool?, error: String?, why: String?
    public init(card: ScoreCard? = nil, course: String? = nil, tier: String? = nil, rank: Double? = nil, dry: Bool? = nil, error: String? = nil, why: String? = nil) {
        self.card = card; self.course = course; self.tier = tier; self.rank = rank; self.dry = dry; self.error = error; self.why = why
    }
    enum CodingKeys: String, CodingKey { case card, course, tier, rank, dry, error, why }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        card = try? c.decodeIfPresent(ScoreCard.self, forKey: .card)
        course = try? c.decodeIfPresent(String.self, forKey: .course)
        tier = try? c.decodeIfPresent(String.self, forKey: .tier)
        rank = try? c.decodeIfPresent(Double.self, forKey: .rank)
        dry = try? c.decodeIfPresent(Bool.self, forKey: .dry)
        error = try? c.decodeIfPresent(String.self, forKey: .error)
        why = try? c.decodeIfPresent(String.self, forKey: .why)
    }
    /// The whole-number rank ≥ 1, if the answer has one.
    public var validRank: Int? { rank.flatMap { $0 >= 1 && $0 == $0.rounded() && $0 < 1e9 ? Int($0) : nil } }
}
/// postScore's answer: the HTTP outcome and the body.
public struct PostResult: Equatable {
    public var ok: Bool, status: Int, timeout: Bool
    public var response: ScoresResponse
    public init(ok: Bool, status: Int, timeout: Bool = false, response: ScoresResponse = ScoresResponse()) {
        self.ok = ok; self.status = status; self.timeout = timeout; self.response = response
    }
    public var rank: Int? { response.validRank }
    public var error: String? { response.error }
}
/// rankLabel: the button's words for that rank ("would be #1 today"), or nothing.
public func rankLabel(_ rank: Int?) -> String { if let rank, rank >= 1 { return "would be #\(rank) today" }; return "" }
/// postMessage: what the player reads after a post.
public func postMessage(_ res: PostResult) -> String {
    if res.ok { return "Posted \u{B7} #\(res.response.rank.map { jsNumberString($0) } ?? "undefined") today" }
    if res.status == 429 { return "Slow down a little." }
    if res.timeout || res.status == 0 { return "The board didn\u{2019}t answer. Try again." }
    switch res.error {
    case "update": return "This page is out of date: reload to post."
    case "no jump": return "Only a landed jump goes on the board."
    case "implausible", "bad run": return "The board couldn\u{2019}t check this run."
    case "initials": return "Three letters."
    default: return "The board is offline."
    }
}
