const selector = 'pre > code.language-json:not(.packdown-json)';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {ignoreBOM: true});
const maxBytes = 1024 * 1024;
const preferenceKey = 'packdown.viewer.json.mode';
const propertyGroups = new WeakMap();
let pendingAlignment = false;
function alignPrettyBlocks() {
    if (pendingAlignment) return;
    pendingAlignment = true;
    requestAnimationFrame(() => {
        pendingAlignment = false;
        if (mode === 'pretty') for (const code of document.querySelectorAll('code.packdown-json')) {
            alignKeys(code);
            refreshFoldGuides(code);
        }
    });
}
window.addEventListener('resize', alignPrettyBlocks);
document.fonts?.ready.then(alignPrettyBlocks);

function resetKeyAlignment(code) {
    for (const group of propertyGroups.get(code) || []) for (const property of group) {
        if (!property) continue;
        property.gap.removeAttribute('data-aligned');
        property.gap.style.removeProperty('--packdown-json-gap-width');
        if (property.value) {
            property.value.style.removeProperty('--packdown-json-prefix-px');
            property.value.classList.toggle('packdown-json-keyed-value', property.spaced);
        }
    }
}
function alignKeys(code) {
    resetKeyAlignment(code);
    const groups = propertyGroups.get(code);
    if (!groups?.length || mode !== 'pretty') return;
    const origin = code.getBoundingClientRect();
    // The browser supplies the actual monospace cell width and key geometry;
    // this accounts for decoded Unicode and smaller punctuation.
    const measure = document.createElement('span');
    measure.style.cssText = 'position:absolute;visibility:hidden;display:inline-block;width:1ch;padding:0;border:0';
    code.append(measure);
    const cell = measure.getBoundingClientRect().width;
    measure.remove();
    if (!(cell > 0)) return;
    // Ordinary property names differing by up to six monospace cells
    // belong together; a genuinely wide outlier splits the run.
    const widthTolerance = 6 * cell;
    const measurements = [];
    for (const group of groups) {
        let run = [], min = Infinity, max = -Infinity;
        const finish = () => {
            if (run.length > 1) {
                const right = run.reduce((max, row) => Math.max(max, row.right), -Infinity);
                // Fit the widest actual key and colon, with one cell of
                // breathing room, rather than padding to an arbitrary grid.
                const target = right + cell;
                if (target < origin.right - 8 * cell) {
                    for (const row of run) measurements.push({...row, target});
                }
            }
            run = []; min = Infinity; max = -Infinity;
        };
        for (const property of group) {
            if (!property) { finish(); continue; }
            const key = property.key.getBoundingClientRect();
            const colon = property.colon.getBoundingClientRect();
            const width = colon.right - key.left;
            // A wrapped key or colon is not a candidate for this run.
            if (property.key.getClientRects().length !== 1 || colon.top > key.bottom || width <= 0) {
                finish(); continue;
            }
            if (run.length && (Math.abs(key.left - run[0].left) > 1 ||
                Math.max(max, width) - Math.min(min, width) > widthTolerance + .5)) finish();
            run.push({property, width, left:key.left, right:colon.right});
            min = Math.min(min, width); max = Math.max(max, width);
        }
        finish();
    }
    // Apply the presentation widths only after all measurements are read.
    for (const {property, right, target} of measurements) {
        property.gap.style.setProperty('--packdown-json-gap-width', (target - right) + 'px');
        property.gap.dataset.aligned = '';
        if (property.value) {
            property.value.style.setProperty('--packdown-json-prefix-px', (target - origin.left) + 'px');
            property.value.classList.add('packdown-json-keyed-value');
        }
    }
}

