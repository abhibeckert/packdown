# Packdown roadmap

## Swift parser

- [ ] Refactor PackdownCore into a syntax-only streaming parser. Emit structured
  block and inline events with source ranges as input is parsed. Allow the
  caller to stop after any event without parsing the remaining input or
  constructing a complete document first. Buffer only what the grammar needs.
- [ ] Make HTML rendering, document construction and other processing separate
  consumers of the stream. Preserve the existing HTML output and source
  round-trip behaviour. Test early termination and bounded work.
  PackdownJS need not use this architecture; it still matches the HTML output.

## Markdown language

Implement each feature in both renderers with shared exact-HTML fixtures, and
support editing and round trips where appropriate.

- [ ] Complete Markdown punctuation escaping and CommonMark whitespace/line-break edge cases.
- [ ] ATX headings H1–H6 and Setext H1/H2.
- [ ] Italic, combined bold/italic and strikethrough.
- [ ] Ordered and unordered lists, including nesting.
- [ ] Standard GFM task-list checkboxes (checked and unchecked).
- [ ] Blockquotes and horizontal rules.
- [ ] Links and images with alt text, reference links, safe relative/absolute URLs, and basic HTTP/HTTPS autolinks.
- [ ] Inline and fenced code, optional language identifiers, basic string/number highlighting, indentation-preserving wraps and exact clipboard text.
- [ ] Tables with headers and column alignment.
- [ ] Footnotes.
- [ ] Opt-in, safe static SVG and whitelisted HTML embeds. Default to an empty allowlist; explicitly validate elements, attributes and values.

## Editor

- [ ] Configurable formatting toolbar and heading levels.
- [ ] Contextual selection toolbar with inline or whole-line/block actions.
- [ ] Markdown typing shortcuts for supported inline and block formatting, with undo.
- [ ] Semantic rich-text paste without presentation styles or arbitrary HTML.

## Platform and tooling

- [ ] Verify the portable build scripts on Linux.
- [ ] Create a simple document-based SwiftUI Mac app in `PackdownMac/`. Open ordinary Markdown documents and render them with PackdownCore in a WKWebView. Keep the Xcode project outside the portable SwiftPM build graph; native editing can come later. Provide a macOS build script.
- [ ] Develop PackdownUI, a native SwiftUI editor using PackdownCore.
