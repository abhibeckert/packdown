import AppKit
import WebKit

@main
@MainActor
struct DocumentTests {
    static let type = "net.daringfireball.markdown"

    static func check(_ condition: Bool, _ description: String) throws {
        guard condition else {
            throw NSError(domain: "PackdownMacTests", code: 1, userInfo: [NSLocalizedDescriptionKey: description])
        }
    }

    static func waitFor(_ description: String, _ condition: () async throws -> Bool) async throws {
        for _ in 0..<100 {
            if try await condition() { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        try check(false, description)
    }

    static func main() async throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let resources = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let html = try String(contentsOf: resources.appendingPathComponent("editor.html"), encoding: .utf8)
        let script = try String(contentsOf: resources.appendingPathComponent("editor.js"), encoding: .utf8)
        let source = "# Heading\r\n\r\nHello **world**.\r\n\r\n<!-- unsafe -->\r\n"
        let bytes = Data([0xFF, 0xFE]) + source.data(using: .utf16LittleEndian)!
        let document = MarkdownFile()
        try document.read(from: bytes, ofType: type)
        try check(try document.data(ofType: type) == bytes, "Unchanged UTF-16 must be byte-identical")
        let utf8 = Data([0xEF, 0xBB, 0xBF]) + Data("A café".utf8)
        let other = MarkdownFile()
        try other.read(from: utf8, ofType: type)
        try check(try other.data(ofType: type) == utf8, "Unchanged UTF-8 BOM must be preserved")
        document.makeEditorWindow(html: html, script: script)
        let view = document.windowControllers.first!.window!.contentView as! WKWebView
        try await waitFor("Standard WASM failed to mount in WebKit") {
            (try? await view.evaluateJavaScript("Boolean(document.querySelector('packdown-editor')?.active)")) as? Bool == true
        }
        print("PASS: standard WASM initialized in WKWebView")
        try check(try document.data(ofType: type) == bytes, "Mount must not modify source")
        try check(!document.isDocumentEdited, "Mount must not mark the document edited")
        _ = try await view.evaluateJavaScript("document.querySelector('packdown-editor').mode='markdown'; true")
        try check(try document.data(ofType: type) == bytes, "Mode changes must not rewrite original bytes")
        _ = try await view.evaluateJavaScript("""
            (() => {
                const editor = document.querySelector('packdown-editor');
                const field = editor.sourceEditor;
                field.focus();
                field.setSelectionRange(0, field.value.length);
                return document.execCommand('insertText', false, '# Updated\\n\\nNew **content**.');
            })()
            """)
        let changed = "# Updated\n\nNew **content**."
        try await waitFor("Source edit did not reach NSDocument") {
            try document.data(ofType: type) == Data([0xFF, 0xFE]) + changed.data(using: .utf16LittleEndian)!
        }
        try check(document.isDocumentEdited, "Source edit must mark native document dirty")
        let rich = try await view.evaluateJavaScript("""
            (() => {
                const editor = document.querySelector('packdown-editor');
                editor.mode = 'rich';
                return editor.editor.querySelector('strong')?.textContent;
            })()
            """) as? String
        try check(rich == "content", "Switching modes must render changed source")
        _ = try await view.evaluateJavaScript("""
            (() => {
                const editor = document.querySelector('packdown-editor');
                const p = editor.editor.querySelector('p');
                const range = document.createRange();
                range.selectNodeContents(p);range.collapse(false);
                editor.editor.focus();
                getSelection().removeAllRanges();getSelection().addRange(range);
                return document.execCommand('insertText',false,' Added');
            })()
            """)
        let richChanged = "# Updated\n\nNew **content**. Added"
        try await waitFor("Rich edit did not reach NSDocument") {
            try document.data(ofType: type) == Data([0xFF, 0xFE]) + richChanged.data(using: .utf16LittleEndian)!
        }
        print("PASS: source and rich-text edits update the native document")
        _ = try await view.evaluateJavaScript("document.execCommand('undo', false, '')")
        try await waitFor("WebKit undo did not reach the native document") {
            try document.data(ofType: type) == Data([0xFF, 0xFE]) + changed.data(using: .utf16LittleEndian)!
        }
        _ = try await view.evaluateJavaScript("document.execCommand('redo', false, '')")
        try await waitFor("WebKit redo did not reach the native document") {
            try document.data(ofType: type) == Data([0xFF, 0xFE]) + richChanged.data(using: .utf16LittleEndian)!
        }
        print("PASS: WebKit undo and redo update saved source")
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let file = directory.appendingPathComponent("document.md")
        document.fileType = type
        try await document.save(to: file, ofType: type, for: .saveAsOperation)
        try check(try Data(contentsOf: file) == Data([0xFF, 0xFE]) + richChanged.data(using: .utf16LittleEndian)!, "Native write must preserve Markdown and encoding")
        try check(!document.isDocumentEdited, "Saving must clear the native dirty indicator")
        _ = try await view.evaluateJavaScript("""
            (() => {
                const editor = document.querySelector('packdown-editor');
                editor.mode = 'markdown';
                editor.sourceEditor.focus();
                editor.sourceEditor.setSelectionRange(0, editor.sourceEditor.value.length);
                return document.execCommand('insertText', false, 'Autosave me');
            })()
            """)
        try await waitFor("Document not marked dirty before autosave") { document.isDocumentEdited }
        try await document.autosave(withImplicitCancellability: false)
        try check(try Data(contentsOf: file) == Data([0xFF, 0xFE]) + "Autosave me".data(using: .utf16LittleEndian)!, "Autosave must write the current Markdown")
        print("PASS: native Save and autosave write the current Markdown")
        try document.read(from: bytes, ofType: type)
        try await waitFor("Reverted document did not reload") {
            (try? await view.evaluateJavaScript("document.querySelector('packdown-editor')?.value?.startsWith('# Heading')")) as? Bool == true
        }
        try check(try document.data(ofType: type) == bytes, "Revert must restore exact bytes")
        print("PASS: native write and reload preserve Markdown and encoding")
        // A new window must have its own source, while sharing preferences.
        let untitled = MarkdownFile()
        untitled.makeEditorWindow(html: html, script: script)
        let newView = untitled.windowControllers.first!.window!.contentView as! WKWebView
        try await waitFor("New document editor not ready") {
            (try? await newView.evaluateJavaScript("Boolean(document.querySelector('packdown-editor')?.active)")) as? Bool == true
        }
        try check(try untitled.data(ofType: type).isEmpty, "New document should be empty")
        _ = try await newView.evaluateJavaScript("""
            (() => {
                const editor = document.querySelector('packdown-editor');
                editor.mode = 'markdown';
                editor.sourceEditor.focus();
                return document.execCommand('insertText', false, 'Fresh document');
            })()
            """)
        try await waitFor("New document edit did not reach NSDocument") {
            try untitled.data(ofType: type) == Data("Fresh document".utf8)
        }
        try check(try document.data(ofType: type) == bytes, "Separate windows must not share document content")
        print("PASS: untitled documents and independent windows")
        // Use the actual native command bridge, rather than invoking the
        // JavaScript editor directly, and check context-specific menu states.
        let menuDocument = MarkdownFile()
        let menuSource = "Alpha\n\n| A | B |\n| C | D |\n\n- [ ] Task\n\nLast"
        try menuDocument.read(from: Data(menuSource.utf8), ofType: type)
        menuDocument.makeEditorWindow(html: html, script: script)
        let menuView = menuDocument.windowControllers.first!.window!.contentView as! WKWebView
        try await waitFor("Menu state was not received") { menuDocument.menuStates["markdown"] != nil }
        if menuDocument.menuStates["rich"]?.state != .on {
            menuDocument.performEditorCommand("rich")
            try await waitFor("Rich text mode did not activate") { menuDocument.menuStates["rich"]?.state == .on }
        }
        func selectText(_ selector: String) async throws {
            _ = try await menuView.callAsyncJavaScript("""
                const editor=document.querySelector('packdown-editor').editor;
                const node=editor.querySelector(selector);
                if(!node)throw new Error('Missing '+selector+': '+editor.innerHTML);
                editor.focus();
                const range=document.createRange();range.selectNodeContents(node);
                getSelection().removeAllRanges();getSelection().addRange(range);
                return true;
                """, arguments: ["selector": selector], in: nil, contentWorld: .page)
        }
        func perform(_ command: String, expecting text: String) async throws {
            try await waitFor("Menu command not enabled: "+command) { menuDocument.menuStates[command]?.enabled == true }
            let before = try? await menuView.evaluateJavaScript("getSelection().toString()")
            menuDocument.performEditorCommand(command)
            do {
                try await waitFor("Menu command did not update Markdown: "+command) {
                    String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains(text)
                }
            } catch {
                let html = try? await menuView.evaluateJavaScript("document.querySelector('packdown-editor').editor.innerHTML")
                let actual = String(decoding: try menuDocument.data(ofType: type), as: UTF8.self)
                throw NSError(domain:"PackdownMacTests",code:2,userInfo:[NSLocalizedDescriptionKey:"\(command) expected \(text.debugDescription), got \(actual.debugDescription); selection \(String(describing:before)); HTML \(String(describing:html))"])
            }
        }
        try await selectText("p")
        try await waitFor("Table column command should be disabled outside table") {
            menuDocument.menuStates["table-column"]?.enabled == false &&
            menuDocument.menuStates["heading-2"]?.enabled == true
        }
        try await perform("heading-2", expecting: "## Alpha")
        try await waitFor("Heading menu checkmark missing") { menuDocument.menuStates["heading-2"]?.state == .on }
        try await selectText(":scope > p:last-child")
        try await perform("bold", expecting: "**Last**")
        try await waitFor("Bold menu checkmark missing") { menuDocument.menuStates["bold"]?.state == .on }
        try await selectText(":scope > p:last-child")
        menuDocument.performEditorCommand("bold")
        try await waitFor("Bold toggle did not remove formatting") {
            !String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains("**Last**")
        }
        try await selectText("td")
        try await waitFor("Table contextual commands not enabled") {
            menuDocument.menuStates["table-column"]?.enabled == true &&
            menuDocument.menuStates["table"]?.enabled == false
        }
        try await perform("table-column", expecting: "| A |  | B |")
        try await perform("table-header", expecting: "| --- |")
        try await waitFor("Header menu checkmark missing") { menuDocument.menuStates["table-header"]?.state == .on }
        try await selectText("li")
        try await waitFor("Checkbox list not selected") { menuDocument.menuStates["list-task"]?.state == .on }
        try await perform("check-task", expecting: "- [x] Task")
        try await selectText(":scope > p:last-child")
        try await perform("list-task", expecting: "- [ ] Last")
        menuDocument.performEditorCommand("remove-list")
        try await waitFor("Remove list did not restore paragraph") {
            !String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains("- [ ] Last")
        }
        try await selectText(":scope > span:last-of-type")
        try await perform("rule", expecting: "\n\n---")
        print("PASS: native formatting menus, checkbox lists and contextual table commands")
        menuDocument.performEditorCommand("markdown")
        try await waitFor("Markdown mode menu not checked") { menuDocument.menuStates["markdown"]?.state == .on }
        _ = try await menuView.evaluateJavaScript("""
            (()=>{const field=document.querySelector('packdown-editor').sourceEditor;
            field.focus();field.setSelectionRange(0,0);return true;})()
            """)
        try await perform("heading-1", expecting: "# Alpha")
        try check(menuDocument.menuStates["table-column"]?.enabled == false, "Rich table editing must be disabled in Markdown mode")
        print("PASS: native menus also edit Markdown source")
        try menuDocument.read(from: Data("Quote\n\nCode here\n\nInline\n\nLink".utf8), ofType: type)
        try await waitFor("Reloaded native menu state") { menuDocument.menuStates["rich"] != nil }
        menuDocument.performEditorCommand("rich")
        try await waitFor("Rich mode after reload") { menuDocument.menuStates["rich"]?.state == .on }
        // The toolbar being collapsed must not disable any menu commands.
        if menuDocument.menuStates["toolbar"]?.state == .on {
            menuDocument.performEditorCommand("toolbar")
            try await waitFor("Toolbar did not collapse") { menuDocument.menuStates["toolbar"]?.state == .off }
        }
        try await selectText(":scope > p:nth-child(1)")
        try await perform("quote", expecting: "> Quote")
        try await waitFor("Block quote checked") { menuDocument.menuStates["quote"]?.state == .on }
        try await selectText(":scope > p:nth-child(2)")
        try await perform("code-block", expecting: "```\nCode here\n```")
        try await waitFor("Code block checked") { menuDocument.menuStates["code-block"]?.state == .on }
        try await selectText(":scope > p:nth-last-child(2)")
        try await perform("inline-code", expecting: "`Inline`")
        try await waitFor("Inline code must not add a hard break") {
            String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains("`Inline`\n\nLink")
        }
        try await selectText(":scope > p:last-child")
        try await perform("strikeThrough", expecting: "~~Link~~")
        try await waitFor("Strike checked even if toolbar collapsed") { menuDocument.menuStates["strikeThrough"]?.state == .on }
        menuDocument.performEditorCommand("link")
        try await waitFor("Link URL field did not open") {
            (try? await menuView.evaluateJavaScript("!document.querySelector('packdown-editor').linkPanel.hidden")) as? Bool == true
        }
        _ = try await menuView.evaluateJavaScript("""
            (()=>{const field=document.querySelector('packdown-editor');field.linkURL.value='https://example.org';
            field.linkURL.dispatchEvent(new Event('input',{bubbles:true}));field.closeLinkPanel(true);return true;})()
            """)
        try await waitFor("Link from menu did not reach native document") {
            String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains("https://example.org")
        }
        try await selectText(":scope > p:last-child")
        menuDocument.performEditorCommand("image")
        try await waitFor("Image URL field did not open") {
            (try? await menuView.evaluateJavaScript("document.querySelector('packdown-editor').linkEdit?.kind")) as? String == "image"
        }
        _ = try await menuView.evaluateJavaScript("""
            (()=>{const field=document.querySelector('packdown-editor');field.linkURL.value='https://example.org/photo.png';
            field.linkURL.dispatchEvent(new Event('input',{bubbles:true}));field.closeLinkPanel(true);return true;})()
            """)
        try await waitFor("Image from menu did not reach native document") {
            String(decoding: try menuDocument.data(ofType: type), as: UTF8.self).contains("https://example.org/photo.png")
        }
        print("PASS: typed-syntax features, links and images are available even with toolbar collapsed")
        try await waitFor("Footnote disabled in rich text") { menuDocument.menuStates["footnote"]?.enabled == false }
        try menuDocument.read(from: Data("A note".utf8), ofType: type)
        try await waitFor("Menu state on new source") { menuDocument.menuStates["markdown"] != nil }
        menuDocument.performEditorCommand("markdown")
        try await waitFor("Footnote enabled in source mode") { menuDocument.menuStates["footnote"]?.enabled == true }
        _ = try await menuView.evaluateJavaScript("""
            (()=>{const field=document.querySelector('packdown-editor').sourceEditor;
            field.focus();field.setSelectionRange(field.value.length,field.value.length);return true;})()
            """)
        try await perform("footnote", expecting: "A note[^1]\n\n[^1]: ")
        try check(try String(decoding: menuDocument.data(ofType: type), as: UTF8.self) == "A note[^1]\n\n[^1]: ", "Footnote insertion must preserve source")
        print("PASS: discoverable footnote command is source-only")
        menuDocument.close()
        untitled.close()
        document.close()
        print("PackdownMac document tests passed.")
    }
}
