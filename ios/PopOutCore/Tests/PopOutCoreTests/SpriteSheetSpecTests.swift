import XCTest
@testable import PopOutCore

final class SpriteSheetSpecTests: XCTestCase {
    func testA4By5SheetIsAccepted() {
        XCTAssertNil(SpriteSheetSpec.problem(width: 1024, height: 1280))
        XCTAssertNil(SpriteSheetSpec.problem(width: 256, height: 320))
        XCTAssertNil(SpriteSheetSpec.problem(width: 2048, height: 2560))
        XCTAssertNil(SpriteSheetSpec.problem(width: 1000, height: 1270), "a little off from cropping is fine")
    }

    func testOtherPicturesAreRefusedWithAReason() {
        XCTAssertEqual(SpriteSheetSpec.problem(width: 3024, height: 4032), .wrongShape, "a 3:4 photo")
        XCTAssertEqual(SpriteSheetSpec.problem(width: 1080, height: 1080), .wrongShape)
        XCTAssertEqual(SpriteSheetSpec.problem(width: 200, height: 250), .tooSmall)
        XCTAssertEqual(SpriteSheetSpec.problem(width: 0, height: 0), .tooSmall)
    }

    func testLargeSheetsShrinkToTheBuiltInSizeAndSmallOnesStay() {
        XCTAssertTrue(SpriteSheetSpec.storedSize(width: 2048, height: 2560) == (1024, 1280))
        XCTAssertTrue(SpriteSheetSpec.storedSize(width: 512, height: 640) == (512, 640), "never scaled up")
        XCTAssertTrue(SpriteSheetSpec.storedSize(width: 1100, height: 1375) == (1024, 1280))
    }
}
