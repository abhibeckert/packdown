/// A syntax event with its range in the original source string. Paragraph
/// boundaries are zero-width; delimiter and break ranges include their syntax.
/// An ATX heading begins with beginHeading. A Setext heading begins provisionally
/// with beginParagraph and ends with endHeading when its underline is recognized.
/// Consumers may discard paragraph data as soon as its ending is known.
public struct MarkdownEvent: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case beginParagraph, endParagraph
        case beginHeading(level: Int), endHeading(level: Int)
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
        var heading: (level: Int, contentEnd: String.Index, lineEnd: String.Index, following: String.Index)?
        var limit = end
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
        func skipIndent(_ start: String.Index) -> String.Index? {
            var p = start
            var spaces = 0
            while p < end, source[p] == " " {
                spaces += 1
                if spaces > 3 { return nil }
                p = after(p)
            }
            return p
        }
        func atxOpening(_ start: String.Index) -> (level: Int, contentStart: String.Index)? {
            guard var p = skipIndent(start), p < end, source[p] == "#" else { return nil }
            var level = 0
            while p < end, source[p] == "#" {
                level += 1
                if level > 6 { return nil }
                p = after(p)
            }
            guard p == end || isNewline(source[p]) || source[p] == " " || source[p] == "\t" else { return nil }
            while p < end, source[p] == " " || source[p] == "\t" { p = after(p) }
            return (level, p)
        }
        func atxEnding(_ start: String.Index) -> (contentEnd: String.Index, lineEnd: String.Index, following: String.Index) {
            var p = start
            var last = start
            var whitespaceStart: String.Index?
            var closingStart: String.Index?
            var previous: Character?
            while p < end, !isNewline(source[p]) {
                let char = source[p]
                if char == " " || char == "\t" {
                    if whitespaceStart == nil { whitespaceStart = p }
                } else {
                    if char == "#" {
                        if previous != "#" { closingStart = whitespaceStart ?? (p == start ? start : nil) }
                    } else { closingStart = nil }
                    whitespaceStart = nil
                    last = after(p)
                }
                previous = char
                p = after(p)
            }
            return (closingStart ?? last, p, p < end ? after(p) : p)
        }
        func setextUnderline(_ start: String.Index) -> (level: Int, lineEnd: String.Index, following: String.Index)? {
            guard var p = skipIndent(start), p < end else { return nil }
            let marker = source[p]
            guard marker == "=" || marker == "-" else { return nil }
            while p < end, source[p] == marker { p = after(p) }
            while p < end, source[p] == " " || source[p] == "\t" { p = after(p) }
            guard p == end || isNewline(source[p]) else { return nil }
            return (marker == "=" ? 1 : 2, p, p < end ? after(p) : p)
        }
        func continuation(_ start: String.Index) -> Bool {
            nonblank(start) && atxOpening(start) == nil && setextUnderline(start) == nil
        }
        // Read the preceding character only when testing a delimiter.
        func delimiter(_ i: String.Index, previous: Character?) -> String.Index? {
            let char = source[i]
            guard char == "*" || char == "_", previous != char else { return nil }
            let second = after(i)
            guard second < limit, source[second] == char else { return nil }
            let next = after(second)
            guard next == limit || source[next] != char else { return nil }
            return next
        }
        func closingDelimiter(from start: String.Index, marker: Character) -> String.Index? {
            var p = start
            var previous = marker
            while p < limit {
                let char = source[p]
                let next = after(p)
                if isNewline(char), !continuation(next) { break }
                if char == "\\", next < limit {
                    let escaped = source[next]
                    if isNewline(escaped), !continuation(after(next)) { break }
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
        while index < end || paragraph {
            if let active = heading, index == active.contentEnd {
                appendSpaces(until: index)
                guard flush(index), emit(.endHeading(level: active.level), index, active.lineEnd) else { return false }
                index = active.following
                heading = nil
                limit = end
                paragraph = false
                continue
            }
            if index == end {
                appendSpaces(until: end)
                guard flush(end), emit(.endParagraph, end, end) else { return false }
                break
            }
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
                if let opening = atxOpening(index) {
                    guard emit(.beginHeading(level: opening.level), index, opening.contentStart) else { return false }
                    let ending = atxEnding(opening.contentStart)
                    heading = (opening.level, ending.contentEnd, ending.lineEnd, ending.following)
                    limit = ending.contentEnd
                    index = opening.contentStart
                    textStart = index
                    continue
                }
                guard emit(.beginParagraph, index, index) else { return false }
            }

            let char = source[index]
            let next = after(index)
            if isNewline(char) {
                // A blank following line terminates the paragraph, rather than
                // introducing a soft/hard break.
                if let underline = setextUnderline(next) {
                    appendSpaces(until: index)
                    guard flush(index), emit(.endHeading(level: underline.level), index, underline.lineEnd) else { return false }
                    paragraph = false
                    index = underline.following
                    continue
                }
                if !nonblank(next) || atxOpening(next) != nil {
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

            if char == "\\", next < limit {
                let escaped = source[next]
                let finish = after(next)
                if isNewline(escaped), continuation(finish) {
                    appendSpaces(until: index)
                    guard flush(index), emit(.hardBreak, index, finish) else { return false }
                    textStart = finish
                    previous = escaped
                    index = finish
                    continue
                }
                if escaped == "*" || escaped == "_" || escaped == "\\" || escaped == "#" || escaped == "-" || escaped == "=" {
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
               finish < limit, !source[finish].isWhitespace {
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
        return true
    }
}

enum MarkdownDocumentBuilder {
    static func build(_ source: String) -> MarkdownDocument {
        var blocks: [MarkdownBlock] = []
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
            case .beginParagraph, .beginHeading: break
            case .endParagraph:
                flush()
                blocks.append(MarkdownBlock(inlines))
                inlines = []
            case .endHeading(let level):
                flush()
                blocks.append(MarkdownBlock(inlines, kind: .heading(level)))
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
        return MarkdownDocument(blocks: blocks, originalSource: source)
    }
}
