// 0337: the Lineup's parked row takes damage (ParkedDamage): a flank hit cracks that side's glass, a harder one or a second
// shatters it; an end hit puts out the lamp on its corner, a hard one both of that end's.
import Testing
@testable import ColdGasPhysics

@Suite("The parked row's glass and lamps")
struct ParkedDamageTests {
    let car = ParkedShape(cx: 0.1, halfL: 2.3, halfW: 0.95, front: 1)

    @Test func aHardFlankHitCracksThatSidesGlassThenShattersIt() {
        var d = ParkedDamage()
        d.apply(local: (0.3, 0.8, 0.9), speed: 3, shape: car)
        #expect(d.glass == [.intact, .intact, .intact, .intact], "a nudge leaves the glass")
        let c = d.apply(local: (0.3, 0.8, 0.9), speed: 7, shape: car)
        #expect(c.crazed == 1 && d.glass[1] == .crazed && d.glass[0] == .intact)
        let s = d.apply(local: (-0.4, 0.7, 0.95), speed: 6, shape: car)
        #expect(s.shattered == 1 && d.glass[1] == .shattered, "a second hit on a crazed side shatters it")
        var e = ParkedDamage()
        #expect(e.apply(local: (0, 0.8, -0.9), speed: 12, shape: car).shattered == 0, "a hard one shatters it at once")
        #expect(!d.lampOut.contains(true), "a flank hit leaves the lamps")
    }

    @Test func anEndHitTakesTheLampOnItsCorner() {
        var d = ParkedDamage()
        d.apply(local: (2.3, 0.6, -0.6), speed: 5, shape: car)
        #expect(d.lampOut == [true, false, false, false], "the front −z corner")
        d.apply(local: (-2.2, 0.6, 0.5), speed: 9, shape: car)
        #expect(d.lampOut == [true, false, true, true], "a hard rear hit takes both rear lamps")
        #expect(d.glass[3] == .intact)
        d.apply(local: (-2.2, 0.9, 0), speed: 15, shape: car)
        #expect(d.glass[3] == .shattered, "a very hard end hit holes the rear screen")
        // A vehicle facing the other way: its front is at −x.
        var r = ParkedDamage()
        r.apply(local: (-2.3, 0.6, 0.6), speed: 5, shape: ParkedShape(cx: 0, halfL: 2.3, halfW: 0.95, front: -1))
        #expect(r.lampOut == [false, true, false, false])
    }

    @Test func aCarComingDownOnTheRoofCracksTheGlassNotTheLamps() {
        // The Lineup's short landing (crash-lineup-rolls2): the roadster's tail on the first car's roof at 6.9 m/s, toward its rear.
        var d = ParkedDamage()
        d.apply(local: (-0.9, 1.4, -0.2), speed: 6.9, shape: car)
        #expect(d.glass == [.intact, .intact, .intact, .crazed] && !d.lampOut.contains(true))
        d.apply(local: (0.05, 1.45, 0.3), speed: 10, shape: car)
        #expect(d.glass[1] == .shattered)
    }

    @Test func nonsenseChangesNothing() {
        var d = ParkedDamage()
        d.apply(local: (.nan, 0, 0), speed: 20, shape: car)
        d.apply(local: (1, 0, 0), speed: .infinity, shape: car)
        d.apply(local: (1, 0, 0), speed: 1, shape: car)
        #expect(d == ParkedDamage())
    }
}
