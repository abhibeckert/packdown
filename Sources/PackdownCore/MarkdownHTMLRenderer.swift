/// Render directly from the syntax stream without building a document, or
/// render an edited document using the same HTML writer.
public enum MarkdownHTMLRenderer {
    /// A repeatable syntax event producer. Both passes must describe the same
    /// source and preserve the parser's structural event ordering.
    public typealias EventSource = ((MarkdownEvent) -> Bool) -> Bool

    /// Optional trusted host markup for a task checkbox and its list item.
    /// Never populate the HTML field directly from untrusted document text.
    public struct TaskMarkerPresentation {
        public let html: String
        public let itemClass: String?
        public init(html: String, itemClass: String? = nil) {
            self.html = html
            self.itemClass = itemClass
        }
    }

    public static func render(_ source: String) -> String {
        render(source, events: { MarkdownParser.stream(source, $0) })
    }

    /// Consume a host-filtered syntax stream instead of invoking the parser
    /// directly. Hosts may customize task marker presentation independently
    /// of the surrounding Markdown. A reference-resolution pass may replay it.
    public static func render(_ source: String, events: EventSource,
                              taskMarker: ((MarkdownEvent, Range<String.Index>) -> TaskMarkerPresentation?)? = nil) -> String {
        let first = stream(source, writer: Writer(), events: events, taskMarker: taskMarker)
        guard first.needsResolution else { return first.output }
        return stream(source, writer: Writer(definitions: first.definitions,
            linkDefinitions: first.linkDefinitions, resolving: true), events: events, taskMarker: taskMarker).finished()
    }

    /// Editor-only HTML keeps footnotes as opaque, hidden source markers.
    /// Do not expose this representation to a document's ordinary renderer.
    public static func renderForEditing(_ source: String) -> String {
        let first = stream(source, writer: Writer(editing: true))
        guard first.hasLinkReferences, !first.linkDefinitions.isEmpty else { return first.output }
        return stream(source, writer: Writer(linkDefinitions: first.linkDefinitions, resolving: true, editing: true)).output
    }

    private static func stream(_ source: String, writer initial: Writer) -> Writer {
        stream(source, writer: initial, events: { MarkdownParser.stream(source, $0) })
    }

    private static func stream(_ source: String, writer initial: Writer, events: EventSource,
                               taskMarker: ((MarkdownEvent, Range<String.Index>) -> TaskMarkerPresentation?)? = nil) -> Writer {
        var writer = initial
        var formats = ActiveFormats()
        let consume: (MarkdownEvent) -> Bool = { event in
            switch event.kind {
            case .beginParagraph, .beginHeading: break
            case .beginListItem: writer.lists[writer.lists.count - 1].markerRange = event.range
            case .beginList(let ordered, let start): writer.beginList(ordered: ordered, start: start)
            case .beginBlockQuote: writer.beginQuote()
            case .endBlockQuote: writer.endQuote()
            case .thematicBreak: writer.addBlock(RenderedBlock(html: "<hr>", paragraph: false))
            case .taskMarker(let checked):
                let presentation = writer.lists.last?.markerRange.flatMap { taskMarker?(event, $0) }
                writer.setTask(checked, presentation: presentation)
            case .endListItem: writer.endListItem()
            case .endList(let loose): writer.endList(loose: loose)
            case .endParagraph: writer.endBlock(.paragraph)
            case .endHeading(let level): writer.endBlock(.heading(level))
            case .beginStrong, .endStrong, .beginEmphasis, .endEmphasis, .beginStrikethrough, .endStrikethrough: formats.apply(event.kind)
            case .beginLink(let destination, let title): writer.beginLink(destination, title: title)
            case .endLink: writer.endLink()
            case .beginReferenceLink(let id, let suffix, let raw): writer.beginReference(id, suffix: suffix, rawLabel: raw, style: formats.style)
            case .endReferenceLink: writer.endReference(style: formats.style)
            case .referenceImage(let id, let suffix, let raw, let alt, _):
                writer.append(.referenceImage(identifier: id, suffix: suffix, rawLabel: raw, alt: alt, style: formats.style))
            case .referenceDefinition(let id, let link):
                writer.defineReference(id, link: link, source: writer.editing ? String(source[event.range]) : "")
            case .beginTable(let header, let alignments): writer.beginTable(header: header, alignments: alignments)
            case .beginTableRow: writer.beginTableRow()
            case .beginTableCell: break
            case .endTableCell: writer.endTableCell()
            case .endTableRow: writer.endTableRow()
            case .endTable: writer.endTable()
            case .beginCodeBlock(let language): writer.beginCode(language)
            case .codeText(let value): writer.appendCode(value)
            case .endCodeBlock: writer.endCode()
            case .inlineCode(let value): writer.append(.code(value, style: formats.style))
            case .footnoteReference(let label): writer.append(.footnoteReference(label, style: formats.style))
            case .footnoteDefinition(let label, let body):
                writer.defineFootnote(label: label, body: body, source: String(source[event.range]))
            case .image(let destination, let title, let alt, _):
                writer.append(.image(destination: destination, title: title, alt: alt, style: formats.style))
            case .automaticLink(let url):
                writer.append(.link(destination: url, title: nil, label: [.text(url, style: formats.style)]))
            case .text(let value): writer.append(.text(value, style: formats.style))
            case .hardBreak: writer.append(.hardBreak(style: formats.style))
            case .softBreak: writer.append(.softBreak(style: formats.style))
            }
            return true
        }
        _ = events(consume)
        return writer
    }

