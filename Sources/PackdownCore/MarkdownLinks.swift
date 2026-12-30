/// URL policy shared by the portable renderer and editor. Do not resolve,
/// normalize against a base URL or perform network access here.
public enum MarkdownURL {
    public static func isSafe(_ value: String) -> Bool {
        let scalars = value.unicodeScalars
        guard !scalars.contains(where: {
            $0.value <= 32 || (127...159).contains($0.value) || $0.value == 92 || $0.properties.isWhitespace
        }) else { return false }
        guard let separator = scalars.firstIndex(where: { [58, 47, 63, 35].contains($0.value) }),
              scalars[separator].value == 58 else { return true }
        let scheme = String(scalars[..<separator]).lowercased()
        let rest = String(scalars[scalars.index(after: separator)...])
        switch scheme {
        case "http", "https":
            return rest.hasPrefix("//") && rest.count > 2 &&
                !"/?#".contains(rest.dropFirst(2).first!)
        case "mailto", "tel": return !rest.isEmpty
        default: return false
        }
    }

    /// Images may use HTTP(S) or relative destinations, not executable,
    /// file, data, telephone or mail schemes. Empty sources are not fetched.
    public static func isSafeImage(_ value: String) -> Bool {
        guard !value.isEmpty, isSafe(value) else { return false }
        let lower = value.lowercased()
        return !lower.hasPrefix("mailto:") && !lower.hasPrefix("tel:")
    }

}

// Local syntax lookahead is bounded, and never crosses a physical line.
// Bracket and parenthesis nesting are independent of the block containers.
enum LinkSyntax {
    static let maximumLength = 4096

    struct Match {
        let labelStart: String.Index
        let labelEnd: String.Index
        let finish: String.Index
        let destination: String
        let title: String?
    }

    static func inline<Source: Collection>(_ source: Source, at start: String.Index, limit: String.Index) -> Match?
        where Source.Index == String.Index, Source.Element == Character {
        var p = source.index(after: start), budget = maximumLength, depth = 1
        let labelStart = p
        func advance() { p = source.index(after: p); budget -= 1 }
        func valid() -> Bool { p < limit && budget > 0 && !["\n", "\r", "\r\n"].contains(source[p]) }
        func padding() {
            while valid(), source[p] == " " || source[p] == "\t" { advance() }
        }
        while valid() {
            let c = source[p]
            if c == "\\" { advance(); if valid() { advance() }; continue }
            if c == "[" { depth += 1; if depth > 8 { return nil } }
            if c == "]" { depth -= 1; if depth == 0 { break } }
            advance()
        }
        guard valid(), source[p] == "]" else { return nil }
        let labelEnd = p
        advance()
        guard valid(), source[p] == "(" else { return nil }
        advance(); padding()
        var url = "", title: String?
        let angled = valid() && source[p] == "<"
        if angled { advance() }
        depth = 0
        while valid() {
            let c = source[p]
            if angled, c == ">" { break }
            if !angled, depth == 0, c == ")" || c == " " || c == "\t" { break }
            if c == "\\" {
                advance()
                guard valid(), ["(", ")", "<", ">", "[", "]", "\\", "'", "\"", "|"].contains(source[p]) else { return nil }
                url.append(source[p]); advance(); continue
            }
            if !angled, c == "(" { depth += 1; if depth > 32 { return nil } }
            if !angled, c == ")" { depth -= 1 }
            if c.isWhitespace || c == "<" || c == ">" { return nil }
            url.append(c); advance()
        }
        guard valid(), depth == 0 else { return nil }
        if angled { guard source[p] == ">" else { return nil }; advance() }
        let beforePadding = p
        padding()
        if p != beforePadding, valid(), ["\"", "'", "("].contains(source[p]) {
            let close: Character = source[p] == "(" ? ")" : source[p]
            advance()
            var value = ""
            while valid(), source[p] != close {
                if source[p] == "\\" {
                    advance()
                    guard valid() else { return nil }
                }
                value.append(source[p]); advance()
            }
            guard valid(), source[p] == close else { return nil }
            advance(); padding(); title = value
        }
        guard valid(), source[p] == ")", MarkdownURL.isSafe(url) else { return nil }
        advance()
        return Match(labelStart: labelStart, labelEnd: labelEnd, finish: p, destination: url, title: title)
    }

    static func boundary(_ previous: Character?) -> Bool {
        previous == nil || previous!.isWhitespace || "([{'\"*_~".contains(previous!)
    }

    static func httpPrefix<Source: Collection>(_ source: Source, at start: String.Index, limit: String.Index) -> Bool
        where Source.Index == String.Index, Source.Element == Character {
        let prefix = String(source[start..<limit].prefix(8)).lowercased()
        return prefix.hasPrefix("http://") || prefix.hasPrefix("https://")
    }

    static func automatic<Source: Collection>(_ source: Source, at start: String.Index, limit: String.Index,
                                               previous: Character?, trim: Set<Character>) -> (url: String, finish: String.Index)?
        where Source.Index == String.Index, Source.Element == Character {
        let angled = source[start] == "<"
        let begin = angled ? source.index(after: start) : start
        guard begin < limit, (angled || boundary(previous)), httpPrefix(source, at: begin, limit: limit) else { return nil }
        var p = begin, chars: [Character] = [], ends: [String.Index] = [], parentheses = 0, brackets = 0
        while p < limit, chars.count < maximumLength {
            let c = source[p]
            if c.isWhitespace || c == "<" || c == ">" || c == "\"" { break }
            if !angled {
                if c == "(" { parentheses += 1 }
                if c == ")" { if parentheses == 0 { break }; parentheses -= 1 }
                if c == "[" { brackets += 1 }
                if c == "]" { if brackets == 0 { break }; brackets -= 1 }
            }
            chars.append(c); p = source.index(after: p); ends.append(p)
        }
        if chars.count == maximumLength, p < limit, !source[p].isWhitespace, source[p] != ">" { return nil }
        if angled {
            guard p < limit, source[p] == ">" else { return nil }
            p = source.index(after: p)
        } else {
            while let last = chars.last, ".,;:!?".contains(last) || trim.contains(last) {
                chars.removeLast(); ends.removeLast()
            }
            guard let finish = ends.last else { return nil }; p = finish
        }
        let url = String(chars)
        guard MarkdownURL.isSafe(url) else { return nil }
        return (url,p)
    }
}
