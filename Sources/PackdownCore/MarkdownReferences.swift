/// A definition resolves only in a document consumer, never by looking ahead
/// from a reference event in the syntax parser.
public struct MarkdownLinkDefinition: Equatable, Sendable {
    public let destination: String
    public let title: String?

    public init(destination: String, title: String? = nil) {
        self.destination = destination
        self.title = title
    }
}

public enum MarkdownReferenceSyntax {
    public static func key(_ identifier: String) -> String {
        identifier.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ").lowercased()
    }

    /// An edited shortcut/collapsed label may need an explicit identifier to
    /// keep pointing at the same definition.
    static func suffix(identifier: String, original: String, renderedLabel: String) -> String {
        if original.isEmpty || original == "[]" {
            if key(identifier) == key(renderedLabel) { return original }
            return "[" + identifier + "]"
        }
        return original
    }

    struct Match {
        let labelStart: String.Index
        let labelEnd: String.Index
        let finish: String.Index
        let identifier: String
        let suffix: String
        let rawLabel: String
    }
    private struct Bracket {
        let start: String.Index
        let end: String.Index
        let finish: String.Index
        let nested: Bool
    }

    private static func bracket<S: Collection>(_ source: S, at start: String.Index, limit: String.Index) -> Bracket?
        where S.Element == Character, S.Index == String.Index {
        guard start < limit, source[start] == "[" else { return nil }
        var p = source.index(after: start), depth = 1, budget = 999, nested = false
        let begin = p
        while p < limit, budget > 0, !source[p].isNewline {
            let c = source[p], next = source.index(after: p)
            if c == "\\", next < limit, !source[next].isNewline {
                p = source.index(after: next); budget -= 2; continue
            }
            if c == "[" { depth += 1; nested = true; if depth > 8 { return nil } }
            if c == "]" {
                depth -= 1
                if depth == 0 { return Bracket(start: begin, end: p, finish: next, nested: nested) }
            }
            p = next; budget -= 1
        }
        return nil
    }

    static func reference<S: Collection>(_ source: S, at start: String.Index, limit: String.Index) -> Match?
        where S.Element == Character, S.Index == String.Index {
        guard let first = bracket(source, at: start, limit: limit) else { return nil }
        let rawLabel = String(source[first.start..<first.end])
        var id = rawLabel, suffix = "", finish = first.finish
        // Invalid inline-link syntax must not silently become a shortcut link.
        if finish < limit, source[finish] == "(" { return nil }
        if let second = bracket(source, at: finish, limit: limit), !second.nested {
            suffix = String(source[finish..<second.finish]); finish = second.finish
            let rawID = String(source[second.start..<second.end])
            if !rawID.isEmpty { id = rawID }
            else if first.nested { return nil }
        } else if first.nested { return nil }
        guard !key(id).isEmpty, !id.hasPrefix("^") else { return nil }
        return Match(labelStart: first.start, labelEnd: first.end, finish: finish,
                     identifier: id, suffix: suffix, rawLabel: rawLabel)
    }

    struct Definition {
        let label: String
        let link: MarkdownLinkDefinition
        let end: String.Index
        let following: String.Index
    }

    static func definition<S: Collection>(_ source: S, at start: String.Index) -> Definition?
        where S.Element == Character, S.Index == String.Index {
        let end = source.endIndex
        var p = start, indent = 0
        while p < end, source[p] == " ", indent < 3 { p = source.index(after: p); indent += 1 }
        guard let label = bracket(source, at: p, limit: end), !label.nested,
              label.finish < end, source[label.finish] == ":" else { return nil }
        let id = String(source[label.start..<label.end])
        guard !key(id).isEmpty, !id.hasPrefix("^") else { return nil }
        let body = source.index(after: label.finish)
        p = body
        var budget = LinkSyntax.maximumLength
        while p < end, !source[p].isNewline, budget > 0 { p = source.index(after: p); budget -= 1 }
        guard budget > 0 else { return nil }
        let value = String(source[body..<p])
        guard value.contains(where: { !$0.isWhitespace }) else { return nil }
        // Reuse the inline destination/title grammar and URL safety policy.
        let wrapped = "[x](" + value + ")"
        guard let match = LinkSyntax.inline(wrapped, at: wrapped.startIndex, limit: wrapped.endIndex),
              match.finish == wrapped.endIndex else { return nil }
        return Definition(label: id, link: MarkdownLinkDefinition(destination: match.destination, title: match.title),
                          end: p, following: p < end ? source.index(after: p) : p)
    }
}