    public static func render(_ document: MarkdownDocument) -> String {
        var writer = Writer()
        for block in document.blocks { writer.render(block) }
        guard writer.needsResolution else { return writer.output }
        writer = Writer(definitions: writer.definitions, linkDefinitions: writer.linkDefinitions, resolving: true)
        for block in document.blocks { writer.render(block) }
        return writer.finished()
    }

    private struct RenderedBlock {
        let html: String
        let paragraph: Bool

        func render(tight: Bool) -> String {
            paragraph && !tight ? "<p>" + html + "</p>" : html
        }
    }

    private struct ListFrame {
        let ordered: Bool
        let start: Int
        var quote = false
        var items: [(blocks: [RenderedBlock], checked: Bool?, presentation: TaskMarkerPresentation?)] = []
        var checked: Bool?
        var markerRange: Range<String.Index>?
        var presentation: TaskMarkerPresentation?
        var current: [RenderedBlock] = []
    }

    private struct Writer {
        var definitions: [String: String] = [:]
        var linkDefinitions: [String: MarkdownLinkDefinition] = [:]
        var hasLinkReferences = false
        private var reference: (suffix: String, resolved: Bool, opaque: Bool)?
        var needsResolution: Bool { (hasReferences && !definitions.isEmpty) || (hasLinkReferences && !linkDefinitions.isEmpty) }
        var resolving = false
        var editing = false
        var hasReferences = false
        private var noteOrder: [String] = []
        private var numbers: [String: Int] = [:]
        private var counts: [String: Int] = [:]
        var output = ""
        var content = ""
        var nesting = InlineNesting()
        var code: (language: String?, text: String)?
        var table: (header: Bool, alignments: [MarkdownTableAlignment], html: String, row: Int, column: Int)?
        var lists: [ListFrame] = []

        init(definitions: [String: String] = [:], linkDefinitions: [String: MarkdownLinkDefinition] = [:], resolving: Bool = false, editing: Bool = false) {
            self.definitions = definitions
            self.linkDefinitions = linkDefinitions
            self.resolving = resolving
            self.editing = editing
        }

        mutating func defineReference(_ id: String, link: MarkdownLinkDefinition, source: String) {
            let key = MarkdownReferenceSyntax.key(id)
            if linkDefinitions[key] == nil { linkDefinitions[key] = link }
            if editing {
                addBlock(RenderedBlock(html: "<div hidden contenteditable=\"false\" data-packdown-link-definition=\"" + Self.escaped(source) + "\"></div>", paragraph: false))
            }
        }

