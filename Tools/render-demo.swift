@main
enum RenderDemo {
    static func main() {
        var source = ""
        while let line = readLine(strippingNewline: false) { source += line }
        print(MarkdownHTMLRenderer.render(source), terminator: "")
    }
}
