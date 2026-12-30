#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
resources="$PWD/.build/packdown-mac/Build/Products/${BUILD_CONFIGURATION:-Release}/Packdown.app/Contents/Resources"
test -f "$resources/editor.js" || { echo 'Run Tools/build-mac.sh first.' >&2; exit 1; }
test_dir=$(mktemp -d "$PWD/.build/mac-tests.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT HUP INT TERM
xcrun swiftc -swift-version 6 -parse-as-library PackdownMac/MarkdownFile.swift Tests/PackdownMacTests/DocumentTests.swift -o "$test_dir/PackdownDocumentTests"
"$test_dir/PackdownDocumentTests" "$resources"
