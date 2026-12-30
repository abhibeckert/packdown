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

    public var style: MarkdownStyle {
        switch self {
        case .text(_, let style), .hardBreak(let style), .softBreak(let style): style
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

public struct MarkdownBlock: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case paragraph
        case heading(Int)
    }

    public let kind: Kind
    public let inlines: [MarkdownInline]

    public init(_ inlines: [MarkdownInline], kind: Kind = .paragraph) {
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
        originalSource ?? blocks.map { Self.renderMarkdown($0) }.joined(separator: "\n\n")
    }

    private static func renderMarkdown(_ block: MarkdownBlock) -> String {
        var result = ""
        var nesting = InlineNesting()
        let inlines = block.inlines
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
                result += escapeMarkdown(value)
            case .hardBreak:
                result += "  \n"
            case .softBreak:
                result += "\n"
            }
        }
        result += nesting.transition(to: [], open: { $0.marker }, close: { $0.marker })
        switch block.kind {
        case .paragraph:
            return protectHeadings(result)
        case .heading(let level):
            if level <= 2, result.contains("\n") {
                return protectHeadings(result) + "\n" + (level == 1 ? "===" : "---")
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

    private static func protectHeadings(_ text: String) -> String {
        text.split(separator: "\n", omittingEmptySubsequences: false).map { line in
            let start = line.firstIndex(where: { $0 != " " }) ?? line.endIndex
            guard start != line.endIndex, line.distance(from: line.startIndex, to: start) <= 3 else { return String(line) }
            let marker = line[start]
            guard marker == "#" || marker == "-" || marker == "=" else { return String(line) }
            let remainder = line[start...].drop(while: { $0 == marker })
            let count = line[start...].count - remainder.count
            let isHeading = marker == "#"
                ? count <= 6 && (remainder.isEmpty || remainder.first == " " || remainder.first == "\t")
                : remainder.allSatisfy({ $0 == " " || $0 == "\t" })
            return isHeading ? String(line[..<start]) + "\\" + String(line[start...]) : String(line)
        }.joined(separator: "\n")
    }

    private static func escapeMarkdown(_ text: String) -> String {
        var output = ""
        for character in text {
            if character == "\\" || character == "*" || character == "_" || character == "~" { output += "\\" }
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
