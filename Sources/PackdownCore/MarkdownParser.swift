/// A syntax event with its range in the original source string. Paragraph
/// boundaries are zero-width; delimiter and break ranges include their syntax.
/// An ATX heading begins with beginHeading. A Setext heading begins provisionally
/// with beginParagraph and ends with endHeading when its underline is recognized.
/// Consumers may discard paragraph data as soon as its ending is known.
public struct MarkdownEvent: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case beginParagraph, endParagraph
        case beginHeading(level: Int), endHeading(level: Int)
        case beginList(ordered: Bool, start: Int), endList(loose: Bool)
        case beginListItem, endListItem
        case taskMarker(checked: Bool)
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
    private struct ListMarker {
        var marker: Character
        var ordered: Bool
        var start: Int
        var indent: Int
        var contentIndent: Int
        var markerStart: String.Index
        var contentStart: String.Index
        var empty: Bool
    }
    private struct ListFrame {
        var marker: Character
        var ordered: Bool
        var baseIndent: Int
        var contentIndent: Int
        var loose = false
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
        var lists: [ListFrame] = []
        var blankBeforeBlock = false
        var taskParagraph = false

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
        // Indentation is measured in columns. A tab advances to a four-column
        // stop; inline text and non-list indentation remain untouched.
        func indentation(_ start: String.Index, column: Int = 0, to requested: Int? = nil) -> (String.Index, Int) {
            var p = start, width = column
            while p < end && (requested == nil || width < requested!) {
                let char = source[p]
                guard char == " " || char == "\t" else { break }
                width += char == "\t" ? 4 - width % 4 : 1
                p = after(p)
            }
            return (p, width)
        }

        func listMarker(_ start: String.Index, column: Int = 0) -> ListMarker? {
            let (markerStart, indent) = indentation(start, column: column)
            guard markerStart < end else { return nil }
            var p = markerStart, number = 0, digits = 0
            let initial = source[p]
            let ordered = initial >= "0" && initial <= "9"
            if ordered {
                while p < end, source[p] >= "0", source[p] <= "9" {
                    digits += 1
                    guard digits <= 9, let digit = source[p].wholeNumberValue else { return nil }
                    number = number * 10 + digit
                    p = after(p)
                }
                guard p < end, source[p] == "." || source[p] == ")" else { return nil }
            } else {
                guard initial == "-" || initial == "+" || initial == "*" else { return nil }
            }
            let marker = source[p]
            p = after(p)
            guard p == end || source[p] == " " || source[p] == "\t" || isNewline(source[p]) else { return nil }
            // Leave thematic rules literal until the block-rule feature is
            // implemented. Three identical spaced bullets are not three lists.
            if !ordered && (marker == "-" || marker == "*") {
                var q = p, count = 1
                while q < end, source[q] == marker || source[q] == " " || source[q] == "\t" {
                    if source[q] == marker { count += 1 }
                    q = after(q)
                }
                if count >= 3 && (q == end || isNewline(source[q])) { return nil }
            }
            let markerEnd = indent + digits + 1
            let (afterPadding, paddingEnd) = indentation(p, column: markerEnd)
            let empty = afterPadding == end || isNewline(source[afterPadding])
            let contentIndent = empty || paddingEnd - markerEnd > 4 ? markerEnd + 1 : paddingEnd
            let contentStart = empty ? afterPadding :
                (paddingEnd - markerEnd > 4 ? after(p) : afterPadding)
            return ListMarker(marker: marker, ordered: ordered, start: ordered ? number : 1,
                              indent: indent, contentIndent: contentIndent, markerStart: markerStart,
                              contentStart: contentStart, empty: empty)
        }

        func fittingMarker(_ marker: ListMarker) -> Bool {
            if lists.isEmpty { return marker.indent <= 3 }
            for frame in lists.reversed() {
                if marker.indent >= frame.contentIndent {
                    return marker.indent <= frame.contentIndent + 3
                }
                if marker.indent >= frame.baseIndent && marker.indent <= frame.baseIndent + 3 { return true }
            }
            return marker.indent <= 3
        }

        func listInterrupts(_ start: String.Index) -> Bool {
            guard let marker = listMarker(start), fittingMarker(marker) else { return false }
            return !lists.isEmpty || (!marker.empty && (!marker.ordered || marker.start == 1))
        }

        func contentStart(_ start: String.Index) -> String.Index {
            guard let frame = lists.last else { return start }
            let (content, width) = indentation(start, to: frame.contentIndent)
            return width >= frame.contentIndent ? content : start
        }

        func underline(_ start: String.Index) -> (level: Int, lineEnd: String.Index, following: String.Index)? {
            // A sibling empty list marker is not a Setext underline.
            if !lists.isEmpty && contentStart(start) == start { return nil }
            return setextUnderline(contentStart(start))
        }

        func continuation(_ start: String.Index) -> Bool {
            nonblank(start) && underline(start) == nil && atxOpening(contentStart(start)) == nil && !listInterrupts(start)
        }

        func closeList(_ at: String.Index) -> Bool {
            let frame = lists.removeLast()
            return emit(.endListItem, at, at) && emit(.endList(loose: frame.loose), at, at)
        }

        func beginList(_ marker: ListMarker, base: Int, at: String.Index) -> Bool {
            lists.append(ListFrame(marker: marker.marker, ordered: marker.ordered, baseIndent: base,
                                   contentIndent: marker.contentIndent))
            return emit(.beginList(ordered: marker.ordered, start: marker.start), at, at)
                && emit(.beginListItem, marker.markerStart, marker.contentStart)
        }

        // Reconcile the open lists before starting the next block, not before
        // scanning the whole list. An item/heading consumer can cancel at once.
        func startBlock(_ raw: String.Index) -> (String.Index, Bool)? {
            taskParagraph = false
            var position = raw
            var column = 0
            var emptyItem = false
            var first = true
            while true {
                let candidate = listMarker(position, column: column)
                let (_, indent) = indentation(position, column: column)
                var opened = false
                while let frame = lists.last {
                    if let marker = candidate, marker.indent >= frame.contentIndent,
                       marker.indent <= frame.contentIndent + 3 {
                        if blankBeforeBlock { lists[lists.count-1].loose = true }
                        guard beginList(marker, base: frame.contentIndent, at: position) else { return nil }
                        opened = true
                        break
                    }
                    if let marker = candidate, marker.indent < frame.contentIndent,
                       marker.indent >= frame.baseIndent, marker.indent <= frame.baseIndent + 3,
                       marker.marker == frame.marker, marker.ordered == frame.ordered {
                        if blankBeforeBlock { lists[lists.count-1].loose = true }
                        guard emit(.endListItem, position, position), emit(.beginListItem, marker.markerStart, marker.contentStart) else { return nil }
                        lists[lists.count-1].contentIndent = marker.contentIndent
                        opened = true
                        break
                    }
                    if indent >= frame.contentIndent {
                        if blankBeforeBlock { lists[lists.count-1].loose = true }
                        blankBeforeBlock = false
                        return (first ? contentStart(position) : position, false)
                    }
                    guard closeList(position) else { return nil }
                }
                if !opened, lists.isEmpty, let marker = candidate, marker.indent <= 3 {
                    guard beginList(marker, base: 0, at: position) else { return nil }
                    opened = true
                }
                if opened, let marker = candidate {
                    blankBeforeBlock = false
                    position = marker.contentStart
                    column = marker.contentIndent
                    first = false
                    emptyItem = marker.empty
                    if emptyItem { return (position, true) }
                    // A task marker belongs to the initial paragraph, not
                    // to the indentation of the enclosing list.
                    if position < end, source[position] == "[" {
                        let state = after(position)
                        if state < end, [" ", "\t", "x", "X"].contains(source[state]) {
                            let close = after(state)
                            if close < end, source[close] == "]" {
                                let finish = after(close)
                                if finish == end || isNewline(source[finish]) || source[finish] == " " || source[finish] == "\t" {
                                    guard emit(.taskMarker(checked: source[state] == "x" || source[state] == "X"), position, finish) else { return nil }
                                    position = indentation(finish).0
                                    taskParagraph = true
                                    return (position, position == end || isNewline(source[position]))
                                }
                            }
                        }
                    }
                    // Compact nesting such as "- - item" uses the same rule
                    // as a nested marker on the next, indented line.
                    if listMarker(position, column: column) != nil { continue }
                    return (position, false)
                }
                blankBeforeBlock = false
                return (position, emptyItem)
            }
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
                if isNewline(char) {
                    if !continuation(next) { break }
                    prior = char; p = contentStart(next); continue
                }
                if char == "\\", next < limit {
                    let escaped = source[next]
                    if isNewline(escaped), !continuation(after(next)) { break }
                    prior = escaped
                    p = isNewline(escaped) ? contentStart(after(next)) : after(next)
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
        while index < end || paragraph || !lists.isEmpty {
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
                if paragraph {
                    appendSpaces(until: end)
                    guard flush(end), emit(.endParagraph, end, end) else { return false }
                }
                while !lists.isEmpty { guard closeList(end) else { return false } }
                break
            }
            if !paragraph {
                guard nonblank(index) else {
                    blankBeforeBlock = !lists.isEmpty
                    while index < end {
                        let char = source[index]
                        index = after(index)
                        if isNewline(char) { break }
                    }
                    continue
                }
                guard let (start, emptyItem) = startBlock(index) else { return false }
                index = start
                if emptyItem {
                    if index < end, isNewline(source[index]) { index = after(index) }
                    continue
                }
                paragraph = true
                inlinePlan = nil
                previous = nil
                textStart = index
                if !taskParagraph, let opening = atxOpening(index) {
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
                if !taskParagraph, let underline = underline(next) {
                    appendSpaces(until: index)
                    guard flush(index), emit(.endHeading(level: underline.level), index, underline.lineEnd) else { return false }
                    paragraph = false
                    index = underline.following
                    continue
                }
                if !continuation(next) {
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
                let following = contentStart(next)
                guard flush(breakStart), emit(hard ? .hardBreak : .softBreak, breakStart, following) else { return false }
                textStart = following
                previous = char
                index = following
                continue
            }

            if char == "\\", next < limit {
                let escaped = source[next]
                let finish = after(next)
                if isNewline(escaped), continuation(finish) {
                    appendSpaces(until: index)
                    let following = contentStart(finish)
                    guard flush(index), emit(.hardBreak, index, following) else { return false }
                    textStart = following
                    previous = escaped
                    index = following
                    continue
                }
                if escaped == "*" || escaped == "_" || escaped == "\\" || escaped == "#" || escaped == "-" || escaped == "=" || escaped == "~" || escaped == "+" || escaped == "." || escaped == ")" || escaped == "[" || escaped == "]" {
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
    private struct ListFrame {
        var ordered: Bool
        var start: Int
        var items: [MarkdownListItem] = []
        var item: [MarkdownBlock] = []
        var checked: Bool?
    }
    static func build(_ source: String) -> MarkdownDocument {
        var blocks: [MarkdownBlock] = []
        var lists: [ListFrame] = []
        func append(_ block: MarkdownBlock) {
            if lists.isEmpty { blocks.append(block) }
            else { lists[lists.count - 1].item.append(block) }
        }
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
            case .beginParagraph, .beginHeading, .beginListItem: break
            case .beginList(let ordered, let start): lists.append(ListFrame(ordered: ordered, start: start))
            case .taskMarker(let checked):
                lists[lists.count - 1].checked = checked
            case .endListItem:
                let item = lists[lists.count - 1].item
                let checked = lists[lists.count - 1].checked
                lists[lists.count - 1].items.append(MarkdownListItem(item, checked: checked))
                lists[lists.count - 1].item = []
                lists[lists.count - 1].checked = nil
            case .endList(let loose):
                let list = lists.removeLast()
                append(MarkdownBlock([], kind: .list(MarkdownList(ordered: list.ordered, start: list.start, loose: loose, items: list.items))))
            case .endParagraph:
                flush()
                append(MarkdownBlock(inlines))
                inlines = []
            case .endHeading(let level):
                flush()
                append(MarkdownBlock(inlines, kind: .heading(level)))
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
