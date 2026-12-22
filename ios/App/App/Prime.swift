import Capacitor
import UIKit

/// The web view of Prime: swipe back, the saved theme and the app's own background until the page is drawn.
class PrimeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PrimePlugin())
        webView?.allowsBackForwardNavigationGestures = true
        webView?.isOpaque = false
        webView?.backgroundColor = UIColor(named: "Background")
        webView?.scrollView.backgroundColor = UIColor(named: "Background")
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        view.window?.applySavedTheme()
    }
}

extension UIWindow {
    /// Status bar, keyboard and the page follow the theme picked in Prime, or the iPhone when it is "system".
    func applySavedTheme() {
        switch UserDefaults.standard.string(forKey: "theme") {
        case "dark": overrideUserInterfaceStyle = .dark
        case "light": overrideUserInterfaceStyle = .light
        default: overrideUserInterfaceStyle = .unspecified
        }
    }
}

/// What the page asks of the iPhone; called from src/app/ios.ts.
/// Web updates reach an app that was installed earlier, so keep these methods working when adding new ones.
/// Apple Health would go here too, once there is a paid developer account.
@objc(PrimePlugin)
class PrimePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PrimePlugin"
    let jsName = "Prime"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "textScale", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    /// The GitHub connection with the token. It goes to the Keychain, everything else to files.
    private let secret = "prime.gh"

    private func folder() throws -> URL {
        let url = try FileManager.default
            .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("store", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    /// Everything saved on this iPhone. Fails if anything can't be read, so the page never saves over it.
    @objc func read(_ call: CAPPluginCall) {
        do {
            var values: [String: Any] = [:]
            for url in try FileManager.default.contentsOfDirectory(at: folder(), includingPropertiesForKeys: nil)
            where url.lastPathComponent.hasPrefix("prime.") {
                values[url.lastPathComponent] = try String(contentsOf: url, encoding: .utf8)
            }
            if let connection = try Keychain.read(secret) { values[secret] = connection }
            call.resolve(values)
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    /// Saves one value, or removes it when there is none.
    @objc func write(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), key.hasPrefix("prime."), !key.contains("/") else { return call.reject("Bad key") }
        let value = call.getString("value")
        do {
            if key == secret {
                try Keychain.write(key, value)
            } else {
                let url = try folder().appendingPathComponent(key)
                if let value {
                    try Data(value.utf8).write(to: url, options: .atomic)
                } else if FileManager.default.fileExists(atPath: url.path) {
                    try FileManager.default.removeItem(at: url)
                }
            }
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    @objc func setTheme(_ call: CAPPluginCall) {
        UserDefaults.standard.set(call.getString("theme"), forKey: "theme")
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.applySavedTheme()
            call.resolve()
        }
    }

    /// The iPhone's text size, as a factor of the standard one.
    @objc func textScale(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["value": UIFontMetrics(forTextStyle: .body).scaledValue(for: 100) / 100])
        }
    }

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind")
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            default: UISelectionFeedbackGenerator().selectionChanged()
            }
            call.resolve()
        }
    }

    /// Opens the share sheet with a file, to save it or send it on.
    @objc func share(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let text = call.getString("text") else { return call.reject("Nothing to share") }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        do {
            try Data(text.utf8).write(to: url, options: .atomic)
        } catch {
            return call.reject(error.localizedDescription)
        }
        DispatchQueue.main.async {
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url) }
            self.bridge?.viewController?.present(sheet, animated: true)
            call.resolve()
        }
    }
}

private enum Keychain {
    private static func query(_ key: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "Prime", kSecAttrAccount: key]
    }

    private static func failure(_ status: OSStatus) -> NSError {
        let text = SecCopyErrorMessageString(status, nil) as String? ?? "error"
        return NSError(domain: "Keychain", code: Int(status), userInfo: [NSLocalizedDescriptionKey: "Keychain: \(text) (\(status))"])
    }

    static func read(_ key: String) throws -> String? {
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query(key).merging([kSecReturnData: true]) { $1 } as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw failure(status) }
        return String(decoding: data, as: UTF8.self)
    }

    static func write(_ key: String, _ value: String?) throws {
        guard let value else {
            let status = SecItemDelete(query(key) as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else { throw failure(status) }
            return
        }
        // Readable while the iPhone is locked, but never copied to another device.
        let content: [CFString: Any] = [kSecValueData: Data(value.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        var status = SecItemUpdate(query(key) as CFDictionary, content as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(query(key).merging(content) { $1 } as CFDictionary, nil) }
        guard status == errSecSuccess else { throw failure(status) }
    }
}
