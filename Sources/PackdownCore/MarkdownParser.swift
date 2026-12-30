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
        case beginBlockQuote, endBlockQuote, thematicBreak
        case beginStrong, endStrong
        case beginEmphasis, endEmphasis
        case beginStrikethrough, endStrikethrough
        case beginLink(destination: String, title: String?), endLink
        case beginReferenceLink(identifier: String, suffix: String, rawLabel: String), endReferenceLink
        case referenceImage(identifier: String, suffix: String, rawLabel: String, alt: String, labelRange: Range<String.Index>)
        case referenceDefinition(identifier: String, link: MarkdownLinkDefinition)
        case automaticLink(String)
        case inlineCode(String)
        /// An unresolved reference and a standalone top-level definition.
        case footnoteReference(label: String)
        case footnoteDefinition(label: String, body: String)
        case beginCodeBlock(language: String?), codeText(String), endCodeBlock
        case beginTable(header: Bool, alignments: [MarkdownTableAlignment]), endTable
        case beginTableRow, endTableRow, beginTableCell, endTableCell
        case image(destination: String, title: String?, alt: String, labelRange: Range<String.Index>)
        case text(String)
        case hardBreak, softBreak
    }

    public let kind: Kind
    public let range: Range<String.Index>

    public init(kind: Kind, range: Range<String.Index>) {
        self.kind = kind
        self.range = range
    }
}

