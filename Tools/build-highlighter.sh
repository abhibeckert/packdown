#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${SWIFT_BIN:=swift}"
: "${SWIFT_WASM_SDK:=swift-6.4.4-RELEASE_wasm-embedded}"
: "${SWIFTC_BIN:=swiftc}"
# On macOS use the matching separately installed release toolchain if present.
version=${SWIFT_WASM_SDK#swift-}
version=${version%%_wasm*}
installed="$HOME/Library/Developer/Toolchains/swift-$version.xctoolchain/usr/bin/swiftc"
if [ "$SWIFTC_BIN" = swiftc ] && [ -x "$installed" ]; then SWIFTC_BIN="$installed"; fi
config=$("$SWIFT_BIN" sdk configure --show-configuration "$SWIFT_WASM_SDK" wasm32-unknown-wasip1)
sdk=$(printf '%s\n' "$config" | sed -n 's/^sdkRootPath: //p')
resources=$(printf '%s\n' "$config" | sed -n 's/^swiftResourcesPath: //p')
test -d "$sdk" && test -d "$resources"
command -v wasm-opt >/dev/null || { echo 'Install Binaryen (wasm-opt).' >&2; exit 1; }
output="$PWD/.build/packdown-highlighter"
mkdir -p "$output"
stage=$(mktemp -d "$output/.build.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM
"$SWIFTC_BIN" -target wasm32-unknown-wasip1 -sdk "$sdk" -resource-dir "$resources" \
    -Xclang-linker -resource-dir -Xclang-linker "$resources/clang" \
    -enable-experimental-feature Embedded -wmo -Osize -parse-as-library -static-stdlib \
    -Xclang-linker -mexec-model=reactor -Xlinker --gc-sections \
    -Xlinker --export=packdown_allocate -Xlinker --export=packdown_free \
    -Xlinker --export=packdown_next_token -Xlinker --export=packdown_next_escape -Xlinker --export=packdown_unicode_scalar \
    Sources/PackdownHighlighter/main.swift -o "$stage/highlighter.wasm"
wasm-opt -Oz --strip-debug "$stage/highlighter.wasm" -o "$stage/highlighter.wasm"
cp Sources/PackdownHighlighter/Browser/* "$stage/"
for file in "$stage"/*; do gzip -n -kf "$file"; done
old="$stage.previous"
if [ -d "$output/assets" ]; then mv "$output/assets" "$old"; fi
if ! mv "$stage" "$output/assets"; then
    if [ -d "$old" ]; then mv "$old" "$output/assets"; fi
    exit 1
fi
rm -rf "$old"
trap - EXIT HUP INT TERM
wc -c "$output"/assets/*
