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
        MarkdownBlock([.text("hello", bold: true), .hardBreak(bold: true), .text("world", bold: true), .text(" literal *", bold: false)]),
        MarkdownBlock([.text("second", bold: false)])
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
        MarkdownBlock([.text("Title ##", bold: false)], kind: .heading(1)),
        MarkdownBlock([.text("Second", bold: true), .softBreak(bold: false), .text("line", bold: false)], kind: .heading(2)),
        MarkdownBlock([.text("# Literal", bold: false), .softBreak(bold: false), .text("---", bold: false)])
    ])
    #expect(doc.markdown == "# Title \\##\n\n**Second**\nline\n---\n\n\\# Literal\n\\---")
    #expect(MarkdownParser.parse(doc.markdown).html == doc.html)
    let source = "  **Title**  \n===\n\n###### Six"
    #expect(MarkdownParser.parse(source).markdown == source)
    #expect(MarkdownParser.parse(source).blocks.map(\.kind) == [.heading(1), .heading(6)])
}
