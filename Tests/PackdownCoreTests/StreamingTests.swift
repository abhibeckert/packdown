import Testing
@testable import PackdownCore

@Test func eventKindsAndOriginalRanges() {
    let source = "🙃 \\* **bold\r\nmore**  \r\nnext\\\nline\r\n\r\nlast"
    var kinds: [MarkdownEvent.Kind] = []
    var raw: [String] = []
    #expect(MarkdownParser.stream(source) {
        kinds.append($0.kind)
        raw.append(String(source[$0.range]))
        return true
    })
    #expect(kinds == [
        .beginParagraph, .text("🙃 * "), .beginStrong, .text("bold"), .softBreak,
        .text("more"), .endStrong, .hardBreak, .text("next"), .hardBreak,
        .text("line"), .endParagraph, .beginParagraph, .text("last"), .endParagraph
    ])
    #expect(raw == [
        "", "🙃 \\* ", "**", "bold", "\r\n", "more", "**", "  \r\n",
        "next", "\\\n", "line", "", "", "last", ""
    ])
}

// Count actual character reads, not elapsed time or merely emitted ranges.
private final class Reads {
    var count = 0
    var furthest: String.Index?
}
private struct MeasuredSource: Collection {
    let source: String
    let reads: Reads
    var startIndex: String.Index { source.startIndex }
    var endIndex: String.Index { source.endIndex }
    func index(after i: String.Index) -> String.Index { source.index(after: i) }
    subscript(i: String.Index) -> Character {
        reads.count += 1
        if reads.furthest == nil || i > reads.furthest! { reads.furthest = i }
        return source[i]
    }
}

@Test func stopAtEveryEvent() {
    let prefix = "A **bold**  \nline\n\n"
    let source = prefix + String(repeating: "**unresolved ", count: 10_000)
    var expected: [MarkdownEvent] = []
    MarkdownParser.stream(prefix) { expected.append($0); return true }
    let boundary = source.index(source.startIndex, offsetBy: prefix.count)
    for stop in 1...expected.count {
        let reads = Reads()
        var events: [MarkdownEvent] = []
        let completed = MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) {
            events.append($0)
            return events.count < stop
        }
        #expect(!completed)
        #expect(events.map(\.kind) == expected.prefix(stop).map(\.kind))
        #expect(reads.count < 100)
        #expect(reads.furthest! < boundary)
    }
}

@Test func stopBeforeUnresolvedDelimiter() {
    let source = "Intro **" + String(repeating: "unfinished ", count: 10_000)
    let reads = Reads()
    var events: [MarkdownEvent.Kind] = []
    #expect(!MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) {
        events.append($0.kind)
        return events.count < 2
    })
    #expect(events == [.beginParagraph, .text("Intro ")])
    #expect(reads.count < 30)
}

@Test func longPlainTextStreamsInChunks() {
    let source = String(repeating: "a", count: 100_000) + "  \nend"
    let reads = Reads()
    var events: [MarkdownEvent.Kind] = []
    #expect(!MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) {
        events.append($0.kind)
        return events.count < 2
    })
    #expect(events == [.beginParagraph, .text(String(repeating: "a", count: 256))])
    #expect(reads.count < 300)
    let html = "<p>" + String(repeating: "a", count: 100_000) + "<br>end</p>"
    #expect(MarkdownHTMLRenderer.render(source) == html)
    #expect(MarkdownParser.parse(source).html == html)
}

@Test func documentConsumerPreservesInlineRunsAndSource() {
    let long = String(repeating: "x", count: 1000)
    let source = "**" + long + "**__more__ and **unmatched"
    let doc = MarkdownParser.parse(source)
    #expect(doc.blocks == [MarkdownBlock([
        .text(long, style: .bold), .text("more", style: .bold),
        .text(" and **unmatched", style: [])
    ])])
    #expect(doc.markdown == source)
    #expect(MarkdownHTMLRenderer.render(source) == doc.html)
}

@Test func unmatchedDelimitersAreNotRepeatedlyScanned() {
    let source = String(repeating: "**word ", count: 10_000)
    let reads = Reads()
    #expect(MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { _ in true })
    #expect(reads.count < 4 * source.count)
    #expect(MarkdownHTMLRenderer.render(source) == "<p>" + source + "</p>")
}

@Test func firstHeadingStopsBeforeRestOfDocument() {
    for heading in ["# **First**", "**First**\n===="] {
        let prefix = "Intro\n\n" + heading + "\n"
        let source = prefix + String(repeating: "**unfinished ", count: 100_000)
        let reads = Reads()
        var text = ""
        var firstH1: String?
        let completed = MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
            switch event.kind {
            case .beginParagraph, .beginHeading: text = ""
            case .text(let value): text += value
            case .softBreak, .hardBreak: text += " "
            case .endHeading(level: 1):
                firstH1 = text
                return false
            default: break
            }
            return true
        }
        #expect(!completed)
        #expect(firstH1 == "First")
        #expect(reads.count < 150)
        #expect(reads.furthest! < source.index(source.startIndex, offsetBy: prefix.count))
    }
}

