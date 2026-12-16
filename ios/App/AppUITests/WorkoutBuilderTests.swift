import XCTest

/// The core flow: build a workout, preview it, start the timer.
final class WorkoutBuilderTests: AppUITestCase {

    override func setUpWithError() throws {
        try super.setUpWithError()
        waitForBuilder()
    }

    func testAllWorkoutTypesAreOffered() throws {
        for type in ["Strength", "HIIT", "Conditioning", "Functional", "Yoga", "ISOHIIT"] {
            XCTAssertTrue(web.exists(type), "Workout type '\(type)' missing")
        }
    }

    func testGenerateShowsPreview() throws {
        generateWorkout()
        XCTAssertTrue(web.exists("Regenerate"), "Regenerate button missing")
    }

    func testEachWorkoutTypeGenerates() throws {
        for type in ["Strength", "HIIT", "Conditioning", "Functional", "Yoga", "ISOHIIT"] {
            web.tap(type)
            generateWorkout()
            web.tap("Back")
            XCTAssertTrue(web.waitForText("Workout Builder", timeout: 10),
                          "Did not return to builder after previewing \(type)")
        }
    }

    func testRegenerateKeepsPreview() throws {
        generateWorkout()
        web.tap("Regenerate")
        XCTAssertTrue(web.waitForText("Your Workout", timeout: 10), "Preview lost after Regenerate")
        assertRunning("after Regenerate")
    }

    func testSurpriseMeGenerates() throws {
        web.tap("Surprise Me")
        XCTAssertTrue(web.waitForText("Your Workout", timeout: 20), "Surprise Me did not open a preview")
    }

    func testStartWorkoutOpensTimer() throws {
        generateWorkout()
        web.tap("Start Workout")
        XCTAssertTrue(web.buttonExists("Discard workout", timeout: 15), "Timer screen did not appear")
        XCTAssertTrue(web.buttonExists("Skip"), "Timer controls missing")
        Thread.sleep(forTimeInterval: 3)
        assertRunning("while the timer runs")
    }
}