        func referenceAttributes(_ id: String, suffix: String, link: MarkdownLinkDefinition, rawLabel: String? = nil, style: MarkdownStyle = []) -> String {
            guard editing else { return "" }
            var attributes = " data-packdown-reference-id=\"" + Self.escaped(id) + "\" data-packdown-reference-suffix=\"" + Self.escaped(suffix) + "\" data-packdown-reference-url=\"" + Self.escaped(link.destination) + "\""
            if let rawLabel { attributes += " data-packdown-reference-label=\"" + Self.escaped(rawLabel) + "\"" }
            if !style.isEmpty { attributes += " data-packdown-reference-style=\"\(style.rawValue)\"" }
            return attributes
        }

        mutating func beginReference(_ id: String, suffix: String, rawLabel: String, style: MarkdownStyle) {
            hasLinkReferences = true
            let key = MarkdownReferenceSyntax.key(id)
            if resolving, let link = linkDefinitions[key], MarkdownURL.isSafe(link.destination) {
                beginLink(link.destination, title: link.title, attributes: referenceAttributes(id, suffix: suffix, link: link, style: style))
                reference = (suffix, true, false)
            } else {
                // Explicit missing references stay opaque in rich mode. A
                // shortcut with no definition is ordinary editable bracket text.
                let opaque = editing && !suffix.isEmpty
                if opaque {
                    closeFormats()
                    content += "<span contenteditable=\"false\" data-packdown-unresolved-reference=\"" + Self.escaped("[" + rawLabel + "]" + suffix) + "\" data-packdown-reference-style=\"\(style.rawValue)\">"
                }
                append(.text("[", style: style))
                reference = (suffix, false, opaque)
            }
        }

        mutating func endReference(style: MarkdownStyle) {
            guard let active = reference else { return }
            if active.resolved { endLink() }
            else {
                append(.text("]" + active.suffix, style: style))
                if active.opaque { closeFormats(); content += "</span>" }
            }
            reference = nil
        }

        mutating func referenceImage(_ id: String, suffix: String, rawLabel: String, alt: String, style: MarkdownStyle) {
            hasLinkReferences = true
            if resolving, let link = linkDefinitions[MarkdownReferenceSyntax.key(id)], MarkdownURL.isSafeImage(link.destination) {
                content += "<img src=\"" + Self.escaped(link.destination) + "\" alt=\"" + Self.escaped(alt) + "\""
                if let title = link.title { content += " title=\"" + Self.escaped(title) + "\"" }
                content += referenceAttributes(id, suffix: suffix, link: link, rawLabel: rawLabel) + ">"
            } else {
                let raw = "![" + rawLabel + "]" + suffix
                if editing && !suffix.isEmpty {
                    content += "<span contenteditable=\"false\" data-packdown-unresolved-reference=\"" + Self.escaped(raw) + "\">" + Self.escaped(raw) + "</span>"
                } else { content += Self.escaped(raw) }
            }
        }

        mutating func defineFootnote(label: String, body: String, source: String) {
            let key = label.lowercased()
            if definitions[key] == nil { definitions[key] = body }
            if editing {
                // Encode line endings as character references so HTML parsing
                // and the editor's whitespace normalization cannot change them.
                let raw = Self.escaped(source).unicodeScalars.map { scalar in
                    scalar.value == 10 ? "&#10;" : scalar.value == 13 ? "&#13;" : String(scalar)
                }.joined()
                addBlock(RenderedBlock(html: "<div hidden contenteditable=\"false\" data-packdown-footnote-definition=\"" + raw + "\"></div>", paragraph: false))
            }
        }

        mutating func footnote(_ label: String) {
            hasReferences = true
            if editing {
                content += "<span hidden contenteditable=\"false\" data-packdown-footnote-reference=\"" + Self.escaped(label) + "\"></span>"
                return
            }
            let key = label.lowercased()
            guard resolving, definitions[key] != nil else {
                content += Self.escaped("[^" + label + "]")
                return
            }
            let number: Int
            if let known = numbers[key] { number = known }
            else { noteOrder.append(key); number = noteOrder.count; numbers[key] = number }
            let occurrence = counts[key, default: 0] + 1
            counts[key] = occurrence
            content += "<sup id=\"" + Self.referenceID(number, occurrence) + "\"><a href=\"#packdown-fn-\(number)\" role=\"doc-noteref\">\(number)</a></sup>"
        }

