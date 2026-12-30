#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${SWIFT_BIN:=swift}"
"$SWIFT_BIN" test
node --test Tests/PackdownJSTests/rendering.test.mjs
Tools/build-js.sh
PACKDOWN_JS_BUNDLE="$PWD/.build/packdown-js/packdown.mjs" node --test Tests/PackdownJSTests/rendering.test.mjs
