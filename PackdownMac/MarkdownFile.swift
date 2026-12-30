import AppKit
import WebKit

/// AppKit owns each file's lifecycle. The bundled editor only exchanges Markdown.
@objc(MarkdownFile)
final class MarkdownFile: NSDocument, WKNavigationDelegate {
    private var markdown = ""
    private var originalMarkdown = ""
    private var originalData = Data()
    private var encoding: String.Encoding = .utf8
    private var byteOrderMark = Data()
    private weak var webView: WKWebView?
    private var acceptingEdits = false
    private var pageHTML = ""
    struct MenuState {
        let enabled: Bool
        let state: NSControl.StateValue
    }
    private(set) var menuStates: [String: MenuState] = [:]

    func performEditorCommand(_ command: String) {
        guard menuStates[command]?.enabled == true, let webView else { return }
        Task {
            do {
                _ = try await webView.callAsyncJavaScript("return window.packdownMenu.perform(command)",
                    arguments: ["command": command], in: nil, contentWorld: .page)
            } catch {
                NSLog("Packdown command failed: %@", error.localizedDescription)
            }
        }
    }

    override class var autosavesInPlace: Bool { true }

    override nonisolated func read(from data: Data, ofType typeName: String) throws {
        // NSDocument's default concurrent-reading policy is false.
        try MainActor.assumeIsolated { try readDocument(data) }
    }

    private func readDocument(_ data: Data) throws {
        let format: (String.Encoding, Int)
        if data.starts(with: [0xFF, 0xFE]) {
            format = (.utf16LittleEndian, 2)
        } else if data.starts(with: [0xFE, 0xFF]) {
            format = (.utf16BigEndian, 2)
        } else if data.starts(with: [0xEF, 0xBB, 0xBF]) {
            format = (.utf8, 3)
        } else {
            format = (.utf8, 0)
        }
        guard let source = String(data: data.dropFirst(format.1), encoding: format.0) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        encoding = format.0
        byteOrderMark = data.prefix(format.1)
        markdown = source
        originalMarkdown = source
        originalData = data
        if let webView {
            acceptingEdits = false
            menuStates.removeAll()
            webView.loadHTMLString(pageHTML, baseURL: nil)
        }
    }

    override func data(ofType typeName: String) throws -> Data {
        // Opening or switching modes never rewrites the original bytes.
        if markdown.utf8.elementsEqual(originalMarkdown.utf8) { return originalData }
        guard let bytes = markdown.data(using: encoding) else {
            throw CocoaError(.fileWriteInapplicableStringEncoding)
        }
        return byteOrderMark + bytes
    }

    override func makeWindowControllers() {
        guard let page = Bundle.main.url(forResource: "editor", withExtension: "html"),
              let runtime = Bundle.main.url(forResource: "editor", withExtension: "js"),
              let html = try? String(contentsOf: page, encoding: .utf8),
              let script = try? String(contentsOf: runtime, encoding: .utf8) else {
            presentError(CocoaError(.fileReadNoSuchFile))
            return
        }
        makeEditorWindow(html: html, script: script)
    }

    // The same host is exercised by the native integration test.
    func makeEditorWindow(html: String, script: String) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addScriptMessageHandler(
            DocumentBridge(document: self), contentWorld: .page, name: "packdown"
        )
        configuration.userContentController.addUserScript(
            WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        )
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        webView = view
        acceptingEdits = false
        pageHTML = html
        view.loadHTMLString(html, baseURL: nil)

        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 760, height: 640),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.contentView = view
        window.minSize = NSSize(width: 320, height: 240)
        window.center()
        addWindowController(NSWindowController(window: window))
    }

    fileprivate func receive(_ message: WKScriptMessage, reply: (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === webView,
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            reply(nil, "Invalid document message")
            return
        }
        switch type {
        case "open":
            acceptingEdits = false
            reply([
                "source": markdown,
                "preferences": UserDefaults.standard.string(forKey: "editor.preferences") ?? "{}"
            ], nil)
        case "ready":
            acceptingEdits = true
            reply(nil, nil)
        case "edit":
            if acceptingEdits, let value = body["value"] as? String, !value.utf8.elementsEqual(markdown.utf8) {
                markdown = value
                updateChangeCount(.changeDone)
            }
            reply(nil, nil)
        case "menu-state":
            if acceptingEdits, let states = body["value"] as? [String: [String: Any]] {
                menuStates = states.compactMapValues { entry in
                    guard let enabled = entry["enabled"] as? Bool else { return nil }
                    let state: NSControl.StateValue = switch entry["state"] as? String {
                    case "on": .on
                    case "mixed": .mixed
                    default: .off
                    }
                    return MenuState(enabled: enabled, state: state)
                }
            }
            reply(nil, nil)
        case "preferences":
            if let value = body["value"] as? String, value.utf8.count < 1024,
               let preferences = try? JSONSerialization.jsonObject(with: Data(value.utf8)) as? [String: Any] {
                var safe: [String: Any] = [:]
                if let mode = preferences["mode"] as? String, ["rich", "markdown"].contains(mode) {
                    safe["mode"] = mode
                }
                if let open = preferences["toolbarOpen"] as? Bool { safe["toolbarOpen"] = open }
                if let data = try? JSONSerialization.data(withJSONObject: safe) {
                    UserDefaults.standard.set(String(decoding: data, as: UTF8.self), forKey: "editor.preferences")
                }
            }
            reply(nil, nil)
        default:
            reply(nil, "Unknown document message")
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        // Only the trusted, app-owned HTML page may run the bridge.
        let url = navigationAction.request.url?.absoluteString
        decisionHandler(url == "about:blank" && navigationAction.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        acceptingEdits = false
        menuStates.removeAll()
        webView.loadHTMLString(pageHTML, baseURL: nil)
    }
}

@MainActor
private final class DocumentBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var document: MarkdownFile?

    init(document: MarkdownFile) { self.document = document }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let document else {
            replyHandler(nil, "Document closed")
            return
        }
        document.receive(message, reply: replyHandler)
    }
}
