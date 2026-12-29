# Packdown development instructions

## Scope and workflow

- Work in small, independently useful and verifiable phases. Agree on the next feature before expanding scope.
- Preserve the user's working tree. Do not commit, push, deploy or publish without an explicit request. This repository is local-only until publication is separately agreed.
- Maintain the README and technical documentation as decisions change. Do not invent capabilities that have not been implemented or tested.
- Prefer clear Swift APIs, simple code and standard platform facilities. Use Swift Package Manager, pin reviewed dependencies and commit the resolved dependency versions for reproducible application builds.

## Architecture and portability

- Keep PackdownCore independent of all UI frameworks, JavaScriptKit, networking, persistence, and application-specific behaviour.
- PackdownWeb links into WASI executables using JavaScriptKit. Native applications should import PackdownCore or the future PackdownUI product without pulling in browser code.
- Keep app-specific configuration and integrations outside the library. Expose ordinary APIs/adapters for theme settings, host runtime, storage, rendering policy and optional extensions; do not add knowledge of host applications to the core.
- Evaluate mature Markdown parsers for the agreed dialect and actual WASI/native portability before adopting them. Keep the dependency graph minimal and the parser safe for untrusted input.
- Future PackdownJS is a minimal standalone JavaScript renderer, not an editor or WASM wrapper. It must have no runtime dependencies and must not take on host-specific responsibilities such as fetching an API response.
- Maintain shared rendering fixtures for PackdownCore and PackdownJS. Compare their exact HTML output under equivalent policies, including escaping, URL validation, Unicode, whitespace, unsupported syntax and optional extensions. Treat a rendering discrepancy as a bug, not a separate dialect.

## Document integrity and security

- Markdown is the canonical representation. Opening, viewing or switching editor modes alone must not modify its source or emit a content-change event.
- Preserve unsupported syntax and untouched text. Test source round trips, Unicode grapheme clusters, source offsets, whitespace, selection and undo.
- Never execute embedded code or fetch external resources while parsing. Disable raw HTML by default; use explicit allowlists for trusted embeds and validate link/image schemes. Bound input size and nesting as appropriate.
- Keep host-defined extensions optional. Do not assume a particular application, account, storage format, or server.

## Editor interaction and appearance

- Use browser/native editing facilities for keyboard input, selection, IME composition, clipboard and undo where practical. Preserve a usable source textarea if WASM cannot load.
- No hover effects on buttons, including icon buttons. Keep focus, pressed, selected, disabled and active states distinguishable.
- Support keyboard accessibility, reduced motion and touch targets. Formatting controls must not cause document reflow. Do not ship font-dependent toolbar icons; use vector artwork.
- Provide neutral defaults roughly matching native controls. Hosts override styling and content themes without changing editor implementation or document source.
- Keep mode and toolbar preferences device-local by default, using ordinary storage or a replaceable adapter. Never store document content as a preference.

## Verification and performance

- Test each change through the real entry point, not only mocked component logic. Include native parser unit tests and real browser integration tests as those products are introduced.
- Test the core on macOS, Linux and WASI; test platform-specific UI products on their supported platforms. Do not claim platform support without verification.
- Benchmark representative documents, memory use and WASM size/startup separately from ordinary unit tests. Repeat performance measurements when changes are likely to materially affect performance, not on every small edit.
- When PackdownJS is implemented, track minified and compressed download size, cold startup and rendering throughput with representative documents. Keep its renderer as small and fast as practical without compromising output parity or safety.
- Run relevant checks before handing back changes and the full applicable suite before a requested commit; report any unverified paths or failures.