@Test func atxAnnouncesHeadingBeforeScanningItsContent() {
    let source = "# " + String(repeating: "x", count: 100_000)
    let reads = Reads()
    let completed = MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        #expect(event.kind == .beginHeading(level: 1))
        #expect(String(source[event.range]) == "# ")
        return false
    }
    #expect(!completed)
    #expect(reads.count < 20)
}

@Test func headingRanges() {
    let source = "# Title ###\r\n\r\nSecond\r\n---"
    var kinds: [MarkdownEvent.Kind] = []
    var ranges: [String] = []
    MarkdownParser.stream(source) {
        kinds.append($0.kind); ranges.append(String(source[$0.range])); return true
    }
    #expect(kinds == [.beginHeading(level: 1), .text("Title"), .endHeading(level: 1),
                      .beginParagraph, .text("Second"), .endHeading(level: 2)])
    #expect(ranges == ["# ", "Title", " ###", "", "Second", "\r\n---"])
}

@Test func listEventsAndEarlyExit() {
    let source = "- # First\n- " + String(repeating: "x", count: 100_000)
    let reads = Reads()
    var events: [MarkdownEvent.Kind] = []
    #expect(!MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) {
        events.append($0.kind)
        return $0.kind != .endHeading(level: 1)
    })
    #expect(events == [.beginList(ordered: false, start: 1), .beginListItem,
                       .beginHeading(level: 1), .text("First"), .endHeading(level: 1)])
    #expect(reads.furthest! < source.index(source.startIndex, offsetBy: 11))
}

@Test func taskMarkerStreamsWithItsSourceRange() {
    let source = "- [X] Complete"
    var markers: [String] = []
    let completed = MarkdownParser.stream(source) { event in
        if case .taskMarker(let checked) = event.kind {
            #expect(checked)
            markers.append(String(source[event.range]))
            return false
        }
        return true
    }
    #expect(!completed)
    #expect(markers == ["[X]"])
}

@Test func quoteOpeningAndRuleRangesAreStreamed() {
    let source = "> > # Heading\n> > ***\n\nOutside"
    var ranges: [String] = []
    MarkdownParser.stream(source) { event in
        switch event.kind {
        case .beginBlockQuote, .thematicBreak: ranges.append(String(source[event.range]))
        default: break
        }
        return true
    }
    #expect(ranges == ["> ", "> ", "***"])
    let long = "> # " + String(repeating: "x", count: 100_000)
    let reads = Reads()
    let completed = MarkdownParser.scan(MeasuredSource(source: long, reads: reads)) { event in
        #expect(event.kind == .beginBlockQuote)
        return false
    }
    #expect(!completed)
    #expect(reads.count < 20)
}

@Test func linkSyntaxStreamsOriginalRanges() {
    let source = "[**label**](/docs \"Title\") and https://example.org"
    var markers: [String] = []
    MarkdownParser.stream(source) { event in
        switch event.kind {
        case .beginLink(let destination, let title):
            #expect(destination == "/docs")
            #expect(title == "Title")
            markers.append(String(source[event.range]))
        case .endLink, .automaticLink:
            markers.append(String(source[event.range]))
        default: break
        }
        return true
    }
    #expect(markers == ["[", "](/docs \"Title\")", "https://example.org"])
}

@Test func imageEventIncludesItsOriginalRangeAndPlainAlternative() {
    let source = "![**Alt**](/image.png \"Title\")"
    var seen = false
    MarkdownParser.stream(source) { event in
        if case .image(let destination, let title, let alt, let label) = event.kind {
            #expect(destination == "/image.png")
            #expect(title == "Title")
            #expect(alt == "Alt")
            #expect(String(source[event.range]) == source)
            #expect(String(source[label]) == "**Alt**")
            seen = true
        }
        return true
    }
    #expect(seen)
}

@Test func fencedCodeCanStopBeforeItsBodyAndIncludesExactText() {
    let source = "```swift\n" + String(repeating: "x", count: 100_000) + "\n```"
    let reads = Reads()
    let completed = MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        #expect(event.kind == .beginCodeBlock(language: "swift"))
        return false
    }
    #expect(!completed)
    #expect(reads.count < 100)
    var text = ""
    MarkdownParser.stream("~~~\r\n  a  \r\n\r\n\tb\r\n~~~") { event in
        if case .codeText(let part) = event.kind { text += part }
        return true
    }
    #expect(text == "  a  \n\n\tb\n")
}


