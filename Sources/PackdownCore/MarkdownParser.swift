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
        case beginEmphasis, endEmphasis
        case beginStrikethrough, endStrikethrough
        case text(String)
        case hardBreak, softBreak
    }

    public let kind: Kind
    public let range: Range<String.Index>
}

public enum MarkdownParser {
    private struct Opening {
        var marker: Character
        var positions: [String.Index]
    }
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
        var inlinePlan: [String.Index: (MarkdownEvent.Kind, String.Index)]?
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
        // Resolve delimiter pairs only within the current block, and only
        // after the first potential opener. Plain text still streams in
        // bounded chunks, and a consumer can stop before any lookahead.
        func formattingPlan(from start: String.Index, previous: Character?) -> [String.Index: (MarkdownEvent.Kind, String.Index)] {
            var pending: [Opening] = []
            var counts: [Character: Int] = [:]
            var events: [String.Index: (MarkdownEvent.Kind, String.Index)] = [:]
            var p = start
            var prior = previous
            func pop() -> Opening {
                let item = pending.removeLast()
                counts[item.marker, default: 0] -= 1
                return item
            }
            while p < limit {
                let char = source[p]
                let next = after(p)
                if isNewline(char), !continuation(next) { break }
                if char == "\\", next < limit {
                    let escaped = source[next]
                    if isNewline(escaped), !continuation(after(next)) { break }
                    prior = escaped
                    p = after(next)
                    continue
                }
                guard (char == "*" || char == "_" || char == "~"), prior != char else {
                    prior = char; p = next; continue
                }
                var positions = [p]
                var finish = next
                while finish < limit, source[finish] == char {
                    if positions.count < 7 { positions.append(finish) }
                    finish = after(finish)
                }
                positions.append(finish)
                let length = positions.count - 1
                let following = finish < limit ? source[finish] : nil
                let valid = char == "~" ? length == 2 : length <= 3 ||
                    (length <= 6 && counts[char, default: 0] > 0)
                let intraword = char == "_" && prior?.isLetter == true && following?.isLetter == true
                let canClose = valid && !intraword && prior != nil && prior?.isWhitespace == false
                let canOpen = valid && !intraword && following != nil && following?.isWhitespace == false
                var consumed = 0
                if canClose {
                    while consumed < length, counts[char, default: 0] > 0 {
                        guard let candidate = pending.lastIndex(where: { $0.marker == char }) else { break }
                        let available = pending[candidate].positions.count - 1
                        // A one/two-marker run that can open as well as close
                        // starts nested emphasis rather than stealing the
                        // outer delimiter (the common rule-of-three case).
                        if canOpen, char != "~", available + length - consumed == 3 { break }
                        while pending.count - 1 > candidate { _ = pop() }
                        var opening = pop()
                        let amount = char == "~" ? 2 : min(2, min(available, length - consumed))
                        let begin = available - amount
                        let style: (MarkdownEvent.Kind, MarkdownEvent.Kind) =
                            char == "~" ? (.beginStrikethrough, .endStrikethrough) :
                            amount == 2 ? (.beginStrong, .endStrong) : (.beginEmphasis, .endEmphasis)
                        events[opening.positions[begin]] = (style.0, opening.positions[available])
                        events[positions[consumed]] = (style.1, positions[consumed + amount])
                        consumed += amount
                        if begin > 0 {
                            opening.positions = Array(opening.positions.prefix(begin + 1))
                            pending.append(opening)
                            counts[char, default: 0] += 1
                        }
                    }
                }
                if canOpen, consumed < length, length - consumed <= 3 {
                    pending.append(Opening(marker: char, positions: Array(positions[consumed...])))
                    counts[char, default: 0] += 1
                }
                prior = char
                p = finish
            }
            return events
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
                inlinePlan = nil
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
                if escaped == "*" || escaped == "_" || escaped == "\\" || escaped == "#" || escaped == "-" || escaped == "=" || escaped == "~" {
                    appendSpaces(until: index)
                    buffer.append(escaped)
                    count += 1
                    previous = escaped
                    index = finish
                    if count >= 256, !flush(index) { return false }
                    continue
                }
            }

            if inlinePlan == nil, (char == "*" || char == "_" || char == "~"), previous != char {
                appendSpaces(until: index)
                guard flush(index) else { return false }
                inlinePlan = formattingPlan(from: index, previous: previous)
            }
            if let (kind, finish) = inlinePlan?[index] {
                appendSpaces(until: index)
                guard flush(index), emit(kind, index, finish) else { return false }
                textStart = finish
                previous = char
                index = finish
                continue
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
        var formats = ActiveFormats()
        var text = ""
        func flush() {
            if !text.isEmpty {
                inlines.append(.text(text, style: formats.style))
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
            case .beginStrong, .endStrong, .beginEmphasis, .endEmphasis, .beginStrikethrough, .endStrikethrough:
                flush()
                formats.apply(event.kind)
            case .text(let value): text += value
            case .hardBreak:
                flush()
                inlines.append(.hardBreak(style: formats.style))
            case .softBreak:
                flush()
                inlines.append(.softBreak(style: formats.style))
            }
            return true
        }
        return MarkdownDocument(blocks: blocks, originalSource: source)
    }
}

// Repeated nested delimiters can describe the same visual style. Count them
// independently so ending an inner span cannot cancel an outer one.
struct ActiveFormats {
    private var italic = 0
    private var bold = 0
    private var strike = 0
    var style: MarkdownStyle {
        var result: MarkdownStyle = []
        if italic > 0 { result.insert(.italic) }
        if bold > 0 { result.insert(.bold) }
        if strike > 0 { result.insert(.strikethrough) }
        return result
    }
    mutating func apply(_ event: MarkdownEvent.Kind) {
        switch event {
        case .beginStrong: bold += 1
        case .endStrong: bold -= 1
        case .beginEmphasis: italic += 1
        case .endEmphasis: italic -= 1
        case .beginStrikethrough: strike += 1
        case .endStrikethrough: strike -= 1
        default: break
        }
    }
}
