import XCTest

/// Drives the installed iPhone app in the simulator, against tests/ios/server.mjs. Order and setup: .github/workflows/ios.yml.
final class UITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.jakubadam.prime")
    let env = ProcessInfo.processInfo.environment

    override func setUp() { continueAfterFailure = false }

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

    func heading(_ name: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    func text(_ part: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    func bringUp(_ element: XCUIElement, down: Bool = true) {
        for _ in 0..<14 where !element.isHittable { if down { app.swipeUp() } else { app.swipeDown() } }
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
        field.tap()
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
            tab(name).tap()
            sleep(2)
            try shot("\(name.lowercased())-1")
            app.swipeUp()
            sleep(1)
            try shot("\(name.lowercased())-2")
        }
        app.webViews.links["Settings"].firstMatch.tap()
        sleep(2)
        try shot("settings")
        swipeBack()
        XCTAssert(heading("Health").exists, "Swiping back did not return to Health")
    }

    func testForms() throws {
        open()
        tab("Food").tap()
        app.webViews.buttons["Log meal"].firstMatch.tap()
        sleep(1)
        try shot("sheet")
        app.webViews.textFields.firstMatch.tap()
        sleep(2)
        XCTAssert(app.keyboards.firstMatch.exists)
        try shot("sheet-keyboard")
        app.terminate()

        open()
        app.webViews.links["Settings"].firstMatch.tap()
        let share = app.webViews.buttons["Share JSON backup"].firstMatch
        XCTAssert(share.waitForExistence(timeout: 10))
        bringUp(share)
        share.tap()
        sleep(3)
        try shot("share")
        XCTAssert(app.otherElements["ActivityListView"].exists || app.navigationBars["UIActivityContentView"].exists, "No share sheet")
    }

    func testConnect() throws {
        open()
        app.webViews.links["Settings"].firstMatch.tap()
        XCTAssert(app.webViews.secureTextFields.firstMatch.waitForExistence(timeout: 10))
        type("test-owner", into: app.webViews.textFields["GitHub user"])
        type("test-data", into: app.webViews.textFields["Data repo"])
        type("test-token\n", into: app.webViews.secureTextFields.firstMatch)
        XCTAssert(text("Token saved on this device").waitForExistence(timeout: 15), "Not connected")
        try shot("connected")
        server("offline")
        let build = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == 'Build'")).firstMatch
        bringUp(build)
        build.tap()
        sleep(2)
        try shot("offline")
        app.terminate()
    }

    /// After installing over it and closing it: token and unsaved edit are still there, and the edit is sent once there is a connection.
    func testKept() throws {
        open()
        app.webViews.links["Settings"].firstMatch.tap()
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

    /// New web code arrives without a new install, opens after a trip to the background, and stays.
    func testWebUpdate() throws {
        open()
        sleep(8)
        XCUIDevice.shared.press(.home)
        sleep(6)
        app.activate()
        sleep(3)
        for round in 1...2 {
            if round == 2 { app.terminate(); open() }
            app.webViews.links["Settings"].firstMatch.tap()
            let version = text(env["NEW_WEB"]!)
            XCTAssert(version.waitForExistence(timeout: 10), "Round \(round): the new web code is not running")
        }
    }
}
