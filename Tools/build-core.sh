#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${SWIFT_BIN:=swift}"
"$SWIFT_BIN" build -c release --target PackdownCore
