// swift-tools-version: 6.4
import PackageDescription

let embeddedDemo = Context.environment["PACKDOWN_EMBEDDED_DEMO"] == "1"

let package = Package(
    name: "Packdown",
    platforms: [.macOS(.v13)],
    products: [
        .library(name: "PackdownCore", targets: ["PackdownCore"]),
        .library(name: "PackdownWeb", targets: ["PackdownWeb"]),
        .executable(name: "PackdownDemo", targets: ["PackdownDemo"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftwasm/JavaScriptKit.git", exact: "0.65.0"),
    ],
    targets: [
        .target(name: "PackdownCore"),
        .target(name: "PackdownWeb", dependencies: [
            "PackdownCore",
            .product(name: "JavaScriptKit", package: "JavaScriptKit", condition: .when(platforms: [.wasi])),
        ], exclude: ["Browser"]),
        .executableTarget(name: "PackdownDemo", dependencies: [
            "PackdownWeb",
            .product(name: "JavaScriptKit", package: "JavaScriptKit", condition: .when(platforms: [.wasi])),
        ], linkerSettings: embeddedDemo ? [
            .linkedLibrary("swiftUnicodeDataTables", .when(platforms: [.wasi])),
            .unsafeFlags(["-Xclang-linker", "-mexec-model=reactor", "-Xlinker", "--export-if-defined=__main_argc_argv"], .when(platforms: [.wasi])),
        ] : []),
        .testTarget(name: "PackdownCoreTests", dependencies: ["PackdownCore"], resources: [.copy("Fixtures")]),
    ]
)