public enum MarkdownParser {
    public struct Options: Sendable {
        /// Additional unordered bullets, recognized only when followed by a
        /// task marker. Defaults to the standard Markdown grammar.
        public var additionalTaskListMarkers: Set<Character>
        public init(additionalTaskListMarkers: Set<Character> = []) {
            self.additionalTaskListMarkers = additionalTaskListMarkers
        }
    }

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
        var isQuote: Bool { marker == ">" }
    }

    private struct Fence {
        let marker: Character
        let count: Int
        let indent: Int
        let language: String?
        let lineEnd: String.Index
        let following: String.Index
    }

    /// Stream syntax in source order. Return false from the consumer to stop
    /// immediately; the result is true only if parsing reached the end.
    /// Text may arrive in multiple chunks. Only unresolved syntax requires
    /// lookahead (for example, a possible closing strong delimiter).
    @discardableResult
    public static func stream(_ source: String, _ consume: (MarkdownEvent) -> Bool) -> Bool {
        stream(source, options: .init(), consume)
    }

    @discardableResult
    public static func stream(_ source: String, options: Options, _ consume: (MarkdownEvent) -> Bool) -> Bool {
        scan(source, options: options, consume)
    }

    /// Convenience consumer for editors that need an editable document.
    public static func parse(_ source: String) -> MarkdownDocument {
        MarkdownDocumentBuilder.build(source)
    }

    private static func plainLabel(_ text: String) -> String {
        var result = ""
        _ = scan(text, inlineOnly: true) { event in
            switch event.kind {
            case .text(let text), .automaticLink(let text), .inlineCode(let text): result += text
            case .image(_, _, let alt, _), .referenceImage(_, _, _, let alt, _): result += alt
            case .footnoteReference(let label): result += "[^" + label + "]"
            case .hardBreak, .softBreak: result += " "
            default: break
            }
            return true
        }
        return result
    }

    // A generic character collection also permits deterministic tests of how
    // much input is inspected before cancellation.
    static func scan<Source: Collection>(_ source: Source, inlineOnly: Bool = false,
                                         options: Options = .init(), _ consume: (MarkdownEvent) -> Bool) -> Bool
        where Source.Element == Character, Source.Index == String.Index {
        let end = source.endIndex
        var index = source.startIndex
        var paragraph = inlineOnly
        var heading: (level: Int, contentEnd: String.Index, lineEnd: String.Index, following: String.Index)?
        var limit = end
        var inlinePlan: [String.Index: (MarkdownEvent.Kind, String.Index)]?
        var textStart = index
        var buffer = ""
        var count = 0
        var pendingSpaces: String.Index?
        var containers: [ListFrame] = []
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
            let custom = !ordered && initial != "-" && initial != "+" && initial != "*"
                && options.additionalTaskListMarkers.contains(initial)
            if ordered {
                while p < end, source[p] >= "0", source[p] <= "9" {
                    digits += 1
                    guard digits <= 9, let digit = source[p].wholeNumberValue else { return nil }
                    number = number * 10 + digit
                    p = after(p)
                }
                guard p < end, source[p] == "." || source[p] == ")" else { return nil }
            } else {
                guard initial == "-" || initial == "+" || initial == "*" || custom else { return nil }
            }
            let marker = custom ? "-" : source[p]
            p = after(p)
            guard p == end || source[p] == " " || source[p] == "\t" || isNewline(source[p]) else { return nil }
            let markerEnd = indent + digits + 1
            let (afterPadding, paddingEnd) = indentation(p, column: markerEnd)
            let empty = afterPadding == end || isNewline(source[afterPadding])
            let contentIndent = empty || paddingEnd - markerEnd > 4 ? markerEnd + 1 : paddingEnd
            let contentStart = empty ? afterPadding :
                (paddingEnd - markerEnd > 4 ? after(p) : afterPadding)
            if custom && taskOpening(contentStart) == nil { return nil }
            return ListMarker(marker: marker, ordered: ordered, start: ordered ? number : 1,
                              indent: indent, contentIndent: contentIndent, markerStart: markerStart,
                              contentStart: contentStart, empty: empty)
        }

        func quoteOpening(_ start: String.Index) -> (marker: String.Index, content: String.Index)? {
            guard let marker = skipIndent(start), marker < end, source[marker] == ">" else { return nil }
            var content = after(marker)
            if content < end, source[content] == " " || source[content] == "\t" { content = after(content) }
            return (marker, content)
        }

        func thematicBreak(_ start: String.Index) -> (lineEnd: String.Index, following: String.Index)? {
            guard var p = skipIndent(start), p < end else { return nil }
            let marker = source[p]
            guard marker == "-" || marker == "*" || marker == "_" else { return nil }
            var count = 0
            while p < end, source[p] == marker || source[p] == " " || source[p] == "\t" {
                if source[p] == marker { count += 1 }
                p = after(p)
            }
            guard count >= 3, p == end || isNewline(source[p]) else { return nil }
            return (p, p < end ? after(p) : p)
        }

        func fenceOpening(_ start: String.Index) -> Fence? {
            guard let markerStart = skipIndent(start), markerStart < end else { return nil }
            let marker = source[markerStart]
            guard marker == "`" || marker == "~" else { return nil }
            var p = markerStart, count = 0
            while p < end, source[p] == marker { count += 1; p = after(p) }
            guard count >= 3 else { return nil }
            let infoStart = p
            while p < end, !isNewline(source[p]) {
                if marker == "`", source[p] == "`" { return nil }
                p = after(p)
            }
            let info = String(source[infoStart..<p]).split(whereSeparator: { $0.isWhitespace }).first.map(String.init)
            return Fence(marker: marker, count: count, indent: source.distance(from: start, to: markerStart),
                language: MarkdownCode.language(info), lineEnd: p, following: p < end ? after(p) : p)
        }

        func closingFence(_ start: String.Index, _ fence: Fence) -> (String.Index, String.Index)? {
            guard var p = skipIndent(start), p < end else { return nil }
            var count = 0
            while p < end, source[p] == fence.marker { p = after(p); count += 1 }
            guard count >= fence.count else { return nil }
            while p < end, source[p] == " " || source[p] == "\t" { p = after(p) }
            guard p == end || isNewline(source[p]) else { return nil }
            return (p, p < end ? after(p) : p)
        }

        // Code text is streamed in bounded chunks, without ordinary inline
        // recognition, until the closing fence or its parent container ends.
        func scanFence(_ fence: Fence, at start: String.Index) -> String.Index? {
            guard emit(.beginCodeBlock(language: fence.language), start, fence.lineEnd) else { return nil }
            var raw = fence.following
            while raw < end {
                let prefix = matchPrefix(raw)
                if prefix.matched != containers.count,
                   nonblank(prefix.position) || containers.dropFirst(prefix.matched).contains(where: { $0.isQuote }) {
                    return emit(.endCodeBlock, raw, raw) ? raw : nil
                }
                if let (lineEnd, following) = closingFence(prefix.position, fence) {
                    return emit(.endCodeBlock, prefix.position, lineEnd) ? following : nil
                }
                var p = prefix.position, indent = 0
                while p < end, indent < fence.indent, source[p] == " " { p = after(p); indent += 1 }
                var chunkStart = p, text = ""
                while p < end, !isNewline(source[p]) {
                    text.append(source[p]); p = after(p)
                    if text.utf8.count >= 256 {
                        guard emit(.codeText(text), chunkStart, p) else { return nil }
                        text = ""; chunkStart = p
                    }
                }
                if !text.isEmpty, !emit(.codeText(text), chunkStart, p) { return nil }
                let next = p < end ? after(p) : p
                guard emit(.codeText("\n"), p, next) else { return nil }
                raw = next
            }
            return emit(.endCodeBlock, end, end) ? end : nil
        }

        // Match only the current line's container prefix. A quote resets the
        // column count; list indentation is measured within that quote.
        func matchPrefix(_ raw: String.Index) -> (position: String.Index, column: Int, matched: Int) {
            var position = raw, column = 0, matched = 0
            for frame in containers {
                if frame.isQuote {
                    guard let quote = quoteOpening(position) else { break }
                    position = quote.content
                    column = 0
                } else {
                    let (next, width) = indentation(position, column: column, to: frame.contentIndent)
                    guard width >= frame.contentIndent else { break }
                    position = next
                    column = width
                }
                matched += 1
            }
            return (position, column, matched)
        }

        func scanTable(_ first: MarkdownTableSyntax.Row, at start: String.Index) -> String.Index? {
            func nextRow(_ position: String.Index) -> MarkdownTableSyntax.Row? {
                let prefix = matchPrefix(position)
                guard prefix.matched == containers.count else { return nil }
                return MarkdownTableSyntax.row(source, at: prefix.position)
            }
            var row = first, position = start, skip: String.Index?, header = false
            var alignments = Array(repeating: MarkdownTableAlignment.none, count: first.cells.count)
            if let second = nextRow(first.following) {
                if let leading = MarkdownTableSyntax.separator(source, first), leading.count == second.cells.count {
                    alignments = leading; row = second; position = matchPrefix(first.following).position
                } else if let separator = MarkdownTableSyntax.separator(source, second), separator.count == first.cells.count {
                    alignments = separator; header = true; skip = second.following
                }
            }
            guard emit(.beginTable(header: header, alignments: alignments), start, start) else { return nil }
            while true {
                guard emit(.beginTableRow, position, position) else { return nil }
                for cell in row.cells {
                    guard emit(.beginTableCell, cell.lowerBound, cell.lowerBound) else { return nil }
                    let value = String(source[cell])
                    // Inline scanning is confined to the cell. Rebase both event
                    // ranges and image-label ranges into the original input.
                    func rebase(_ range: Range<String.Index>) -> Range<String.Index> {
                        let lower = source.index(cell.lowerBound, offsetBy: value.distance(from: value.startIndex, to: range.lowerBound))
                        let upper = source.index(lower, offsetBy: value.distance(from: range.lowerBound, to: range.upperBound))
                        return lower..<upper
                    }
                    guard scan(value, inlineOnly: true, { event in
                        let kind: MarkdownEvent.Kind
                        switch event.kind {
                        case .endParagraph: return true
                        case .image(let destination, let title, let alt, let label):
                            kind = .image(destination: destination, title: title, alt: alt, labelRange: rebase(label))
                        case .referenceImage(let id, let suffix, let raw, let alt, let label):
                            kind = .referenceImage(identifier: id, suffix: suffix, rawLabel: raw, alt: alt, labelRange: rebase(label))
                        default: kind = event.kind
                        }
                        return consume(MarkdownEvent(kind: kind, range: rebase(event.range)))
                    }), emit(.endTableCell, cell.upperBound, cell.upperBound) else { return nil }
                }
                // Pad missing cells; never discard extra content.
                for _ in row.cells.count..<max(row.cells.count, alignments.count) {
                    guard emit(.beginTableCell, row.end, row.end), emit(.endTableCell, row.end, row.end) else { return nil }
                }
                guard emit(.endTableRow, row.end, row.end) else { return nil }
                let following = skip ?? row.following
                skip = nil
                guard let next = nextRow(following) else {
                    return emit(.endTable, following, following) ? following : nil
                }
                row = next; position = matchPrefix(following).position
            }
        }

        func contentStart(_ start: String.Index) -> String.Index { matchPrefix(start).position }

        func underline(_ start: String.Index) -> (level: Int, lineEnd: String.Index, following: String.Index)? {
            let prefix = matchPrefix(start)
            guard prefix.matched == containers.count else { return nil }
            return setextUnderline(prefix.position)
        }

        func continuation(_ start: String.Index) -> Bool {
            let prefix = matchPrefix(start)
            let position = prefix.position
            guard nonblank(position), underline(start) == nil, atxOpening(position) == nil,
                  quoteOpening(position) == nil, thematicBreak(position) == nil, fenceOpening(position) == nil,
                  MarkdownTableSyntax.row(source, at: position) == nil else { return false }
            if containers.isEmpty, MarkdownFootnoteSyntax.opening(source, at: position) != nil { return false }
            if let marker = listMarker(position, column: prefix.column), marker.indent <= prefix.column + 3 {
                let inList = containers.contains { !$0.isQuote }
                if inList || (!marker.empty && (!marker.ordered || marker.start == 1)) { return false }
            }
            // Lazy continuation of an open paragraph is allowed when a list
            // or quote marker is omitted, but never across a new block.
            return true
        }

        func closeContainer(_ at: String.Index) -> Bool {
            let frame = containers.removeLast()
            if frame.isQuote { return emit(.endBlockQuote, at, at) }
            return emit(.endListItem, at, at) && emit(.endList(loose: frame.loose), at, at)
        }

        func beginList(_ marker: ListMarker, base: Int, at: String.Index) -> Bool {
            containers.append(ListFrame(marker: marker.marker, ordered: marker.ordered, baseIndent: base,
                                   contentIndent: marker.contentIndent))
            return emit(.beginList(ordered: marker.ordered, start: marker.start), at, at)
                && emit(.beginListItem, marker.markerStart, marker.contentStart)
        }

        func taskOpening(_ position: String.Index) -> (checked: Bool, finish: String.Index)? {
            guard position < end, source[position] == "[" else { return nil }
            let state = after(position)
            guard state < end, [" ", "\t", "x", "X"].contains(source[state]) else { return nil }
            let close = after(state)
            guard close < end, source[close] == "]" else { return nil }
            let finish = after(close)
            guard finish == end || isNewline(source[finish]) || source[finish] == " " || source[finish] == "\t" else { return nil }
            return (source[state] == "x" || source[state] == "X", finish)
        }

        // Reconcile existing containers, then open any new ones. No line
        // body is scanned before emitting its quote/list opening event.
        func startBlock(_ raw: String.Index) -> (String.Index, Bool)? {
            taskParagraph = false
            let prefix = matchPrefix(raw)
            var position = prefix.position, column = prefix.column
            var openedItem = false
            if position != raw, !nonblank(position) {
                // Blank lines within quotes keep any inner lists open;
                // an unmarked blank line closes the quote itself.
                if let quote = containers.indices.dropFirst(prefix.matched).first(where: { containers[$0].isQuote }) {
                    while containers.count > quote { guard closeContainer(position) else { return nil } }
                }
                blankBeforeBlock = true
                return (indentation(position).0, true)
            }
            if prefix.matched < containers.count {
                let frame = containers[prefix.matched]
                let candidate = listMarker(position, column: column)
                if !frame.isQuote, let marker = candidate, thematicBreak(position) == nil,
                   marker.indent < frame.contentIndent, marker.indent >= frame.baseIndent,
                   marker.indent <= frame.baseIndent + 3, marker.marker == frame.marker, marker.ordered == frame.ordered {
                    while containers.count > prefix.matched + 1 { guard closeContainer(position) else { return nil } }
                    if blankBeforeBlock { containers[containers.count - 1].loose = true }
                    guard emit(.endListItem, position, position), emit(.beginListItem, marker.markerStart, marker.contentStart) else { return nil }
                    containers[containers.count - 1].contentIndent = marker.contentIndent
                    position = marker.contentStart
                    column = marker.contentIndent
                    openedItem = true
                    blankBeforeBlock = false
                } else {
                    while containers.count > prefix.matched { guard closeContainer(position) else { return nil } }
                }
            }
            if blankBeforeBlock, containers.last?.isQuote == false { containers[containers.count - 1].loose = true }
            blankBeforeBlock = false
            while true {
                if !nonblank(position) { return (indentation(position).0, true) }
                if openedItem, let task = taskOpening(position) {
                    guard emit(.taskMarker(checked: task.checked), position, task.finish) else { return nil }
                    position = indentation(task.finish).0
                    taskParagraph = true
                    return (position, !nonblank(position))
                }
                if let quote = quoteOpening(position) {
                    containers.append(ListFrame(marker: ">", ordered: false, baseIndent: column, contentIndent: 0))
                    guard emit(.beginBlockQuote, quote.marker, quote.content) else { return nil }
                    position = quote.content
                    column = 0
                    openedItem = false
                    continue
                }
                if thematicBreak(position) == nil,
                   let marker = listMarker(position, column: column), marker.indent <= column + 3 {
                    guard beginList(marker, base: column, at: position) else { return nil }
                    position = marker.contentStart
                    column = marker.contentIndent
                    openedItem = true
                    continue
                }
                return (position, false)
            }
        }

        func codeSpan(_ start: String.Index) -> (String, String.Index)? {
            var p = start, count = 0, budget = 4096
            while p < limit, source[p] == "`" { count += 1; p = after(p) }
            let content = p
            while p < limit, budget > 0, !isNewline(source[p]) {
                if source[p] != "`" { p = after(p); budget -= 1; continue }
                let close = p
                var length = 0
                while p < limit, source[p] == "`" { length += 1; p = after(p) }
                if length == count {
                    var text = String(source[content..<close])
                    if text.first == " ", text.last == " ", text.contains(where: { $0 != " " }) {
                        text.removeFirst(); text.removeLast()
                    }
                    return (text, p)
                }
                budget -= length
            }
            return nil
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
            var link: (labelEnd: String.Index, finish: String.Index, endKind: MarkdownEvent.Kind, floor: Int)?
            func pop() -> Opening {
                let item = pending.removeLast()
                counts[item.marker, default: 0] -= 1
                return item
            }
            while p < limit {
                let char = source[p]
                let next = after(p)
                if let active = link, p == active.labelEnd {
                    while pending.count > active.floor { _ = pop() }
                    events[p] = (active.endKind, active.finish)
                    p = active.finish
                    prior = ")"
                    link = nil
                    continue
                }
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
                if char == "`" {
                    if let (text, finish) = codeSpan(p), link.map({ finish <= $0.labelEnd }) ?? true {
                        events[p] = (.inlineCode(text), finish)
                        p = finish; prior = "`"; continue
                    }
                    // Do not reconsider the suffix of an unmatched run.
                    p = next
                    while p < limit, source[p] == "`" { p = after(p) }
                    prior = "`"; continue
                }
                if char == "!", next < limit, source[next] == "[",
                   let match = LinkSyntax.inline(source, at: next, limit: link?.labelEnd ?? limit) {
                    if MarkdownURL.isSafeImage(match.destination) {
                        let label = match.labelStart..<match.labelEnd
                        let alt = plainLabel(String(source[label]))
                        events[p] = (.image(destination: match.destination, title: match.title, alt: alt, labelRange: label), match.finish)
                    }
                    p = match.finish; prior = ")"; continue
                }
                if char == "!", next < limit, source[next] == "[",
                   let match = MarkdownReferenceSyntax.reference(source, at: next, limit: link?.labelEnd ?? limit) {
                    let label = match.labelStart..<match.labelEnd
                    events[p] = (.referenceImage(identifier: match.identifier, suffix: match.suffix, rawLabel: match.rawLabel,
                        alt: plainLabel(match.rawLabel), labelRange: label), match.finish)
                    p = match.finish; prior = "]"; continue
                }
                if link == nil, char == "[",
                   let match = LinkSyntax.inline(source, at: p, limit: limit) {
                    events[p] = (.beginLink(destination: match.destination, title: match.title), match.labelStart)
                    link = (match.labelEnd, match.finish, .endLink, pending.count)
                    p = match.labelStart
                    prior = nil
                    continue
                }
                if link == nil, char == "[", let ref = MarkdownFootnoteSyntax.reference(source, at: p, limit: limit) {
                    events[p] = (.footnoteReference(label: ref.label), ref.finish)
                    p = ref.finish; prior = "]"; continue
                }
                if link == nil, char == "[", let match = MarkdownReferenceSyntax.reference(source, at: p, limit: limit) {
                    events[p] = (.beginReferenceLink(identifier: match.identifier, suffix: match.suffix, rawLabel: match.rawLabel), match.labelStart)
                    link = (match.labelEnd, match.finish, .endReferenceLink, pending.count)
                    p = match.labelStart; prior = nil; continue
                }
                if link == nil,
                   ((char == "<" && next < limit && LinkSyntax.httpPrefix(source, at: next, limit: limit)) ||
                    ((char == "h" || char == "H") && LinkSyntax.boundary(prior) && LinkSyntax.httpPrefix(source, at: p, limit: limit))),
                   let automatic = LinkSyntax.automatic(source, at: p, limit: limit, previous: prior,
                       trim: Set(counts.filter { $0.value > 0 }.keys)) {
                    events[p] = (.automaticLink(automatic.url), automatic.finish)
                    p = automatic.finish; prior = automatic.url.last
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
                        guard let candidate = pending.lastIndex(where: { $0.marker == char }),
                              candidate >= (link?.floor ?? 0) else { break }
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
        while index < end || paragraph || !containers.isEmpty {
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
                while !containers.isEmpty { guard closeContainer(end) else { return false } }
                break
            }
            if !paragraph {
                guard nonblank(index) else {
                    if let quote = containers.firstIndex(where: { $0.isQuote }) {
                        while containers.count > quote { guard closeContainer(index) else { return false } }
                    }
                    blankBeforeBlock = !containers.isEmpty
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
                let opening = taskParagraph ? nil : atxOpening(index)
                if opening == nil, containers.isEmpty, let opening = MarkdownFootnoteSyntax.opening(source, at: index) {
                    let note = MarkdownFootnoteSyntax.definition(source, opening: opening)
                    guard emit(.footnoteDefinition(label: note.label, body: note.body), index, note.end) else { return false }
                    index = note.following
                    continue
                }
                if opening == nil, containers.isEmpty, let definition = MarkdownReferenceSyntax.definition(source, at: index) {
                    guard emit(.referenceDefinition(identifier: definition.label, link: definition.link), index, definition.end) else { return false }
                    index = definition.following
                    continue
                }
                if opening == nil, !taskParagraph, let fence = fenceOpening(index) {
                    guard let following = scanFence(fence, at: index) else { return false }
                    index = following
                    continue
                }
                if opening == nil, !taskParagraph, let rule = thematicBreak(index) {
                    guard emit(.thematicBreak, index, rule.lineEnd) else { return false }
                    index = rule.following
                    continue
                }
                if opening == nil, !taskParagraph, let table = MarkdownTableSyntax.row(source, at: index) {
                    guard let following = scanTable(table, at: index) else { return false }
                    index = following
                    continue
                }
                paragraph = true
                inlinePlan = nil
                previous = nil
                textStart = index
                if let opening {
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
                if escaped == "*" || escaped == "_" || escaped == "\\" || escaped == "#" || escaped == "-" || escaped == "=" || escaped == "~" || escaped == "+" || escaped == "." || escaped == ")" || escaped == "[" || escaped == "]" || escaped == ">" || escaped == "(" || escaped == "<" || escaped == ":" || escaped == "!" || escaped == "`" || escaped == "|" {
                    appendSpaces(until: index)
                    buffer.append(escaped)
                    count += 1
                    previous = escaped
                    index = finish
                    if count >= 256, !flush(index) { return false }
                    continue
                }
            }

            // A bare footnote reference is already resolved syntactically.
            // No need to scan the rest of the paragraph or document to emit it.
            if inlinePlan == nil, char == "[", let ref = MarkdownFootnoteSyntax.reference(source, at: index, limit: limit),
               LinkSyntax.inline(source, at: index, limit: limit) == nil {
                appendSpaces(until: index)
                guard flush(index), emit(.footnoteReference(label: ref.label), index, ref.finish) else { return false }
                textStart = ref.finish; previous = "]"; index = ref.finish
                continue
            }
            if inlinePlan == nil, (
                ((char == "*" || char == "_" || char == "~") && previous != char) ||
                char == "`" || char == "[" || (char == "!" && next < limit && source[next] == "[") ||
                ((char == "h" || char == "H") && LinkSyntax.boundary(previous) && LinkSyntax.httpPrefix(source, at: index, limit: limit)) ||
                (char == "<" && next < limit && LinkSyntax.httpPrefix(source, at: next, limit: limit))
            ) {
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
        var quote = false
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
        var code: (language: String?, text: String)?
        var table: (header: Bool, alignments: [MarkdownTableAlignment], rows: [[[MarkdownInline]]])?
        var row: [[MarkdownInline]] = []
        var link: (destination: String, title: String?, outer: [MarkdownInline])?
        var reference: (identifier: String, suffix: String, style: MarkdownStyle, outer: [MarkdownInline])?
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
            case .beginBlockQuote: lists.append(ListFrame(ordered: false, start: 1, quote: true))
            case .endBlockQuote:
                let quote = lists.removeLast()
                append(MarkdownBlock([], kind: .blockquote(quote.item)))
            case .thematicBreak: append(MarkdownBlock([], kind: .thematicBreak))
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
            case .beginLink(let destination, let title):
                flush()
                link = (destination, title, inlines)
                inlines = []
            case .beginReferenceLink(let identifier, let suffix, _):
                flush(); reference = (identifier, suffix, formats.style, inlines); inlines = []
            case .endReferenceLink:
                flush()
                if let active = reference {
                    let label = inlines; inlines = active.outer
                    inlines.append(.referenceLink(identifier: active.identifier, suffix: active.suffix, label: label, style: active.style))
                }
                reference = nil
            case .referenceImage(let id, let suffix, let raw, let alt, _):
                flush(); inlines.append(.referenceImage(identifier: id, suffix: suffix, rawLabel: raw, alt: alt, style: formats.style))
            case .referenceDefinition(let identifier, let link):
                append(MarkdownBlock([], kind: .referenceDefinition(identifier: identifier, link: link, source: String(source[event.range]))))
            case .endLink:
                flush()
                if let active = link {
                    let label = inlines
                    inlines = active.outer
                    inlines.append(.link(destination: active.destination, title: active.title, label: label))
                }
                link = nil
            case .beginTable(let header, let alignments): table = (header, alignments, [])
            case .beginTableRow: row = []
            case .beginTableCell: inlines = []
            case .endTableCell: flush(); row.append(inlines); inlines = []
            case .endTableRow: table?.rows.append(row)
            case .endTable:
                if let table { append(MarkdownBlock([], kind: .table(MarkdownTable(rows: table.rows, header: table.header, alignments: table.alignments)))) }
                table = nil
            case .beginCodeBlock(let language): code = (language, "")
            case .codeText(let value): if code != nil { code!.text += value }
            case .endCodeBlock:
                if let active = code { append(MarkdownBlock([], kind: .codeBlock(language: active.language, text: active.text))) }
                code = nil
            case .inlineCode(let value):
                flush(); inlines.append(.code(value, style: formats.style))
            case .footnoteReference(let label):
                flush(); inlines.append(.footnoteReference(label, style: formats.style))
            case .footnoteDefinition(let label, let body):
                append(MarkdownBlock([], kind: .footnoteDefinition(label: label, body: body, source: String(source[event.range]))))
            case .image(let destination, let title, let alt, _):
                flush()
                inlines.append(.image(destination: destination, title: title, alt: alt, style: formats.style))
            case .automaticLink(let url):
                flush()
                inlines.append(.link(destination: url, title: nil, label: [.text(url, style: formats.style)]))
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
