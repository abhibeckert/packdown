/// Portable document model, independent of UI, Foundation and HTML.
public struct MarkdownStyle: OptionSet, Hashable, Sendable {
    public let rawValue: UInt8
    public init(rawValue: UInt8) { self.rawValue = rawValue }
    public static let italic = Self(rawValue: 1)
    public static let bold = Self(rawValue: 2)
    public static let strikethrough = Self(rawValue: 4)

    static let ordered: [Self] = [.italic, .bold, .strikethrough]
    var htmlTag: String {
        switch self {
        case .bold: "strong"
        case .italic: "em"
        default: "del"
        }
    }
    var marker: String {
        switch self {
        case .bold: "**"
        case .italic: "*"
        default: "~~"
        }
    }
}

public enum MarkdownInline: Equatable, Sendable {
    case text(String, style: MarkdownStyle)
    case hardBreak(style: MarkdownStyle)
    case softBreak(style: MarkdownStyle)
    indirect case link(destination: String, title: String?, label: [MarkdownInline])
    case image(destination: String, title: String?, alt: String, style: MarkdownStyle)
    case code(String, style: MarkdownStyle)
    case footnoteReference(String, style: MarkdownStyle)
    indirect case referenceLink(identifier: String, suffix: String, label: [MarkdownInline], style: MarkdownStyle)
    case referenceImage(identifier: String, suffix: String, rawLabel: String, alt: String, style: MarkdownStyle)

    public var style: MarkdownStyle {
        switch self {
        case .text(_, let style), .hardBreak(let style), .softBreak(let style), .image(_, _, _, let style), .code(_, let style), .footnoteReference(_, let style), .referenceImage(_, _, _, _, let style): style
        case .referenceLink(_, _, _, let style): style
        case .link(_, _, let label): label.dropFirst().reduce(label.first?.style ?? []) { $0.intersection($1.style) }
        }
    }

    func removing(_ style: MarkdownStyle) -> Self {
        switch self {
        case .text(let text, let formats): .text(text, style: formats.subtracting(style))
        case .code(let text, let formats): .code(text, style: formats.subtracting(style))
        case .footnoteReference(let label, let formats): .footnoteReference(label, style: formats.subtracting(style))
        case .referenceLink(let id, let suffix, let label, let formats): .referenceLink(identifier: id, suffix: suffix, label: label.map { $0.removing(style) }, style: formats.subtracting(style))
        case .referenceImage(let id, let suffix, let raw, let alt, let formats):
            .referenceImage(identifier: id, suffix: suffix, rawLabel: raw, alt: alt, style: formats.subtracting(style))
        case .hardBreak(let formats): .hardBreak(style: formats.subtracting(style))
        case .softBreak(let formats): .softBreak(style: formats.subtracting(style))
        case .link(let destination, let title, let label):
            .link(destination: destination, title: title, label: label.map { $0.removing(style) })
        case .image(let destination, let title, let alt, let formats):
            .image(destination: destination, title: title, alt: alt, style: formats.subtracting(style))
        }
    }
}

// Keep the existing nesting where possible rather than closing and reopening
// an outer span whenever an inner format changes.
struct InlineNesting {
    var active: [MarkdownStyle] = []
    private var current: MarkdownStyle = []
    mutating func transition(to style: MarkdownStyle, order: [MarkdownStyle] = MarkdownStyle.ordered, open: (MarkdownStyle) -> String, close: (MarkdownStyle) -> String) -> String {
        guard style != current else { return "" }
        current = style
        var result = ""
        while let firstMissing = active.firstIndex(where: { !style.contains($0) }) {
            while active.count > firstMissing { result += close(active.removeLast()) }
        }
        for next in order where style.contains(next) && !active.contains(next) {
            active.append(next)
            result += open(next)
        }
        return result
    }
}

public struct MarkdownListItem: Equatable, Sendable {
    public var blocks: [MarkdownBlock]
    /// nil denotes a regular list item; false/true denotes a task.
    public var checked: Bool?

    public init(_ blocks: [MarkdownBlock], checked: Bool? = nil) {
        self.blocks = blocks
        self.checked = checked
    }
}

public struct MarkdownList: Equatable, Sendable {
    public let ordered: Bool
    public let start: Int
    public let loose: Bool
    public let items: [MarkdownListItem]

    public init(ordered: Bool, start: Int = 1, loose: Bool = false, items: [MarkdownListItem]) {
        self.ordered = ordered
        self.start = min(999_999_999, max(0, start))
        self.loose = loose
        self.items = items
    }
}

