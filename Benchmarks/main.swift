import Foundation

// Explicit standalone benchmark, not included in SwiftPM correctness tests.
let unit = "A **bold** line with Unicode 👩🏽‍💻 and & text.  \nNext line.\n\nAnother normal paragraph with **emphasis**."
let clock = ContinuousClock()
var checksum = 0
print("Fixture\tUTF8 bytes\tIterations\tParse median ms\tParse p95 ms\tRender median ms\tRender p95 ms\tDirect median ms\tDirect p95 ms")
func milliseconds(_ duration: Duration) -> Double {
    let c = duration.components
    return Double(c.seconds) * 1000 + Double(c.attoseconds) / 1e15
}
func quantile(_ values: [Double], _ q: Double) -> Double {
    let sorted = values.sorted()
    return sorted[max(0, Int(ceil(q * Double(sorted.count))) - 1)]
}
for (name, repeats, iterations) in [("small", 8, 100), ("typical", 100, 60), ("large", 1000, 25)] {
    let text = Array(repeating: unit, count: repeats).joined(separator: "\n\n")
    for _ in 0..<5 {
        checksum += MarkdownParser.parse(text).html.utf8.count
        checksum += MarkdownHTMLRenderer.render(text).utf8.count
    }
    var parse: [Double] = [], render: [Double] = [], direct: [Double] = []
    for _ in 0..<iterations {
        let start = clock.now
        let doc = MarkdownParser.parse(text)
        let parsed = clock.now
        let html = doc.html
        let rendered = clock.now
        checksum += html.utf8.count
        parse.append(milliseconds(start.duration(to: parsed)))
        render.append(milliseconds(parsed.duration(to: rendered)))
        let directStart = clock.now
        let directHTML = MarkdownHTMLRenderer.render(text)
        let directEnd = clock.now
        checksum += directHTML.utf8.count
        direct.append(milliseconds(directStart.duration(to: directEnd)))
    }
    let timings = [quantile(parse, 0.5), quantile(parse, 0.95), quantile(render, 0.5), quantile(render, 0.95), quantile(direct, 0.5), quantile(direct, 0.95)]
    print(([name, String(text.utf8.count), String(iterations)] + timings.map { String(format:"%.3f", $0) }).joined(separator:"\t"))
}
print("Checksum: \(checksum)")
