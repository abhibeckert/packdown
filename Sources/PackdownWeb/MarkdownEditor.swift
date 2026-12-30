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
        var previous: UInt8 = 0, hasReferenceSyntax = false
        for byte in source.utf8 {
            if previous == 93 && (byte == 58 || byte == 91) || previous == 91 && byte == 94 { hasReferenceSyntax = true; break }
            previous = byte
        }
        let editorHTML = hasReferenceSyntax ? MarkdownHTMLRenderer.renderForEditing(source) : html
        editor.innerHTML = .string(JSString(editorHTML.isEmpty ? "<p><br></p>" : editableHTML(editorHTML)))
        root.packdownOriginalDefinitionCount = .number(editor.querySelectorAll?("[data-packdown-footnote-definition],[data-packdown-link-definition]").object?.length.number ?? 0)
        _ = root.packdownPrepareCode?()
        _ = root.packdownPrepareTables?()
        if let items = editor.querySelectorAll?("li:empty, li:has(> input[data-packdown-task]:only-child)").object {
            for i in 0..<Int(items.length.number ?? 0) {
                if let item = items[i].object, item.textContent.string?.isEmpty == true,
                   (item.childNodes.object?.length.number ?? 0) <= 1 {
                    _ = item.appendChild?(document.createElement?("br").object!)
                }
            }
        }
        // The caller selects the content presentation; this is not Markdown
        // syntax or a style taken from the document itself.
        if let theme = options.object?.theme.string {
            editor.dataset.renderTheme = .string(JSString(theme))
        }
        if alreadyMounted { return }
        editor.contentEditable = .string("true")
        _ = editor.setAttribute?("role", "textbox")
        _ = editor.setAttribute?("aria-multiline", "true")
        root.packdownApplyList = .object(applyList)
        root.packdownFindLink = .object(findSourceLink)
        root.packdownSafeURL = .object(safeURL)
        root.packdownSafeImageURL = .object(safeImageURL)
        root.packdownCodeTokens = .object(codeTokens)
        _ = root.packdownRefreshCode?()
        _ = root.addEventListener?("input", input)
        _ = root.addEventListener?("keydown", keydown)
        _ = root.addEventListener?("click", click)
        _ = root.addEventListener?("mousedown", preserveSelection)
        _ = root.addEventListener?("paste", paste)
        if !observingSelection {
            _ = document.addEventListener?("selectionchange", selectionChanged)
            observingSelection = true
        }
        root.dataset.markdownState = .string("ready")
        _ = root.classList.object?.remove?("wasm-loading")
        _ = root.removeAttribute?("aria-busy")
    }

    // The browser's native strikeThrough command cannot remove semantic DEL.
    // Use its editing element only in the DOM; Packdown still renders DEL.
    private static func editableHTML(_ html: String) -> String {
        var inPre = false
        return html.split(separator: "<", omittingEmptySubsequences: false).map { raw in
            if raw.hasPrefix("pre>") { inPre = true }
            if raw.hasPrefix("/pre>") { inPre = false }
            if inPre { return String(raw) }
            let part = raw.filter { $0 != "\n" }
            if part.hasPrefix("input type=\"checkbox\" disabled") {
                let checked = part.hasPrefix("input type=\"checkbox\" disabled checked>")
                let prefix = checked ? "input type=\"checkbox\" disabled checked>" : "input type=\"checkbox\" disabled>"
                var suffix = part.dropFirst(prefix.count)
                if suffix.first == " " { suffix = suffix.dropFirst() }
                return "input type=\"checkbox\" data-packdown-task contenteditable=\"false\" aria-label=\"Complete task\"" + (checked ? " checked" : "") + ">" + suffix
            }
            if part.hasPrefix("del>") { return "strike>" + part.dropFirst(4) }
            if part.hasPrefix("/del>") { return "/strike>" + part.dropFirst(5) }
            return String(part)
        }.joined(separator: "<")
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
        if target.nodeName.string == "INPUT", target.hasAttribute?("data-packdown-task").boolean == true {
            _ = target.toggleAttribute?("checked", target.checked.boolean == true)
        }
        let inCode = JSObject.global.getSelection?().object?.anchorNode.object.flatMap {
            ($0.nodeType.number == 1 ? $0 : $0.parentElement.object)?.closest?("code,pre").object
        } != nil
        if !inCode, event.inputType.string == "insertText", ["*", "_", "~", " ", ")", ">", "`"].contains(event.data.string ?? "") {
            // execCommand cannot be called recursively from its input event.
            // Schedule after native typing finishes its undo transaction.
            _ = JSObject.global.setTimeout?(typedRule, 0, root)
        }
        _ = root.packdownRefreshCode?()
        _ = root.packdownPrepareTables?()
        sync(root); updateFormats(root)
        return .undefined
    }

    private static let typedRule = JSClosure { args in
        guard let root = args.first?.object, root.isConnected.boolean == true else { return .undefined }
        if !applyTypedCode(root), !applyTypedTask(root), !applyTypedQuote(root), !applyTypedList(root), !applyTypedLink(root) { applyTypedFormat(root) }
        sync(root); updateFormats(root)
        return .undefined
    }

    /// Common list prefixes turn into a native list as soon as their
    /// following space is typed. The browser retains its own editing history.
    private static func applyTypedList(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              node.previousSibling.object == nil, node.parentElement.object?.nodeName.string == "P",
              let text = node.nodeValue.string, let rawOffset = selection.anchorOffset.number else { return false }
        let offset = Int(rawOffset)
        guard offset <= text.utf16.count, offset == 2 || offset == 3 else { return false }
        let prefix = String(text[..<String.Index(utf16Offset: offset, in: text)])
        let ordered = prefix == "1. " || prefix == "1) "
        guard ordered || ["- ", "* ", "+ "].contains(prefix),
              let range = document.createRange?().object else { return false }
        _ = range.setStart?(node, 0)
        _ = range.setEnd?(node, offset)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("delete", false, "")
        _ = document.execCommand?(ordered ? "insertOrderedList" : "insertUnorderedList", false, "")
        return true
    }

    private static let codeTokens = JSClosure { args in
        guard args.count >= 2, let root = args[0].object, let value = args[1].string else { return .undefined }
        for token in MarkdownCode.tokens(value) {
            _ = root.packdownFoundCodeToken?(token.range.lowerBound.utf16Offset(in: value),
                token.range.upperBound.utf16Offset(in: value), token.kind.rawValue)
        }
        return .undefined
    }

    private static func applyTypedCode(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              node.parentElement.object?.closest?("code,pre").object == nil,
              let text = node.nodeValue.string, let offset = selection.anchorOffset.number,
              Int(offset) <= text.utf16.count else { return false }
        let prefix = String(text[..<String.Index(utf16Offset: Int(offset), in: text)])
        guard prefix.last == "`" else { return false }
        var codeRange: Range<String.Index>?
        MarkdownParser.stream(prefix) { event in
            if case .inlineCode = event.kind, event.range.upperBound == prefix.endIndex { codeRange = event.range; return false }
            return true
        }
        guard let code = codeRange, let range = document.createRange?().object else { return false }
        let html = MarkdownHTMLRenderer.render(String(prefix[code]))
        guard html.hasPrefix("<p>"), html.hasSuffix("</p>") else { return false }
        _ = range.setStart?(node, code.lowerBound.utf16Offset(in: prefix))
        _ = range.setEnd?(node, Int(offset))
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHTML", false, String(html.dropFirst(3).dropLast(4)) +
            "<span data-packdown-code-caret data-packdown-new-inline-caret>\u{200B}</span>")
        _ = root.packdownAfterInlineCode?()
        return true
    }

    private static func applyTypedFence(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              editor.contains?(node).boolean == true,
              let block = (node.nodeType.number == 1 ? node : node.parentElement.object)?.closest?("p,div").object,
              block.isSameNode?(editor).boolean != true,
              let text = block.textContent.string, !text.contains(where: { $0.isNewline }),
              text.hasPrefix("```") || text.hasPrefix("~~~"),
              case .codeBlock = MarkdownParser.parse(text).blocks.first?.kind,
              let range = document.createRange?().object else { return false }
        let html = MarkdownHTMLRenderer.render(text)
        guard html.hasPrefix("<pre>") else { return false }
        _ = range.selectNodeContents?(block)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHTML", false, "<pre data-packdown-new-code>" + String(html.dropFirst(5)))
        _ = root.packdownFocusNewCode?()
        return true
    }

    private static func applyTypedTable(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              editor.contains?(node).boolean == true,
              let block = (node.nodeType.number == 1 ? node : node.parentElement.object)?.closest?("p,div").object,
              block.isSameNode?(editor).boolean != true,
              let text = block.textContent.string, text.hasPrefix("|"), !text.contains(where: { $0.isNewline }),
              case .table = MarkdownParser.parse(text).blocks.first?.kind,
              let range = document.createRange?().object else { return false }
        let html = editableHTML(MarkdownHTMLRenderer.render(text))
        guard html.hasPrefix("<table>") else { return false }
        _ = range.selectNodeContents?(block)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHTML", false, "<table data-packdown-new-table>" + String(html.dropFirst(7)))
        _ = root.packdownFocusNewTable?()
        return true
    }

    private struct SourceLink {
        let start: String.Index
        let labelStart: String.Index
        let labelEnd: String.Index
        let end: String.Index
        let url: String
        let title: String?
        let automatic: Bool
        var image = false
    }

    private static func findLink(_ text: String, definitionsSource: String? = nil, matching: (SourceLink) -> Bool) -> SourceLink? {
        var opening: (start: String.Index, label: String.Index, url: String, title: String?)?
        var reference: (start: String.Index, label: String.Index, identifier: String)?
        var result: SourceLink?
        func resolve(_ id: String) -> MarkdownLinkDefinition? {
            guard let source = definitionsSource else { return nil }
            let key = MarkdownReferenceSyntax.key(id)
            var found: MarkdownLinkDefinition?
            MarkdownParser.stream(source) { event in
                if case .referenceDefinition(let identifier, let link) = event.kind, MarkdownReferenceSyntax.key(identifier) == key {
                    found = link; return false
                }
                return true
            }
            return found
        }
        MarkdownParser.stream(text) { event in
            var candidate: SourceLink?
            switch event.kind {
            case .beginLink(let url, let title):
                opening = (event.range.lowerBound, event.range.upperBound, url, title)
            case .endLink:
                if let start = opening {
                    candidate = SourceLink(start: start.start, labelStart: start.label, labelEnd: event.range.lowerBound,
                        end: event.range.upperBound, url: start.url, title: start.title, automatic: false)
                }
                opening = nil
            case .image(let destination, let title, _, let labelRange):
                candidate = SourceLink(start: event.range.lowerBound, labelStart: labelRange.lowerBound,
                    labelEnd: labelRange.upperBound, end: event.range.upperBound, url: destination,
                    title: title, automatic: false, image: true)
            case .beginReferenceLink(let id, _, _):
                reference = (event.range.lowerBound, event.range.upperBound, id)
            case .endReferenceLink:
                if let start = reference {
                    let placeholder = SourceLink(start: start.start, labelStart: start.label, labelEnd: event.range.lowerBound,
                        end: event.range.upperBound, url: "", title: nil, automatic: false)
                    if matching(placeholder), let link = resolve(start.identifier) {
                        candidate = SourceLink(start: placeholder.start, labelStart: placeholder.labelStart, labelEnd: placeholder.labelEnd,
                            end: placeholder.end, url: link.destination, title: link.title, automatic: false)
                    }
                }
                reference = nil
            case .referenceImage(let id, _, _, _, let labelRange):
                let placeholder = SourceLink(start: event.range.lowerBound, labelStart: labelRange.lowerBound, labelEnd: labelRange.upperBound,
                    end: event.range.upperBound, url: "", title: nil, automatic: false, image: true)
                if matching(placeholder), let link = resolve(id), MarkdownURL.isSafeImage(link.destination) {
                    candidate = SourceLink(start: placeholder.start, labelStart: placeholder.labelStart, labelEnd: placeholder.labelEnd,
                        end: placeholder.end, url: link.destination, title: link.title, automatic: false, image: true)
                }
            case .automaticLink(let url):
                let angled = text[event.range].hasPrefix("<")
                candidate = SourceLink(start: event.range.lowerBound,
                    labelStart: angled ? text.index(after: event.range.lowerBound) : event.range.lowerBound,
                    labelEnd: angled ? text.index(before: event.range.upperBound) : event.range.upperBound,
                    end: event.range.upperBound, url: url, title: nil, automatic: true)
            default: break
            }
            if let candidate, matching(candidate) { result = candidate; return false }
            return true
        }
        return result
    }

    private static let safeURL = JSClosure { args in
        .boolean(args.first?.string.map { MarkdownURL.isSafe($0) } ?? false)
    }

    private static let safeImageURL = JSClosure { args in
        .boolean(args.first?.string.map { MarkdownURL.isSafeImage($0) } ?? false)
    }

    // Source-mode link and image ranges come from the same parser, rather than from a
    // second approximation of its syntax in the JavaScript toolbar.
    private static let findSourceLink = JSClosure { args in
        guard args.count >= 5, let root = args[0].object, let text = args[1].string,
              let from = args[2].number, let to = args[3].number else { return .undefined }
        let image = args[4].string == "image"
        if let link = findLink(text, definitionsSource: args.count > 5 ? args[5].string : nil, matching: {
            $0.image == image && $0.start.utf16Offset(in: text) <= Int(from) && $0.end.utf16Offset(in: text) >= Int(to)
        }) {
            _ = root.packdownFoundLink?(link.start.utf16Offset(in: text), link.labelStart.utf16Offset(in: text),
                link.labelEnd.utf16Offset(in: text), link.end.utf16Offset(in: text), link.url,
                link.title.map { JSValue.string(JSString($0)) } ?? .null, link.automatic)
        }
        return .undefined
    }

    private static func applyTypedLink(_ root: JSObject) -> Bool {
        guard root.packdownApplyingRule.boolean != true,
              let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              node.parentElement.object?.closest?("a").object == nil,
              let text = node.nodeValue.string, let offset = selection.anchorOffset.number,
              Int(offset) <= text.utf16.count else { return false }
        let end = String.Index(utf16Offset: Int(offset), in: text)
        let prefix = String(text[..<end])
        let trailingSpace = prefix.last == " " || prefix.last == "\t"
        let candidate = trailingSpace ? String(prefix.dropLast()) : prefix
        guard !candidate.isEmpty,
              let link = findLink(candidate, matching: { $0.end == candidate.endIndex }),
              !link.automatic || trailingSpace || candidate.last == ">",
              let range = document.createRange?().object else { return false }
        let syntax = String(candidate[link.start..<link.end])
        let html = MarkdownHTMLRenderer.render(syntax)
        guard html.hasPrefix("<p>"), html.hasSuffix("</p>") else { return false }
        root.packdownApplyingRule = .boolean(true)
        _ = range.setStart?(node, link.start.utf16Offset(in: candidate))
        _ = range.setEnd?(node, Int(offset))
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHTML", false,
            editableHTML(String(html.dropFirst(3).dropLast(4))) + (trailingSpace ? " " : ""))
        if !trailingSpace { _ = root.packdownAfterLink?() }
        root.packdownApplyingRule = .boolean(false)
        return true
    }

    /// A leading greater-than and space starts a quote. Native indentation
    /// provides the same editing/undo behavior as the toolbar.
    private static func applyTypedQuote(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              node.previousSibling.object == nil, let parent = node.parentElement.object,
              parent.nodeName.string == "P" || parent.nodeName.string == "BLOCKQUOTE",
              let text = node.nodeValue.string, selection.anchorOffset.number == 2,
              text.hasPrefix("> "), let range = document.createRange?().object else { return false }
        _ = range.setStart?(node, 0)
        _ = range.setEnd?(node, 2)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("delete", false, "")
        _ = document.execCommand?("indent", false, "")
        _ = root.packdownNormalizeQuotes?()
        return true
    }

    /// Enter after a line consisting solely of Markdown rule syntax inserts
    /// a semantic HR. Waiting for Enter leaves *** available for emphasis.
    private static func applyTypedRule(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              editor.contains?(node).boolean == true,
              let block = (node.nodeType.number == 1 ? node : node.parentElement.object)?.closest?("p, div, blockquote, li").object,
              block.nodeName.string == "P" || (block.nodeName.string == "DIV" && block.isSameNode?(editor).boolean != true),
              let text = block.textContent.string, text.count >= 3,
              MarkdownParser.parse(text).blocks.first?.kind == .thematicBreak,
              let range = document.createRange?().object else { return false }
        _ = range.selectNodeContents?(block)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHorizontalRule", false, "")
        return true
    }

    /// Typing a checkbox marker in a list converts that particular item.
    private static func applyTypedTask(_ root: JSObject) -> Bool {
        guard let editor = element(root, "[data-markdown-editor]"),
              let item = selectedListItem(editor), root.packdownTaskBox?(item).object == nil,
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, node.previousSibling.object == nil,
              node.parentElement.object?.nodeName.string == "LI" || node.parentElement.object?.nodeName.string == "P",
              let text = node.nodeValue.string, selection.anchorOffset.number == 4,
              text.utf16.count >= 4 else { return false }
        let prefix = String(text.prefix(4))
        guard ["[ ] ", "[x] ", "[X] "].contains(prefix),
              let range = document.createRange?().object else { return false }
        _ = range.setStart?(node, 0)
        _ = range.setEnd?(node, 4)
        _ = selection.removeAllRanges?()
        _ = selection.addRange?(range)
        _ = document.execCommand?("insertHTML", false, "<input type=\"checkbox\" data-packdown-task contenteditable=\"false\" aria-label=\"Complete task\"" + (prefix == "[ ] " ? "" : " checked") + ">")
        return true
    }

    /// Convert completed inline syntax using the same parser as the renderer.
    /// Native replacement participates in the browser's undo history.
    private static func applyTypedFormat(_ root: JSObject) {
        guard root.packdownApplyingRule.boolean != true,
              let editor = element(root, "[data-markdown-editor]"),
              let selection = JSObject.global.getSelection?().object,
              selection.isCollapsed.boolean == true, let node = selection.anchorNode.object,
              node.nodeType.number == 3, editor.contains?(node).boolean == true,
              let text = node.nodeValue.string, let rawOffset = selection.anchorOffset.number else { return }
        let offset = Int(rawOffset)
        guard offset <= text.utf16.count, offset >= 3 else { return }
        let end = String.Index(utf16Offset: offset, in: text)
        let prefix = Array(text[..<end])
        guard let marker = prefix.last, ["*", "_", "~"].contains(marker) else { return }
        let length = prefix.reversed().prefix(while: { $0 == marker }).count
        guard (marker == "~" ? length == 2 : length <= 3), prefix.count > 2 * length else { return }
        var start = prefix.count - length - 1
        while start >= 0 {
            if prefix[start] == marker,
               (start == 0 || (prefix[start - 1] != "\\" && prefix[start - 1] != marker)) {
                let candidate = String(prefix[start...])
                let parsed = MarkdownParser.parse(candidate)
                if parsed.blocks.count == 1, parsed.blocks[0].inlines.count == 1,
                   case .text(_, let style) = parsed.blocks[0].inlines[0], !style.isEmpty,
                   let range = document.createRange?().object {
                    root.packdownApplyingRule = .boolean(true)
                    _ = range.setStart?(node, offset - candidate.utf16.count)
                    _ = range.setEnd?(node, offset)
                    _ = selection.removeAllRanges?()
                    _ = selection.addRange?(range)
                    _ = document.execCommand?("insertHTML", false, editableHTML(String(parsed.html.dropFirst(3).dropLast(4))))
                    for (format, command) in [(MarkdownStyle.bold, "bold"), (.italic, "italic"), (.strikethrough, "strikeThrough")] {
                        if style.contains(format), document.queryCommandState?(command).boolean == true {
                            _ = document.execCommand?(command, false, "")
                        }
                    }
                    root.packdownApplyingRule = .boolean(false)
                    return
                }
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
            closeMenu(root)
            return .undefined
        }
        guard let editor = element(root, "[data-markdown-editor]"), editor.contains?(target).boolean == true else { return .undefined }
        if root.packdownTableKey?(event).boolean == true || root.packdownCodeKey?(event).boolean == true {
            sync(root); updateFormats(root)
            return .undefined
        }
        if key == "Tab", selectedIndentContext(editor) != nil {
            _ = event.preventDefault?()
            changeIndent(root, decrease: event.shiftKey.boolean == true)
        } else if key == "Enter" {
            _ = event.preventDefault?()
            let shift = event.shiftKey.boolean == true
            if !shift, (applyTypedFence(root) || applyTypedTable(root) || applyTypedRule(root)) {
                sync(root); updateFormats(root)
                return .undefined
            }
            if !shift, let context = selectedIndentContext(editor), context.nodeName.string == "BLOCKQUOTE",
               root.packdownEmptyQuoteLine?().boolean == true {
                changeIndent(root, decrease: true)
                return .undefined
            }
            let oldTask = !shift ? selectedListItem(editor) : nil
            let checked = oldTask.flatMap { root.packdownTaskBox?($0).object?.checked.boolean }
            let empty = oldTask?.textContent.string?.allSatisfy({ $0.isWhitespace }) == true
            if let oldTask, checked != nil, empty {
                _ = root.packdownSetTask?(oldTask, JSValue.null)
            }
            _ = document.execCommand?("defaultParagraphSeparator", false, "p")
            _ = document.execCommand?(shift ? "insertLineBreak" : "insertParagraph", false, "")
            if checked != nil, !empty, let next = selectedListItem(editor) {
                _ = root.packdownSetTask?(next, false)
                if let oldTask, oldTask.isConnected.boolean == true {
                    _ = root.packdownSetTask?(oldTask, checked!)
                }
            }
            _ = root.packdownCleanTasks?()
            sync(root); updateFormats(root)
        } else if event.metaKey.boolean == true || event.ctrlKey.boolean == true {
            if key.lowercased() == "b" || key.lowercased() == "i" {
                _ = event.preventDefault?()
                toggleFormat(root, key.lowercased() == "b" ? "bold" : "italic")
            }
        }
        return .undefined
    }

    private static let preserveSelection = JSClosure { args in
        guard let (_, event) = rootForEvent(args), let target = event.target.object,
              target.closest?("[data-markdown-action], [data-markdown-mode] button, [data-markdown-list] button, input[data-packdown-task]").object != nil else { return .undefined }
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
        case "bold", "italic", "strikeThrough":
            if let command = button.dataset.markdownAction.string { toggleFormat(root, command) }
        case "indent", "outdent":
            changeIndent(root, decrease: button.dataset.markdownAction.string == "outdent")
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
        if root.packdownPasteTable?(plain).boolean == true || root.packdownPasteCode?(plain).boolean == true {
            sync(root); updateFormats(root)
            return .undefined
        }
        if let link = findLink(plain, matching: { $0.start == plain.startIndex && $0.end == plain.endIndex }),
           link.automatic {
            let html = MarkdownHTMLRenderer.render(plain)
            _ = document.execCommand?("insertHTML", false, editableHTML(String(html.dropFirst(3).dropLast(4))))
        } else {
            _ = document.execCommand?("insertText", false, plain)
        }
        sync(root)
        return .undefined
    }

    private static func toggleFormat(_ root: JSObject, _ command: String) {
        guard let editor = element(root, "[data-markdown-editor]"), editor.contentEditable.string == "true" else { return }
        _ = editor.focus?()
        let removing = document.queryCommandState?(command).boolean == true
        _ = root.packdownBeginFormat?(command, removing)
        _ = document.execCommand?("styleWithCSS", false, false)
        _ = document.execCommand?(command, false, "")
        _ = root.packdownEndFormat?()
        sync(root); updateFormats(root)
    }

    private static func selectedListItem(_ editor: JSObject) -> JSObject? {
        guard let node = JSObject.global.getSelection?().object?.anchorNode.object,
              editor.contains?(node).boolean == true else { return nil }
        let element = node.nodeType.number == 1 ? node : node.parentElement.object
        return element?.closest?("li").object
    }

    private static func selectedIndentContext(_ editor: JSObject) -> JSObject? {
        guard let node = JSObject.global.getSelection?().object?.anchorNode.object,
              editor.contains?(node).boolean == true else { return nil }
        let element = node.nodeType.number == 1 ? node : node.parentElement.object
        return element?.closest?("li,blockquote").object
    }

    private static func canIndent(_ item: JSObject) -> Bool {
        item.nodeName.string == "BLOCKQUOTE" || item.previousElementSibling.object != nil
    }

    private static func changeIndent(_ root: JSObject, decrease: Bool) {
        guard let editor = element(root, "[data-markdown-editor]"), editor.contentEditable.string == "true",
              let item = selectedIndentContext(editor), decrease || canIndent(item) else { return }
        _ = editor.focus?()
        _ = document.execCommand?(decrease ? "outdent" : "indent", false, "")
        _ = root.packdownNormalizeQuotes?()
        _ = root.packdownCleanTasks?()
        sync(root); updateFormats(root)
    }

    private static let applyList = JSClosure { args in
        guard args.count >= 2, let root = args[0].object, let value = args[1].string,
              let editor = element(root, "[data-markdown-editor]"), editor.contentEditable.string == "true" else { return .undefined }
        _ = editor.focus?()
        let ordered = document.queryCommandState?("insertOrderedList").boolean == true
        let unordered = document.queryCommandState?("insertUnorderedList").boolean == true
        if value != "task", let items = root.packdownSelectedItems?().object {
            for i in 0..<Int(items.length.number ?? 0) {
                if let item = items[i].object { _ = root.packdownSetTask?(item, JSValue.null) }
            }
        }
        if value == "none" {
            if ordered || unordered {
                _ = document.execCommand?(ordered ? "insertOrderedList" : "insertUnorderedList", false, "")
            }
        } else if value == "ordered" && !ordered {
            _ = document.execCommand?("insertOrderedList", false, "")
        } else if (value == "unordered" || value == "task") && !unordered {
            _ = document.execCommand?("insertUnorderedList", false, "")
        }
        if value == "task", let items = root.packdownSelectedItems?().object {
            for i in 0..<Int(items.length.number ?? 0) {
                if let item = items[i].object, root.packdownTaskBox?(item).object == nil {
                    _ = root.packdownSetTask?(item, false)
                }
            }
        }
        _ = root.packdownCleanTasks?()
        sync(root); updateFormats(root)
        return .undefined
    }

    private static func closeMenu(_ root: JSObject) {
        element(root, "[data-markdown-menu]")?.hidden = .boolean(true)
        _ = element(root, "[data-markdown-action=menu]")?.setAttribute?("aria-expanded", "false")
    }

    private static let selectionChanged = JSClosure { _ in
        if let roots = document.querySelectorAll?("[data-component=packdown-editor]").object {
            for i in 0..<Int(roots.length.number ?? 0) {
                if let root = roots[i].object { updateFormats(root) }
            }
        }
        return .undefined
    }

    private static func updateFormats(_ root: JSObject) {
        guard root.dataset.editorMode.string != "markdown",
              let editor = element(root, "[data-markdown-editor]") else { return }
        let selection = JSObject.global.getSelection?().object
        let inside = selection?.anchorNode.object.map { editor.contains?($0).boolean == true } == true &&
            selection?.focusNode.object.map { editor.contains?($0).boolean == true } == true
        let item = inside ? selectedListItem(editor) : nil
        let list = item?.parentElement.object?.nodeName.string
        let task = item.flatMap { root.packdownTaskBox?($0).object } != nil
        _ = root.packdownUpdateLink?()
        _ = root.packdownUpdateTable?()
        _ = root.packdownUpdateList?(task ? "task" : list == "OL" ? "ordered" : (list == "UL" ? "unordered" : "none"))
        let context = inside ? selectedIndentContext(editor) : nil
        _ = root.packdownUpdateIndent?(context != nil, context.map { canIndent($0) } ?? false, context != nil)
        for command in ["bold", "italic", "strikeThrough"] {
            guard let button = element(root, "[data-markdown-action=\(command)]") else { continue }
            let active = inside && document.queryCommandState?(command).boolean == true
            let mixed = inside && document.queryCommandIndeterm?(command).boolean == true
            _ = button.setAttribute?("aria-pressed", active ? "true" : (mixed ? "mixed" : "false"))
            if command == "strikeThrough" {
                let retained = root.packdownKeepStrike?().boolean == true
                button.inert = .boolean(!active && !mixed && !retained)
            }
        }
    }

    /// Convert only the supported semantic DOM into the portable document.
    /// All text is serialized by PackdownCore; never persist innerHTML.
    private static func sync(_ root: JSObject) {
        guard let editor = element(root, "[data-markdown-editor]"),
              let output = element(root, "[data-markdown-output]") else { return }
        let doc = documentFromEditor(editor, root: root)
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

    private static func definitionSource(_ block: MarkdownBlock) -> String? {
        switch block.kind {
        case .footnoteDefinition(_, _, let raw), .referenceDefinition(_, _, let raw): raw
        default: nil
        }
    }

    private static func documentFromEditor(_ editor: JSObject, root: JSObject) -> MarkdownDocument {
        var blocks = readBlocks(editor, style: [])
        if blocks.count == 1 && blocks[0].kind == .paragraph && blocks[0].inlines.isEmpty { blocks.removeAll() }
        let expected = Int(root.packdownOriginalDefinitionCount.number ?? 0)
        if expected > 0 {
            var remaining: [String: Int] = [:]
            var count = 0
            for block in blocks {
                if let raw = definitionSource(block) { remaining[raw, default: 0] += 1; count += 1 }
            }
            // Native selection replacement can remove a hidden definition.
            // Definitions remain Markdown-only until dedicated editing exists.
            if count < expected, let source = root.packdownOriginalMarkdown.string {
                for block in MarkdownParser.parse(source).blocks {
                    if let raw = definitionSource(block) {
                        if remaining[raw, default: 0] > 0 { remaining[raw, default: 0] -= 1 }
                        else { blocks.append(block) }
                    }
                }
            }
        }
        return MarkdownDocument(blocks: blocks)
    }

    private static func readList(_ list: JSObject, style: MarkdownStyle) -> MarkdownBlock {
        var items: [MarkdownListItem] = []
        var loose = false
        let ordered = list.nodeName.string == "OL"
        let start = ordered ? Int(list.getAttribute?("start").string ?? "1") ?? 1 : 1
        if let children = list.children.object {
            for i in 0..<Int(children.length.number ?? 0) {
                guard let child = children[i].object else { continue }
                let tag = child.nodeName.string ?? ""
                if tag == "LI" {
                    let blocks = readBlocks(child, style: style)
                    if child.querySelector?(":scope > p:not([data-packdown-code-exit])").object != nil ||
                        blocks.filter({ $0.kind == .paragraph }).count > 1 { loose = true }
                    let root = child.closest?("[data-component=packdown-editor]").object
                    let box = root?.packdownTaskBox?(child).object
                    items.append(MarkdownListItem(blocks, checked: box?.checked.boolean))
                } else if tag == "UL" || tag == "OL" {
                    // Native indent sometimes puts a nested list adjacent to
                    // its owning LI rather than inside it. Normalize on export.
                    let nested = readList(child, style: style)
                    if items.isEmpty { items.append(MarkdownListItem([nested])) }
                    else { items[items.count - 1].blocks.append(nested) }
                }
            }
        }
        return MarkdownBlock([], kind: .list(MarkdownList(ordered: ordered, start: start, loose: loose, items: items)))
    }

    private static func readBlocks(_ parent: JSObject, style: MarkdownStyle) -> [MarkdownBlock] {
        var blocks: [MarkdownBlock] = []
        var current: [MarkdownInline] = []
        func flush(_ force: Bool = false, kind: MarkdownBlock.Kind = .paragraph) {
            if force || !current.isEmpty {
                if current.count == 1, case .hardBreak = current[0] { current.removeAll() }
                else if current.count >= 2, case .hardBreak = current[current.count - 1],
                        case .hardBreak = current[current.count - 2] { current.removeLast() }
                blocks.append(MarkdownBlock(current, kind: kind))
                current.removeAll(keepingCapacity: true)
            }
        }
        func walk(_ node: JSObject, style: MarkdownStyle) {
            if node.nodeType.number == 3 {
                if var text = node.nodeValue.string, !text.isEmpty {
                    if node.parentElement.object?.closest?("[data-packdown-code-caret]").object != nil,
                       text.first == "\u{200B}" { text.removeFirst() }
                    let lines = text.split(separator: "\n", omittingEmptySubsequences: false)
                    for (index, line) in lines.enumerated() {
                        if index > 0 { current.append(.hardBreak(style: style)) }
                        if !line.isEmpty { current.append(.text(String(line), style: style)) }
                    }
                }
                return
            }
            guard node.nodeType.number == 1 else { return }
            let tag = node.nodeName.string ?? ""
            if tag == "BR" { current.append(.hardBreak(style: style)); return }
            if let raw = node.getAttribute?("data-packdown-footnote-definition").string ?? node.getAttribute?("data-packdown-link-definition").string {
                // Do not turn a definition into list/quote content if a native
                // block command moves its opaque marker into a container.
                guard parent.hasAttribute?("data-markdown-editor").boolean == true else { return }
                flush()
                if let block = MarkdownParser.parse(raw).blocks.first, definitionSource(block) != nil {
                    blocks.append(block)
                }
                return
            }
            if let raw = node.getAttribute?("data-packdown-unresolved-reference").string {
                let stored = MarkdownStyle(rawValue: UInt8(node.getAttribute?("data-packdown-reference-style").string ?? "0") ?? 0)
                let all = stored.union(style)
                let opening = (all.contains(.strikethrough) ? "~~" : "") + (all.contains(.bold) ? "**" : "") + (all.contains(.italic) ? "*" : "")
                if let block = MarkdownParser.parse(opening + raw + String(opening.reversed())).blocks.first { current.append(contentsOf: block.inlines) }
                return
            }
            if let label = node.getAttribute?("data-packdown-footnote-reference").string {
                current.append(.footnoteReference(label, style: style))
                return
            }
            if tag == "P", (node.hasAttribute?("data-packdown-code-exit").boolean == true || node.hasAttribute?("data-packdown-table-exit").boolean == true),
               node.textContent.string?.isEmpty == true, node.querySelector?("img,hr,ul,ol,pre,blockquote,table").object == nil { return }
            if tag == "TABLE" {
                flush()
                var rows: [[[MarkdownInline]]] = [], alignments: [MarkdownTableAlignment] = []
                var header = false
                if let elements = node.rows.object {
                    for i in 0..<Int(elements.length.number ?? 0) {
                        guard let row = elements[i].object, let cells = row.cells.object else { continue }
                        var content: [[MarkdownInline]] = []
                        for j in 0..<Int(cells.length.number ?? 0) {
                            guard let cell = cells[j].object else { continue }
                            if i == 0 {
                                if j == 0 { header = cell.nodeName.string == "TH" }
                                alignments.append(MarkdownTableAlignment(rawValue: cell.style.object?.textAlign.string ?? "") ?? .none)
                            }
                            var inlines: [MarkdownInline] = []
                            for block in readBlocks(cell, style: style) {
                                if !inlines.isEmpty && !block.inlines.isEmpty { inlines.append(.text(" ", style: [])) }
                                for inline in block.inlines {
                                    switch inline {
                                    case .hardBreak(let style), .softBreak(let style): inlines.append(.text(" ", style: style))
                                    default: inlines.append(inline)
                                    }
                                }
                            }
                            content.append(inlines)
                        }
                        rows.append(content)
                    }
                }
                if !rows.isEmpty { blocks.append(MarkdownBlock([], kind: .table(MarkdownTable(rows: rows, header: header, alignments: alignments)))) }
                return
            }
            if tag == "PRE" {
                flush()
                let code = node.querySelector?("code").object ?? node
                let root = node.closest?("[data-component=packdown-editor]").object
                let text = root?.packdownCodeText?(code).string ?? code.textContent.string ?? ""
                let language = code.className.string?.split(separator: " ").first(where: { $0.hasPrefix("language-") })
                    .map { String($0.dropFirst("language-".count)) }
                blocks.append(MarkdownBlock([], kind: .codeBlock(language: language, text: text)))
                return
            }
            if tag == "HR" {
                flush()
                blocks.append(MarkdownBlock([], kind: .thematicBreak))
                return
            }
            if tag == "BLOCKQUOTE" {
                flush()
                blocks.append(MarkdownBlock([], kind: .blockquote(readBlocks(node, style: style))))
                return
            }
            if tag == "UL" || tag == "OL" {
                flush()
                blocks.append(readList(node, style: style))
                return
            }
            let headingLevel = tag.count == 2 && tag.first == "H" ? Int(tag.dropFirst()) : nil
            let kind: MarkdownBlock.Kind = headingLevel.flatMap { (1...6).contains($0) ? .heading($0) : nil } ?? .paragraph
            let block = tag == "P" || tag == "DIV" || kind != .paragraph
            if block { flush() }
            let childBlockStart = blocks.count
            var formats = style
            if tag == "B" || tag == "STRONG" || node.style.object?.fontWeight.string == "bold" ||
                node.style.object?.fontWeight.string == "700" { formats.insert(.bold) }
            if tag == "I" || tag == "EM" || node.style.object?.fontStyle.string == "italic" { formats.insert(.italic) }
            if tag == "S" || tag == "STRIKE" || tag == "DEL" ||
                node.style.object?.textDecorationLine.string?.split(separator: " ").contains("line-through") == true { formats.insert(.strikethrough) }
            if node.style.object?.fontWeight.string == "normal" { formats.remove(.bold) }
            if node.style.object?.fontStyle.string == "normal" { formats.remove(.italic) }
            if tag == "CODE" {
                current.append(.code(node.textContent.string ?? "", style: formats))
                return
            }
            if tag == "IMG" {
                if let destination = node.getAttribute?("src").string, MarkdownURL.isSafeImage(destination) {
                    let alt = node.getAttribute?("alt").string ?? ""
                    if let id = node.getAttribute?("data-packdown-reference-id").string,
                       node.getAttribute?("data-packdown-reference-url").string == destination,
                       let raw = node.getAttribute?("data-packdown-reference-label").string {
                        current.append(.referenceImage(identifier: id, suffix: node.getAttribute?("data-packdown-reference-suffix").string ?? "", rawLabel: raw, alt: alt, style: formats))
                    } else {
                        current.append(.image(destination: destination, title: node.getAttribute?("title").string, alt: alt, style: formats))
                    }
                }
                return
            }
            if tag == "A", let destination = node.getAttribute?("href").string, MarkdownURL.isSafe(destination) {
                let preceding = current
                current = []
                if let children = node.childNodes.object {
                    for i in 0..<Int(children.length.number ?? 0) {
                        if let child = children[i].object { walk(child, style: formats) }
                    }
                }
                let label = current
                current = preceding
                if let id = node.getAttribute?("data-packdown-reference-id").string,
                   node.getAttribute?("data-packdown-reference-url").string == destination {
                    let stored = MarkdownStyle(rawValue: UInt8(node.getAttribute?("data-packdown-reference-style").string ?? "0") ?? 0)
                    let common = label.dropFirst().reduce(label.first?.style ?? []) { $0.intersection($1.style) }
                    current.append(.referenceLink(identifier: id, suffix: node.getAttribute?("data-packdown-reference-suffix").string ?? "", label: label, style: stored.intersection(common)))
                } else { current.append(.link(destination: destination, title: node.getAttribute?("title").string, label: label)) }
                return
            }
            if let children = node.childNodes.object {
                for i in 0..<Int(children.length.number ?? 0) {
                    if let child = children[i].object { walk(child, style: formats) }
                }
            }
            // Chrome can wrap an inserted list in the paragraph it replaced.
            // That wrapper is not an additional empty paragraph.
            if block { flush(blocks.count == childBlockStart, kind: kind) }
        }
        if let nodes = parent.childNodes.object {
            for i in 0..<Int(nodes.length.number ?? 0) {
                if let node = nodes[i].object {
                    if node.nodeType.number == 3, node.nodeValue.string == "\n",
                       node.previousSibling.object?.nodeType.number == 1,
                       node.nextSibling.object?.nodeType.number == 1 { continue }
                    walk(node, style: style)
                }
            }
        }
        flush()
        return blocks
    }
}
#endif
