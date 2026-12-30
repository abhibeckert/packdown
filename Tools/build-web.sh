#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${SWIFT_BIN:=swift}"
: "${SWIFT_WASM_SDK:=swift-6.4.4-RELEASE_wasm}"
: "${BUILD_CONFIGURATION:=release}"
scratch="$PWD/.build"
output="$PWD/.build/packdown-web"
case "${1:-}" in
    --embedded)
        # Demo-only experiment. The normal library/browser build stays standard.
        export PACKDOWN_EMBEDDED_DEMO=1 JAVASCRIPTKIT_EXPERIMENTAL_EMBEDDED_WASM=true
        SWIFT_WASM_SDK="$SWIFT_WASM_SDK-embedded"
        scratch="$PWD/.build/embedded"
        output="$PWD/.build/packdown-web-embedded"
        set -- --build-system native --scratch-path "$scratch"
        ;;
    "") set -- ;;
    *) echo "Usage: $0 [--embedded]" >&2; exit 2 ;;
esac
# Release assets must be stripped and size-optimised; JavaScriptKit otherwise
# silently copies the unoptimised binary when Binaryen is unavailable.
if [ "$BUILD_CONFIGURATION" = release ]; then
    command -v wasm-opt >/dev/null || { echo 'Install Binaryen (wasm-opt) before building release assets.' >&2; exit 1; }
    optimizer=$(wasm-opt --version)
    mkdir -p "$scratch"
    if [ "$(cat "$scratch/wasm-opt-version" 2>/dev/null || true)" != "$optimizer" ]; then
        # Invalidate only generated packaging intermediates, not Swift build caches.
        rm -f "$scratch/plugins/PackageToJS/outputs/Package.tmp/PackdownDemo.wasm.no-dwarf" "$scratch/plugins/PackageToJS/outputs/Package/PackdownDemo.wasm"
    fi
fi
"$SWIFT_BIN" package "$@" --swift-sdk "$SWIFT_WASM_SDK" js --product PackdownDemo -c "$BUILD_CONFIGURATION"
if [ "$BUILD_CONFIGURATION" = release ]; then printf '%s\n' "$optimizer" > "$scratch/wasm-opt-version"; fi
bundle="$scratch/plugins/PackageToJS/outputs/Package"
test -f "$bundle/index.js"
(cd "$bundle" && npm install --ignore-scripts --no-audit --no-fund --omit=dev)
# Serve the generated runtime locally, including its WASI polyfill. Bundle the
# JS imports and retain the WASM binary at the path referenced by the loader.
mkdir -p "$output"
stage=$(mktemp -d "$output/.packdown-build.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM
if [ "$BUILD_CONFIGURATION" = release ]; then
    set -- --minify
else
    set --
fi
# The bundled runtime carries its dependency notices; PackdownJS has none.
notice=$(printf '/*! JavaScriptKit\n'; cat "$scratch/checkouts/JavaScriptKit/LICENSE"; printf '\nBrowser WASI Shim (MIT)\n'; cat "$bundle/node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT"; printf '\n*/')
npm exec --yes --package=esbuild@0.25.12 -- esbuild "$bundle/index.js" --bundle --platform=browser --format=esm "$@" --banner:js="$notice" --outfile="$stage/index.js"
(cd "$bundle" && find . -path './node_modules' -prune -o -name '*.wasm' -print | while IFS= read -r binary; do
    mkdir -p "$stage/$(dirname "$binary")"
    cp "$binary" "$stage/$binary"
done)
test -f "$stage/PackdownDemo.wasm"
cp Sources/PackdownWeb/Browser/*.js "$stage/"
for file in "$stage"/*.wasm "$stage"/*.js; do gzip -n -kf "$file"; done
# A failed compiler or bundler run must leave the previous build untouched.
old="$stage.previous"
if [ -d "$output/assets" ]; then mv "$output/assets" "$old"; fi
if ! mv "$stage" "$output/assets"; then
    if [ -d "$old" ]; then mv "$old" "$output/assets"; fi
    exit 1
fi
rm -rf "$old"
trap - EXIT HUP INT TERM
printf 'Built Packdown WASM assets:\n'
find "$output/assets" -type f -exec du -h {} \;
