#if os(WASI)
import JavaScriptKit
import PackdownCore

/// Packdown browser editor. Uses native contenteditable editing and
/// undo; Swift owns parsing, Markdown serialization, and the controls.
@MainActor public enum MarkdownEditor {
    private static let document = JSObject.global.document.object!
    private static var observingSelection = false

    public static func mount(_ root: JSObject, options: JSValue) {
        guard let editor = root.querySelector?("[data-markdown-editor]").object,
              let output = root.querySelector?("[data-markdown-output]").object else { return }
        let alreadyMounted = root.dataset.markdownState.string == "ready"
        let source = options.object?.source.string ?? output.value.string ?? ""
        if alreadyMounted && source == output.value.string && options.object?.force.boolean != true { return }
        let html = MarkdownHTMLRenderer.render(source)
        root.packdownOriginalMarkdown = .string(JSString(source))
        root.packdownOriginalHTML = .string(JSString(html))
        output.value = .string(JSString(source))
        editor.innerHTML = .string(JSString(html.isEmpty ? "<p><br></p>" : html))
        // The caller selects the content presentation; this is not Markdown
        // syntax or a style taken from the document itself.
        if let theme = options.object?.theme.string {
            editor.dataset.renderTheme = .string(JSString(theme))
        }
        if alreadyMounted { return }
        editor.contentEditable = .string("true")
        _ = editor.setAttribute?("role", "textbox")
        _ = editor.setAttribute?("aria-multiline", "true")
        _ = root.addEventListener?("input", input)
        _ = root.addEventListener?("keydown", keydown)
        _ = root.addEventListener?("click", click)
        _ = root.addEventListener?("mousedown", preserveSelection)
        _ = root.addEventListener?("paste", paste)
        _ = root.addEventListener?("focusout", focusout)
        if !observingSelection {
            _ = document.addEventListener?("selectionchange", selectionChanged)
            _ = document.addEventListener?("pointerdown", outside)
            observingSelection = true
        }
        root.dataset.markdownState = .string("ready")
        _ = root.classList.object?.remove?("wasm-loading")
        _ = root.removeAttribute?("aria-busy")
    }

    private static func element(_ root: JSObject, _ selector: String) -> JSObject? {
        root.querySelector?(selector).object
    }

    private static func rootForEvent(_ args: [JSValue]) -> (JSObject, JSObject)? {
        guard let event = args.first?.object, let root = event.currentTarget.object else { return nil }
        return (root, event)
    }

    private static let input = JSClosure { args in
        guard let (root, event) = rootForEvent(args), let editor = element(root, "[data-markdown-editor]"),
              let target = event.target.object, editor.contains?(target).boolean == true else { return .undefined }
        if event.inputType.string == "insertText", event.data.string == "*" {
            // execCommand cannot be called recursively from its input event.
            // Schedule after native typing finishes its undo transaction.
            _ = JSObject.global.setTimeout?(typedRule, 0, root)
        }
        sync(root)
        return .undefined
    }

    private static let typedRule = JSClosure { args in
        guard let root = args.first?.object, root.isConnected.boolean == true else { return .undefined }
        applyTypedBold(root)
        sync(root)
        return .undefined
    }

    /// MVP input rule: a completed **word** becomes a strong span using
    /// browser-native editing commands (the replacement participates in undo).
    private static func applyTypedBold(_ root: JSObject) {
        guard root.packdownApplyingRule.boolean != true,
              let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              let text = node.nodeValue.string, let rawOffset = selection.anchorOffset.number else { return }
        let offset = Int(rawOffset)
        guard offset <= text.utf16.count, offset >= 4 else { return }
        let end = String.Index(utf16Offset: offset, in: text)
        let prefix = Array(text[..<end])
        guard prefix.suffix(2) == ["*", "*"], prefix.count > 4 else { return }
        var start = prefix.count - 4
        while start >= 0 {
            if prefix[start] == "*", prefix[start + 1] == "*",
               (start == 0 || (prefix[start - 1] != "\\" && prefix[start - 1] != "*")) {
                let candidate = String(prefix[start...])
                let parsed = MarkdownParser.parse(candidate)
                guard parsed.blocks.count == 1, parsed.blocks[0].inlines.count == 1,
                      case .text(_, bold: true) = parsed.blocks[0].inlines[0],
                      let range = document.createRange?().object else { return }
                root.packdownApplyingRule = .boolean(true)
                _ = range.setStart?(node, offset - candidate.utf16.count)
                _ = range.setEnd?(node, offset)
                _ = selection.removeAllRanges?()
                _ = selection.addRange?(range)
                // HTML originates only from the restricted, escaping Swift renderer.
                _ = document.execCommand?("insertHTML", false, String(parsed.html.dropFirst(3).dropLast(4)))
                if document.queryCommandState?("bold").boolean == true {
                    _ = document.execCommand?("bold", false, "")
                }
                root.packdownApplyingRule = .boolean(false)
                return
            }
            start -= 1
        }
    }

