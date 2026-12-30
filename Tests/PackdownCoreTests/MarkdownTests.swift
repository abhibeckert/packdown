import Testing
@testable import PackdownCore

@Test func paragraphsAndBreaks() {
    let source = "First\nline  \nBreak\n\nSecond\\\nThird"
    let doc = MarkdownParser.parse(source)
    #expect(doc.blocks.count == 2)
    #expect(doc.html == "<p>First line<br>Break</p>\n<p>Second<br>Third</p>")
    #expect(doc.markdown == source)
}

@Test func strongAndHTML() {
    let doc = MarkdownParser.parse("A **bold** and __more__ & <script>illegal</script> 👩🏽‍💻")
    #expect(doc.html == "<p>A <strong>bold</strong> and <strong>more</strong> &amp; &lt;script&gt;illegal&lt;/script&gt; 👩🏽‍💻</p>")
    #expect(doc.markdown == "A **bold** and __more__ & <script>illegal</script> 👩🏽‍💻")
}

@Test func textEscapesAndUnmatchedMarkersStayLiteral() {
    let source = "\\**not** and **unfinished"
    #expect(MarkdownParser.parse(source).html == "<p>**not** and **unfinished</p>")
}

@Test func editedDocumentSerializesAndRenders() {
    let doc = MarkdownDocument(blocks: [
        MarkdownBlock([.text("hello", style: .bold), .hardBreak(style: .bold), .text("world", style: .bold), .text(" literal *", style: [])]),
        MarkdownBlock([.text("second", style: [])])
    ])
    #expect(doc.markdown == "**hello  \nworld** literal \\*\n\nsecond")
    #expect(MarkdownParser.parse(doc.markdown).html == doc.html)
}

@Test func emptyAndOriginalWhitespace() {
    #expect(MarkdownParser.parse("").html == "")
    let original = "\r\nOne\r\n\r\n**Two**\r\n"
    let document = MarkdownParser.parse(original)
    #expect(document.html == "<p>One</p>\n<p><strong>Two</strong></p>")
    #expect(document.markdown == original)
}

@Test func editedHeadingsSerializeWithoutChangingMeaning() {
    let doc = MarkdownDocument(blocks: [
        MarkdownBlock([.text("Title ##", style: [])], kind: .heading(1)),
        MarkdownBlock([.text("Second", style: .bold), .softBreak(style: []), .text("line", style: [])], kind: .heading(2)),
        MarkdownBlock([.text("# Literal", style: []), .softBreak(style: []), .text("---", style: [])])
    ])
    #expect(doc.markdown == "# Title \\##\n\n**Second**\nline\n---\n\n\\# Literal\n\\---")
    #expect(MarkdownParser.parse(doc.markdown).html == doc.html)
    let source = "  **Title**  \n===\n\n###### Six"
    #expect(MarkdownParser.parse(source).markdown == source)
    #expect(MarkdownParser.parse(source).blocks.map(\.kind) == [.heading(1), .heading(6)])
}

@Test func combinedInlineStylesSerializeAsMarkdown() {
    let samples = [
        "***both***",
        "***both* bold**",
        "***both** italic*",
        "**bold *both***",
        "**A*B****C*",
        "~~***all***~~",
        "**bold** _italic_ ~~strike~~"
    ]
    for source in samples {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html)
    }
    let overlap = MarkdownDocument(blocks: [MarkdownBlock([
        .text("A", style: .bold), .text("B", style: [.bold, .italic]), .text("C", style: .italic)
    ])])
    #expect(MarkdownParser.parse(overlap.markdown).html == overlap.html)
}

@Test func literalStrikeMarkersAreEscapedWhenEditing() {
    let edited = MarkdownDocument(blocks: [MarkdownBlock([.text("~~literal~~", style: [])])])
    #expect(MarkdownParser.parse(edited.markdown).html == edited.html)
}

@Test func listsPreserveStructureAndEditedMarkdown() {
    for source in [
        "- One\n  1. Inner\n  2. Next\n- Two",
        "3. First\n4. Second",
        "- A\n\n- B",
        "- A\n\n  second paragraph",
        "- A\n+ B", "- - nested", "-",
        "- # Heading\n  - Nested"
    ] {
        let parsed = MarkdownParser.parse(source)
        #expect(parsed.markdown == source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html)
    }
    let doc = MarkdownParser.parse("- A\n  1. Inner\n- B")
    guard case .list(let list) = doc.blocks.first?.kind else {
        Issue.record("Expected list"); return
    }
    #expect(list.items.count == 2)
    #expect(list.items[0].blocks.count == 2)
    guard case .list(let nested) = list.items[0].blocks[1].kind else {
        Issue.record("Expected nested list"); return
    }
    #expect(nested.ordered)
}

@Test func editedLiteralListPrefixesStayLiteral() {
    let doc = MarkdownDocument(blocks: [
        MarkdownBlock([.text("- Literal", style: [])]),
        MarkdownBlock([.text("1. Literal", style: [])]),
        MarkdownBlock([.text("+ Literal", style: [])]),
    ])
    #expect(MarkdownParser.parse(doc.markdown).html == doc.html)
}

@Test func taskItemsSerializeAndPreserveLiteralMarkers() {
    let source = "- [ ] Open\n  - [x] Nested\n- [X] Done\n- \\[ ] Literal"
    let parsed = MarkdownParser.parse(source)
    guard case .list(let list) = parsed.blocks.first?.kind else { Issue.record("Expected list"); return }
    #expect(list.items.map(\.checked) == [false, true, nil])
    let edited = MarkdownDocument(blocks: parsed.blocks)
    #expect(MarkdownParser.parse(edited.markdown).html == edited.html)
    #expect(parsed.markdown == source)
}

