/// Footnote syntax is local. References do not imply that a corresponding
/// definition exists, and the syntax parser never searches for one.
enum MarkdownFootnoteSyntax {
    struct Reference {
        let label: String
        let finish: String.Index
    }

    static func reference<S: Collection>(_ source: S, at start: String.Index, limit: String.Index) -> Reference?
        where S.Element == Character, S.Index == String.Index {
        guard start < limit, source[start] == "[" else { return nil }
        var p = source.index(after: start)
        guard p < limit, source[p] == "^" else { return nil }
        p = source.index(after: p)
        let begin = p
        var count = 0
        while p < limit, source[p] != "]" {
            let c = source[p]
            guard !c.isWhitespace, c != "[", c != "\\", count < 128 else { return nil }
            p = source.index(after: p); count += 1
        }
        guard count > 0, p < limit else { return nil }
        return Reference(label: String(source[begin..<p]), finish: source.index(after: p))
    }

    static func opening<S: Collection>(_ source: S, at start: String.Index) -> Reference?
        where S.Element == Character, S.Index == String.Index {
        var p = start, indent = 0
        while p < source.endIndex, source[p] == " ", indent < 3 { p = source.index(after: p); indent += 1 }
        guard let ref = reference(source, at: p, limit: source.endIndex),
              ref.finish < source.endIndex, source[ref.finish] == ":" else { return nil }
        return Reference(label: ref.label, finish: source.index(after: ref.finish))
    }

    struct Definition {
        let label: String
        let body: String
        let end: String.Index
        let following: String.Index
    }

    // Definitions are top-level blocks. A continuation is indented by four
    // columns; blank lines belong to the definition only if followed by one.
    static func definition<S: Collection>(_ source: S, opening: Reference) -> Definition
        where S.Element == Character, S.Index == String.Index {
        let end = source.endIndex
        func newline(_ c: Character) -> Bool { c == "\n" || c == "\r" || c == "\r\n" }
        func lineEnd(_ start: String.Index) -> String.Index {
            var p = start
            while p < end, !newline(source[p]) { p = source.index(after: p) }
            return p
        }
        func following(_ p: String.Index) -> String.Index { p < end ? source.index(after: p) : p }
        var start = opening.finish
        while start < end, source[start] == " " || source[start] == "\t" { start = source.index(after: start) }
        var last = lineEnd(start), next = following(last)
        var body = String(source[start..<last])
        var position = next, blanks = 0
        while position < end {
            var p = position, columns = 0
            while p < end, columns < 4, source[p] == " " || source[p] == "\t" {
                columns += source[p] == "\t" ? 4 - columns % 4 : 1
                p = source.index(after: p)
            }
            if columns < 4 {
                if p < end, newline(source[p]) { blanks += 1; position = following(p); continue }
                break
            }
            let finish = lineEnd(p)
            body += String(repeating: "\n", count: blanks + 1) + String(source[p..<finish])
            blanks = 0; last = finish; next = following(finish); position = next
        }
        return Definition(label: opening.label, body: body, end: last, following: next)
    }
}
