import '/assets/Editor.js';

export function makeEditor(source, theme = 'default') {
    const field = document.createElement('packdown-editor');
    field.setAttribute('name','markdown');
    field.setAttribute('render-theme',theme);
    field.setAttribute('label','Markdown');
    field.value = source;
    const style = document.createElement('style');
    style.textContent = `packdown-editor[render-theme="show-description"] {
        --markdown-content-background:#fff9e9;
        --markdown-content-color:#331d13;
        --markdown-content-font:18px/1.6 Georgia,serif;
    }`;
    field.append(style);
    return {field, get root() {return field.root;}, async mount() {
        await field.ready;
        if (!field.active) throw field.loadError ?? new Error('Build the demo first.');
    }};
}