let mode = 'pretty';
try {
    if (localStorage.getItem(preferenceKey) === 'raw') mode = 'raw';
} catch { /* Storage is optional. */ }
let foldID = 0;
const foldAnimations = new WeakMap();
function minimumPreviewHeight(body) {
    const style = getComputedStyle(body);
    return 1.5 * parseFloat(style.lineHeight) + .1875 * parseFloat(style.fontSize) + 4;
}
function stopFoldAnimation(fold) {
    foldAnimations.get(fold)?.cancel();
    foldAnimations.delete(fold);
    fold.removeAttribute('data-animating');
}
function resizeFoldPreview(fold, height) {
    const body = fold.children[1];
    const full = body.scrollHeight;
    const minimum = Math.min(full, minimumPreviewHeight(body));
    const next = Math.max(minimum, Math.min(full, height));
    stopFoldAnimation(fold);
    fold.removeAttribute('data-auto-collapsed');
    fold.style.setProperty('--packdown-json-preview-size', next + 'px');
    return next >= full - 1;
}
function refreshFoldGuides(code) {
    const guides = code.querySelectorAll('.packdown-json-guide');
    for (const guide of guides) {
        const fold = guide.parentElement;
        const body = guide.nextElementSibling;
        const edge = body.nextElementSibling;
        const hidden = !!fold.parentElement.closest('.packdown-json-fold[data-collapsed]');
        // Auto-fold only once, on the first Pretty layout. An explicit
        // expansion, drag or Raw/Pretty switch must not trigger it again.
        if (mode === 'pretty' && fold.hasAttribute('data-auto-pending')) {
            const count = Number(fold.dataset.autoPending);
            fold.removeAttribute('data-auto-pending');
            const lineHeight = parseFloat(getComputedStyle(body).lineHeight);
            if ((count >= 20 || body.scrollHeight > 24 * lineHeight) &&
                body.scrollHeight > 10 * lineHeight) {
                fold.dataset.collapsed = '';
                fold.dataset.autoCollapsed = '';
            }
        }
        const collapsed = fold.hasAttribute('data-collapsed');
        guide.tabIndex = mode === 'pretty' && !hidden ? 0 : -1;
        if (hidden && mode === 'pretty') guide.setAttribute('aria-hidden', 'true');
        else guide.removeAttribute('aria-hidden');
        if (mode === 'pretty') {
            guide.disabled = !collapsed && body.scrollHeight <= minimumPreviewHeight(body) + 1;
        }
        if (mode === 'pretty' && collapsed && !hidden) {
            body.tabIndex = 0;
            body.setAttribute('role', 'region');
            body.setAttribute('aria-label', 'Scrollable preview of ' + fold.dataset.summary);
        } else {
            body.removeAttribute('tabindex');
            body.removeAttribute('role');
            body.removeAttribute('aria-label');
        }
        guide.setAttribute('aria-expanded', String(!collapsed));
        guide.setAttribute('aria-label', (collapsed ? 'Expand ' : 'Collapse ') + fold.dataset.summary);
        guide.title = guide.getAttribute('aria-label');
        edge.tabIndex = mode === 'pretty' && collapsed && !hidden ? 0 : -1;
        edge.setAttribute('aria-hidden', String(mode !== 'pretty' || !collapsed || hidden));
        edge.setAttribute('aria-label', 'Expand ' + fold.dataset.summary);
        edge.title = edge.getAttribute('aria-label') + ' (drag to resize)';
    }
}
function setFold(fold, collapsed, animate = true) {
    const body = fold.children[1];
    const before = body.getBoundingClientRect().height;
    stopFoldAnimation(fold);
    fold.removeAttribute('data-auto-pending');
    fold.removeAttribute('data-auto-collapsed');
    fold.style.removeProperty('--packdown-json-preview-size');
    fold.toggleAttribute('data-collapsed', collapsed);
    const after = body.getBoundingClientRect().height;
    const code = fold.closest('code');
    if (animate && mode === 'pretty' && !matchMedia('(prefers-reduced-motion: reduce)').matches && Math.abs(before-after) > 1) {
        fold.dataset.animating = '';
        const animation = body.animate([{maxBlockSize: before + 'px'}, {maxBlockSize: after + 'px'}],
            {duration: 180, easing: 'ease-in-out'});
        foldAnimations.set(fold, animation);
        animation.onfinish = () => {
            if (foldAnimations.get(fold) !== animation) return;
            foldAnimations.delete(fold);
            fold.removeAttribute('data-animating');
            refreshFoldGuides(code);
        };
    }
    refreshFoldGuides(code);
}
function addFold(collection, depth) {
    const fold = span('packdown-json-fold');
    const body = span('packdown-json-fold-body');
    body.id = 'packdown-json-fold-' + ++foldID;
    const object = collection.kind === '{';
    const noun = object ? (collection.count === 1 ? 'property' : 'properties') : (collection.count === 1 ? 'item' : 'items');
    fold.dataset.summary = (object ? 'object' : 'array') + ' (' + collection.count + ' ' + noun + ')';
    fold.style.setProperty('--packdown-json-indent', 2 * depth);
    if (!object) fold.dataset.autoPending = collection.count;
    const guide = document.createElement('button');
    guide.type = 'button';
    guide.className = 'packdown-json-guide';
    guide.setAttribute('aria-controls', body.id);
    guide.addEventListener('click', () => setFold(fold, !fold.hasAttribute('data-collapsed')));
    const edge = document.createElement('button');
    edge.type = 'button';
    edge.className = 'packdown-json-tear';
    edge.setAttribute('aria-controls', body.id);
    let drag, suppressClickUntil = 0;
    edge.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || drag) return;
        suppressClickUntil = 0;
        drag = {
            id: event.pointerId, y: event.clientY,
            height: body.getBoundingClientRect().height,
            preview: fold.style.getPropertyValue('--packdown-json-preview-size'),
            automatic: fold.hasAttribute('data-auto-collapsed'),
            moved: false, full: false
        };
        // Capture on touch and mouse so the handle keeps following the
        // finger even when the cut moves away from its starting position.
        try { edge.setPointerCapture(event.pointerId); } catch { /* Pointer already ended. */ }
    });
    edge.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;
        const delta = event.clientY - drag.y;
        if (!drag.moved && Math.abs(delta) < 4) return;
        drag.moved = true;
        drag.full = resizeFoldPreview(fold, drag.height + delta);
        event.preventDefault();
    });
    // Safari can otherwise begin a native pan before a moving handle
    // receives its next pointer event. Disable the native gesture only on
    // the cut edge; the adjacent preview remains a native scroll region.
    edge.addEventListener('touchmove', event => {
        if (drag && event.cancelable) event.preventDefault();
    }, {passive: false});
    function finishDrag(event, cancelled) {
        if (!drag || event.pointerId !== drag.id) return;
        const previous = drag;
        drag = undefined;
        if (!previous.moved) return;
        // Some touch browsers synthesize a delayed click after a drag.
        // A new pointerdown immediately clears the guard for a real tap.
        suppressClickUntil = performance.now() + 500;
        if (cancelled) {
            fold.toggleAttribute('data-auto-collapsed', previous.automatic);
            if (previous.preview) fold.style.setProperty('--packdown-json-preview-size', previous.preview);
            else fold.style.removeProperty('--packdown-json-preview-size');
        } else if (previous.full) {
            setFold(fold, false, false);
            if (document.activeElement === edge) guide.focus();
        }
        refreshFoldGuides(fold.closest('code'));
    }
    edge.addEventListener('pointerup', event => finishDrag(event, false));
    edge.addEventListener('pointercancel', event => finishDrag(event, true));
    edge.addEventListener('lostpointercapture', event => finishDrag(event, true));
    edge.addEventListener('keydown', event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const delta = parseFloat(getComputedStyle(body).lineHeight) * (event.key === 'ArrowDown' ? 1 : -1);
        if (resizeFoldPreview(fold, body.getBoundingClientRect().height + delta)) {
            setFold(fold, false, false);
            guide.focus();
        } else refreshFoldGuides(fold.closest('code'));
    });
    edge.addEventListener('click', () => {
        if (performance.now() < suppressClickUntil) return;
        const focused = document.activeElement === edge;
        setFold(fold, false);
        if (focused) guide.focus();
    });
    fold.append(guide, body, edge);
    return fold;
}
function applyMode(pre) {
    const previous = pre.dataset.packdownJsonMode;
    pre.dataset.packdownJsonMode = mode;
    for (const button of pre.querySelectorAll(':scope > .packdown-json-toolbar button')) {
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    if (previous === mode) return;
    for (const token of pre.querySelectorAll('.packdown-json-unicode')) {
        if (mode === 'pretty') {
            token.textContent = token.dataset.glyph;
        } else {
            const raw = token.dataset.raw;
            token.replaceChildren();
            for (let i = 0; i < raw.length; i += 6) {
                token.append(span('packdown-json-escape', raw.slice(i, i + 2)), raw.slice(i + 2, i + 6));
            }
        }
    }
    const code = pre.querySelector('code.packdown-json');
    if (code) {
        for (const fold of code.querySelectorAll('.packdown-json-fold[data-animating]')) {
            foldAnimations.get(fold)?.cancel();
            foldAnimations.delete(fold);
            fold.removeAttribute('data-animating');
        }
        if (mode === 'pretty') alignKeys(code);
        else resetKeyAlignment(code);
        refreshFoldGuides(code);
        if (previous) code.dispatchEvent(new Event('packdown-code-enhanced', {bubbles: true}));
    }
}
function setMode(next, persist = true) {
    if (next !== 'pretty' && next !== 'raw') return;
    mode = next;
    if (persist) {
        try { localStorage.setItem(preferenceKey, mode); } catch { /* Storage is optional. */ }
    }
    for (const pre of document.querySelectorAll('pre.packdown-json-block')) applyMode(pre);
}
function addModeControl(code) {
    const pre = code.parentElement;
    const toolbar = span('packdown-json-toolbar');
    const group = span('packdown-json-switch');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'JSON display mode');
    for (const value of ['pretty', 'raw']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.mode = value;
        button.textContent = value === 'pretty' ? 'Pretty' : 'Raw';
        button.addEventListener('click', () => setMode(value));
        group.append(button);
    }
    toolbar.append(group);
    pre.insertBefore(toolbar, code);
    pre.classList.add('packdown-json-block');
    applyMode(pre);
}
window.addEventListener('storage', event => {
    if (event.key === preferenceKey) setMode(event.newValue === 'raw' ? 'raw' : 'pretty', false);
});

