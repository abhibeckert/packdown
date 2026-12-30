/// Render directly from the syntax stream without building a document, or
/// render an edited document using the same HTML writer.
public enum MarkdownHTMLRenderer {
    public static func render(_ source: String) -> String {
        var writer = Writer()
        var bold = false
        MarkdownParser.stream(source) { event in
            switch event.kind {
            case .beginParagraph, .beginHeading: break
            case .endParagraph: writer.endBlock(.paragraph)
            case .endHeading(let level): writer.endBlock(.heading(level))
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
        for block in document.blocks {
            for inline in block.inlines { writer.append(inline) }
            writer.endBlock(block.kind)
        }
        return writer.output
    }

    private struct Writer {
        var output = ""
        var content = ""
        var bold = false

        // A Setext underline resolves the tag only after the block's inlines.
        mutating func endBlock(_ kind: MarkdownBlock.Kind) {
            if bold { content += "</strong>"; bold = false }
            if !output.isEmpty { output += "\n" }
            let tag: String
            switch kind {
            case .paragraph: tag = "p"
            case .heading(let level):
                tag = "h\(level)"
                content = String(content.drop(while: { $0 == " " || $0 == "\t" }).reversed()
                    .drop(while: { $0 == " " || $0 == "\t" }).reversed())
            }
            output += "<" + tag + ">" + content + "</" + tag + ">"
            content = ""
        }

        mutating func append(_ inline: MarkdownInline) {
            if inline.isBold != bold {
                content += bold ? "</strong>" : "<strong>"
                bold = inline.isBold
            }
            switch inline {
            case .text(let value, _):
                for character in value {
                    switch character {
                    case "&": content += "&amp;"
                    case "<": content += "&lt;"
                    case ">": content += "&gt;"
                    case "\"": content += "&quot;"
                    case "'": content += "&#39;"
                    default: content.append(character)
                    }
                }
            case .hardBreak: content += "<br>"
            case .softBreak: content += " "
            }
        }
    }
}
