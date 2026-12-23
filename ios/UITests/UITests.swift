import XCTest

/// Drives the installed iPhone app in the simulator, against tests/ios/server.mjs. Order and setup: .github/workflows/ios.yml.
final class UITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.jakubadam.prime")
    let env = ProcessInfo.processInfo.environment

    override func setUp() { continueAfterFailure = false }
    override func tearDown() { if let run = testRun, run.totalFailureCount > 0 { try? shot("failed") } }

    func shot(_ name: String) throws {
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(env["OUT"]!)-\(name).png"))
    }

    func open() {
        app.launch()
        XCTAssert(tab("Today").waitForExistence(timeout: 40), "Prime did not open")
        sleep(2)
    }

    /// The tab bar comes last on the page, after any link with the same name.
    func tab(_ name: String) -> XCUIElement {
        let links = app.webViews.links.matching(NSPredicate(format: "label == %@", name))
        return links.element(boundBy: max(0, links.count - 1))
    }

    /// Taps the middle of an element. `tap()` first asks the page where to tap, and with a fixed bar it sometimes gets no answer.
    func press(_ element: XCUIElement) {
        XCTAssert(element.waitForExistence(timeout: 10), "\(element) is missing")
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    func heading(_ name: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    func text(_ part: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    /// Scrolls until the element is clear of the bars. Drags without a flick, so it can't fly past.
    func bringUp(_ element: XCUIElement) {
        let area = app.frame.insetBy(dx: 0, dy: 130)
        for _ in 0..<30 {
            let away = element.frame.midY - area.midY
            if abs(away) < area.height / 2 { return }
            let half = max(-area.height, min(area.height, away)) / 2 / app.frame.height
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5 + half))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5 - half)), withVelocity: .default, thenHoldForDuration: 0.2)
        }
        XCTFail("\(element) could not be scrolled into view")
    }

    func server(_ state: String) {
        let done = expectation(description: state)
        URLSession.shared.dataTask(with: URL(string: "https://api.github.com/__test/\(state)")!) { _, response, _ in
            if (response as? HTTPURLResponse)?.statusCode == 200 { done.fulfill() }
        }.resume()
        wait(for: [done], timeout: 10)
    }

    func type(_ value: String, into field: XCUIElement) {
        bringUp(field)
        // At the end of the text, so that deleting reaches all of it
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        sleep(1)
        let old = field.value as? String ?? ""
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + value)
    }

    func swipeBack() {
        let y = 0.45
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.0, dy: y))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: y)), withVelocity: .fast, thenHoldForDuration: 0)
        sleep(2)
    }

    func testTabs() throws {
        open()
        for name in ["Today", "Food", "Train", "Activity", "Health"] {
            press(tab(name))
            sleep(2)
            try shot("\(name.lowercased())-1")
            app.swipeUp()
            sleep(1)
            try shot("\(name.lowercased())-2")
        }
        press(app.webViews.links["Settings"].firstMatch)
        sleep(2)
        try shot("settings")
        swipeBack()
        XCTAssert(heading("Health").exists, "Swiping back did not return to Health")
    }

    func testForms() throws {
        open()
        press(tab("Food"))
        press(app.webViews.buttons["Log meal"].firstMatch)
        sleep(1)
        try shot("sheet")
        press(app.webViews.textFields.firstMatch)
        sleep(2)
        XCTAssert(app.keyboards.firstMatch.exists)
        try shot("sheet-keyboard")
        app.terminate()

        open()
        press(app.webViews.links["Settings"].firstMatch)
        let share = app.webViews.buttons["Share JSON backup"].firstMatch
        XCTAssert(share.waitForExistence(timeout: 10))
        bringUp(share)
        press(share)
        let sheet = app.descendants(matching: .any).matching(NSPredicate(format: "identifier IN {'ActivityListView', 'UIActivityContentView'}")).firstMatch
        let opened = sheet.waitForExistence(timeout: 30)
        sleep(2)
        try shot("share")
        XCTAssert(opened, "No share sheet")
    }

    func testConnect() throws {
        open()
        press(app.webViews.links["Settings"].firstMatch)
        XCTAssert(app.webViews.secureTextFields.firstMatch.waitForExistence(timeout: 10))
        type("test-owner", into: app.webViews.textFields["GitHub user"])
        type("test-data", into: app.webViews.textFields["Data repo"])
        type("test-token\n", into: app.webViews.secureTextFields.firstMatch)
        sleep(5)
        XCTAssert(text("Token saved on this device").exists && app.webViews.links.matching(NSPredicate(format: "label BEGINSWITH 'test-owner' AND label ENDSWITH 'test-data'")).firstMatch.exists, "Not connected")
        try shot("connected")
        server("offline")
        let build = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == 'Build'")).firstMatch
        bringUp(build)
        press(build)
        sleep(2)
        try shot("offline")
        app.terminate()
    }

    /// After installing over it and closing it: token and unsaved edit are still there, and the edit is sent once there is a connection.
    func testKept() throws {
        open()
        press(app.webViews.links["Settings"].firstMatch)
        XCTAssert(text("Token saved on this device").waitForExistence(timeout: 10), "The token is gone")
        XCTAssert(text("saved change").waitForExistence(timeout: 5) || text("not saved").exists || text("Retry saving").exists || app.webViews.buttons["Retry saving now"].exists, "The unsaved edit is gone")
        try shot("kept")
        server("online")
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        sleep(5)
        XCTAssertFalse(app.webViews.buttons["Retry saving now"].exists, "The edit was not sent")
    }

    func checkWeb(_ version: String) {
        press(app.webViews.links["Settings"].firstMatch)
        XCTAssert(text(version).waitForExistence(timeout: 10), "\(version) is not running")
    }

    /// New web code arrives without a new install, opens at the next start, and stays.
    func testWebUpdate() throws {
        open()
        sleep(8)
        for _ in 1...2 {
            app.terminate()
            open()
            checkWeb(env["NEW_WEB"]!)
        }
        XCTAssert(text("Token saved on this device").waitForExistence(timeout: 10), "The update lost the token")
    }

    /// Web code that doesn't start is replaced by the last good one, and not fetched again.
    func testBrokenWeb() throws {
        open()
        sleep(8)
        app.terminate()
        app.launch()
        XCTAssert(tab("Today").waitForExistence(timeout: 70), "Prime did not go back to the good version")
        checkWeb(env["NEW_WEB"]!)
        sleep(5)
        app.terminate()
        open()
        checkWeb(env["NEW_WEB"]!)
    }
}
