import {init} from './index.js';
import './Editor.js';
import wasm from './PackdownDemo.wasm';
import {renderMarkdown} from '../../packdown-js/packdown.mjs';

(async () => {
    const editor = document.createElement('packdown-editor');
    editor.id = 'editor';
    editor.setAttribute('label','Markdown');
    editor.value = '## A little **Markdown**.\n\nOne *italic* line.  \nAnother ~~crossed-out~~ line with ***both***.\n\n- A list item\n  - A nested item\n- Another item.\n- [ ] Something to do\n- [x] Something done.\n\n> A little **perspective**.\n> > A nested quote.\n\n---\n\nA new section. [Example link](https://example.org), [a reference link][example] and https://example.net.\n\n![Packdown mark](packdown.svg)\n\n| Name | Quantity |\n| --- | ---: |\n| Apples | 3 |\n| Pears | 5 |\n\n| Without | a header |\n| A | B |\n\nInline `let x = 42` stays unhighlighted. Footnotes are supported by the renderer[^demo].\n\n```swift\n    let number = 42\n    let message = "A long line of code wraps while retaining its original indentation, with no horizontal scrolling."\n```\n\n[example]: https://example.org "Reference link"\n\n[^demo]: Footnotes are edited in Markdown mode for now.';
    try {
        await init({module:wasm});
        editor.mountEditor = globalThis.packdownMount;
    } catch {
        editor.mountEditor = () => { throw new Error('Editor unavailable'); };
    }
    document.querySelector('#playground').append(editor);
    await editor.ready;
    const renderer = document.querySelector('#renderer');
    const update = () => {
        renderer.innerHTML = renderMarkdown(editor.value);
    };
    update();
    editor.addEventListener('input', update);
    if (!editor.active) document.querySelector('#status').textContent = 'Rich-text editing is unavailable. Markdown source and preview still work.';
})();
