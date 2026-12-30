#!/bin/sh
set -eu
cd "$(dirname "$0")/../PackdownMac"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/packdown-document-icon.XXXXXX")
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
update() {
    sips -s format png "$1" --out "$tmp/source.png" >/dev/null
    for size in 16 32 128 256; do
        sips -z "$size" "$size" "$tmp/source.png" --out "Assets.xcassets/$2.iconset/icon_${size}x${size}.png" >/dev/null
        double=$((size * 2))
        sips -z "$double" "$double" "$tmp/source.png" --out "Assets.xcassets/$2.iconset/icon_${size}x${size}@2x.png" >/dev/null
    done
}
update markdown-badge.svg MarkdownBadge
update markdown-paper.svg MarkdownPaper
