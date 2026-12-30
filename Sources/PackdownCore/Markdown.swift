/// Portable document model, independent of UI, Foundation and HTML.
public enum MarkdownInline: Equatable, Sendable {
    case text(String, bold: Bool)
    case hardBreak(bold: Bool)
    case softBreak(bold: Bool)

    public var isBold: Bool {
        switch self {
        case .text(_, let bold), .hardBreak(let bold), .softBreak(let bold): bold
        }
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
            if case .text(let text, let bold) = trimmed.first {
                let value = String(text.drop(while: { $0 == " " || $0 == "\t" }))
                if value.isEmpty { trimmed.removeFirst() }
                else { trimmed[0] = .text(value, bold: bold) }
            }
            if case .text(let text, let bold) = trimmed.last {
                let value = String(text.reversed().drop(while: { $0 == " " || $0 == "\t" }).reversed())
                if value.isEmpty { trimmed.removeLast() }
                else { trimmed[trimmed.count - 1] = .text(value, bold: bold) }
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
        var bold = false
        for inline in block.inlines {
            if inline.isBold != bold {
                result += "**"
                bold = inline.isBold
            }
            switch inline {
            case .text(let value, _):
                result += escapeMarkdown(value)
            case .hardBreak:
                result += "  \n"
            case .softBreak:
                result += "\n"
            }
        }
        if bold { result += "**" }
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
            if character == "\\" || character == "*" || character == "_" { output += "\\" }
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
