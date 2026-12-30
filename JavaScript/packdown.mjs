/** Render the supported Packdown dialect as safe HTML. */
let segmenter;
const graphemes = text => /[^\x00-\x7f]/.test(text)
    ? Array.from((segmenter ??= new Intl.Segmenter(undefined, {granularity:'grapheme'})).segment(text), item => item.segment)
    : text.split('');
const whitespace = char => /^\p{White_Space}/u.test(char);
const escapes = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};

function renderBlock(source, level = 0) {
    const tag = level ? "h" + level : "p";
    const chars = graphemes(source);
    const n = chars.length;
    let html = '<' + tag + '>', buffer = '', i = 0;
    const events = new Map(), pending = [], counts = {};
    const tags = ['em', 'strong', 'del'];
    const active = [0, 0, 0], nesting = [];
    const letter = c => c != null && /^\p{L}/u.test(c);
    for (let p = 0; p < n;) {
        const char = chars[p];
        if (char === '\\') { p += 2; continue; }
        if (!'*_~'.includes(char) || chars[p - 1] === char) { p++; continue; }
        let end = p + 1;
        while (chars[end] === char) end++;
        const length = end - p, before = chars[p - 1], after = chars[end];
        if ((char === '~' ? length !== 2 : length > 3 && !(length <= 6 && counts[char])) || (char === '_' && letter(before) && letter(after))) {
            p = end; continue;
        }
        let used = 0;
        if (before != null && !whitespace(before)) {
            while (used < length && counts[char]) {
                const candidate = pending.findLastIndex(item => item.char === char);
                const prior = pending[candidate];
                if (after != null && !whitespace(after) && char !== '~' && prior.end - prior.start + length - used === 3) break;
                while (pending.length - 1 > candidate) counts[pending.pop().char]--;
                const opening = pending.pop();
                counts[char]--;
                const amount = char === '~' ? 2 : Math.min(2, opening.end - opening.start, length - used);
                const style = char === '~' ? 2 : amount - 1;
                events.set(opening.end - amount, [style, 1, amount]);
                events.set(p + used, [style, -1, amount]);
                opening.end -= amount;
                used += amount;
                if (opening.end > opening.start) { pending.push(opening); counts[char]++; }
            }
        }
        if (used < length && length - used <= 3 && after != null && !whitespace(after)) {
            pending.push({char, start:p + used, end});
            counts[char] = (counts[char] || 0) + 1;
        }
        p = end;
    }
    const flush = () => {
        if (!buffer) return;
        const missing = nesting.findIndex(style => !active[style]);
        if (missing !== -1) while (nesting.length > missing) html += '</' + tags[nesting.pop()] + '>';
        for (let style = 0; style < 3; style++) {
            if (active[style] && !nesting.includes(style)) { nesting.push(style); html += '<' + tags[style] + '>'; }
        }
        html += buffer; buffer = '';
    };

    while (i < n) {
        const char = chars[i], next = chars[i + 1];
        if (char === '\\' && i + 1 < n) {
            if (next === '\n') {
                buffer += '<br>'; flush(); i += 2; continue;
            }
            if ('*_~\\#-='.includes(next)) {
                buffer += next; i += 2; continue;
            }
        }
        if (events.has(i)) {
            flush();
            const [style, delta, length] = events.get(i);
            active[style] += delta; i += length; continue;
        }
        if (char === '\n') {
            const hard = buffer.endsWith('  ');
            if (hard) buffer = buffer.replace(/ +$/, '');
            buffer += hard ? '<br>' : ' '; flush();
        } else {
            buffer += escapes[char] ?? char;
        }
        i++;
    }
    flush();
    while (nesting.length) html += '</' + tags[nesting.pop()] + '>';
    return html + '</' + tag + '>';
}

export function renderMarkdown(source) {
    if (typeof source !== 'string') throw new TypeError('Markdown must be a string.');
    const paragraphs = [];
    let lines = [];
    const flush = (level = 0) => {
        if (lines.length) {
            const text = lines.join('\n');
            paragraphs.push(renderBlock(level ? text.replace(/^[ \t]+|[ \t]+$/g, '') : text, level));
            lines = [];
        }
    };
    for (const line of source.split(/\r\n|\r|\n/)) {
        const atx = /^ {0,3}(#{1,6})(?:[ \t]+|$)([\s\S]*)$/.exec(line);
        const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
        if (atx) {
            flush();
            paragraphs.push(renderBlock(atx[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/[ \t]+$/, ''), atx[1].length));
        } else if (underline && lines.length) {
            flush(underline[1][0] === '=' ? 1 : 2);
        } else if (/^[ \t]*$/.test(line)) flush();
        else lines.push(line);
    }
    flush();
    return paragraphs.join('\n');
}
