**Markdown stays Markdown.** Packdown is a lightweight toolkit for servers, browsers and native apps. One portable Swift engine, with a source-first editor and a tiny JavaScript renderer.

[Edit this guide](demo.html) · [View Markdown source](guide.md) · [Explore the project][repository]

## JSON that is a pleasure to read

Packdown's optional JSON viewer takes a dense record and makes it readable without changing a single byte of its source. Switch between **Pretty** and **Raw**, tap an indentation guide to fold a collection, swipe within a folded area, or drag its cut-paper edge to reveal more or less. Long arrays start partly folded. Try copying the example in either mode.

```json
{
  "id": 42,
  "name": "Example booking",
  "email": "patron@example.test",
  "url": "https:\/\/example.test\/bookings\/42",
  "unicode": "Caf\u00e9 \ud83d\ude00",
  "escapes": "Tab\tCarriage return\rCRLF\r\nBackspace\bForm feed\f",
  "notes": "First line\nSecond line\nA deliberately long third line that should wrap neatly at the available width, with a \"quoted phrase\" and a literal \\n that must not become a line break.",
  "paid": true,
  "refund": false,
  "balance": -12.50,
  "rate": 2.5e-3,
  "cleared": null,
  "seats": ["A4", "A5"],
  "availableSeats": ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10", "B11", "B12", "B13", "B14", "B15", "B16", "B17", "B18", "B19", "B20", "B21", "B22", "B23", "B24", "B25", "B26", "B27", "B28", "B29", "B30", "B31", "B32", "B33", "B34", "B35", "B36", "B37", "B38", "B39", "B40"],
  "details": {"count":2,"total":63.00,"currency":"AUD"},
  "items": [{"seat":"A4","price":31.50},{"seat":"A5","price":31.50,"description":"An item with additional details"}],
  "anExtraordinarilyLongKeyThatShouldNotAlignWithOtherKeys": true,
  "ticketReference": "ABCD1234",
  "paymentMethod": "Online",
  "performanceDate": "2027-01-01-19-30"
}
```

The viewer is independent of the editor and renderer.[^viewer] A small WASM lexer identifies tokens; the browser handles the visual presentation.

## A toolkit, not a monolith

| Component | Purpose |
| :--- | :--- |
| **PackdownCore** | Streaming parser, document model and safe HTML rendering |
| **PackdownWeb** | Embeddable Markdown editor |
| **Packdown Highlighter** | Optional JSON viewer |
| **PackdownMac** | Native Markdown document editing |
| **PackdownJS** | Lightweight, dependency-free JavaScript renderer |

### Three things that matter

1. **Preserve the original source.** Markdown stays Markdown.
   - Switching views never rewrites untouched content.
   - Copying returns the original text, not its visual formatting.
2. **Keep components independent.** No editor or highlighting runtime is needed for ordinary rendering.
3. **Make the useful things delightful.** Simplicity without austerity.

> Say no to what does not earn its place. Remove unnecessary complexity without sacrificing correctness, clarity, usability, accessibility, safety or performance.
>
> A little whimsy and delight are essential.

## Native documents

The Mac app opens ordinary Markdown files, with native document windows, a rich-text editor and source editing. Your files remain portable.

![Packdown running on macOS, with its app and document icons in Finder](DemoAssets/packdown-mac.png)

## A small progress checklist

- [x] Streaming parser with separate HTML renderer
- [x] Browser editor and native Mac app
- [x] Pretty and Raw JSON viewing
- [x] Collapsible and resizable JSON previews
- [ ] Definition lists and subscript
- [ ] Rich image uploads and resizing
- [ ] Standalone Swift command-line renderer

See the [full roadmap][roadmap] for the remaining work.

---

## Rendering from Swift

The rendering API is intentionally small. The following example turns a Markdown document into HTML without involving the browser or editor:

```swift
import PackdownCore

let markdown = "# Hello, Packdown!"
let html = MarkdownHTMLRenderer.render(markdown)
```

Use `MarkdownParser.stream` when you need to inspect syntax events directly, such as finding the first heading without parsing the rest of a document.

### Try editing

[Open the live editor](demo.html) to edit this guide, switch between rich text and Markdown source, and watch the rendered result update. Packdown is an early prototype, distributed under the [Zero-Clause BSD licence][license].

[repository]: https://github.com/abhibeckert/packdown
[roadmap]: https://github.com/abhibeckert/packdown/blob/main/TODO.md
[license]: https://github.com/abhibeckert/packdown/blob/main/LICENSE
[^viewer]: Syntax highlighting is provided by a separate Embedded Swift WASM module. The surrounding page opts in to loading it.
