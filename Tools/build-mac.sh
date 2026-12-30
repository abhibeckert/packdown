#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ]; then
    echo "PackdownMac requires macOS and Xcode." >&2
    exit 1
fi
# Production uses standard Swift, not the experimental demo build.
BUILD_CONFIGURATION=release Tools/build-web.sh
root="$PWD"
assets="$PWD/.build/packdown-web/assets"
output="$PWD/.build/packdown-mac-editor"
mkdir -p "$output"
stage=$(mktemp "$output/editor.XXXXXX")
trap 'rm -f "$stage"' EXIT HUP INT TERM
(cd "$assets" &&
    npm exec --yes --package=esbuild@0.25.12 -- esbuild --bundle --format=iife --minify --loader:.wasm=binary --define:import.meta.url='""' < "$root/PackdownMac/editor-entry.js" > "$stage")
chmod 644 "$stage"
mv "$stage" "$output/editor.js"
trap - EXIT HUP INT TERM
xcodebuild -project PackdownMac/PackdownMac.xcodeproj -scheme PackdownMac \
    -destination "platform=macOS,arch=$(uname -m)" \
    -configuration "${BUILD_CONFIGURATION:-Release}" \
    -derivedDataPath "$PWD/.build/packdown-mac" build
