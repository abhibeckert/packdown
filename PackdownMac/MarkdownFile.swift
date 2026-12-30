import AppKit
import PackdownCore
import WebKit

/// The document controller owns each file's lifecycle; the view never writes it.
@objc(MarkdownFile)
final class MarkdownFile: NSDocument {
    private var markdown = ""

    override func read(from data: Data, ofType typeName: String) throws {
        let encoding: String.Encoding
        if data.starts(with: [0xFF, 0xFE]) || data.starts(with: [0xFE, 0xFF]) {
            encoding = .utf16
        } else {
            encoding = .utf8
        }
        guard let source = String(data: data, encoding: encoding) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        markdown = source
    }

    override func data(ofType typeName: String) throws -> Data {
        throw CocoaError(.fileWriteNoPermission)
    }

    override func makeWindowControllers() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.loadHTMLString(Self.html(markdown), baseURL: nil)

        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 760, height: 640),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.contentView = webView
        window.minSize = NSSize(width: 320, height: 240)
        window.center()
        addWindowController(NSWindowController(window: window))
    }

    private static func html(_ source: String) -> String {
        """
        <!doctype html>
        <html lang="en">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
        <style>
          :root { color-scheme: light dark; }
          body {
            background: Canvas;
            color: CanvasText;
            font: 16px/1.6 -apple-system, system-ui, sans-serif;
            max-width: 70ch;
            margin: 0 auto;
            padding: 28px 32px;
            overflow-wrap: anywhere;
          }
          h1, h2, h3, h4, h5, h6 { white-space: pre-wrap; }
          p { margin: 0 0 1em; white-space: pre-wrap; }
          li:has(> input[type=checkbox], > p > input[type=checkbox]) { list-style: none; }
          input[type=checkbox] { width: 1em; height: 1em; margin: 0 .15em 0 -1.4em; }
        </style>
        </head>
        <body>\(MarkdownHTMLRenderer.render(source))</body>
        </html>
        """
    }
}
