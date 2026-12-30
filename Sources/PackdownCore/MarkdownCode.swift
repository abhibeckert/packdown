/// A deliberately language-agnostic highlighter. Only strings and numbers
/// receive colours; the original text and its ranges are never changed.
public enum MarkdownCode {
    public enum TokenKind: String, Sendable {
        case string, number
    }

    public struct Token: Sendable {
        public let kind: TokenKind
        public let range: Range<String.Index>
    }

    public static func language(_ value: String?) -> String? {
        guard let value, !value.isEmpty, value.utf8.count <= 64,
              value.utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0) ||
                  (97...122).contains($0) || [43, 45, 95].contains($0) }) else { return nil }
        return value
    }

    public static func indentation(_ line: String) -> Int {
        var columns = 0
        for char in line {
            if char == " " { columns += 1 }
            else if char == "\t" { columns += 4 - columns % 4 }
            else { break }
        }
        return columns
    }

    public static func tokens(_ text: String) -> [Token] {
        var result: [Token] = []
        var p = text.startIndex, previous: Character?
        let end = text.endIndex
        func digit(_ c: Character) -> Bool { c.asciiValue.map { (48...57).contains($0) } ?? false }
        func word(_ c: Character?) -> Bool { c.map { $0.isLetter || $0.isNumber || $0 == "_" } ?? false }
        func next(_ i: String.Index) -> String.Index { text.index(after: i) }
        while p < end {
            let start = p, c = text[p]
            if c == "\"" || c == "'" || c == "`" {
                p = next(p)
                while p < end, !text[p].isNewline {
                    let d = text[p]
                    p = next(p)
                    if d == c { break }
                    if d == "\\", p < end, !text[p].isNewline { p = next(p) }
                }
                result.append(Token(kind: .string, range: start..<p))
                previous = c
                continue
            }
            if digit(c), !word(previous) {
                p = next(p)
                if c == "0", p < end, ["x", "X", "b", "B", "o", "O"].contains(text[p]) {
                    let prefix = text[p].lowercased(), begin = next(p)
                    p = begin
                    while p < end {
                        let d = text[p]
                        let valid = prefix == "x" ? digit(d) || "abcdefABCDEF".contains(d) :
                            prefix == "b" ? "01".contains(d) : "01234567".contains(d)
                        if !valid { break }
                        p = next(p)
                    }
                    if p == begin { p = next(start) }
                } else {
                    while p < end, digit(text[p]) { p = next(p) }
                    if p < end, text[p] == ".", next(p) < end, digit(text[next(p)]) {
                        p = next(p)
                        while p < end, digit(text[p]) { p = next(p) }
                    }
                    if p < end, text[p] == "e" || text[p] == "E" {
                        var q = next(p)
                        if q < end, text[q] == "+" || text[q] == "-" { q = next(q) }
                        if q < end, digit(text[q]) {
                            while q < end, digit(text[q]) { q = next(q) }
                            p = q
                        }
                    }
                }
                if p == end || !word(text[p]) { result.append(Token(kind: .number, range: start..<p)) }
                previous = text[text.index(before: p)]
                continue
            }
            previous = c
            p = next(p)
        }
        return result
    }

    static func inlineMarkdown(_ text: String) -> String {
        let value = String(text.map { $0.isNewline ? " " : $0 })
        var longest = 0, run = 0
        for char in value {
            run = char == "`" ? run + 1 : 0
            longest = max(longest, run)
        }
        let marker = String(repeating: "`", count: longest + 1)
        let padded = value.first == "`" || value.last == "`" ||
            (value.first == " " && value.last == " " && value.contains(where: { $0 != " " }))
        return marker + (padded ? " " : "") + value + (padded ? " " : "") + marker
    }

    static func fencedMarkdown(_ text: String, language: String?) -> String {
        var longest = 2, run = 0
        for char in text {
            run = char == "`" ? run + 1 : 0
            longest = max(longest, run)
        }
        let marker = String(repeating: "`", count: longest + 1)
        return marker + (self.language(language) ?? "") + "\n" + text +
            (text.isEmpty || text.hasSuffix("\n") ? "" : "\n") + marker
    }
}
