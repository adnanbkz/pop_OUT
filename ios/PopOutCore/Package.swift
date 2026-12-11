// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PopOutCore",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "PopOutCore",
            targets: ["PopOutCore"]
        )
    ],
    targets: [
        .target(
            name: "PopOutCore",
            path: "Sources/PopOutCore"
        ),
        .testTarget(
            name: "PopOutCoreTests",
            dependencies: ["PopOutCore"],
            path: "Tests/PopOutCoreTests"
        )
    ]
)
