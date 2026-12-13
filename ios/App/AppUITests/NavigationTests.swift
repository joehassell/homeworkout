import XCTest

/// Every tab in the bottom nav opens its screen.
final class NavigationTests: AppUITestCase {

    override func setUpWithError() throws {
        try super.setUpWithError()
        waitForBuilder()
    }

    func testHistoryTab() throws {
        web.tap("History")
        XCTAssertTrue(web.waitForText("Last 12 weeks", timeout: 10), "History screen did not open")
    }

    func testLibraryTab() throws {
        web.tap("Library")
        for tab in ["Programs", "Workouts", "Exercises"] {
            XCTAssertTrue(web.exists(tab), "Library tab '\(tab)' missing")
        }
    }

    func testSettingsTab() throws {
        web.tap("Settings")
        XCTAssertTrue(web.waitForText("Profile", timeout: 10), "Settings screen did not open")
    }

    func testBackToBuildTab() throws {
        web.tap("Settings")
        XCTAssertTrue(web.waitForText("Profile", timeout: 10))
        web.tap("Build")
        XCTAssertTrue(web.waitForText("Workout Builder", timeout: 10), "Build tab did not return to builder")
    }
}
