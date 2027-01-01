# Packdown development

## Simplicity

Say no to what does not earn its place. Remove unnecessary complexity without sacrificing correctness, clarity, usability, accessibility, safety or performance. A little whimsy and delight are essential.

## Workflow

- Agree on the next small, verifiable step; stay within its scope.
- Preserve existing work. Commit, push, deploy or publish only when requested. The public demo is published separately from source on the gh-pages branch; use Tools/deploy-pages.sh.
- Keep documentation accurate and concise. Test changes before handing them back; run the full applicable suite before committing.

## Architecture

- Use one root SwiftPM manifest, with independently selectable library products, conventional `Sources/` and `Tests/`, and pinned, reviewed dependencies. Keep PackdownCore portable and independent of UI, networking and storage.
- PackdownWeb and PackdownUI depend on the core, never on each other. Verify native and WASI compatibility. Embedded Swift is demo-only; production builds use standard Swift.
- Provide host-specific integrations through APIs and adapters, not application-specific library code.
- PackdownJS is a dependency-free renderer, not an editor. Use shared fixtures to enforce exact HTML parity with the core.
- Use PascalCase directory names and lowercase ordinary filenames. Retain conventional Swift and repository filenames.
- Put build scripts in `Tools/`, one per buildable component. Portable scripts must work on macOS and Linux; only the native Mac app requires macOS. Keep generated output out of Git.
- Generate a self-contained root-level `demo.html`; keep separate build assets in `.build/` for browser testing. Keep the native document app in `PackdownMac/`, outside the portable build graph.

## Correctness and security

- Markdown is canonical. Viewing or switching modes must never change it or emit a content-change event.
- Preserve untouched source, unsupported syntax and Unicode. Test round trips, selection, clipboard and undo.
- Never execute or fetch content while parsing. Disable raw HTML by default; explicitly allow trusted elements and attributes, validate URL schemes and bound resource use.

## Editor

- Prefer native text editing and neutral, themeable controls. Preserve a working source textarea if WASM fails.
- No button hover effects. Support keyboard focus, reduced motion, touch, and clear selected/pressed/disabled states.
- The pinned toolbar reserves its own space at the start of rich content using a scrollable right float; opening or closing may reflow the first few lines, not move the editor itself. Use SVG toolbar icons without runtime font dependencies. Hide strikethrough unless the selection has that style or just had it removed; no floating selection toolbar for now.
- Remember presentation preferences locally or through a host adapter, never document content.

## Performance

Measure size, startup, throughput and memory separately from ordinary tests. Rebenchmark only after changes likely to affect performance. Keep PackdownJS minified and compressed size as small as practical without compromising parity.
