#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .build/packdown-js
npm exec --yes --package=esbuild@0.25.12 -- esbuild JavaScript/packdown.mjs --bundle --format=esm --minify --outfile=.build/packdown-js/packdown.mjs
gzip -n -kf .build/packdown-js/packdown.mjs