        static func referenceID(_ number: Int, _ occurrence: Int) -> String {
            "packdown-fnref-\(number)" + (occurrence == 1 ? "" : "-\(occurrence)")
        }

        func finished() -> String {
            guard !noteOrder.isEmpty else { return output }
            var html = output + (output.isEmpty ? "" : "\n") + "<section class=\"footnotes\" role=\"doc-endnotes\">\n<ol>\n"
            for (index, key) in noteOrder.enumerated() {
                let number = index + 1
                let body = MarkdownHTMLRenderer.stream(definitions[key] ?? "", writer: Writer(linkDefinitions: linkDefinitions, resolving: true)).output
                var backlinks = ""
                for occurrence in 1...(counts[key] ?? 1) {
                    if !backlinks.isEmpty { backlinks += " " }
                    backlinks += "<a href=\"#" + Self.referenceID(number, occurrence) + "\" role=\"doc-backlink\" aria-label=\"Back to reference \(number)" +
                        (occurrence == 1 ? "" : ".\(occurrence)") + "\">↩</a>"
                }
                html += "<li id=\"packdown-fn-\(number)\">\n"
                if body.hasSuffix("</p>") {
                    html += String(body.dropLast(4)) + " " + backlinks + "</p>\n"
                } else {
                    if !body.isEmpty { html += body + "\n" }
                    html += "<p>" + backlinks + "</p>\n"
                }
                html += "</li>\n"
            }
            return html + "</ol>\n</section>"
        }

        mutating func render(_ block: MarkdownBlock) {
            if case .list(let list) = block.kind {
                beginList(ordered: list.ordered, start: list.start)
                for item in list.items {
                    if let checked = item.checked { setTask(checked) }
                    for child in item.blocks { render(child) }
                    endListItem()
                }
                endList(loose: list.loose)
            } else if case .blockquote(let blocks) = block.kind {
                beginQuote()
                for child in blocks { render(child) }
                endQuote()
            } else if case .thematicBreak = block.kind {
                addBlock(RenderedBlock(html: "<hr>", paragraph: false))
            } else if case .table(let table) = block.kind {
                beginTable(header: table.header, alignments: table.alignments)
                for row in table.rows {
                    beginTableRow()
                    for cell in row { for inline in cell { append(inline) }; endTableCell() }
                    endTableRow()
                }
                endTable()
            } else if case .referenceDefinition(let id, let link, let source) = block.kind {
                defineReference(id, link: link, source: source)
            } else if case .footnoteDefinition(let label, let body, let source) = block.kind {
                defineFootnote(label: label, body: body, source: source)
            } else if case .codeBlock(let language, let text) = block.kind {
                addBlock(RenderedBlock(html: Self.renderCode(text, language: language), paragraph: false))
            } else {
                for inline in block.inlines { append(inline) }
                endBlock(block.kind)
            }
        }

        mutating func beginTable(header: Bool, alignments: [MarkdownTableAlignment]) {
            table = (header, alignments, "<table>\n", 0, 0)
        }

        mutating func beginTableRow() {
            guard let row = table?.row, let header = table?.header else { return }
            if row == 0 { table!.html += header ? "<thead>\n" : "<tbody>\n" }
            else if row == 1, header { table!.html += "</thead>\n<tbody>\n" }
            table!.column = 0
            table!.html += "<tr>\n"
        }

        mutating func endTableCell() {
            guard let column = table?.column else { return }
            closeFormats()
            let tag = table!.header && table!.row == 0 ? "th" : "td"
            let alignment = column < table!.alignments.count ? table!.alignments[column] : .none
            table!.html += "<" + tag + (alignment == .none ? "" : " style=\"text-align:" + alignment.rawValue + "\"") + ">" + content + "</" + tag + ">\n"
            table!.column += 1
            content = ""
        }

        mutating func endTableRow() { table!.html += "</tr>\n"; table!.row += 1 }