@Test func tableStreamsCellsWithOriginalRangesAndStopsEarly() {
    let source = "| A | **B** |\n| --- | ---: |\n| C | D |\n" + String(repeating: "| long | tail |\n", count: 10_000)
    let reads = Reads()
    var seen = [String]()
    let completed = MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        if case .beginTable(let header, let alignments) = event.kind {
            #expect(header)
            #expect(alignments == [.none, .right])
        }
        if case .text = event.kind { seen.append(String(source[event.range])) }
        return event.kind != .endTableRow
    }
    #expect(!completed)
    #expect(seen == ["A", "B"])
    #expect(reads.count < 200)
    let image = "| ![Alt](/img.png) |"
    MarkdownParser.stream(image) { event in
        if case .image(_, _, _, let label) = event.kind { #expect(String(image[label]) == "Alt") }
        return true
    }
}


@Test func footnoteReferenceIsUnresolvedAndCanStopBeforeDefinition() {
    let source = "Intro[^note] " + String(repeating: "long text ", count: 100_000) + "\n\n[^note]: Definition."
    let reads=Reads()
    var found=false
    let completed=MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        if case .footnoteReference(let label) = event.kind {
            #expect(label == "note")
            #expect(String(source[event.range]) == "[^note]")
            found=true
            return false
        }
        return true
    }
    #expect(found && !completed)
    #expect(reads.count < 100)
}

@Test func footnoteDefinitionIsALocalSyntaxEvent() {
    let prefix = "[^note]: First.\r\n    Second.\r\n\r\n    Third."
    let source = prefix + "\r\n\r\n" + String(repeating: "tail ", count: 100_000)
    let reads=Reads()
    let completed=MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        #expect(event.kind == .footnoteDefinition(label: "note", body: "First.\nSecond.\n\nThird."))
        #expect(String(source[event.range]) == prefix)
        return false
    }
    #expect(!completed)
    #expect(reads.count < 150)
}


@Test func referenceLinksEmitUnresolvedSyntaxBeforeDefinitions() {
    let prefix = "Read [**guide**][docs].\n\n"
    let source = prefix + String(repeating: "tail ", count: 100_000) + "\n\n[docs]: /guide"
    let reads=Reads()
    var found=false
    let completed=MarkdownParser.scan(MeasuredSource(source: source, reads: reads)) { event in
        if case .beginReferenceLink(let id, let suffix, let label) = event.kind {
            #expect(id == "docs")
            #expect(suffix == "[docs]")
            #expect(label == "**guide**")
            #expect(String(source[event.range]) == "[")
            found=true
            return false
        }
        return true
    }
    #expect(found && !completed)
    #expect(reads.furthest! < source.index(source.startIndex, offsetBy: prefix.count))
}

@Test func referenceDefinitionEmitsSafeURLAndOriginalRange() {
    let source = "[Docs]: <https://example.org/a> \"Title\"\n\n# Heading"
    let completed=MarkdownParser.stream(source) { event in
        #expect(event.kind == .referenceDefinition(identifier: "Docs", link: MarkdownLinkDefinition(destination: "https://example.org/a", title: "Title")))
        #expect(String(source[event.range]) == "[Docs]: <https://example.org/a> \"Title\"")
        return false
    }
    #expect(!completed)
}

@Test func optInCustomTaskBulletAndRenderingHook() {
    let source = "◆ [ ] First\n- [x] Second\n\n◆ Literal\n\n```\n◆ [ ] Example\n```"
    let options = MarkdownParser.Options(additionalTaskListMarkers: ["◆"])
    var taskCount = 0
    MarkdownParser.stream(source, options: options) { event in
        if case .taskMarker = event.kind { taskCount += 1 }
        return true
    }
    #expect(taskCount == 2)
    var ordinaryCount = 0
    MarkdownParser.stream(source) { event in
        if case .taskMarker = event.kind { ordinaryCount += 1 }
        return true
    }
    #expect(ordinaryCount == 1)
    let html = MarkdownHTMLRenderer.render(source, events: { consume in
        MarkdownParser.stream(source, options: options, consume)
    }, taskMarker: { event, marker in
        guard source[marker].hasPrefix("◆"), case .taskMarker(checked: false) = event.kind else { return nil }
        return .init(html: "<span>Custom</span>", itemClass: "custom-task")
    })
    #expect(html.contains("<li class=\"custom-task\"><span>Custom</span> First</li>"))
    #expect(html.contains("<li><input type=\"checkbox\" disabled checked> Second</li>"))
    #expect(html.contains("◆ Literal"))
    #expect(html.contains("Example"))
}
