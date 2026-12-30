#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${SWIFTC:=swiftc}"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/packdown-benchmark.XXXXXX")
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
case "$(uname -s)" in
    Darwin) set -- -sdk "$(xcrun --sdk macosx --show-sdk-path)" ;;
    *) set -- ;;
esac
"$SWIFTC" "$@" -O ../Sources/PackdownCore/Markdown.swift ../Benchmarks/main.swift -o "$tmp/markdown-benchmark"
printf 'Commit: '; git rev-parse --short HEAD
printf 'Host: '; uname -sm
"$SWIFTC" --version
case "$(uname -s)" in
    Darwin) /usr/bin/time -l "$tmp/markdown-benchmark" ;;
    *) "$tmp/markdown-benchmark" ;;
esac
