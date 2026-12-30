# ![](packdown.svg) Packdown

A fast, lightweight Markdown toolkit written in Swift for servers, browsers and native apps.

One portable engine. Markdown stays Markdown, in both source and rich-text views.

## Components

- **PackdownCore** — stoppable syntax event stream, document model, safe rendering and serialization.
- **PackdownWeb** — embeddable browser editor, linked into your Swift/WASM application.
- **PackdownMac** — native Markdown document editor using PackdownWeb, with contextual format menus.
- **PackdownUI** (future) — native SwiftUI editor.
- **PackdownJS** — tiny, dependency-free browser renderer with identical HTML output to PackdownCore. No WASM required.

The Swift components are independent products in one SwiftPM package.

## Principles

- Preserve untouched Markdown. Render unsupported syntax without losing it.
- Support CommonMark, selected GFM features and optional extensions.
- Safe rendering by default; the host controls permitted embeds.
- Native editing behaviour, configurable appearance and a small runtime.
- Simplicity without austerity: keep only what earns its place, including thoughtful touches of delight.

## Status

Early prototype: paragraphs, line breaks, headings, bold, italic, strikethrough, nested lists, task lists, blockquotes, horizontal rules, inline and reference links, images, code, tables and footnotes. Tables begin with a pipe; a separator after the first row marks a header, while a separator before the first row specifies alignment without a header. Reference definitions are single-line, top-level blocks. Footnotes use `[^id]` with top-level definitions and are edited in Markdown mode.

Run `Tools/test-parity.sh` to test Swift and JavaScript against the same rendering fixtures. With the Swift WASM SDK, Node.js and
Binaryen installed, run `Tools/build-demo.sh` and open the generated `demo.html` directly in your browser. The demo uses experimental Embedded Swift; use `--standard` for a regular WASM build.
Run `Tools/test-browser.mjs` with Chrome installed for browser tests. Run `node Benchmarks/javascript.mjs` after building PackdownJS to measure renderer performance.
On macOS, `Tools/build-mac.sh` bundles the standard Swift WASM editor and builds the signed Packdown app. The generated editor resource is required for subsequent Xcode builds. Run `Tools/test-mac.sh` to test document editing and saving in WebKit. See [TODO.md](TODO.md) for upcoming work.

Packdown is licensed under [Zero-Clause BSD (0BSD)](LICENSE). Logo adapted from the public-domain [Markdown Mark](https://github.com/dcurtis/markdown-mark).
