// The world's detail knobs (0420–0429, docs/NATIVE-FREEDRIVE.md §12): what the near field, the ground's material and the life
// in the land cost, as one value the quality governor can set any frame (Track D's: `FreeDrive.view?.knobs = …`). Every
// knob is cheap to turn: a level less is tiles no longer asked for (the cached ones age out of the LRU), a material tier is a
// uniform, sway is a uniform. Nothing here is per object.
import ColdGasWorld
import ColdGasQuality

struct WorldDetail: Equatable {
    /// Real levels under the 128 m leaf (0…3): 64 m at 2 m, 32 m at 1 m, 16 m at 0.5 m between vertices, each built once from
    /// the exact ground on the utility queue and cached like every other tile (0420).
    var fineLevels = TileSpec.fineLevels
    /// GPU-only levels under the finest real one, only where a tyre has pressed the ground (0420): 8 m at 0.25 m and 4 m at
    /// 0.125 m between vertices, their heights the real tile's surface lowered by MATTER's trace (ruts in silhouette).
    /// 0: the ruts are shaded only, as before.
    var rutLevels = 2
    /// The land's material (0421): 0 is 0310's; 1 adds height-blended layers, triplanar rock on steep ground, the fine detail
    /// broken out of its tiling, and the wet margin at the water's edge.
    var material = 1
    /// 0423: plants and posts bend from the car's passage and its hits (one uniform block; off: the wind only).
    var sway = true
    /// The grass's radius, × WorldView.grassR (the renderer's own `quality` shed still scales it).
    var grass = 1.0
    /// The finest level the quadtree may draw from cached tiles.
    var minLevel: Int { -max(0, min(TileSpec.fineLevels, fineLevels)) }

    /// 0310's world exactly: no near field, no displaced ruts, the old material, wind-only sway (`-world-classic`, A/B shots).
    static let classic = WorldDetail(fineLevels: 0, rutLevels: 0, material: 0, sway: false, grass: 1)
    /// What a launch asks for: `-world-classic`, else everything.
    static var launch: WorldDetail { Launch.args.contains("-world-classic") ? .classic : WorldDetail() }
}

extension WorldDetail {
    /// What the one governor's knobs allow (0432), never more than `base` (the launch's: `-world-classic` stays classic).
    /// `lodBias` 1 drops the 0.5 m tiles and one rut level and thins the near grass; the bottom rungs (density 0.5) keep one
    /// near level, no displaced ruts, 0310's material and no sway.
    init(_ k: QualityKnobs, base: WorldDetail) {
        let bottom = k.density <= 0.5, coarse = k.lodBias >= 1
        self.init(fineLevels: min(base.fineLevels, bottom ? 1 : coarse ? 2 : TileSpec.fineLevels),
                  rutLevels: min(base.rutLevels, bottom ? 0 : coarse ? 1 : 2),
                  material: min(base.material, bottom ? 0 : 1),
                  sway: base.sway && !bottom,
                  grass: min(base.grass, coarse ? 0.8 : 1))
    }
}
