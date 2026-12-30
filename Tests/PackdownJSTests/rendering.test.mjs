import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {renderMarkdown} = await import(process.env.PACKDOWN_JS_BUNDLE
    ? pathToFileURL(process.env.PACKDOWN_JS_BUNDLE) : '../../JavaScript/packdown.mjs');

const fixtures = JSON.parse(readFileSync(new URL('../PackdownCoreTests/Fixtures/rendering.json',import.meta.url),'utf8'));
for (const {name,markdown,html} of fixtures) {
    test(name, () => assert.equal(renderMarkdown(markdown),html));
}
