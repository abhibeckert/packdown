// Single synthetic sample for the public guide and standalone editor.
import {readFileSync, existsSync} from 'node:fs';
export function demoMarkdown() {
    const guide = readFileSync(new URL('demo-guide.md', import.meta.url), 'utf8');
    const json = readFileSync(new URL('demo-json.json', import.meta.url), 'utf8').trimEnd();
    const screenshot = new URL('../DemoAssets/packdown-mac.png', import.meta.url);
    return guide.replace('<!-- JSON_SAMPLE -->', () => json)
        .replace('<!-- MAC_IMAGE -->', () => existsSync(screenshot)
            ? '![Packdown running on macOS, with its app and document icons in Finder](DemoAssets/packdown-mac.png)'
            : '![Packdown mark](packdown.svg)');
}
