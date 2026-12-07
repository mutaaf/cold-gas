// 0430: what the stage's drawable covers on each measured shape, and the settle that keeps a fold to one reallocation.
// The poses are docs/NATIVE.md §5's (18-0-duo-graphics' measurements); the Duo is assumed 3× like the Pro phones.
import Testing
@testable import ColdGasLayout

@Suite("The stage's drawable on every shape")
struct RenderPlanTests {
    static let book = Fold.layout(width: 951, height: 669, safe: LInsets(bottom: 34, right: 84), regions: [LRect(x: 455.5, y: 0, w: 40, h: 669)])
    static let flatUpright = Fold.layout(width: 669, height: 951, safe: LInsets(top: 82, bottom: 34), regions: [LRect(x: 0, y: 455.5, w: 669, h: 40)], folded: false)
    static let tabletop = Fold.layout(width: 669, height: 951, safe: LInsets(top: 82, bottom: 34), regions: [LRect(x: 0, y: 455.5, w: 669, h: 40)])
    static let closed = Fold.layout(width: 466, height: 678, safe: LInsets(right: 84), regions: [])
    static let phone = Fold.layout(width: 402, height: 874, safe: LInsets(top: 62, bottom: 34), regions: [])

    @Test func tabletopDrawsTheTopPanelOnly() {
        let t = Self.tabletop
        #expect(RenderPlan.drawable(t, scale: 3) == PixelSize(w: 2007, h: 1367))
        // Nothing 3D under the controller: the drawable ends at the fold.
        #expect(t.scene.maxY == t.fold!.y)
        #expect(t.controls.y >= t.fold!.maxY)
        let share = RenderPlan.share(t, width: 669, height: 951)
        #expect(share > 0.47 && share < 0.48)   // 47.9 % of the window's pixels
    }

    @Test func openIsEdgeToEdge() {
        #expect(RenderPlan.drawable(Self.book, scale: 3) == PixelSize(w: 2853, h: 2007))
        #expect(RenderPlan.drawable(Self.flatUpright, scale: 3) == PixelSize(w: 2007, h: 2853))
        #expect(RenderPlan.share(Self.book, width: 951, height: 669) == 1)
    }

    @Test func closedAndPhonesAreTheWholeScreen() {
        #expect(RenderPlan.drawable(Self.closed, scale: 3) == PixelSize(w: 1398, h: 2034))
        #expect(RenderPlan.drawable(Self.phone, scale: 3) == PixelSize(w: 1206, h: 2622))
    }

    @Test func postures() {
        func p(_ l: FoldLayout, _ w: Double, _ h: Double, foldable: Bool = true, tablet: Bool = false) -> Posture {
            RenderPlan.posture(l, width: w, height: h, foldable: foldable, tablet: tablet)
        }
        #expect(p(Self.book, 951, 669) == .duoOpen)
        #expect(p(Self.flatUpright, 669, 951) == .duoOpen)
        #expect(p(Self.tabletop, 669, 951) == .duoTabletop)
        #expect(p(Self.closed, 466, 678) == .duoClosed)
        #expect(p(Self.phone, 402, 874, foldable: false) == .phone)
        #expect(p(Fold.layout(width: 874, height: 402, safe: LInsets(), regions: []), 874, 402, foldable: false) == .phoneWide)
        #expect(p(Fold.layout(width: 1032, height: 1376, safe: LInsets(), regions: []), 1032, 1376, foldable: false, tablet: true) == .tablet)
    }

    // A rotation (or the Duo turned): the layout's scene rect swaps axes and the drawable follows, once.
    @Test func rotationResizesOnce() {
        var s = DrawableSettler()
        #expect(s.want(PixelSize(w: 1206, h: 2622)) == PixelSize(w: 1206, h: 2622))
        var applied: [PixelSize] = []
        for _ in 0..<30 { if let a = s.want(PixelSize(w: 2622, h: 1206)) { applied.append(a) } }
        #expect(applied == [PixelSize(w: 2622, h: 1206)])
        #expect(s.resizes == 1)
    }

    // A fold: book → the sizes in between → tabletop's top panel. One reallocation, at the size it ends on.
    @Test func aFoldReallocatesOnceAtTheEnd() {
        var s = DrawableSettler()
        _ = s.want(PixelSize(w: 2853, h: 2007))
        let swing = [PixelSize(w: 1398, h: 1494), PixelSize(w: 1398, h: 1500), PixelSize(w: 2007, h: 1400), PixelSize(w: 2007, h: 1367)]
        var applied: [PixelSize] = []
        for f in 0..<40 {
            let want = f < swing.count ? swing[f] : swing.last!
            if let a = s.want(want) { applied.append(a) }
        }
        #expect(applied == [PixelSize(w: 2007, h: 1367)])
    }

    @Test func aSizeThatComesBackIsNeverApplied() {
        var s = DrawableSettler()
        _ = s.want(PixelSize(w: 100, h: 100))
        #expect(s.want(PixelSize(w: 120, h: 100)) == nil)
        #expect(s.want(PixelSize(w: 100, h: 100)) == nil)
        for _ in 0..<10 { #expect(s.want(PixelSize(w: 100, h: 100)) == nil) }
        #expect(s.resizes == 0)
    }

    @Test func aWindowBeingDraggedStillRedrawsAtItsSize() {
        var s = DrawableSettler()
        _ = s.want(PixelSize(w: 1000, h: 1000))
        var applied = 0
        for f in 1...48 { if s.want(PixelSize(w: 1000 + f, h: 1000)) != nil { applied += 1 } }
        #expect(applied == 2)   // every maxHold frames, never every frame
    }

    @Test func forceAppliesAtOnce() {
        var s = DrawableSettler()
        _ = s.want(PixelSize(w: 100, h: 100))
        #expect(s.want(PixelSize(w: 200, h: 100), force: true) == PixelSize(w: 200, h: 100))
        #expect(s.want(PixelSize(w: 200, h: 100), force: true) == nil)
    }
}
