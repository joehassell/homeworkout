import XCTest

/// Helper for interacting with WKWebView elements in XCUITests.
/// Capacitor apps render their UI inside a WKWebView; its DOM is exposed
/// through the accessibility tree, so elements are found by label.
struct WebViewHelper {
    let app: XCUIApplication

    private var webView: XCUIElement { app.webViews.firstMatch }

    /// Any element in the web view whose label equals `label` or starts with
    /// it (buttons with a sub-caption, like "Strength Heavy & slow").
    func element(_ label: String) -> XCUIElement {
        let predicate = NSPredicate(format: "label == %@ OR label BEGINSWITH %@", label, label + " ")
        return webView.descendants(matching: .any).matching(predicate).firstMatch
    }

    /// Wait for the web view to appear.
    func waitForWebView(timeout: TimeInterval = 15, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(webView.waitForExistence(timeout: timeout), "WKWebView did not appear",
                      file: file, line: line)
    }

    /// True if an element with this label appears within the timeout.
    func exists(_ label: String, timeout: TimeInterval = 5) -> Bool {
        element(label).waitForExistence(timeout: timeout)
    }

    /// A button with exactly this label. A typed, exact query is much cheaper
    /// than `element(_:)` while the page changes every second (the workout
    /// timer), where a full-tree query can time out on a slow CI runner.
    func buttonExists(_ label: String, timeout: TimeInterval = 5) -> Bool {
        webView.buttons[label].waitForExistence(timeout: timeout)
    }

    /// Static text with exactly this label, such as a screen heading. Unlike
    /// `element(_:)` it never matches a button, so "History" finds the
    /// History screen's heading and not the History tab.
    func staticText(_ text: String) -> XCUIElement {
        webView.staticTexts[text]
    }

    /// Wait for specific text to appear in the web view.
    func waitForText(_ text: String, timeout: TimeInterval = 10) -> Bool {
        webView.staticTexts[text].waitForExistence(timeout: timeout) || exists(text, timeout: 1)
    }

    /// Tap the element with this label, failing the test if it never appears.
    func tap(_ label: String, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        let el = element(label)
        XCTAssertTrue(el.waitForExistence(timeout: timeout), "No element labelled '\(label)'",
                      file: file, line: line)
        if !el.isHittable {
            webView.swipeUp()
        }
        el.tap()
    }

    // MARK: - Older helpers kept for the HealthKit, IAP and native suites

    func tapElement(withLabel label: String, timeout: TimeInterval = 5) {
        tap(label, timeout: timeout)
    }

    func elementExists(withLabel label: String, timeout: TimeInterval = 3) -> Bool {
        exists(label, timeout: timeout)
    }

    func elementCount(matching label: String) -> Int {
        webView.staticTexts.matching(identifier: label).count
            + webView.buttons.matching(identifier: label).count
    }

    func tapNavItem(_ label: String) {
        tap(label)
    }

    /// Type text into the first web view text field.
    func typeText(_ text: String) {
        let field = webView.textFields.firstMatch
        if field.exists {
            field.tap()
            field.typeText(text)
        }
    }

    /// Dismiss an in-app alert if one is showing.
    func dismissAlertIfPresent(buttonLabel: String = "OK") {
        let alert = app.alerts.firstMatch
        if alert.waitForExistence(timeout: 2) {
            let btn = alert.buttons[buttonLabel]
            if btn.exists { btn.tap() }
        }
    }

    /// Accept a system permission dialog (e.g. notifications).
    func acceptPermissionAlert(timeout: TimeInterval = 5) {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allowBtn = springboard.buttons["Allow"]
        if allowBtn.waitForExistence(timeout: timeout) {
            allowBtn.tap()
        }
    }

    /// Deny a system permission dialog.
    func denyPermissionAlert(timeout: TimeInterval = 5) {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let denyBtn = springboard.buttons["Don't Allow"]
        if denyBtn.waitForExistence(timeout: timeout) {
            denyBtn.tap()
        }
    }
}
