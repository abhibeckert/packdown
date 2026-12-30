/// Render directly from the syntax stream without building a document, or
/// render an edited document using the same HTML writer.
public enum MarkdownHTMLRenderer {
    public static func render(_ source: String) -> String {
        var writer = Writer()
        var bold = false
        MarkdownParser.stream(source) { event in
            switch event.kind {
            case .beginParagraph: writer.beginParagraph()
            case .endParagraph: writer.endParagraph()
            case .beginStrong: bold = true
            case .endStrong: bold = false
            case .text(let value): writer.append(.text(value, bold: bold))
            case .hardBreak: writer.append(.hardBreak(bold: bold))
            case .softBreak: writer.append(.softBreak(bold: bold))
            }
            return true
        }
        return writer.output
    }

    public static func render(_ document: MarkdownDocument) -> String {
        var writer = Writer()
        for paragraph in document.paragraphs {
            writer.beginParagraph()
            for inline in paragraph.inlines { writer.append(inline) }
            writer.endParagraph()
        }
        return writer.output
    }

    private struct Writer {
        var output = ""
        var bold = false

        mutating func beginParagraph() {
            if !output.isEmpty { output += "\n" }
            output += "<p>"
        }

        mutating func endParagraph() {
            if bold { output += "</strong>"; bold = false }
            output += "</p>"
        }

        mutating func append(_ inline: MarkdownInline) {
            if inline.isBold != bold {
                output += bold ? "</strong>" : "<strong>"
                bold = inline.isBold
            }
            switch inline {
            case .text(let value, _):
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
            case .hardBreak: output += "<br>"
            case .softBreak: output += " "
            }
        }
    }
}
