#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
root="$PWD"
case "${1:-}" in
    "") Tools/build-web.sh --embedded; assets="$root/.build/packdown-web-embedded/assets"; mode="Experimental Embedded Swift" ;;
    --standard) Tools/build-web.sh; assets="$root/.build/packdown-web/assets"; mode="Standard Swift" ;;
    *) echo "Usage: $0 [--standard]" >&2; exit 2 ;;
esac

Tools/build-js.sh

# Build a self-contained HTML playground without module imports or WASM fetches.
stage=$(mktemp -d "$root/.build/demo.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM
sample=$(node --input-type=module -e 'import {demoMarkdown} from "./Tools/demo-content.mjs"; console.log(JSON.stringify(demoMarkdown()))')
(cd "$assets" &&
    npm exec --yes --package=esbuild@0.25.12 -- esbuild --bundle --format=iife --minify --loader:.wasm=binary --define:import.meta.url='""' --define:PACKDOWN_DEMO_MARKDOWN="$sample" < "$root/Tools/demo-entry.js" > "$stage/demo.js")
node --input-type=module - "$stage" "$assets" "$mode" <<'JS'
import {readFileSync, statSync, writeFileSync} from 'node:fs';
const [stage, assets, mode] = process.argv.slice(2);
const kib = file => Math.round(statSync(file).size / 1024);
const logo = readFileSync('packdown.svg', 'utf8');
const script = readFileSync(stage + '/demo.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const html = readFileSync('Tools/demo-template.html', 'utf8')
    .replace('<!-- PACKDOWN_LOGO -->', () => logo)
    .replace('<!-- PACKDOWN_EDITOR_NOTE -->', `PackdownWeb · ${kib(assets + '/PackdownDemo.wasm.gz')} KiB gzipped WASM · ${mode}`)
    .replace('<!-- PACKDOWN_RENDERER_NOTE -->', `PackdownJS · Plain JavaScript · No dependencies · ${statSync('.build/packdown-js/packdown.mjs.gz').size} bytes gzipped`)
    .replace('/* PACKDOWN_RUNTIME */', () => script);
writeFileSync(stage + '/demo.html', html);
JS
mv "$stage/demo.html" "$root/demo.html"