public enum MarkdownTableAlignment: String, Equatable, Sendable {
    case none, left, center, right

    var marker: String {
        switch self {
        case .none: "---"
        case .left: ":---"
        case .center: ":---:"
        case .right: "---:"
        }
    }
}

public struct MarkdownTable: Equatable, Sendable {
    public let alignments: [MarkdownTableAlignment]
    public let header: Bool
    public let rows: [[[MarkdownInline]]]

    public init(rows: [[[MarkdownInline]]], header: Bool = false, alignments: [MarkdownTableAlignment] = []) {
        let width = max(1, rows.first?.count ?? 0, alignments.count)
        self.alignments = (0..<width).map { $0 < alignments.count ? alignments[$0] : .none }
        self.header = header
        self.rows = rows.map { row in row + Array(repeating: [], count: max(0, width - row.count)) }
    }
}

public struct MarkdownBlock: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case paragraph
        case heading(Int)
        indirect case list(MarkdownList)
        indirect case blockquote([MarkdownBlock])
        case thematicBreak
        case codeBlock(language: String?, text: String)
        case table(MarkdownTable)
        case footnoteDefinition(label: String, body: String, source: String)
        case referenceDefinition(identifier: String, link: MarkdownLinkDefinition, source: String)
    }

    public let kind: Kind
    public let inlines: [MarkdownInline]

    public init(_ inlines: [MarkdownInline], kind: Kind = .paragraph) {
        if case .codeBlock(let language, let text) = kind {
            self.kind = .codeBlock(language: MarkdownCode.language(language),
                text: text.isEmpty || text.hasSuffix("\n") ? text : text + "\n")
            self.inlines = []
            return
        }
        self.kind = kind
        if case .heading(let level) = kind {
            precondition((1...6).contains(level))
            var trimmed = inlines
            if case .text(let text, let style) = trimmed.first {
                let value = String(text.drop(while: { $0 == " " || $0 == "\t" }))
                if value.isEmpty { trimmed.removeFirst() }
                else { trimmed[0] = .text(value, style: style) }
            }
            if case .text(let text, let style) = trimmed.last {
                let value = String(text.reversed().drop(while: { $0 == " " || $0 == "\t" }).reversed())
                if value.isEmpty { trimmed.removeLast() }
                else { trimmed[trimmed.count - 1] = .text(value, style: style) }
            }
            self.inlines = trimmed
        } else {
            self.inlines = inlines
        }
    }
}

public struct MarkdownDocument: Equatable, Sendable {
    public let blocks: [MarkdownBlock]
    /// Retain the exact source on reading. A newly constructed document
    /// represents edited content and serializes the modified structure.
    public let originalSource: String?

    public init(blocks: [MarkdownBlock], originalSource: String? = nil) {
        self.blocks = blocks
        self.originalSource = originalSource
    }

    public var html: String {
        MarkdownHTMLRenderer.render(self)
    }

    public var markdown: String {
        originalSource ?? Self.renderBlocks(blocks, loose: true)
    }

    private static func renderBlocks(_ blocks: [MarkdownBlock], loose: Bool) -> String {
        var result = ""
        var previousList: Bool?
        var alternate = false
        for block in blocks {
            if !result.isEmpty {
                if !loose { result += "\n" }
                else { result += "\n\n" }
            }
            if case .list(let list) = block.kind {
                // Adjacent lists with the same type must stay distinct after
                // editing; blank lines alone would merge them into a loose list.
                alternate = previousList == list.ordered ? !alternate : false
                previousList = list.ordered
                result += renderList(list, alternate: alternate)
            } else {
                previousList = nil
                // Inside tight lists a dash rule immediately after text
                // would be interpreted as a Setext heading.
                result += !loose && block.kind == .thematicBreak ? "***" : renderMarkdown(block)
            }
        }
        return result
    }