const moduleURL = new URL(import.meta.url);
function asset(name) {
    const url = new URL(name, moduleURL);
    url.search = moduleURL.search;
    return url;
}
let runtime;
function load() {
    runtime ??= (async () => {
        const response = await fetch(asset('highlighter.wasm'));
        if (!response.ok) throw new Error('Packdown highlighter unavailable');
        // No WASI or JavaScriptKit imports are needed by this reactor.
        const {instance} = await WebAssembly.instantiate(await response.arrayBuffer(), {});
        instance.exports._initialize();
        return instance.exports;
    })();
    return runtime;
}
function span(className, content) {
    const element = document.createElement('span');
    element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
}
function advanceColumns(text, column) {
    for (const character of text) {
        if (character === '\n' || character === '\r') column = 0;
        else column = character === '\t' ? column + 4 - column % 4 : column + 1;
    }
    return column;
}
// Plan layout from the original lexical tokens, never JSON.parse's values.
// Whitespace is a hint only when the document actually has structural
// whitespace. Keep related collection items in an array visually uniform.
function planLayout(tokens, formattedDocument) {
    let columns = 0, previousPunctuation;
    const stack = [];
    for (const token of tokens) {
        const parent = stack.at(-1);
        token.parent = parent;
        const punctuation = token.punctuation;
        if (parent && /[\r\n]/.test(token.rawGap)) parent.multiline = true;
        if (punctuation === '{' || punctuation === '[') {
            const collection = {kind: punctuation, widthStart: columns, commas: 0, children: [], multiline: false, group: []};
            token.collection = collection;
            if (parent) parent.children.push(collection);
            stack.push(collection);
            // Avoid quadratic indentation for pathologically deep JSON.
            if (stack.length > 256) throw new Error('JSON nesting too deep to enhance');
        } else if (punctuation === '}' || punctuation === ']') {
            const collection = stack.pop();
            collection.count = previousPunctuation === collection.kind ? 0 : collection.commas + 1;
            const width = columns - collection.widthStart + 1;
            const object = collection.kind === '{';
            let limit = object ? 2 : 5;
            let widthLimit = object ? 36 : 55;
            if (formattedDocument) {
                // Prefer the author's deliberate layout, but let tiny
                // collections compact and long inline collections expand.
                limit += collection.multiline ? -1 : 1;
                widthLimit += collection.multiline ? -24 : 6;
            }
            if (!object) {
                for (const kind of ['{', '[']) {
                    const siblings = collection.children.filter(child => child.kind === kind && child.count);
                    if (siblings.some(child => child.expanded)) {
                        for (const child of siblings) child.expanded = true;
                    }
                }
            }
            collection.expanded = collection.count > 0 && (
                collection.count > limit || width > widthLimit ||
                collection.escapedLayout || collection.children.some(child => child.expanded)
            );
        } else if (parent && punctuation === ',') {
            parent.commas++;
        } else if (parent && token.kind === 1 && token.text.includes("\\")) {
            const escapes = token.text.match(/\\(?:\\|["/bfnrt]|u[0-9a-fA-F]{4})/g);
            if (escapes?.some(escape => /^\\[nrt]$/.test(escape))) parent.escapedLayout = true;
        }
        columns += token.text.length + (punctuation === ',' || punctuation === ':' ? 1 : 0);
        previousPunctuation = punctuation;
    }
    // Compute the display whitespace at each token boundary. Original
    // source whitespace remains in the DOM and in all clipboard ranges.
    let depth = 0, previous, prefix = 0;
    for (const token of tokens) {
        const closing = token.punctuation === '}' || token.punctuation === ']';
        if (closing && token.parent.expanded) depth--;
        const line = () => '\n' + '  '.repeat(depth);
        if (!previous) token.prettyGap = '';
        else if (closing) token.prettyGap = token.parent.expanded ? line() : '';
        else if (previous.collection) token.prettyGap = previous.collection.expanded ? line() : '';
        else if (previous.punctuation === ',') token.prettyGap = token.parent?.expanded ? line() : ' ';
        else if (previous.punctuation === ':') token.prettyGap = ' ';
        else token.prettyGap = '';
        prefix = advanceColumns(token.prettyGap, prefix);
        token.prefix = prefix;
        prefix = advanceColumns(token.text, prefix);
        token.foldEnd = closing && token.parent.expanded;
        if (token.foldEnd || previous?.collection?.expanded) token.prettyGap = token.prettyGap.slice(1);
        if (token.collection?.expanded) token.foldDepth = ++depth;
        previous = token;
    }
}
function visualGap(raw, pretty, className = '') {
    if (raw === pretty && !className) return document.createTextNode(raw);
    const gap = span(className || 'packdown-json-layout-gap');
    if (raw === pretty) gap.textContent = raw;
    else {
        gap.classList.add('packdown-json-visual-gap');
        gap.dataset.pretty = pretty;
        if (raw) gap.append(span('packdown-json-source-gap', raw));
    }
    return gap;
}
function render(code, wasm) {
    const source = code.textContent;
    if (!source || source.length > maxBytes) return;
    // Validate only: never reserialize. Keep malformed code and existing
    // rendering untouched, including the original selection/copy behaviour.
    try { JSON.parse(source); } catch { return; }
    const bytes = encoder.encode(source);
    if (bytes.length > maxBytes) return;
    const pointer = wasm.packdown_allocate(bytes.length);
    try {
        new Uint8Array(wasm.memory.buffer, pointer, bytes.length).set(bytes);
        const text = (start, end) => decoder.decode(bytes.subarray(start, end));
        const output = document.createDocumentFragment();
        const tokens = [], groups = [], targets = [output];
        let offset = 0, pendingProperty;
        while (offset < bytes.length) {
            const packed = wasm.packdown_next_token(pointer, bytes.length, offset);
            if (packed === 0n) break;
            const start = Number(packed >> 32n);
            const end = Number((packed & 0xffffffffn) >> 2n);
            const kind = Number(packed & 3n);
            if (start < offset || end <= start || end > bytes.length) throw new Error('Invalid token range');
            const tokenText = text(start, end);
            tokens.push({start, end, kind, text: tokenText, rawGap: text(offset, start), punctuation: kind === 2 ? tokenText : undefined});
            offset = end;
        }
        const trailing = text(offset, bytes.length);
        planLayout(tokens, tokens.some((token, i) => i > 0 && /[\r\n]/.test(token.rawGap)));
        for (let i = 0; i < tokens.length; i++) {
            const token = tokens[i], {start, end, kind: tokenKind} = token;
            if (token.foldEnd) targets.pop();
            const target = targets.at(-1);
            if (token.rawGap || token.prettyGap) target.append(visualGap(token.rawGap, token.prettyGap));
            if (tokenKind === 0) {
                target.append(span('packdown-json-number', token.text));
            } else if (tokenKind === 3) {
                target.append(span('packdown-json-keyword', token.text));
            } else if (tokenKind === 2) {
                target.append(span('packdown-json-punctuation', token.text));
                if (token.collection?.expanded) {
                    const fold = addFold(token.collection, token.foldDepth);
                    target.append(fold);
                    targets.push(fold.children[1]);
                    if (token.collection.kind === '{') groups.push(token.collection.group);
                }
            } else {
                const key = tokens[i + 1]?.punctuation === ':';
                const string = span('packdown-json-string' + (key ? ' packdown-json-key' : ' packdown-json-value'));
                if (!key) {
                    string.style.setProperty('--packdown-json-prefix', token.prefix);
                    if (pendingProperty?.valueToken === token) {
                        pendingProperty.value = string;
                        string.classList.add('packdown-json-property-value', 'packdown-json-keyed-value');
                    }
                }
                string.append(span('packdown-json-quote', text(start, start + 1)));
                let position = start + 1;
                while (position < end - 1) {
                    const escape = wasm.packdown_next_escape(pointer, end - 1, position);
                    if (!escape) break;
                    const escapeStart = Number(escape >> 32n);
                    const escapeEnd = Number(escape & 0xffffffffn);
                    if (escapeStart < position || escapeEnd > end - 1 || escapeEnd <= escapeStart) throw new Error('Invalid escape range');
                    string.append(text(position, escapeStart));
                    const kind = bytes[escapeStart + 1];
                    const original = text(escapeStart, escapeEnd);
                    if (kind === 110 || kind === 114 || kind === 116) {
                        const whitespace = span('packdown-json-' + (kind === 116 ? 'tab' : 'newline'));
                        whitespace.append(span('packdown-json-escape', original));
                        string.append(whitespace);
                    } else if (kind === 92 || kind === 47 || kind === 34) {
                        const escaped = span('packdown-json-escaped-punctuation');
                        escaped.append(span('packdown-json-escape', original[0]), original.slice(1));
                        string.append(escaped);
                    } else if (kind === 117) {
                        const scalar = wasm.packdown_unicode_scalar(pointer, escapeStart, escapeEnd);
                        if (scalar >= 0) {
                            // Keep a lossless, atomic source mapping for the decoded glyph.
                            const unicode = span('packdown-json-unicode', original);
                            unicode.dataset.raw = original;
                            unicode.dataset.glyph = String.fromCodePoint(scalar);
                            string.append(unicode);
                        } else {
                            string.append(span('packdown-json-other-escape', original));
                        }
                    } else {
                        string.append(span('packdown-json-other-escape', original));
                    }
                    position = escapeEnd;
                }
                string.append(text(position, end - 1));
                string.append(span('packdown-json-quote', text(end - 1, end)));
                if (!key) {
                    // An inline flex container exposes its item's first
                    // baseline, unlike a multiline inline-block's last one.
                    const content = span('packdown-json-value-content');
                    while (string.firstChild) content.append(string.firstChild);
                    // Keep a trailing comma on the last visual line. The
                    // original separator bytes remain in the source span.
                    if (tokens[i + 1]?.punctuation === ',') {
                        const comma = tokens[++i];
                        const trailing = span('packdown-json-trailing packdown-json-punctuation');
                        if (comma.rawGap) trailing.append(visualGap(comma.rawGap, ''));
                        trailing.append(comma.text);
                        content.append(trailing);
                    }
                    string.append(content);
                }
                if (key) {
                    const colonToken = tokens[++i], valueToken = tokens[i + 1];
                    const colon = span('packdown-json-colon packdown-json-punctuation');
                    if (colonToken.rawGap) colon.append(visualGap(colonToken.rawGap, ''));
                    colon.append(colonToken.text);
                    const separator = visualGap(valueToken.rawGap, valueToken.prettyGap, 'packdown-json-align-gap');
                    // Keep the key and colon in one wrapping cell. Its width
                    // accounts for indentation, so long names cannot push an
                    // opening quote onto its own line or wrap into the guide.
                    const keyCell = span('packdown-json-key-cell');
                    keyCell.style.setProperty('--packdown-json-key-prefix', token.parent.expanded ? token.prefix : 0);
                    keyCell.append(string, colon);
                    target.append(keyCell, separator);
                    pendingProperty = {key: string, colon, gap: separator, valueToken, spaced: true};
                    if (token.parent.expanded) token.parent.group.push(pendingProperty);
                    // The separator was emitted as part of the property.
                    valueToken.rawGap = valueToken.prettyGap = '';
                } else target.append(string);
            }
        }
        if (trailing) output.append(visualGap(trailing, ''));
        if (output.textContent !== source) return; // Never modify the source.
        code.replaceChildren(output);
        propertyGroups.set(code, groups);
        code.classList.add('packdown-json');
        addModeControl(code);
        code.addEventListener('packdown-code-reveal', event => {
            let fold = event.target.closest?.('.packdown-json-fold[data-collapsed]');
            while (fold && code.contains(fold)) {
                setFold(fold, false, false);
                fold = fold.parentElement.closest('.packdown-json-fold[data-collapsed]');
            }
        });
        code.dispatchEvent(new Event('packdown-code-enhanced', {bubbles: true}));
    } finally {
        wasm.packdown_free(pointer);
    }
}
let installed = false;
let stylesheet;
function loadStyles() {
    stylesheet ??= new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = asset('highlighter.css');
        link.onload = resolve;
        link.onerror = reject;
        document.head.append(link);
    });
    return stylesheet;
}
function copySource(event) {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount !== 1 || selection.isCollapsed || !event.clipboardData) return;
    const range = selection.getRangeAt(0);
    const element = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const pre = element?.closest('pre');
    if (!pre?.querySelector(':scope > code.packdown-json') || !pre.contains(range.endContainer)) return;
    const code = pre.querySelector(':scope > code.packdown-json');
    // Clip selections that include the non-source toolbar to the code itself.
    const bounds = document.createRange();
    bounds.selectNodeContents(code);
    const clipped = range.cloneRange();
    if (clipped.compareBoundaryPoints(Range.START_TO_START, bounds) < 0) clipped.setStart(code, 0);
    if (clipped.compareBoundaryPoints(Range.END_TO_END, bounds) > 0) clipped.setEnd(code, code.childNodes.length);
    if (clipped.collapsed) return;
    // A decoded glyph is an atomic source range. If a selection endpoint
    // falls within it, include the whole original escape when any part of
    // that glyph is selected. Raw mode retains ordinary character offsets.
    if (pre.dataset.packdownJsonMode === 'pretty') {
        function boundaryAtom(container, offset) {
            const element = container.nodeType === 1 ? container : container.parentElement;
            const atom = element?.closest('.packdown-json-unicode');
            if (!atom || !code.contains(atom)) return null;
            const prefix = document.createRange();
            prefix.setStart(atom, 0);
            prefix.setEnd(container, offset);
            return {atom, offset: prefix.toString().length};
        }
        const start = boundaryAtom(clipped.startContainer, clipped.startOffset);
        const end = boundaryAtom(clipped.endContainer, clipped.endOffset);
        if (start) {
            if (start.offset === start.atom.textContent.length) clipped.setStartAfter(start.atom);
            else clipped.setStartBefore(start.atom);
        }
        if (end) {
            if (end.offset === 0) clipped.setEndBefore(end.atom);
            else clipped.setEndAfter(end.atom);
        }
    }
    // Selection.toString() can insert rendered line breaks around inline
    // blocks or generated content. Use text nodes and recover atomic escapes.
    const fragment = clipped.cloneContents();
    if (pre.dataset.packdownJsonMode === 'pretty') {
        for (const atom of fragment.querySelectorAll('.packdown-json-unicode')) {
            atom.replaceWith(document.createTextNode(atom.dataset.raw));
        }
    }
    event.clipboardData.setData('text/plain', fragment.textContent);
    event.preventDefault();
}
export async function enhanceJSON(root = document) {
    const blocks = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
    if (!blocks.length) {
        // The opted-in code viewer owns the surface even for non-JSON
        // code. Do not download the JSON WASM for these pages.
        if (root.matches?.('pre > code') || root.querySelector('pre > code')) {
            try { await loadStyles(); } catch { /* Existing code remains readable. */ }
        }
        return;
    }
    try {
        const [wasm] = await Promise.all([load(), loadStyles()]);
        if (!installed) {
            installed = true;
            document.addEventListener('copy', copySource);
        }
        for (const code of blocks) {
            if (code.isConnected && !code.classList.contains('packdown-json')) render(code, wasm);
        }
    } catch (error) {
        // This is optional: there must always be readable original code.
        console.warn('Packdown JSON enhancement:', error);
    }
}
// The host opts in by loading this module. Also handle inserted document pages.
enhanceJSON();
new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === 1) enhanceJSON(node);
    }
}).observe(document.body || document.documentElement, {childList: true, subtree: true});