    private static let keydown = JSClosure { args in
        guard let (root, event) = rootForEvent(args), let target = event.target.object else { return .undefined }
        if event.isComposing.boolean == true { return .undefined }
        let key = event.key.string ?? ""
        if key == "Escape" {
            if target.closest?("[data-markdown-menu]").object != nil {
                _ = element(root, "[data-markdown-action=menu]")?.focus?()
            }
            closeMenu(root); hideFloating(root)
            return .undefined
        }
        guard let editor = element(root, "[data-markdown-editor]"), editor.contains?(target).boolean == true else { return .undefined }
        if key == "Enter" {
            _ = event.preventDefault?()
            _ = document.execCommand?("defaultParagraphSeparator", false, "p")
            _ = document.execCommand?(event.shiftKey.boolean == true ? "insertLineBreak" : "insertParagraph", false, "")
            sync(root)
        } else if key.lowercased() == "b", event.metaKey.boolean == true || event.ctrlKey.boolean == true {
            _ = event.preventDefault?(); toggleBold(root)
        }
        return .undefined
    }

    private static let preserveSelection = JSClosure { args in
        guard let (_, event) = rootForEvent(args), let target = event.target.object,
              target.closest?("[data-markdown-action], [data-markdown-mode] button").object != nil else { return .undefined }
        // Pointer actions should not move the caret away from the selection.
        _ = event.preventDefault?()
        return .undefined
    }

    private static let click = JSClosure { args in
        guard let (root, event) = rootForEvent(args), let target = event.target.object,
              let button = target.closest?("[data-markdown-action]").object else { return .undefined }
        switch button.dataset.markdownAction.string {
        case "menu":
            if let menu = element(root, "[data-markdown-menu]") {
                let open = menu.hidden.boolean == true
                menu.hidden = .boolean(!open)
                _ = button.setAttribute?("aria-expanded", open ? "true" : "false")
            }
        case "bold":
            toggleBold(root)
        default: break
        }
        return .undefined
    }

    private static let paste = JSClosure { args in
        guard let (root, event) = rootForEvent(args), let editor = element(root, "[data-markdown-editor]"),
              let target = event.target.object, editor.contains?(target).boolean == true else { return .undefined }
        // MVP accepts plain text only. Rich semantic paste is a later phase.
        guard let plain = event.clipboardData.object?.getData?("text/plain").string else { return .undefined }
        _ = event.preventDefault?()
        _ = document.execCommand?("insertText", false, plain)
        sync(root)
        return .undefined
    }

    private static let focusout = JSClosure { args in
        guard let (root, event) = rootForEvent(args) else { return .undefined }
        if let related = event.relatedTarget.object, root.contains?(related).boolean == true { return .undefined }
        hideFloating(root)
        return .undefined
    }

    private static func toggleBold(_ root: JSObject) {
        guard let editor = element(root, "[data-markdown-editor]") else { return }
        _ = editor.focus?()
        _ = document.execCommand?("styleWithCSS", false, false)
        _ = document.execCommand?("bold", false, "")
        sync(root); updateFloating(root)
    }

    private static func closeMenu(_ root: JSObject) {
        element(root, "[data-markdown-menu]")?.hidden = .boolean(true)
        _ = element(root, "[data-markdown-action=menu]")?.setAttribute?("aria-expanded", "false")
    }

    private static func hideFloating(_ root: JSObject) {
        element(root, "[data-markdown-floating]")?.hidden = .boolean(true)
    }

    private static let outside = JSClosure { args in
        let target = args.first?.object?.target.object
        if let roots = document.querySelectorAll?("[data-component=packdown-editor]").object {
            for i in 0..<Int(roots.length.number ?? 0) {
                guard let root = roots[i].object else { continue }
                if let target, root.contains?(target).boolean == true { continue }
                hideFloating(root)
            }
        }
        return .undefined
    }

    private static let selectionChanged = JSClosure { _ in
        if let roots = document.querySelectorAll?("[data-component=packdown-editor]").object {
            for i in 0..<Int(roots.length.number ?? 0) {
                if let root = roots[i].object { updateFloating(root) }
            }
        }
        return .undefined
    }

    private static func setBoldPressed(_ root: JSObject, _ bold: Bool) {
        if let buttons = root.querySelectorAll?("[data-markdown-action=bold]").object {
            for i in 0..<Int(buttons.length.number ?? 0) {
                _ = buttons[i].object?.setAttribute?("aria-pressed", bold ? "true" : "false")
            }
        }
    }

