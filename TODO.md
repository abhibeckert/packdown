# Packdown roadmap

- [ ] Verify the portable build scripts on Linux.
- [ ] Create a simple document-based SwiftUI Mac app in `PackdownMac/`. Open ordinary Markdown documents and render them with PackdownCore in a WKWebView. Keep the Xcode project outside the portable SwiftPM build graph; native editing can come later. Provide a macOS build script.
- [ ] Develop PackdownUI, a native SwiftUI editor using PackdownCore.
- [ ] The editor toolbar should default to open (with a user preference remembering what the user selects if they change it)
- [ ] bug: in rich text view, the editor inserts an extra blank line between paragraphs
