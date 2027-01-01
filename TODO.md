# Packdown roadmap

## Swift parser

- [x] Refactor PackdownCore into a syntax-only streaming parser. Emit structured
  block and inline events with source ranges as input is parsed. Allow the
  caller to stop after any event without parsing the remaining input or
  constructing a complete document first. Buffer only what the grammar needs.
- [x] Make HTML rendering, document construction and other processing separate
  consumers of the stream. Preserve the existing HTML output and source
  round-trip behaviour. Test early termination and bounded work.
  PackdownJS need not use this architecture; it still matches the HTML output.

## Markdown language

Implement each feature in both renderers with shared exact-HTML fixtures, and
support editing and round trips where appropriate.

- [ ] Complete Markdown punctuation escaping and CommonMark whitespace/line-break/reference-definition edge cases.
- [x] ATX headings H1–H6 and Setext H1/H2.
- [x] Italic, combined bold/italic and strikethrough.
- [x] Ordered and unordered lists, including nesting.
- [x] Standard GFM task-list checkboxes (checked and unchecked).
- [x] Blockquotes and horizontal rules.
- [x] Inline links, safe relative/absolute URLs, and basic HTTP/HTTPS autolinks.
- [x] Reference link definitions and resolution without compromising streaming early exit.
- [x] Images with alt text and safe URLs.
- [x] Inline and fenced code, optional language identifiers, basic string/number highlighting for blocks, indentation-preserving wraps and exact clipboard text.
- [x] Tables with optional headers and column alignment.
- [x] Footnotes in both renderers. Initially omit them from rich-text editing and preserve their source; edit them in Markdown mode.
- [ ] Subscript (including safe `<sub>` markup).
- [ ] Markdown Extra definition lists.
- [ ] Opt-in, safe static SVG and whitelisted HTML embeds. Default to an empty allowlist; explicitly validate elements, attributes and values.

## Editor

- [ ] Image uploads and resizing (future; URL-only editing for now).
- [ ] Rich-text footnote editing (future).
- [ ] Configurable formatting toolbar and heading levels.
- [ ] Extend the shared indent/outdent actions to other block types as they are added.
- [ ] Contextual selection toolbar with inline or whole-line/block actions (deferred; use the attached toolbar for now).
- [ ] Markdown typing shortcuts for supported inline and block formatting, with undo.
- [ ] Semantic rich-text paste without presentation styles or arbitrary HTML.

## Platform and tooling

- [x] Audit PackdownJS size and simplify the renderer; retain the existing minifier and runtime independence.
- [ ] Verify the portable build scripts on Linux.
- [x] Host a public static editor and JSON viewer demo on the Packdown
  repository’s GitHub Pages site. Use the synthetic booking JSON example
  from Last Call’s Markdown task; include no private production data.
  Keep generated assets separate from the library source.
- [x] Create the Mac Xcode project and layered app icon.
- [ ] Revisit the app icon when Icon Composer supports size-specific artwork: at 40 pt and below, enlarge the P and arrow and omit the rectangle; at 20 pt and below, show only the P. Keep the existing design at larger sizes.
- [x] Create a simple document-based AppKit Mac app in `PackdownMac/`. Open ordinary Markdown documents and render them with PackdownCore in a WKWebView. Keep the Xcode project outside the portable SwiftPM build graph; native editing can come later. Provide a macOS build script.
- [x] Add editing, saving and autosave to PackdownMac with the standard PackdownWeb WASM component.
- [x] Expose formatting, mode and table commands in native Mac menus; keep unavailable actions visible but disabled.
- [ ] Develop PackdownUI, a native SwiftUI editor using PackdownCore.
- [ ] Add a small standalone Swift CLI (`packdown`) using PackdownCore, for
  occasional rendering by non-Swift applications. Read Markdown from stdin
  (optionally a file), write safe HTML to stdout and report failures on stderr
  with a nonzero exit status. Use standard Swift release builds for macOS and
  Linux; verify output parity with PackdownCore, Unicode, empty input and failure
  handling. No HTTP service or long-running process. Defer until an actual
  caller needs it.
