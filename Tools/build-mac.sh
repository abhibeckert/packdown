#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ]; then
    echo "PackdownMac requires macOS and Xcode." >&2
    exit 1
fi
xcodebuild -project PackdownMac/PackdownMac.xcodeproj -scheme PackdownMac \
    -destination "platform=macOS,arch=$(uname -m)" \
    -configuration "${BUILD_CONFIGURATION:-Release}" \
    -derivedDataPath "$PWD/.build/packdown-mac" build
