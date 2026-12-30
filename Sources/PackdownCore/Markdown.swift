/// Minimum viable Packdown Markdown dialect. The document is independent of
/// HTML, browser APIs, Foundation and any platform text editor.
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

public struct MarkdownParagraph: Equatable, Sendable {
    public let inlines: [MarkdownInline]

    public init(_ inlines: [MarkdownInline]) {
        self.inlines = inlines
    }
}

public struct MarkdownDocument: Equatable, Sendable {
    public let paragraphs: [MarkdownParagraph]
    /// Retain the exact source on reading. A newly constructed document
    /// represents edited content and serializes the modified structure.
    public let originalSource: String?

    public init(paragraphs: [MarkdownParagraph], originalSource: String? = nil) {
        self.paragraphs = paragraphs
        self.originalSource = originalSource
    }

    public var html: String {
        MarkdownHTMLRenderer.render(self)
    }

    public var markdown: String {
        originalSource ?? paragraphs.map { Self.renderMarkdown($0) }.joined(separator: "\n\n")
    }

    private static func renderMarkdown(_ paragraph: MarkdownParagraph) -> String {
        var result = ""
        var bold = false
        for inline in paragraph.inlines {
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
        return result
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