        mutating func endTable() {
            if let active = table {
                let close = active.row == 0 ? "" : active.header && active.row == 1 ? "</thead>\n" : "</tbody>\n"
                addBlock(RenderedBlock(html: active.html + close + "</table>", paragraph: false))
            }
            table = nil
        }

        mutating func beginCode(_ language: String?) {
            code = (language, "")
        }

        mutating func appendCode(_ text: String) { code?.text += text }

        mutating func endCode() {
            if let active = code {
                addBlock(RenderedBlock(html: Self.renderCode(active.text, language: active.language), paragraph: false))
            }
            code = nil
        }

        static func renderCode(_ text: String, language: String?) -> String {
            var html = "<pre><code"
            if let language = MarkdownCode.language(language) { html += " class=\"language-" + language + "\"" }
            html += ">"
            if !text.isEmpty {
                var lines = text.split(separator: "\n", omittingEmptySubsequences: false)
                if lines.last?.isEmpty == true { lines.removeLast() }
                for line in lines {
                    let value = String(line)
                    html += "<span class=\"packdown-code-line\""
                    let indent = MarkdownCode.indentation(value)
                    if indent > 0 { html += " style=\"--packdown-indent:\(indent)\"" }
                    html += ">"
                    var p = value.startIndex
                    for token in MarkdownCode.tokens(value) {
                        html += escaped(String(value[p..<token.range.lowerBound]))
                        html += "<span class=\"packdown-code-" + token.kind.rawValue + "\">" +
                            escaped(String(value[token.range])) + "</span>"
                        p = token.range.upperBound
                    }
                    html += escaped(String(value[p...])) + "\n</span>"
                }
            }
            return html + "</code></pre>"
        }

        mutating func beginQuote() {
            lists.append(ListFrame(ordered: false, start: 1, quote: true))
        }

        mutating func endQuote() {
            let quote = lists.removeLast()
            let body = quote.current.map { $0.render(tight: false) }.joined(separator: "\n")
            addBlock(RenderedBlock(html: "<blockquote>\n" + (body.isEmpty ? "" : body + "\n") + "</blockquote>", paragraph: false))
        }

        mutating func beginList(ordered: Bool, start: Int) {
            lists.append(ListFrame(ordered: ordered, start: start))
        }

        mutating func setTask(_ checked: Bool, presentation: TaskMarkerPresentation? = nil) {
            lists[lists.count - 1].checked = checked
            lists[lists.count - 1].presentation = presentation
        }

        mutating func endListItem() {
            let item = lists[lists.count - 1].current
            let frame = lists[lists.count - 1]
            lists[lists.count - 1].items.append((item, frame.checked, frame.presentation))
            lists[lists.count - 1].checked = nil
            lists[lists.count - 1].presentation = nil
            lists[lists.count - 1].markerRange = nil
            lists[lists.count - 1].current = []
        }

        mutating func endList(loose: Bool) {
            let list = lists.removeLast()
            let tag = list.ordered ? "ol" : "ul"
            var html = "<" + tag + (list.ordered && list.start != 1 ? " start=\"\(list.start)\"" : "") + ">\n"
            for entry in list.items {
                var item = entry.blocks
                if let checked = entry.checked {
                    let checkbox = entry.presentation?.html ?? ("<input type=\"checkbox\" disabled" + (checked ? " checked" : "") + ">")
                    if let first = item.first, first.paragraph {
                        item[0] = RenderedBlock(html: checkbox + (first.html.isEmpty ? "" : " " + first.html), paragraph: true)
                    } else {
                        item.insert(RenderedBlock(html: checkbox, paragraph: true), at: 0)
                    }
                }
                html += "<li" + (entry.presentation?.itemClass.map { " class=\"" + Self.escaped($0) + "\"" } ?? "") + ">"
                if let first = item.first {
                    if loose || !first.paragraph { html += "\n" }
                    html += item.map { $0.render(tight: !loose) }.joined(separator: "\n")
                    if loose || item.last?.paragraph == false { html += "\n" }
                }
                html += "</li>\n"
            }
            html += "</" + tag + ">"
            addBlock(RenderedBlock(html: html, paragraph: false))
        }

