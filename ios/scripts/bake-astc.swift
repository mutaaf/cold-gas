// The stages' big textures as ASTC 4 × 4 (0402; docs/NATIVE-FREEDRIVE.md §9.9). For each opaque Stages/<set>/tN.png of 256²
// or more, writes tN.ktx beside it: KTX 1 with the full mip chain, 8 bits a texel (a quarter of the RGBA8 the PNG loads as,
// mips included). The PNG's bytes are taken as they are (no colour matching: the PNGs are untagged, and MTKTextureLoader
// doesn't match them either), flipped where the stage asks for three's flipY (a compressed block can't be flipped at load),
// the mips box-filtered (in linear light for a colour texture, as Metal's generateMipmaps does on an sRGB format), the KTX's
// format sRGB where the stage says colour. A texture with any transparency stays a PNG. Stages/astc.json records each PNG's
// SHA-256, so a regenerated stage (scripts/native-stage.mjs) with a stale .ktx fails tests/unit/ios-astc.test.js until this
// runs again. Stage.swift loads the .ktx where the device takes ASTC and the PNG otherwise.
//   swift ios/scripts/bake-astc.swift            (from the repo root; ImageIO's ASTC encoder, macOS 14+)
import CoreGraphics
import CryptoKit
import Foundation
import ImageIO

let root = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "ios/ColdGas/Resources/Stages")
let minSide = 256

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }

/// The PNG's RGBA8 bytes as stored (straight alpha, top row first), or nil for a layout this doesn't read.
func rawRGBA(_ img: CGImage) -> [UInt8]? {
    guard img.bitsPerComponent == 8, img.bitsPerPixel == 32, let d = img.dataProvider?.data as Data? else { return nil }
    let ai = img.alphaInfo, order = img.bitmapInfo.intersection(.byteOrderMask)
    guard order == [] || order == .byteOrder32Big, ai == .last || ai == .noneSkipLast || ai == .premultipliedLast else { return nil }
    let w = img.width, h = img.height, bpr = img.bytesPerRow
    var out = [UInt8](repeating: 0, count: w * h * 4)
    d.withUnsafeBytes { p in
        for y in 0..<h { for x in 0..<(w * 4) { out[y * w * 4 + x] = p[y * bpr + x] } }
    }
    if ai == .noneSkipLast { for i in 0..<(w * h) { out[i * 4 + 3] = 255 } }
    return out
}

let toLinear: [Float] = (0..<256).map { i in let c = Float(i) / 255; return c <= 0.04045 ? c / 12.92 : powf((c + 0.055) / 1.055, 2.4) }
func toSRGB(_ l: Float) -> UInt8 {
    let c = l <= 0.0031308 ? l * 12.92 : 1.055 * powf(l, 1 / 2.4) - 0.055
    return UInt8(max(0, min(255, (c * 255).rounded())))
}
/// One level down: each texel the mean of its 2 × 2 (or 2 × 1, 1 × 2) parents, in linear light for colour.
func half(_ p: [UInt8], _ w: Int, _ h: Int, srgb: Bool) -> ([UInt8], Int, Int) {
    let nw = max(1, w / 2), nh = max(1, h / 2)
    var out = [UInt8](repeating: 255, count: nw * nh * 4)
    for y in 0..<nh { for x in 0..<nw {
        let xs = w > 1 ? [x * 2, x * 2 + 1] : [0], ys = h > 1 ? [y * 2, y * 2 + 1] : [0]
        for c in 0..<4 {
            var s: Float = 0
            for yy in ys { for xx in xs { let v = p[(yy * w + xx) * 4 + c]; s += srgb && c < 3 ? toLinear[Int(v)] : Float(v) } }
            s /= Float(xs.count * ys.count)
            out[(y * nw + x) * 4 + c] = srgb && c < 3 ? toSRGB(s) : UInt8(max(0, min(255, s.rounded())))
        }
    } }
    return (out, nw, nh)
}

/// One level as ASTC 4 × 4 blocks through ImageIO (its .astc file: a 16-byte header, then the blocks). The bytes go in
/// tagged sRGB and come out as they went in (no matching: the source is the same space). ImageIO writes the blocks bottom row
/// first (GL's origin; its reader flips them back), and Metal reads block row 0 as the top: so the level goes in upside down.
func astc(_ top: [UInt8], _ w: Int, _ h: Int) -> Data {
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    var p = top
    for y in 0..<h { for x in 0..<(w * 4) { p[y * w * 4 + x] = top[(h - 1 - y) * w * 4 + x] } }
    guard let prov = CGDataProvider(data: Data(p) as CFData),
          let img = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: cs,
                            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue), provider: prov, decode: nil,
                            shouldInterpolate: false, intent: .defaultIntent) else { fail("image") }
    let out = NSMutableData()
    guard let dst = CGImageDestinationCreateWithData(out, "org.khronos.astc" as CFString, 1, nil) else { fail("no ASTC encoder in ImageIO") }
    let props: [CFString: Any] = [kCGImagePropertyASTCBlockSize: kCGImagePropertyASTCBlockSize4x4, kCGImageDestinationLossyCompressionQuality: 1.0]
    CGImageDestinationAddImage(dst, img, props as CFDictionary)
    guard CGImageDestinationFinalize(dst) else { fail("ASTC encode failed") }
    let d = out as Data
    guard d.count > 16, d[0] == 0x13, d[1] == 0xAB, d[2] == 0xA1, d[3] == 0x5C, d[4] == 4, d[5] == 4 else { fail("unexpected .astc header") }
    let ew = Int(d[7]) | Int(d[8]) << 8 | Int(d[9]) << 16, eh = Int(d[10]) | Int(d[11]) << 8 | Int(d[12]) << 16
    let blocks = d.subdata(in: 16..<d.count)
    guard ew == w, eh == h, blocks.count == ((w + 3) / 4) * ((h + 3) / 4) * 16 else { fail("ASTC size mismatch \(ew)x\(eh) for \(w)x\(h)") }
    return blocks
}

