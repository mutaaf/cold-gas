// What the stage's drawable covers on each shape (0430; docs/NATIVE.md §5). Pure: no UIKit.
//  - The drawable is the scene rect, never the window: in tabletop the 3D is drawn for the top panel only, and the
//    controller below (UIKit and SwiftUI, nothing 3D under it) costs the GPU nothing. Open (book, flat) is the whole inner
//    display, edge to edge; closed and a phone the whole screen.
//  - A fold is a resize that passes through sizes no pose has (LESSONS 0075). The drawable (and every frame-sized target
//    behind it) is reallocated only once the size has held for `settleFrames` display frames, so a fold costs one
//    reallocation, not one a layout pass. The pipelines, the meshes and the heaps are never touched by a resize.

/// The drawable's size in pixels.
public struct PixelSize: Equatable, Sendable, CustomStringConvertible {
    public var w, h: Int
    public init(w: Int, h: Int) { self.w = w; self.h = h }
    public var pixels: Int { w * h }
    public var description: String { "\(w)×\(h)" }
}

/// The posture the stage is drawn in, for logs, signposts and the governor's seed (never for layout: that's FoldLayout).
public enum Posture: String, Sendable, CaseIterable {
    case phone, phoneWide, tablet, duoClosed, duoOpen, duoTabletop
}

public enum RenderPlan {
    /// The drawable for `layout` at `scale` (the screen's native pixels a point): the scene rect, rounded to whole pixels.
    public static func drawable(_ layout: FoldLayout, scale: Double) -> PixelSize {
        PixelSize(w: max(1, Int((layout.scene.w * scale).rounded())), h: max(1, Int((layout.scene.h * scale).rounded())))
    }
    /// What's drawn as a share of the window: 1 for one panel or open, less in tabletop.
    public static func share(_ layout: FoldLayout, width: Double, height: Double) -> Double {
        (layout.scene.w * layout.scene.h) / max(1, width * height)
    }
    /// The posture name. `foldable`: the device has reported a fold (or is a Duo); `tablet`: an iPad.
    public static func posture(_ layout: FoldLayout, width: Double, height: Double, foldable: Bool, tablet: Bool) -> Posture {
        switch layout.spread {
        case .rows: return .duoTabletop
        case .full: return .duoOpen
        case .single:
            if tablet { return .tablet }
            if foldable { return .duoClosed }
            return width > height ? .phoneWide : .phone
        }
    }
}

/// Holds a drawable size back until it settles (LESSONS 0075: a fold passes through sizes no pose has). Fed the size the
/// layout wants once a display frame; returns a size to apply, or nil to keep drawing at the current one (stretched for
/// those few frames, which is what a resize animation looks like anyway).
public struct DrawableSettler: Sendable {
    /// Frames a new size must hold before it's applied (≈ 33 ms at 120 Hz, 67 ms at 60).
    public static let settleFrames = 4
    /// A size that keeps changing (a window being dragged) is applied anyway after this many frames.
    public static let maxHold = 24
    public private(set) var applied: PixelSize?
    private var pending: PixelSize?, held = 0, waited = 0
    /// Every size applied after the first (for the log and the tests).
    public private(set) var resizes = 0

    public init() {}

    /// Once a frame with the size the layout wants. `force`: apply now (the first frame, back from the background).
    public mutating func want(_ s: PixelSize, force: Bool = false) -> PixelSize? {
        guard s.w > 0, s.h > 0 else { return nil }
        if applied == nil || force {
            if applied != nil && applied != s { resizes += 1 }
            let changed = applied != s
            applied = s; pending = nil; held = 0; waited = 0
            return changed ? s : nil
        }
        if s == applied { pending = nil; held = 0; waited = 0; return nil }
        waited += 1
        if s == pending { held += 1 } else { pending = s; held = 1 }
        if held >= DrawableSettler.settleFrames || waited >= DrawableSettler.maxHold {
            applied = s; pending = nil; held = 0; waited = 0; resizes += 1
            return s
        }
        return nil
    }
}
