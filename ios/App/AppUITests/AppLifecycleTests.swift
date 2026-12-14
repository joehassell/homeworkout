import XCTest

/// Background, resume and rotation: the scene lifecycle paths that changed
/// with iOS 27's UIScene requirement.
final class AppLifecycleTests: AppUITestCase {

    func testResumeFromBackgroundOnBuilder() throws {
        waitForBuilder()
        backgroundAndResume()
        XCTAssertTrue(web.waitForText("Workout Builder", timeout: 10), "Builder gone after resume")
        XCTAssertTrue(web.exists("Generate Workout"), "Builder not interactive after resume")
    }

    func testResumeKeepsGeneratedWorkout() throws {
        waitForBuilder()
        generateWorkout()
        backgroundAndResume()
        XCTAssertTrue(web.waitForText("Your Workout", timeout: 10), "Preview lost after resume")
        XCTAssertTrue(web.exists("Start Workout"), "Start Workout missing after resume")
    }

    func testResumeDuringWorkoutTimer() throws {
        waitForBuilder()
        generateWorkout()
        web.tap("Start Workout")
        XCTAssertTrue(web.buttonExists("Discard workout", timeout: 15), "Timer screen did not appear")
        backgroundAndResume(after: 5)
        XCTAssertTrue(web.buttonExists("Discard workout", timeout: 10), "Timer screen lost after resume")
    }

    func testRepeatedBackgroundingDoesNotCrash() throws {
        waitForBuilder()
        for _ in 0..<3 {
            backgroundAndResume(after: 1)
        }
        XCTAssertTrue(web.exists("Generate Workout"), "Builder not usable after repeated resumes")
    }

    func testRotationDoesNotCrash() throws {
        waitForBuilder()
        XCUIDevice.shared.orientation = .landscapeLeft
        Thread.sleep(forTimeInterval: 1)
        assertRunning("in landscape")
        XCUIDevice.shared.orientation = .portrait
        Thread.sleep(forTimeInterval: 1)
        assertRunning("back in portrait")
        XCTAssertTrue(web.exists("Generate Workout"), "Builder not usable after rotation")
    }
}
