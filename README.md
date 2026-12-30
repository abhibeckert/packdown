# ![](packdown.svg) Packdown

A fast, lightweight Markdown toolkit written in Swift for servers, browsers and native apps.

One portable engine. Markdown stays Markdown, in both source and rich-text views.

## Components

- **PackdownCore** — parsing, document model, safe rendering and serialization.
- **PackdownWeb** — embeddable browser editor, linked into your Swift/WASM application.
- **PackdownUI** (future) — native SwiftUI editor.
- **PackdownJS** (future) — tiny, dependency-free browser renderer with identical HTML output to PackdownCore. No WASM required.

The Swift components are independent products in one SwiftPM package.

## Principles

- Preserve untouched Markdown. Render unsupported syntax without losing it.
- Support CommonMark, selected GFM features and optional extensions.
- Safe rendering by default; the host controls permitted embeds.
- Native editing behaviour, configurable appearance and a small runtime.
- Simplicity without austerity: keep only what earns its place, including thoughtful touches of delight.

## Status

Planning. The working prototype has not yet been moved into this repository.

Licensed under [Zero-Clause BSD (0BSD)](LICENSE). *Logo adapted from the public-domain [Markdown Mark](https://github.com/dcurtis/markdown-mark).*
