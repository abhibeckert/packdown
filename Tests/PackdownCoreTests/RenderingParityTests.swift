import Foundation
import Testing
import PackdownCore

private struct RenderingFixture: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let markdown: String
    let html: String

    var testDescription: String { name }
}

private func renderingFixtures() throws -> [RenderingFixture] {
    let url = try #require(Bundle.module.url(forResource: "rendering", withExtension: "json", subdirectory: "Fixtures"))
    return try JSONDecoder().decode([RenderingFixture].self, from: Data(contentsOf: url))
}

@Test(arguments: try renderingFixtures())
private func renderingParity(_ fixture: RenderingFixture) {
    #expect(MarkdownParser.parse(fixture.markdown).html == fixture.html)
    #expect(MarkdownHTMLRenderer.render(fixture.markdown) == fixture.html)
}
