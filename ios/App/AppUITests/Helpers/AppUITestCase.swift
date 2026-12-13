import XCTest

/// Base class for UI tests: launches the app fresh for every test and fails
/// loudly if the process dies, which is how a launch crash (like build 48 on
/// iOS 27) shows up in XCUITest.
class AppUITestCase: XCTestCase {
    var app: XCUIApplication!
    var web: WebViewHelper!

    /// Seconds to wait for the WKWebView and first screen. Cold boots of a
    /// brand-new simulator runtime in CI can be slow.
    let launchTimeout: TimeInterval = 60

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launch()
        web = WebViewHelper(app: app)
        assertRunning("right after launch")
    }

    override func tearDownWithError() throws {
        if let app = app, app.state != .notRunning {
            app.terminate()
        }
    }

    /// Fails the test unless the app is running in the foreground.
    func assertRunning(_ when: String, file: StaticString = #filePath, line: UInt = #line) {
        let ok = app.wait(for: .runningForeground, timeout: 15)
        XCTAssertTrue(ok, "App is not running in the foreground \(when) (state \(app.state.rawValue)). It probably crashed.",
                      file: file, line: line)
    }

    /// Waits for the web app's Workout Builder (the first screen) to render.
    func waitForBuilder(file: StaticString = #filePath, line: UInt = #line) {
        web.waitForWebView(timeout: launchTimeout)
        XCTAssertTrue(web.waitForText("Workout Builder", timeout: launchTimeout),
                      "Workout Builder screen did not render", file: file, line: line)
    }

    /// Generates a workout from the builder and waits for the preview screen.
    func generateWorkout(file: StaticString = #filePath, line: UInt = #line) {
        web.tap("Generate Workout", file: file, line: line)
        XCTAssertTrue(web.waitForText("Your Workout", timeout: 20),
                      "Preview screen did not appear after Generate Workout", file: file, line: line)
        XCTAssertTrue(web.exists("Start Workout", timeout: 5),
                      "Start Workout button missing on preview", file: file, line: line)
    }

    /// Sends the app to the background, waits, and brings it back.
    func backgroundAndResume(after seconds: TimeInterval = 3, file: StaticString = #filePath, line: UInt = #line) {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10)
                      || app.wait(for: .runningBackgroundSuspended, timeout: 5),
                      "App did not go to the background", file: file, line: line)
        Thread.sleep(forTimeInterval: seconds)
        app.activate()
        assertRunning("after returning from the background", file: file, line: line)
    }
}
