// Explicit opening pipes distinguish headerless tables from ordinary prose.
// Only the current row and an optional separator need to be inspected.
enum MarkdownTableSyntax {
    struct Row {
        let cells: [Range<String.Index>]
        let end: String.Index
        let following: String.Index
    }

    static func row<S: Collection>(_ source: S, at start: String.Index) -> Row?
        where S.Element == Character, S.Index == String.Index {
        let end = source.endIndex
        func newline(_ c: Character) -> Bool { c == "\n" || c == "\r" || c == "\r\n" }
        var p = start, indent = 0
        while p < end, source[p] == " ", indent < 3 { p = source.index(after: p); indent += 1 }
        guard p < end, source[p] == "|" else { return nil }
        p = source.index(after: p)
        var cells: [Range<String.Index>] = [], cell = p, last = p
        var separators = 0
        func trim(_ range: Range<String.Index>) -> Range<String.Index> {
            var a = range.lowerBound, b = a, q = a
            while q < range.upperBound {
                if source[q] != " " && source[q] != "\t" { b = source.index(after: q) }
                q = source.index(after: q)
            }
            while a < b, source[a] == " " || source[a] == "\t" { a = source.index(after: a) }
            return a..<b
        }
        while p < end, !newline(source[p]) {
            let c = source[p], next = source.index(after: p)
            if c == "\\", next < end, !newline(source[next]) {
                p = source.index(after: next); last = p; continue
            }
            // Raw pipes within a matched code span are content, not dividers.
            if c == "`" {
                var q = next, count = 1
                while q < end, source[q] == "`" { q = source.index(after: q); count += 1 }
                let openingEnd = q
                var budget = 4096
                while q < end, !newline(source[q]), budget > 0 {
                    if source[q] != "`" { q = source.index(after: q); budget -= 1; continue }
                    var length = 0
                    while q < end, source[q] == "`" { q = source.index(after: q); length += 1 }
                    if length == count { p = q; break }
                    budget -= length
                }
                if p > openingEnd { last = p; continue }
                p = openingEnd; last = p; continue
            }
            if c == "|" {
                cells.append(trim(cell..<p)); separators += 1
                cell = next
            } else if c != " " && c != "\t" { last = next }
            p = next
        }
        // One opening pipe alone is prose; a second pipe establishes a table.
        guard separators > 0 else { return nil }
        if last > cell { cells.append(trim(cell..<p)) }
        return Row(cells: cells, end: p, following: p < end ? source.index(after: p) : p)
    }

    static func alignment(_ marker: String) -> MarkdownTableAlignment? {
        var value = marker
        let left = value.first == ":", right = value.last == ":"
        if left { value.removeFirst() }
        if right, !value.isEmpty { value.removeLast() }
        guard value.count >= 3, value.allSatisfy({ $0 == "-" }) else { return nil }
        return left ? (right ? .center : .left) : (right ? .right : MarkdownTableAlignment.none)
    }

    static func separator<S: Collection>(_ source: S, _ row: Row) -> [MarkdownTableAlignment]?
        where S.Element == Character, S.Index == String.Index {
        var result: [MarkdownTableAlignment] = []
        for cell in row.cells {
            guard let alignment = alignment(String(source[cell])) else { return nil }
            result.append(alignment)
        }
        return result
    }
}