@Test func quotesAndRulesRoundTripEditedDocuments() {
    for source in [
        "> A\n>> B\n>\n> C",
        "> - [x] Done\n> - Next",
        "- > Quoted\n  > More\n- Next",
        "- A\n  ***\n- B",
        "Before\n\n---\n\nAfter",
        ">",
        "\\> Literal\n\n\\---",
        "> # Heading\n>\n> Text\n> ***"
    ] {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html, Comment(rawValue: edited.markdown))
        #expect(parsed.markdown == source)
    }
}

@Test func linkDocumentsRoundTripAndDenyUnsafeURLs() {
    for source in [
        "[A **bold** link](https://example.org/path \"A title\")",
        "**before [label](https://example.org) after**",
        "https://example.org/path, and [next](../next)",
        "[a](https://example.org/a(b)c)",
        "https\\://example.org"
    ] {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html, Comment(rawValue: edited.markdown))
        #expect(parsed.markdown == source)
    }
    for unsafe in ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "javascript:\u{0301}alert(1)", "java\u{0000}script:foo",
                   "data:text/html,test", "file:///private", "https:\\example.org", " javascript:foo"] {
        #expect(!MarkdownURL.isSafe(unsafe))
        let doc = MarkdownDocument(blocks: [MarkdownBlock([.link(destination: unsafe, title: nil, label: [.text("Label", style: [])])])])
        #expect(doc.html == "<p>Label</p>")
    }
}

@Test func imagesRoundTripAndRejectUnsafeDestinations() {
    for source in [
        "![A **bold** image](/img \"Title\")",
        "[![Logo](/logo.svg)](/home)",
        "**before ![Logo](/logo.png) after**",
        "> - ![A](/a(b))",
        "![](/image.png)"
    ] {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html, Comment(rawValue: edited.markdown))
        #expect(parsed.markdown == source)
    }
    for unsafe in ["javascript:alert(1)", "data:image/png,test", "file:///private", "mailto:a@example.org", "tel:123", ""] {
        #expect(!MarkdownURL.isSafeImage(unsafe))
        let doc = MarkdownDocument(blocks: [MarkdownBlock([.image(destination: unsafe, title: nil, alt: "Alternative", style: [])])])
        #expect(doc.html == "<p>Alternative</p>")
    }
}

@Test func codeRoundTripsWithLiteralContentAndFenceLengths() {
    for source in [
        "Inline `**not bold**` and ``abc`def``",
        "````swift\n    let x = 42\n    ```\n````",
        "> ```\n> \tcode\n> ```",
        "- ```\n  code\n  ```\n- Next"
    ] {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html, Comment(rawValue: edited.markdown))
        #expect(parsed.markdown == source)
    }
}


@Test func tablesRoundTripWithoutRequiringHeaders() {
    for source in [
        "| A | B |\n| C | D |",
        "| --- |",
        "| \\--- |\n| Data |",
        "| :--- | ---: |\n| A | B |",
        "| Header | Total |\n| --- | ---: |\n| **A** | 5 |",
        "| A \\| B | `x|y` | [Link](/a\\|b) |",
        "| 👩🏽‍💻 | ![Alt](/img.png) |",
        "> | A | B |\n> | C | D |",
        "- | A | B |\n  | C | D |\n- Next"
    ] {
        let parsed = MarkdownParser.parse(source)
        let edited = MarkdownDocument(blocks: parsed.blocks)
        #expect(parsed.markdown == source)
        #expect(MarkdownParser.parse(edited.markdown).html == edited.html, Comment(rawValue: edited.markdown))
        #expect(MarkdownHTMLRenderer.render(source) == edited.html)
    }
    let doc = MarkdownParser.parse("| A | B |\n| C | D |")
    guard case .table(let table) = doc.blocks.first?.kind else { Issue.record("Expected a table"); return }
    #expect(!table.header)
    #expect(table.rows.count == 2)
    #expect(table.alignments == [.none, .none])
}


@Test func footnotesPreserveSourceAndRoundTripEditedDocuments() {
    let source="A[^N] and **B[^n]**.\r\n\r\n[^N]: First.\r\n    Second."
    let doc=MarkdownParser.parse(source)
    #expect(doc.markdown == source)
    #expect(doc.html == MarkdownHTMLRenderer.render(source))
    let edited=MarkdownDocument(blocks:doc.blocks)
    #expect(edited.markdown.contains("[^N]: First.\r\n    Second."))
    #expect(MarkdownParser.parse(edited.markdown).html == doc.html)
    let editor=MarkdownHTMLRenderer.renderForEditing(source)
    #expect(editor.contains("data-packdown-footnote-reference=\"N\""))
    #expect(editor.contains("&#13;&#10;"))
    #expect(!editor.contains("packdown-fnref-"))
}


@Test func referenceLinksAndImagesRoundTripEditedDocuments() {
    for source in ["[**Guide**][docs] and [Docs].\n\n[docs]: /guide \"A title\"",
                   "**[Guide][docs]**\n\n[docs]: /guide", "[**Guide**][missing]",
                   "![Logo][img] [![Logo][img]][home]\n\n[img]: /logo.svg\n[home]: /home",
                   "| [A][docs] | B |\n\n[docs]: /guide"] {
        let parsed=MarkdownParser.parse(source)
        #expect(parsed.markdown == source)
        #expect(parsed.html == MarkdownHTMLRenderer.render(source))
        let edited=MarkdownDocument(blocks:parsed.blocks)
        #expect(MarkdownParser.parse(edited.markdown).html == parsed.html, Comment(rawValue: edited.markdown))
    }
}