    private static func renderMarkdown(_ block: MarkdownBlock) -> String {
        if case .list(let list) = block.kind { return renderList(list) }
        if case .blockquote(let blocks) = block.kind {
            return renderBlocks(blocks, loose: true).split(separator: "\n", omittingEmptySubsequences: false)
                .map { $0.isEmpty ? ">" : "> " + $0 }.joined(separator: "\n")
        }
        if case .thematicBreak = block.kind { return "---" }
        if case .footnoteDefinition(_, _, let source) = block.kind { return source }
        if case .referenceDefinition(_, _, let source) = block.kind { return source }
        if case .codeBlock(let language, let text) = block.kind { return MarkdownCode.fencedMarkdown(text, language: language) }
        if case .table(let table) = block.kind {
            func row(_ cells: [String]) -> String { "| " + cells.joined(separator: " | ") + " |" }
            var rows = table.rows.map { cells in
                var content = cells.map { renderInlines($0, insideTable: true).replacingNewlinesWithSpaces }
                // A literal row of dashes must not become an alignment/header delimiter.
                if !content.isEmpty, content.allSatisfy({ MarkdownTableSyntax.alignment($0) != nil }) {
                    content[0] = "\\" + content[0]
                }
                return row(content)
            }
            if table.header || table.alignments.contains(where: { $0 != .none }) {
                rows.insert(row(table.alignments.map { $0.marker }), at: table.header && !rows.isEmpty ? 1 : 0)
            }
            return rows.joined(separator: "\n")
        }
        let result = renderInlines(block.inlines)
        switch block.kind {
        case .paragraph:
            return protectBlockSyntax(result)
        case .list, .blockquote, .thematicBreak, .codeBlock, .table, .footnoteDefinition, .referenceDefinition:
            return "" // handled above
        case .heading(let level):
            if level <= 2, result.contains("\n") {
                return protectBlockSyntax(result) + "\n" + (level == 1 ? "===" : "---")
            }
            // ATX headings are confined to a single line; a trailing hash run
            // is literal content in the model, not an optional closing marker.
            var title = result.replacingNewlinesWithSpaces
            if let last = title.lastIndex(where: { $0 != "#" }), title.last == "#", title[last].isWhitespace {
                title.insert("\\", at: title.index(after: last))
            } else if !title.isEmpty, title.allSatisfy({ $0 == "#" }) {
                title.insert("\\", at: title.startIndex)
            }
            return String(repeating: "#", count: level) + (title.isEmpty ? "" : " " + title)
        }
    }

    private static func renderInlines(_ inlines: [MarkdownInline], insideLink: Bool = false, insideTable: Bool = false) -> String {
        var result = ""
        var nesting = InlineNesting()
        var ends: [MarkdownStyle: Int] = [:]
        for (index, inline) in inlines.enumerated() {
            // If several formats start together, put the longer-lived one
            // outside. This avoids needless closing/reopening in Markdown.
            for format in MarkdownStyle.ordered where inline.style.contains(format) && (ends[format] ?? -1) < index {
                ends[format] = inlines[index...].firstIndex(where: { !$0.style.contains(format) }).map { $0 - 1 } ?? inlines.count - 1
            }
            let order = MarkdownStyle.ordered.sorted { (ends[$0] ?? -1) > (ends[$1] ?? -1) }
            result += nesting.transition(to: inline.style, order: order, open: { $0.marker }, close: { $0.marker })
            switch inline {
            case .text(let value, _):
                result += escapeMarkdown(value, protectURLs: !insideLink, escapePipes: insideTable)
            case .code(let text, _):
                result += MarkdownCode.inlineMarkdown(text)
            case .footnoteReference(let label, _):
                result += "[^" + label + "]"
            case .referenceLink(let id, let suffix, let label, _):
                let markup = renderInlines(label.map { $0.removing(inline.style) }, insideLink: true, insideTable: insideTable)
                result += "[" + markup + "]" + MarkdownReferenceSyntax.suffix(identifier: id, original: suffix, renderedLabel: markup)
            case .referenceImage(let id, let suffix, let raw, _, _):
                result += "![" + raw + "]" + MarkdownReferenceSyntax.suffix(identifier: id, original: suffix, renderedLabel: raw)
            case .hardBreak:
                result += "  \n"
            case .softBreak:
                result += "\n"
            case .link(let destination, let title, let label):
                let text = renderInlines(label.map { $0.removing(inline.style) }, insideLink: true, insideTable: insideTable)
                guard MarkdownURL.isSafe(destination) else { result += text; continue }
                result += "[" + text + "](" + renderDestination(destination, title: title, insideTable: insideTable) + ")"
            case .image(let destination, let title, let alt, _):
                let text = escapeMarkdown(alt, protectURLs: false, escapePipes: insideTable)
                if MarkdownURL.isSafeImage(destination) {
                    result += "![" + text + "](" + renderDestination(destination, title: title, insideTable: insideTable) + ")"
                } else { result += text }
            }
        }
        result += nesting.transition(to: [], open: { $0.marker }, close: { $0.marker })
        return result
    }

