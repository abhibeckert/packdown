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
        paragraphs.map { "<p>" + Self.render($0, html: true) + "</p>" }.joined(separator: "\n")
    }

    public var markdown: String {
        originalSource ?? paragraphs.map { Self.render($0, html: false) }.joined(separator: "\n\n")
    }

    private static func render(_ paragraph: MarkdownParagraph, html: Bool) -> String {
        var result = ""
        var bold = false
        for inline in paragraph.inlines {
            if inline.isBold != bold {
                result += html ? (bold ? "</strong>" : "<strong>") : "**"
                bold = inline.isBold
            }
            switch inline {
            case .text(let value, _):
                result += html ? escapeHTML(value) : escapeMarkdown(value)
            case .hardBreak:
                result += html ? "<br>" : "  \n"
            case .softBreak:
                result += html ? " " : "\n"
            }
        }
        if bold { result += html ? "</strong>" : "**" }
        return result
    }

    private static func escapeHTML(_ text: String) -> String {
        var output = ""
        for character in text {
            switch character {
            case "&": output += "&amp;"
            case "<": output += "&lt;"
            case ">": output += "&gt;"
            case "\"": output += "&quot;"
            case "'": output += "&#39;"
            default: output.append(character)
            }
        }
        return output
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

public enum MarkdownParser {
    /// Scope intentionally limited to paragraphs, breaks, and paired strong
    /// delimiters. Unknown Markdown stays literal; no HTML is ever trusted.
    /// This is a vertical-slice parser, not a full CommonMark implementation.
    public static func parse(_ source: String) -> MarkdownDocument {
        var paragraphs: [MarkdownParagraph] = []
        var lines: [String] = []
        for raw in source.split(omittingEmptySubsequences: false, whereSeparator: { $0 == "\n" || $0 == "\r" || $0 == "\r\n" }) {
            if raw.allSatisfy({ $0 == " " || $0 == "\t" }) {
                if !lines.isEmpty {
                    paragraphs.append(parseParagraph(lines.joined(separator: "\n")))
                    lines.removeAll(keepingCapacity: true)
                }
            } else {
                lines.append(String(raw))
            }
        }
        if !lines.isEmpty { paragraphs.append(parseParagraph(lines.joined(separator: "\n"))) }
        return MarkdownDocument(paragraphs: paragraphs, originalSource: source)
    }

    private static func parseParagraph(_ source: String) -> MarkdownParagraph {
        let chars = Array(source)
        var inlines: [MarkdownInline] = []
        var buffer = ""
        var bold = false
        var closeAt: Int?
        var index = 0
        func flush() {
            if !buffer.isEmpty { inlines.append(.text(buffer, bold: bold)); buffer = "" }
        }
        func delimiter(at i: Int) -> Bool {
            guard i + 1 < chars.count else { return false }
            return (chars[i] == "*" || chars[i] == "_") && chars[i + 1] == chars[i] &&
                (i == 0 || chars[i - 1] != chars[i]) &&
                (i + 2 == chars.count || chars[i + 2] != chars[i])
        }
        while index < chars.count {
            let char = chars[index]
            if char == "\\", index + 1 < chars.count {
                let next = chars[index + 1]
                if next == "\n" {
                    flush(); inlines.append(.hardBreak(bold: bold)); index += 2; continue
                }
                if next == "*" || next == "_" || next == "\\" {
                    buffer.append(next); index += 2; continue
                }
            }
            if index == closeAt {
                flush(); bold = false; closeAt = nil; index += 2; continue
            }
            if !bold && delimiter(at: index) && index + 2 < chars.count && !chars[index + 2].isWhitespace {
                var candidate = index + 2
                while candidate + 1 < chars.count {
                    if chars[candidate] == "\\" { candidate += 2; continue }
                    if delimiter(at: candidate), chars[candidate] == char,
                       candidate > index + 2, !chars[candidate - 1].isWhitespace {
                        flush(); bold = true; closeAt = candidate
                        index += 2; break
                    }
                    candidate += 1
                }
                if bold { continue }
            }
            if char == "\n" {
                let hard = buffer.hasSuffix("  ")
                if hard { while buffer.last == " " { buffer.removeLast() } }
                flush()
                inlines.append(hard ? .hardBreak(bold: bold) : .softBreak(bold: bold))
            } else {
                buffer.append(char)
            }
            index += 1
        }
        flush()
        return MarkdownParagraph(inlines)
    }
}
