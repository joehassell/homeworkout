import XCTest

/// Every tab in the bottom nav opens its screen.
final class NavigationTests: AppUITestCase {

    override func setUpWithError() throws {
        try super.setUpWithError()
        waitForBuilder()
    }

    func testHistoryTab() throws {
        XCTAssertFalse(web.staticText("History").exists, "History heading showing before the tab was tapped")
        web.tap("History")
        XCTAssertTrue(web.staticText("History").waitForExistence(timeout: 10), "History screen did not open")
    }

    func testLibraryTab() throws {
        web.tap("Library")
        for tab in ["Programs", "Workouts", "Exercises"] {
            XCTAssertTrue(web.exists(tab), "Library tab '\(tab)' missing")
        }
    }

    func testSettingsTab() throws {
        XCTAssertFalse(web.staticText("Settings").exists, "Settings heading showing before the tab was tapped")
        web.tap("Settings")
        XCTAssertTrue(web.staticText("Settings").waitForExistence(timeout: 10), "Settings screen did not open")
        XCTAssertTrue(web.staticText("PROFILE").waitForExistence(timeout: 5), "Settings PROFILE section missing")
    }

    func testBackToBuildTab() throws {
        web.tap("Settings")
        XCTAssertTrue(web.staticText("Settings").waitForExistence(timeout: 10), "Settings screen did not open")
        web.tap("Build")
        XCTAssertTrue(web.waitForText("Workout Builder", timeout: 10), "Build tab did not return to builder")
    }
}