        mutating func addBlock(_ block: RenderedBlock) {
            if lists.isEmpty {
                if !output.isEmpty { output += "\n" }
                output += block.render(tight: false)
            } else {
                lists[lists.count - 1].current.append(block)
            }
        }

        // A Setext underline resolves the tag only after the block's inlines.
        mutating func endBlock(_ kind: MarkdownBlock.Kind) {
            content += nesting.transition(to: [], open: { "<" + $0.htmlTag + ">" }, close: { "</" + $0.htmlTag + ">" })
            switch kind {
            case .paragraph:
                addBlock(RenderedBlock(html: content, paragraph: true))
            case .heading(let level):
                let tag = "h\(level)"
                content = String(content.drop(while: { $0 == " " || $0 == "\t" }).reversed()
                    .drop(while: { $0 == " " || $0 == "\t" }).reversed())
                addBlock(RenderedBlock(html: "<" + tag + ">" + content + "</" + tag + ">", paragraph: false))
            case .list, .blockquote, .thematicBreak, .codeBlock, .table, .footnoteDefinition, .referenceDefinition: break
            }
            content = ""
        }

        mutating func closeFormats() {
            content += nesting.transition(to: [], open: { "<" + $0.htmlTag + ">" }, close: { "</" + $0.htmlTag + ">" })
        }

        mutating func beginLink(_ destination: String, title: String?, attributes: String = "") {
            closeFormats()
            content += "<a href=\"" + Self.escaped(destination) + "\""
            if let title { content += " title=\"" + Self.escaped(title) + "\"" }
            content += attributes + ">"
        }

        mutating func endLink() {
            closeFormats()
            content += "</a>"
        }

        // Attribute delimiters are ASCII code points, not graphemes. A
        // quote with a combining mark must still be escaped as a quote.
        static func escaped(_ value: String) -> String {
            var output = ""
            for scalar in value.unicodeScalars {
                switch scalar.value {
                case 38: output += "&amp;"
                case 60: output += "&lt;"
                case 62: output += "&gt;"
                case 34: output += "&quot;"
                case 39: output += "&#39;"
                default: output.unicodeScalars.append(scalar)
                }
            }
            return output
        }

        static func appendEscaped(_ value: String, to output: inout String) {
            for character in value {
                switch character {
                case "&": output += "&amp;"
                case "<": output += "&lt;"
                case ">": output += "&gt;"
                case "\"": output += "&quot;"
                case "'": output += "&#39;"
                default: output.append(character)
                }
            }
        }

        mutating func append(_ inline: MarkdownInline) {
            switch inline {
            case .link, .referenceLink: break
            default:
                content += nesting.transition(to: inline.style, open: { "<" + $0.htmlTag + ">" }, close: { "</" + $0.htmlTag + ">" })
            }
            switch inline {
            case .text(let value, _):
                Self.appendEscaped(value, to: &content)
            case .link(let destination, let title, let label):
                if MarkdownURL.isSafe(destination) {
                    beginLink(destination, title: title)
                    for part in label { append(part) }
                    endLink()
                } else {
                    for part in label { append(part) }
                }
            case .image(let destination, let title, let alt, _):
                if MarkdownURL.isSafeImage(destination) {
                    content += "<img src=\"" + Self.escaped(destination) + "\" alt=\"" + Self.escaped(alt) + "\""
                    if let title { content += " title=\"" + Self.escaped(title) + "\"" }
                    content += ">"
                } else { Self.appendEscaped(alt, to: &content) }
            case .code(let value, _): content += "<code>" + Self.escaped(value) + "</code>"
            case .footnoteReference(let label, _): footnote(label)
            case .referenceLink(let id, let suffix, let label, let style):
                beginReference(id, suffix: suffix, rawLabel: id, style: style)
                for part in label { append(part) }
                endReference(style: style)
            case .referenceImage(let id, let suffix, let raw, let alt, let style):
                referenceImage(id, suffix: suffix, rawLabel: raw, alt: alt, style: style)
            case .hardBreak: content += "<br>"
            case .softBreak: content += " "
            }
        }
    }
}