/// KTX 1: the 64-byte header, then each level's size and blocks.
func ktx(levels: [Data], w: Int, h: Int, srgb: Bool) -> Data {
    var d = Data([0xAB, 0x4B, 0x54, 0x58, 0x20, 0x31, 0x31, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A])
    func u32(_ v: Int) { var x = UInt32(v).littleEndian; withUnsafeBytes(of: &x) { d.append(contentsOf: $0) } }
    u32(0x04030201)                       // endianness
    u32(0); u32(1); u32(0)                // glType, glTypeSize, glFormat (compressed)
    u32(srgb ? 0x93D0 : 0x93B0)           // COMPRESSED_SRGB8_ALPHA8_ASTC_4x4 / COMPRESSED_RGBA_ASTC_4x4
    u32(0x1908)                           // glBaseInternalFormat RGBA
    u32(w); u32(h); u32(0); u32(0); u32(1); u32(levels.count); u32(0)
    for l in levels { u32(l.count); d.append(l) }
    return d
}

var manifest: [String: [String: String]] = [:]
let sets = (try? FileManager.default.contentsOfDirectory(atPath: root.path))?.sorted() ?? []
var before = 0, after = 0
for set in sets {
    let dir = root.appendingPathComponent(set)
    guard let jd = try? Data(contentsOf: dir.appendingPathComponent("stage.json")),
          let j = try? JSONSerialization.jsonObject(with: jd) as? [String: Any], let texs = j["textures"] as? [[String: Any]] else { continue }
    for t in texs {
        guard let f = t["file"] as? String else { continue }
        let png = dir.appendingPathComponent(f), name = (f as NSString).deletingPathExtension + ".ktx"
        guard let pd = try? Data(contentsOf: png), let src = CGImageSourceCreateWithData(pd as CFData, nil),
              let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fail("can't read \(png.path)") }
        guard img.width >= minSide, img.height >= minSide, img.width % 4 == 0, img.height % 4 == 0 else { continue }
        guard var p = rawRGBA(img) else { print("\(set)/\(f): a layout this doesn't read, kept as PNG"); continue }
        let w = img.width, h = img.height
        guard !(0..<(w * h)).contains(where: { p[$0 * 4 + 3] != 255 }) else {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            print("\(set)/\(f): has transparency, kept as PNG"); continue
        }
        let srgb = (t["srgb"] as? Bool) ?? false, flip = (t["flipY"] as? Bool) == true
        if flip {
            var q = p
            for y in 0..<h { for x in 0..<(w * 4) { q[y * w * 4 + x] = p[(h - 1 - y) * w * 4 + x] } }
            p = q
        }
        // The full chain, as MTKTextureLoader's generateMipmaps made it: down to 1 × 1 (a level under 4 × 4 is one block).
        var levels: [Data] = [], lw = w, lh = h, rgba = 0
        while true {
            levels.append(astc(p, lw, lh)); rgba += lw * lh * 4
            if lw == 1 && lh == 1 { break }
            (p, lw, lh) = half(p, lw, lh, srgb: srgb)
        }
        let k = ktx(levels: levels, w: w, h: h, srgb: srgb)
        try! k.write(to: dir.appendingPathComponent(name))
        let sha = SHA256.hash(data: pd).map { String(format: "%02x", $0) }.joined()
        manifest["\(set)/\(f)"] = ["ktx": name, "sha256": sha, "levels": "\(levels.count)", "srgb": srgb ? "1" : "0", "flipY": flip ? "1" : "0"]
        before += rgba; after += k.count - 64 - levels.count * 4
        print(String(format: "%@/%@ %d×%d → %@: %d levels, %.0f kB (RGBA8 with mips %.0f kB)", set, f, w, h, name, levels.count, Double(k.count) / 1024, Double(rgba) / 1024))
    }
}
let mj = try! JSONSerialization.data(withJSONObject: manifest, options: [.prettyPrinted, .sortedKeys])
try! mj.write(to: root.appendingPathComponent("astc.json"))
print(String(format: "ASTC: %.1f MB as RGBA8 with mips → %.1f MB", Double(before) / 1048576, Double(after) / 1048576))
