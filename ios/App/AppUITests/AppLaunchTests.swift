import XCTest

/// Smoke tests: the app launches, stays up, and shows its first screen.
/// These run on every iPhone simulator of the newest iOS in CI, and before
/// every TestFlight upload (scripts/ios-ui-test.sh).
final class AppLaunchTests: AppUITestCase {

    func testAppLaunchesWithoutCrash() throws {
        assertRunning("at launch")
        // A crash a moment after launch (scene setup, plugin load) still counts.
        Thread.sleep(forTimeInterval: 3)
        assertRunning("3 seconds after launch")
    }

    func testWorkoutBuilderIsFirstScreen() throws {
        waitForBuilder()
        XCTAssertTrue(web.exists("Generate Workout"), "Generate Workout button missing")
    }

    func testBottomNavigationShowsAllTabs() throws {
        waitForBuilder()
        for tab in ["Build", "History", "Library", "Settings"] {
            XCTAssertTrue(web.exists(tab), "Bottom nav tab '\(tab)' missing")
        }
    }

    func testRelaunchAfterTerminate() throws {
        waitForBuilder()
        app.terminate()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 10))
        app.launch()
        assertRunning("after relaunch")
        waitForBuilder()
    }
}
