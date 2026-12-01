// swift-tools-version: 6.0
// ColdGasCore: the sim, ported line for line from src/sim and held to the JS's bits by the vectors that
// `npm run vectors` writes (docs/NATIVE.md §3). Foundation only. ColdGasPhysics adds the engine (CRapier,
// built by ios/scripts/rapier.sh; Apple platforms). ColdGasClient is the app's pure half around the sim (0154: the JS-exact
// JSON, the challenge codec, units, the Daily, medals, the save). No remote dependencies, ever.
import PackageDescription

let apple: [Platform] = [.macOS, .iOS]
#if os(Linux)
// The cloud sandboxes (Linux, no Xcode) test the core alone; the engine is an Apple XCFramework.
let engine: [Target] = []
let physicsDeps: [Target.Dependency] = ["ColdGasCore", "ColdGasClient", "ColdGasWorld"]
#else
let engine: [Target] = [.binaryTarget(name: "CRapier", path: "CRapier.xcframework")]
let physicsDeps: [Target.Dependency] = ["ColdGasCore", "ColdGasClient", "ColdGasWorld", .target(name: "CRapier", condition: .when(platforms: apple))]
#endif

let package = Package(
    name: "ColdGasCore",
    platforms: [.macOS(.v15), .iOS(.v18)],
    products: [
        .library(name: "ColdGasCore", targets: ["ColdGasCore"]),
        .library(name: "ColdGasPhysics", targets: ["ColdGasPhysics"]),
        .library(name: "ColdGasLayout", targets: ["ColdGasLayout"]),
        .library(name: "ColdGasClient", targets: ["ColdGasClient"]),
        .library(name: "ColdGasWorld", targets: ["ColdGasWorld"]),
        .library(name: "ColdGasAudio", targets: ["ColdGasAudio"]),
        .library(name: "ColdGasQuality", targets: ["ColdGasQuality"]),
    ],
    targets: [
        .target(name: "ColdGasCore", swiftSettings: [.swiftLanguageMode(.v5)]),
        .target(name: "ColdGasLayout", swiftSettings: [.swiftLanguageMode(.v5)]),
        // The adaptive quality governor (0432): the knobs every pass reads, from frame times, heat and Low Power Mode. Pure.
        .target(name: "ColdGasQuality", swiftSettings: [.swiftLanguageMode(.v5)]),
        .target(name: "ColdGasClient", dependencies: ["ColdGasCore", "ColdGasLayout"], swiftSettings: [.swiftLanguageMode(.v5)]),
        // Free Drive's world (docs/NATIVE-FREEDRIVE.md §4): pure, a function of its seed; never part of a scored run.
        .target(name: "ColdGasWorld", dependencies: ["ColdGasCore"], swiftSettings: [.swiftLanguageMode(.v5)]),
        // The app's sound synthesis (0250): the render callbacks' DSP, trivial state in plain memory. Optimised even in a Debug
        // build: unoptimised, a DSP loop costs several cores and the sound breaks up. It never touches the sim.
        .target(name: "ColdGasAudio", swiftSettings: [.swiftLanguageMode(.v5), .unsafeFlags(["-O"], .when(configuration: .debug))]),
        .target(
            name: "ColdGasPhysics",
            dependencies: physicsDeps,
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(
            name: "ColdGasCoreTests",
            dependencies: ["ColdGasCore"],
            path: "Tests",
            exclude: ["ColdGasAudioTests", "ColdGasPhysicsTests", "ColdGasLayoutTests", "ColdGasClientTests", "ColdGasWorldTests", "ColdGasQualityTests"],
            sources: ["ColdGasCoreTests"],
            resources: [.copy("Vectors")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(
            name: "ColdGasPhysicsTests",
            dependencies: ["ColdGasPhysics", "ColdGasCore", "ColdGasClient", "ColdGasWorld"],
            path: "Tests/ColdGasPhysicsTests",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(name: "ColdGasAudioTests", dependencies: ["ColdGasAudio"], path: "Tests/ColdGasAudioTests", swiftSettings: [.swiftLanguageMode(.v5)]),
        .testTarget(name: "ColdGasLayoutTests", dependencies: ["ColdGasLayout"], path: "Tests/ColdGasLayoutTests", swiftSettings: [.swiftLanguageMode(.v5)]),
        .testTarget(name: "ColdGasQualityTests", dependencies: ["ColdGasQuality"], path: "Tests/ColdGasQualityTests", swiftSettings: [.swiftLanguageMode(.v5)]),
        .testTarget(name: "ColdGasWorldTests", dependencies: ["ColdGasWorld", "ColdGasCore"], path: "Tests/ColdGasWorldTests", swiftSettings: [.swiftLanguageMode(.v5)]),
        .testTarget(name: "ColdGasClientTests", dependencies: ["ColdGasClient", "ColdGasLayout"], path: "Tests/ColdGasClientTests", swiftSettings: [.swiftLanguageMode(.v5)]),
    ] + engine
)
