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

    /// The app asks for HealthKit access right after its first screen renders,
    /// until the prompt is answered. On a freshly booted simulator it can
    /// arrive late, after a test has started tapping, and swallow the tap. So
    /// every launch waits the full time until the prompt has been answered
    /// once; only then (or after three full waits without it) do later tests
    /// just take a quick look.
    private static var healthPromptSettled = false
    private static var healthPromptMisses = 0

    /// Set on a multi-screen device (folded iPhone Duo) after the first
    /// background attempt: false once Home has been seen to leave the app in
    /// the foreground, so later tests go straight to opening Settings.
    private static var homeBackgroundsApp: Bool?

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
        dismissHealthPromptIfPresent(file: file, line: line)
    }

    /// Answers the system "Health Access" sheet with Don't Allow. On a fresh
    /// simulator it covers the web view, so every tap would land on it.
    func dismissHealthPromptIfPresent(file: StaticString = #filePath, line: UInt = #line) {
        let sheet = app.navigationBars["Health Access"]
        let wait: TimeInterval = Self.healthPromptSettled ? 1 : 8
        guard sheet.waitForExistence(timeout: wait) else {
            Self.healthPromptMisses += 1
            if Self.healthPromptMisses >= 3 { Self.healthPromptSettled = true }
            return
        }
        let dontAllow = app.staticTexts.matching(
            NSPredicate(format: "label IN %@", ["Don\u{2019}t Allow", "Don't Allow"])).firstMatch
        XCTAssertTrue(dontAllow.waitForExistence(timeout: 5), "Health Access sheet has no Don't Allow",
                      file: file, line: line)
        // The buttons sit below the list of data types: scroll down to them.
        // Judge "on screen" by frame, not isHittable: while the sheet is still
        // sliding in, isHittable fails the test outright ("Activation point
        // invalid"), which happened on GitHub's slower runner.
        let window = app.windows.firstMatch
        func onScreen() -> Bool {
            let f = dontAllow.frame
            return !f.isEmpty && window.frame.contains(CGPoint(x: f.midX, y: f.midY))
        }
        for _ in 0..<6 where !onScreen() {
            app.tables.firstMatch.swipeUp(velocity: .fast)
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue(onScreen(), "Don't Allow never scrolled into view", file: file, line: line)
        dontAllow.tap()
        // On iPad, Don't Allow brings up two more system prompts: a "Health
        // Access" alert ("You can turn on health data categories later…",
        // OK) over the sheet, then "iCloud Health Data Sync is Off" (Open
        // Settings / Not Now) once the sheet has gone. iPhones show neither.
        let laterAlert = app.alerts["Health Access"]
        if laterAlert.waitForExistence(timeout: 3) {
            laterAlert.buttons["OK"].tap()
        }
        XCTAssertTrue(sheet.waitForNonExistence(timeout: 10), "Health Access sheet did not close",
                      file: file, line: line)
        if app.staticTexts["iCloud Health Data Sync is Off"].waitForExistence(timeout: 3) {
            app.buttons["Not Now"].firstMatch.tap()
            XCTAssertTrue(app.staticTexts["iCloud Health Data Sync is Off"].waitForNonExistence(timeout: 10),
                          "iCloud Health Data Sync prompt did not close", file: file, line: line)
        }
        Self.healthPromptSettled = true
        assertRunning("after answering the Health Access prompt", file: file, line: line)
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
    ///
    /// Home is what a user presses. On a folded iPhone Duo (two screens, only
    /// the small outer one lit) Home leaves the app on the outer screen: the
    /// app stays in the foreground and its window stays hittable. There the
    /// app is backgrounded the other way a user can: by opening another app
    /// (Settings) over it. Either way the app must really reach a background
    /// state, and must come back to the foreground afterwards.
    func backgroundAndResume(after seconds: TimeInterval = 3, file: StaticString = #filePath, line: UInt = #line) {
        var inBackground = false
        if Self.homeBackgroundsApp != false {
            XCUIDevice.shared.press(.home)
            inBackground = waitForBackground(timeout: 5)
            if XCUIScreen.screens.count > 1 { Self.homeBackgroundsApp = inBackground }
        }
        if !inBackground && Self.homeBackgroundsApp == false {
            XCUIApplication(bundleIdentifier: "com.apple.Preferences").activate()
            inBackground = waitForBackground(timeout: 10)
        }
        XCTAssertTrue(inBackground, "App did not go to the background (state \(app.state.rawValue), \(XCUIScreen.screens.count) screen(s))",
                      file: file, line: line)
        Thread.sleep(forTimeInterval: seconds)
        app.activate()
        assertRunning("after returning from the background", file: file, line: line)
    }

    /// True once the app is in either background state. Asks with wait(for:)
    /// rather than reading `state`, which can return a stale value.
    private func waitForBackground(timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            if app.wait(for: .runningBackgroundSuspended, timeout: 0.5)
                || app.wait(for: .runningBackground, timeout: 0.5) { return true }
        } while Date() < deadline
        return false
    }
}
