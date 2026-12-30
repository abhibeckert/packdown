import Testing
@testable import PackdownCore

@Test func paragraphsAndBreaks() {
    let source = "First\nline  \nBreak\n\nSecond\\\nThird"
    let doc = MarkdownParser.parse(source)
    #expect(doc.paragraphs.count == 2)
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
    let doc = MarkdownDocument(paragraphs: [
        MarkdownParagraph([.text("hello", bold: true), .hardBreak(bold: true), .text("world", bold: true), .text(" literal *", bold: false)]),
        MarkdownParagraph([.text("second", bold: false)])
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
