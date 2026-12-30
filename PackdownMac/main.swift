import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate, NSMenuItemValidation {
    func applicationOpenUntitledFile(_ sender: NSApplication) -> Bool {
        NSDocumentController.shared.newDocument(nil)
        return true
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { NSDocumentController.shared.newDocument(nil) }
        return true
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        for url in NSDocumentController.shared.recentDocumentURLs {
            let item = NSMenuItem(title: url.lastPathComponent, action: #selector(openRecent(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = url
            item.toolTip = url.path
            menu.addItem(item)
        }
        if !menu.items.isEmpty { menu.addItem(.separator()) }
        let clear = NSMenuItem(title: "Clear Menu", action: #selector(NSDocumentController.clearRecentDocuments(_:)), keyEquivalent: "")
        clear.target = NSDocumentController.shared
        menu.addItem(clear)
    }

    @objc private func openRecent(_ sender: NSMenuItem) {
        guard let url = sender.representedObject as? URL else { return }
        NSDocumentController.shared.openDocument(withContentsOf: url, display: true) { _, _, error in
            if let error { NSApp.presentError(error) }
        }
    }

    @objc private func showAbout(_ sender: NSMenuItem) {
        let style = NSMutableParagraphStyle()
        style.alignment = .center
        let attributes: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: NSFont.smallSystemFontSize),
            .foregroundColor: NSColor.labelColor,
            .paragraphStyle: style
        ]
        let link = URL(string: "https://github.com/abhibeckert/packdown")!
        var linkAttributes = attributes
        linkAttributes[.link] = link
        linkAttributes[.foregroundColor] = NSColor.linkColor
        let credits = NSAttributedString(string: "github.com/abhibeckert/packdown", attributes: linkAttributes)
        NSApp.orderFrontStandardAboutPanel(options: [.credits: credits])
    }

    private var currentDocument: MarkdownFile? {
        NSDocumentController.shared.currentDocument as? MarkdownFile
    }

    @objc private func editorCommand(_ sender: NSMenuItem) {
        guard let command = sender.representedObject as? String else { return }
        currentDocument?.performEditorCommand(command)
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard item.action == #selector(editorCommand(_:)),
              let command = item.representedObject as? String else { return true }
        let state = currentDocument?.menuStates[command]
        item.state = state?.state ?? .off
        return state?.enabled == true
    }

    func makeMenu() -> NSMenu {
        let menu = NSMenu()
        func addMenu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            menu.addItem(item)
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            return submenu
        }
        func submenu(_ title: String, in parent: NSMenu) -> NSMenu {
            let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            let menu = NSMenu(title: title)
            parent.addItem(item)
            item.submenu = menu
            return menu
        }
        func command(_ title: String, _ id: String, in menu: NSMenu, key: String = "") {
            let item = NSMenuItem(title: title, action: #selector(editorCommand(_:)), keyEquivalent: key)
            item.target = self
            item.representedObject = id
            menu.addItem(item)
        }
        let app = addMenu("Packdown")
        let about = NSMenuItem(title: "About Packdown", action: #selector(showAbout(_:)), keyEquivalent: "")
        about.target = self
        app.addItem(about)
        app.addItem(.separator())
        let services = submenu("Services", in: app)
        NSApp.servicesMenu = services
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Packdown", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = app.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Quit Packdown", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        let file = addMenu("File")
        file.addItem(withTitle: "New", action: #selector(NSDocumentController.newDocument(_:)), keyEquivalent: "n").target = NSDocumentController.shared
        let open = NSMenuItem(title: "Open…", action: #selector(NSDocumentController.openDocument(_:)), keyEquivalent: "o")
        open.target = NSDocumentController.shared
        file.addItem(open)
        let recent = NSMenuItem(title: "Open Recent", action: nil, keyEquivalent: "")
        let recentMenu = NSMenu(title: "Open Recent")
        recentMenu.delegate = self
        recent.submenu = recentMenu
        file.addItem(recent)
        file.addItem(.separator())
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        file.addItem(withTitle: "Save", action: #selector(NSDocument.save(_:)), keyEquivalent: "s")
        let duplicate = file.addItem(withTitle: "Duplicate", action: #selector(NSDocument.duplicate(_:)), keyEquivalent: "s")
        duplicate.keyEquivalentModifierMask = [.command, .shift]
        let saveAs = file.addItem(withTitle: "Save As…", action: NSSelectorFromString("saveDocumentAs:"), keyEquivalent: "s")
        saveAs.keyEquivalentModifierMask = [.command, .shift, .option]
        file.addItem(withTitle: "Rename…", action: NSSelectorFromString("renameDocument:"), keyEquivalent: "")
        file.addItem(withTitle: "Move To…", action: NSSelectorFromString("moveDocument:"), keyEquivalent: "")
        file.addItem(withTitle: "Revert to Saved…", action: #selector(NSDocument.revertToSaved(_:)), keyEquivalent: "")

        let edit = addMenu("Edit")
        edit.addItem(withTitle: "Undo", action: NSSelectorFromString("undo:"), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: "Redo", action: NSSelectorFromString("redo:"), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Delete", action: NSSelectorFromString("delete:"), keyEquivalent: "")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")

        let format = addMenu("Format")
        command("Bold", "bold", in: format, key: "b")
        command("Italic", "italic", in: format, key: "i")
        command("Strikethrough", "strikeThrough", in: format)
        command("Inline Code", "inline-code", in: format)
        format.addItem(.separator())
        let block = submenu("Block Style", in: format)
        command("Paragraph", "paragraph", in: block)
        for level in 1...6 { command("Heading \(level)", "heading-\(level)", in: block) }
        block.addItem(.separator())
        command("Block Quote", "quote", in: block)
        command("Code Block", "code-block", in: block)
        let lists = submenu("List", in: format)
        command("Bulleted List", "list-unordered", in: lists)
        command("Numbered List", "list-ordered", in: lists)
        command("Checkbox List", "list-task", in: lists)
        command("Completed", "check-task", in: lists)
        command("Remove List", "remove-list", in: lists)
        command("Increase Indentation", "indent", in: format)
        command("Decrease Indentation", "outdent", in: format)
        format.addItem(.separator())
        command("Link…", "link", in: format, key: "k")
        command("Image…", "image", in: format)
        command("Footnote", "footnote", in: format)
        command("Horizontal Rule", "rule", in: format)
        command("Line Break", "line-break", in: format)
        let table = submenu("Table", in: format)
        command("Insert Table", "table", in: table)
        table.addItem(.separator())
        command("Add Row", "table-row", in: table)
        command("Delete Row", "table-remove-row", in: table)
        command("Add Column", "table-column", in: table)
        command("Delete Column", "table-remove-column", in: table)
        table.addItem(.separator())
        command("Header Row", "table-header", in: table)
        command("Align Column Left", "table-align-left", in: table)
        command("Align Column Center", "table-align-center", in: table)
        command("Align Column Right", "table-align-right", in: table)
        table.addItem(.separator())
        command("Delete Table", "table-remove", in: table)

        let view = addMenu("View")
        command("Rich Text", "rich", in: view)
        command("Markdown", "markdown", in: view)
        view.addItem(.separator())
        command("Formatting Toolbar", "toolbar", in: view)
        view.addItem(.separator())
        let fullscreen = view.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullscreen.keyEquivalentModifierMask = [.command, .control]

        let window = addMenu("Window")
        window.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        window.addItem(.separator())
        window.addItem(withTitle: "Bring All to Front", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
        NSApp.windowsMenu = window
        return menu
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.mainMenu = delegate.makeMenu()
app.run()
