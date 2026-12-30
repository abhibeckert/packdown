/// A syntax event with its range in the original source string. Paragraph
/// boundaries are zero-width; delimiter and break ranges include their syntax.
public struct MarkdownEvent: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case beginParagraph, endParagraph
        case beginStrong, endStrong
        case text(String)
        case hardBreak, softBreak
    }

    public let kind: Kind
    public let range: Range<String.Index>
}

public enum MarkdownParser {
    /// Stream syntax in source order. Return false from the consumer to stop
    /// immediately; the result is true only if parsing reached the end.
    /// Text may arrive in multiple chunks. Only unresolved syntax requires
    /// lookahead (for example, a possible closing strong delimiter).
    @discardableResult
    public static func stream(_ source: String, _ consume: (MarkdownEvent) -> Bool) -> Bool {
        scan(source, consume)
    }

    /// Convenience consumer for editors that need an editable document.
    public static func parse(_ source: String) -> MarkdownDocument {
        MarkdownDocumentBuilder.build(source)
    }

    // A generic character collection also permits deterministic tests of how
    // much input is inspected before cancellation.
    static func scan<Source: Collection>(_ source: Source, _ consume: (MarkdownEvent) -> Bool) -> Bool
        where Source.Element == Character, Source.Index == String.Index {
        let end = source.endIndex
        var index = source.startIndex
        var paragraph = false
        var closeAt: String.Index?
        var failedMarkers: Set<Character> = []
        var textStart = index
        var buffer = ""
        var count = 0
        var pendingSpaces: String.Index?

        func emit(_ kind: MarkdownEvent.Kind, _ start: String.Index, _ finish: String.Index) -> Bool {
            consume(MarkdownEvent(kind: kind, range: start..<finish))
        }
        func isNewline(_ char: Character) -> Bool {
            char == "\n" || char == "\r" || char == "\r\n"
        }
        func after(_ i: String.Index) -> String.Index { source.index(after: i) }
        func nonblank(_ i: String.Index) -> Bool {
            var p = i
            while p < end {
                let char = source[p]
                if char != " " && char != "\t" { return !isNewline(char) }
                p = after(p)
            }
            return false
        }
        // Read the preceding character only when testing a delimiter.
        func delimiter(_ i: String.Index, previous: Character?) -> String.Index? {
            let char = source[i]
            guard char == "*" || char == "_", previous != char else { return nil }
            let second = after(i)
            guard second < end, source[second] == char else { return nil }
            let next = after(second)
            guard next == end || source[next] != char else { return nil }
            return next
        }
        func closingDelimiter(from start: String.Index, marker: Character) -> String.Index? {
            var p = start
            var previous = marker
            while p < end {
                let char = source[p]
                let next = after(p)
                if isNewline(char), !nonblank(next) { break }
                if char == "\\", next < end {
                    let escaped = source[next]
                    if isNewline(escaped), !nonblank(after(next)) { break }
                    previous = escaped
                    p = after(next)
                    continue
                }
                if p != start, char == marker, !previous.isWhitespace,
                   delimiter(p, previous: previous) != nil { return p }
                previous = char
                p = next
            }
            return nil
        }

        func flush(_ finish: String.Index) -> Bool {
            guard !buffer.isEmpty else { textStart = finish; count = 0; return true }
            let value = buffer
            buffer = ""
            count = 0
            let start = textStart
            textStart = finish
            return emit(.text(value), start, finish)
        }
        func appendSpaces(until finish: String.Index) {
            if let start = pendingSpaces {
                buffer.append(contentsOf: source[start..<finish])
                pendingSpaces = nil
            }
        }

        var previous: Character?
        while index < end {
            if !paragraph {
                guard nonblank(index) else {
                    while index < end {
                        let char = source[index]
                        index = after(index)
                        if isNewline(char) { break }
                    }
                    continue
                }
                paragraph = true
                failedMarkers.removeAll(keepingCapacity: true)
                previous = nil
                textStart = index
                guard emit(.beginParagraph, index, index) else { return false }
            }

            let char = source[index]
            let next = after(index)
            if isNewline(char) {
                // A blank following line terminates the paragraph, rather than
                // introducing a soft/hard break.
                if !nonblank(next) {
                    appendSpaces(until: index)
                    guard flush(index), emit(.endParagraph, index, index) else { return false }
                    paragraph = false
                    index = next
                    continue
                }
                var breakStart = index
                var hard = false
                if let start = pendingSpaces {
                    hard = after(start) != index
                    if hard {
                        breakStart = start
                        pendingSpaces = nil
                    } else {
                        appendSpaces(until: index)
                    }
                }
                guard flush(breakStart), emit(hard ? .hardBreak : .softBreak, breakStart, next) else { return false }
                textStart = next
                previous = char
                index = next
                continue
            }

            if char == "\\", next < end {
                let escaped = source[next]
                let finish = after(next)
                if isNewline(escaped), nonblank(finish) {
                    appendSpaces(until: index)
                    guard flush(index), emit(.hardBreak, index, finish) else { return false }
                    textStart = finish
                    previous = escaped
                    index = finish
                    continue
                }
                if escaped == "*" || escaped == "_" || escaped == "\\" {
                    appendSpaces(until: index)
                    buffer.append(escaped)
                    count += 1
                    previous = escaped
                    index = finish
                    if count >= 256, !flush(index) { return false }
                    continue
                }
            }

            if index == closeAt {
                appendSpaces(until: index)
                let finish = after(next)
                guard flush(index), emit(.endStrong, index, finish) else { return false }
                closeAt = nil
                textStart = finish
                previous = char
                index = finish
                continue
            }
            if closeAt == nil, (char == "*" || char == "_"), !failedMarkers.contains(char),
               let finish = delimiter(index, previous: previous),
               finish < end, !source[finish].isWhitespace {
                appendSpaces(until: index)
                // Deliver resolved text before searching an unresolved pair.
                guard flush(index) else { return false }
                if let closing = closingDelimiter(from: finish, marker: char) {
                    guard emit(.beginStrong, index, finish) else { return false }
                    closeAt = closing
                    textStart = finish
                    previous = char
                    index = finish
                    continue
                }
                // A complete unsuccessful search has ruled out later closing
                // delimiters of this kind in the same paragraph.
                failedMarkers.insert(char)
            }

            if char == " " {
                if pendingSpaces == nil { pendingSpaces = index }
            } else {
                appendSpaces(until: index)
                buffer.append(char)
                count += 1
            }
            previous = char
            index = next
            if count >= 256, pendingSpaces == nil, !flush(index) { return false }
        }
        if paragraph {
            appendSpaces(until: end)
            guard flush(end), emit(.endParagraph, end, end) else { return false }
        }
        return true
    }
}

enum MarkdownDocumentBuilder {
    static func build(_ source: String) -> MarkdownDocument {
        var paragraphs: [MarkdownParagraph] = []
        var inlines: [MarkdownInline] = []
        var bold = false
        var text = ""
        func flush() {
            if !text.isEmpty {
                inlines.append(.text(text, bold: bold))
                text = ""
            }
        }
        MarkdownParser.stream(source) { event in
            switch event.kind {
            case .beginParagraph: break
            case .endParagraph:
                flush()
                paragraphs.append(MarkdownParagraph(inlines))
                inlines = []
            case .beginStrong:
                flush()
                bold = true
            case .endStrong:
                flush()
                bold = false
            case .text(let value): text += value
            case .hardBreak:
                flush()
                inlines.append(.hardBreak(bold: bold))
            case .softBreak:
                flush()
                inlines.append(.softBreak(bold: bold))
            }
            return true
        }
        return MarkdownDocument(paragraphs: paragraphs, originalSource: source)
    }
}
