#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
root="$PWD"
case "${1:-}" in
    "") publish=yes ;;
    --build-only) publish=no ;;
    *) echo "Usage: $0 [--build-only]" >&2; exit 2 ;;
esac

# Match the installed SDK on macOS rather than Xcode's default compiler.
# An explicitly selected Swift toolchain still takes precedence.
if [ -z "${SWIFT_BIN:-}" ]; then
    sdk="${SWIFT_WASM_SDK:-swift-6.4.4-RELEASE_wasm}"
    version=${sdk#swift-}
    version=${version%%_wasm*}
    installed="$HOME/Library/Developer/Toolchains/swift-$version.xctoolchain/usr/bin/swift"
    if [ -x "$installed" ]; then export SWIFT_BIN="$installed"; fi
fi
Tools/build-demo.sh
Tools/build-highlighter.sh
site="$root/.build/packdown-pages"
mkdir -p "$site"
# The public guide showcases the full Swift renderer, not the deliberately
# minimal PackdownJS component. Compile a demo-only native rendering helper.
compiler=${SWIFTC_BIN:-swiftc}
if [ -z "${SWIFTC_BIN:-}" ] && [ -n "${SWIFT_BIN:-}" ] && [ -x "$(dirname "$SWIFT_BIN")/swiftc" ]; then
    compiler="$(dirname "$SWIFT_BIN")/swiftc"
fi
helper="$root/.build/packdown-demo-renderer"
if [ "$(uname)" = Darwin ]; then
    set -- -sdk "$(xcrun --sdk macosx --show-sdk-path)"
else
    set --
fi
"$compiler" "$@" -parse-as-library Sources/PackdownCore/*.swift Tools/render-demo.swift -o "$helper"
node --input-type=module -e 'import {demoMarkdown} from "./Tools/demo-content.mjs"; process.stdout.write(demoMarkdown())' > "$site/guide.md"
"$helper" < "$site/guide.md" > "$site/guide.html"
python3 - "$site" <<'PY'
from pathlib import Path
import hashlib
import sys
site = Path(sys.argv[1])
template = Path('Tools/pages-template.html').read_text()
content = (site / 'guide.html').read_text()
# The module propagates its query to the WASM and stylesheet. A fresh
# deployment must not reuse the previous preview's cached code.
assets = Path('.build/packdown-highlighter/assets')
digest = hashlib.sha256()
for name in ('highlighter.js', 'highlighter.css', 'highlighter.wasm'):
    digest.update((assets / name).read_bytes())
module = 'highlighter.js?v=' + digest.hexdigest()[:12]
(site / 'index.html').write_text(template.replace('<!-- MARKDOWN_DEMO -->', content)
    .replace('src="highlighter.js"', 'src="' + module + '"'))
PY
cp demo.html packdown.svg "$site/"
if [ -f DemoAssets/packdown-mac.png ]; then
    mkdir -p "$site/DemoAssets"
    cp DemoAssets/packdown-mac.png "$site/DemoAssets/"
fi
for file in highlighter.js highlighter.css highlighter.wasm; do
    cp ".build/packdown-highlighter/assets/$file" "$site/"
done
touch "$site/.nojekyll"
printf 'Built demo: %s/index.html\n' "$site"
[ "$publish" = yes ] || exit 0

# Keep generated files out of the source branch and never force-push.
# Build before obtaining a deployment checkout so failed builds cannot publish.
remote=$(git remote get-url origin)
author=$(git config user.name)
email=$(git config user.email)
revision=$(git rev-parse --short HEAD)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
if git ls-remote --exit-code --heads "$remote" refs/heads/gh-pages >/dev/null; then
    git clone --single-branch --branch gh-pages --depth 1 "$remote" "$work"
else
    status=$?
    [ "$status" -eq 2 ] || exit "$status"
    git -C "$work" init -b gh-pages
    git -C "$work" remote add origin "$remote"
fi
cp "$site/index.html" "$site/guide.md" "$site/demo.html" "$site/packdown.svg" "$site/highlighter.js" "$site/highlighter.css" "$site/highlighter.wasm" "$site/.nojekyll" "$work/"
git -C "$work" add -- index.html guide.md demo.html packdown.svg highlighter.js highlighter.css highlighter.wasm .nojekyll
if [ -f DemoAssets/packdown-mac.png ]; then
    mkdir -p "$work/DemoAssets"
    cp "$site/DemoAssets/packdown-mac.png" "$work/DemoAssets/"
    git -C "$work" add -- DemoAssets/packdown-mac.png
fi
if git -C "$work" diff --cached --quiet; then
    echo 'Demo already up to date.'
else
    git -C "$work" -c user.name="$author" -c user.email="$email" commit -m "Publish Packdown demo ($revision)"
    git -C "$work" push origin HEAD:gh-pages
fi
