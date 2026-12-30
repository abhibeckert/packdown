/// Render directly from the syntax stream without building a document, or
/// render an edited document using the same HTML writer.
public enum MarkdownHTMLRenderer {
    public static func render(_ source: String) -> String {
        var writer = Writer()
        var formats = ActiveFormats()
        MarkdownParser.stream(source) { event in
            switch event.kind {
            case .beginParagraph, .beginHeading: break
            case .endParagraph: writer.endBlock(.paragraph)
            case .endHeading(let level): writer.endBlock(.heading(level))
            case .beginStrong, .endStrong, .beginEmphasis, .endEmphasis, .beginStrikethrough, .endStrikethrough: formats.apply(event.kind)
            case .text(let value): writer.append(.text(value, style: formats.style))
            case .hardBreak: writer.append(.hardBreak(style: formats.style))
            case .softBreak: writer.append(.softBreak(style: formats.style))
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
        var nesting = InlineNesting()

        // A Setext underline resolves the tag only after the block's inlines.
        mutating func endBlock(_ kind: MarkdownBlock.Kind) {
            content += nesting.transition(to: [], open: { "<" + $0.htmlTag + ">" }, close: { "</" + $0.htmlTag + ">" })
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
            content += nesting.transition(to: inline.style, open: { "<" + $0.htmlTag + ">" }, close: { "</" + $0.htmlTag + ">" })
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
