# ![](packdown.svg) Packdown

A fast, lightweight Markdown toolkit written in Swift, distributed with Swift Package Manager, for native apps, browsers and servers.

Packdown treats Markdown as a native document format. Applications can embed a rich-text editor or edit the Markdown source directly, using one shared portable engine. Opening or displaying an existing document should never require rewriting it.

## Project status

This repository is at the planning stage. The initial prototype lives in another project; no implementation has been moved here yet.

## Architecture

One SwiftPM package will expose independent library products:

- **PackdownCore**: portable document model, parsing, Markdown serialization, safe HTML rendering, plain text and heading extraction. No browser, UI, networking or storage dependencies.
- **PackdownWeb**: embeddable browser editor compiled to WebAssembly using JavaScriptKit, with a thin JavaScript web-component wrapper and neutral CSS. Hosts can link it into their own WASM executable rather than needing a second runtime.
- **PackdownUI** (future): native SwiftUI editor control using the same core. Its platform-specific dependencies are not required by servers or WASM.

Native servers import the core directly. Both editors depend on the core, not on each other. A standalone browser example and loader can be provided for websites without an existing Swift/WASM runtime.

**PackdownJS** (future) is a separate, standalone JavaScript renderer for client-side Markdown-to-HTML rendering in the browser. It is intended for sites that need rendered Markdown but not an editor or a Swift/WASM runtime. For example, a WordPress plugin could render show descriptions fetched from an API locally in the browser. It has no runtime dependencies, prioritises the smallest practical script and fastest rendering, and must produce identical HTML to PackdownCore for the same Markdown and rendering policy. Both renderers use a common fixture corpus and automated parity tests. The higher-level editor and Swift runtime are not part of its bundle.

## Principles

- Markdown remains the canonical representation, not HTML or an application-specific JSON document. Preserve untouched source exactly and minimise changes outside the edited region.
- Use a deliberately supported dialect: ordinary CommonMark and useful GitHub-flavoured features, with explicit optional extensions. Render unsupported syntax legibly rather than silently losing it.
- Rich-text and source modes are two views of the same document. Use native text editing, selection, clipboard, undo and accessible controls wherever possible.
- Make the UI configurable: compact toolbar, contextual formatting tools, neutral browser-native defaults, host-supplied light/dark content themes, and optional device-local preferences.
- Keep the core safe by default. Parsing never executes code or fetches resources. Raw HTML is disabled unless explicitly allowed by the host; validate allowed elements, attributes and URL schemes.
- Prioritise measured performance, low memory use and small binaries. Avoid unnecessary dependencies and per-keystroke whole-document rewrites.

## Planned Markdown support

Paragraphs and line breaks; headings; bold, italic and strikethrough; lists and task items; quotes and horizontal rules; links and images; inline and fenced code; aligned tables and footnotes. Add basic syntax highlighting, indentation-preserving wrapping and faithful copy/paste. Custom syntax and trusted embeds are opt-in, rather than hard-coded to an application.

## Visual identity

The Packdown logo follows the public-domain [Markdown Mark](https://github.com/dcurtis/markdown-mark): the same rounded rectangular outline and down arrow, with an outlined Gill Sans Bold **P** replacing the **M**. The scalable artwork is in [packdown.svg](packdown.svg), with a nominal size of 39 × 24 pixels for the README heading.