    private static func renderDestination(_ destination: String, title: String?, insideTable: Bool) -> String {
        let url = destination.map { (["(", ")", "<", ">"].contains($0) || insideTable && $0 == "|") ? "\\" + String($0) : String($0) }.joined()
        let suffix = title.map { " \"" + $0.map { $0 == "\\" || $0 == "\"" || insideTable && $0 == "|" ? "\\" + String($0) : String($0) }.joined() + "\"" } ?? ""
        return url + suffix
    }

    private static func renderList(_ list: MarkdownList, alternate: Bool = false) -> String {
        list.items.enumerated().map { index, item in
            let marker = list.ordered ? "\(min(999_999_999, list.start + index))" + (alternate ? ") " : ". ") : (alternate ? "+ " : "- ")
            let indent = String(repeating: " ", count: marker.count)
            var body = renderBlocks(item.blocks, loose: list.loose)
            if let checked = item.checked {
                let separator: String
                if body.isEmpty { separator = "" }
                else if let first = item.blocks.first, first.kind != .paragraph { separator = "\n" }
                else { separator = " " }
                body = (checked ? "[x]" : "[ ]") + separator + body
            } else if body.hasPrefix("[ ]") || body.hasPrefix("[x]") || body.hasPrefix("[X]") {
                body = "\\" + body
            }
            if body.isEmpty { return String(marker.dropLast()) }
            let lines = body.split(separator: "\n", omittingEmptySubsequences: false)
            return marker + lines[0] + lines.dropFirst().map { "\n" + ($0.isEmpty ? "" : indent + $0) }.joined()
        }.joined(separator: list.loose ? "\n\n" : "\n")
    }

    private static func protectBlockSyntax(_ text: String) -> String {
        text.split(separator: "\n", omittingEmptySubsequences: false).map { line in
            let start = line.firstIndex(where: { $0 != " " }) ?? line.endIndex
            guard start != line.endIndex, line.distance(from: line.startIndex, to: start) <= 3 else { return String(line) }
            let marker = line[start]
            if marker == ">" || marker == "|" { return String(line[..<start]) + "\\" + String(line[start...]) }
            if marker == "-", line[start...].filter({ $0 == "-" }).count >= 3,
               line[start...].allSatisfy({ $0 == "-" || $0 == " " || $0 == "\t" }) {
                return String(line[..<start]) + "\\" + String(line[start...])
            }
            if marker == "+" || marker == "-" {
                let next = line.index(after: start)
                if next == line.endIndex || line[next] == " " || line[next] == "\t" {
                    return String(line[..<start]) + "\\" + String(line[start...])
                }
            }
            if marker >= "0" && marker <= "9" {
                let digits = line[start...].prefix(while: { $0 >= "0" && $0 <= "9" })
                let end = digits.endIndex
                if digits.count <= 9, end < line.endIndex, line[end] == "." || line[end] == ")" {
                    let next = line.index(after: end)
                    if next == line.endIndex || line[next] == " " || line[next] == "\t" {
                        return String(line[..<end]) + "\\" + String(line[end...])
                    }
                }
            }
            guard marker == "#" || marker == "-" || marker == "=" else { return String(line) }
            let remainder = line[start...].drop(while: { $0 == marker })
            let count = line[start...].count - remainder.count
            let isHeading = marker == "#"
                ? count <= 6 && (remainder.isEmpty || remainder.first == " " || remainder.first == "\t")
                : remainder.allSatisfy({ $0 == " " || $0 == "\t" })
            return isHeading ? String(line[..<start]) + "\\" + String(line[start...]) : String(line)
        }.joined(separator: "\n")
    }

    private static func escapeMarkdown(_ text: String, protectURLs: Bool, escapePipes: Bool = false) -> String {
        var output = ""
        for index in text.indices {
            let character = text[index]
            if protectURLs, character == ":", text[index...].hasPrefix("://"),
               output.suffix(5).lowercased().hasSuffix("http") || output.suffix(5).lowercased().hasSuffix("https") {
                output += "\\"
            }
            if (escapePipes && character == "|") || character == "\\" || character == "*" || character == "_" || character == "~" || character == "[" || character == "]" || character == "`" { output += "\\" }
            output.append(character)
        }
        return output
    }
}

private extension String {
    var replacingNewlinesWithSpaces: String {
        String(map { $0 == "\n" ? " " : $0 })
    }
}