    private static func updateFloating(_ root: JSObject) {
        guard root.dataset.editorMode.string != "markdown" else {
            hideFloating(root); return
        }
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              let anchor = selection.anchorNode.object, let focus = selection.focusNode.object,
              editor.contains?(anchor).boolean == true, editor.contains?(focus).boolean == true else {
            setBoldPressed(root, false)
            hideFloating(root); return
        }
        // The persistent toolbar reflects the caret as well as a selection.
        setBoldPressed(root, document.queryCommandState?("bold").boolean == true)
        guard selection.isCollapsed.boolean == false,
              let floating = element(root, "[data-markdown-floating]"),
              let range = selection.getRangeAt?(0).object,
              let rect = range.getBoundingClientRect?().object else {
            hideFloating(root); return
        }
        floating.hidden = .boolean(false)
        let width = floating.offsetWidth.number ?? 45
        let height = floating.offsetHeight.number ?? 32
        let viewWidth = JSObject.global.innerWidth.number ?? 1000
        let left = max(4, min(viewWidth - width - 4, (rect.left.number ?? 0) + ((rect.width.number ?? 0) - width) / 2))
        let top = (rect.top.number ?? 0) - height - 8
        floating.style.left = .string(JSString("\(left)px"))
        floating.style.top = .string(JSString("\(top >= 4 ? top : (rect.bottom.number ?? 0) + 8)px"))
    }

    /// Convert only the supported semantic DOM into the portable document.
    /// All text is serialized by PackdownCore; never persist innerHTML.
    private static func sync(_ root: JSObject) {
        guard let editor = element(root, "[data-markdown-editor]"),
              let output = element(root, "[data-markdown-output]") else { return }
        let doc = documentFromEditor(editor)
        // Preserve untouched input even when formatting is toggled at a
        // collapsed caret or the native browser changes equivalent markup.
        let markdown = doc.html == root.packdownOriginalHTML.string
            ? root.packdownOriginalMarkdown.string ?? doc.markdown : doc.markdown
        if output.value.string != markdown {
            output.value = .string(JSString(markdown))
            if let event = JSObject.global.Event.object {
                _ = output.dispatchEvent?(event.new("input"))
            }
        }
    }

    private static func documentFromEditor(_ editor: JSObject) -> MarkdownDocument {
        var blocks: [MarkdownBlock] = []
        var current: [MarkdownInline] = []
        func flush(_ force: Bool = false, kind: MarkdownBlock.Kind = .paragraph) {
            if force || !current.isEmpty {
                // Browsers keep an extra trailing BR to display the caret.
                if current.count == 1, case .hardBreak = current[0] { current.removeAll() }
                else if current.count >= 2, case .hardBreak = current[current.count - 1],
                        case .hardBreak = current[current.count - 2] { current.removeLast() }
                blocks.append(MarkdownBlock(current, kind: kind))
                current.removeAll(keepingCapacity: true)
            }
        }
        func walk(_ node: JSObject, bold: Bool) {
            if node.nodeType.number == 3 {
                if let text = node.nodeValue.string, !text.isEmpty {
                    // With pre-wrap, native contenteditable can insert an
                    // actual DOM newline instead of a BR for Shift-Enter.
                    // Initial Markdown soft breaks were rendered as spaces.
                    let lines = text.split(separator: "\n", omittingEmptySubsequences: false)
                    for (index, line) in lines.enumerated() {
                        if index > 0 { current.append(.hardBreak(bold: bold)) }
                        if !line.isEmpty { current.append(.text(String(line), bold: bold)) }
                    }
                }
                return
            }
            guard node.nodeType.number == 1 else { return }
            let tag = node.nodeName.string ?? ""
            if tag == "BR" { current.append(.hardBreak(bold: bold)); return }
            let headingLevel = tag.count == 2 && tag.first == "H" ? Int(tag.dropFirst()) : nil
            let kind: MarkdownBlock.Kind = headingLevel.flatMap { (1...6).contains($0) ? .heading($0) : nil } ?? .paragraph
            let block = tag == "P" || tag == "DIV" || kind != .paragraph
            if block { flush() }
            let strong = bold || tag == "B" || tag == "STRONG" || node.style.object?.fontWeight.string == "bold" ||
                node.style.object?.fontWeight.string == "700"
            if let children = node.childNodes.object {
                for i in 0..<Int(children.length.number ?? 0) {
                    if let child = children[i].object { walk(child, bold: strong) }
                }
            }
            if block { flush(true, kind: kind) }
        }
        if let nodes = editor.childNodes.object {
            for i in 0..<Int(nodes.length.number ?? 0) {
                if let node = nodes[i].object {
                    // Ignore only the formatting newline between renderer-
                    // generated block elements, not text inside a paragraph.
                    if node.nodeType.number == 3, node.nodeValue.string == "\n",
                       node.previousSibling.object?.nodeType.number == 1,
                       node.nextSibling.object?.nodeType.number == 1 { continue }
                    walk(node, bold: false)
                }
            }
        }
        flush()
        // Empty editor represents an empty document, not an empty paragraph.
        if blocks.count == 1 && blocks[0].kind == .paragraph && blocks[0].inlines.isEmpty { blocks.removeAll() }
        return MarkdownDocument(blocks: blocks)
    }
}
#endif
