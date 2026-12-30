/** Render the supported Packdown dialect as safe HTML. */
let segmenter;
const graphemes = text => /[^\x00-\x7f]/.test(text)
    ? Array.from((segmenter ??= new Intl.Segmenter(undefined, {granularity:'grapheme'})).segment(text), item => item.segment)
    : text.split('');
const whitespace = char => /^\p{White_Space}/u.test(char);
const escapes = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};

function renderParagraph(source) {
    const chars = graphemes(source);
    const n = chars.length;
    let html = '<p>', buffer = '', close = -1, i = 0;
    const delimiter = j => j + 1 < n &&
        (chars[j] === '*' || chars[j] === '_') && chars[j + 1] === chars[j] &&
        chars[j - 1] !== chars[j] && chars[j + 2] !== chars[j];
    const flush = () => { html += buffer; buffer = ''; };

    while (i < n) {
        const char = chars[i], next = chars[i + 1];
        if (char === '\\' && i + 1 < n) {
            if (next === '\n') {
                flush(); html += '<br>'; i += 2; continue;
            }
            if (next === '*' || next === '_' || next === '\\') {
                buffer += next; i += 2; continue;
            }
        }
        if (i === close) {
            flush(); html += '</strong>'; close = -1; i += 2; continue;
        }
        if (close < 0 && delimiter(i) && i + 2 < n && !whitespace(chars[i + 2])) {
            for (let j = i + 2; j + 1 < n; j++) {
                if (chars[j] === '\\') { j++; continue; }
                if (delimiter(j) && chars[j] === char && j > i + 2 && !whitespace(chars[j - 1])) {
                    flush();
                    // Core coalesces consecutive strong spans in its document model.
                    if (html.endsWith('</strong>')) html = html.slice(0,-9);
                    else html += '<strong>';
                    close = j; i += 2; break;
                }
            }
            if (close >= 0) continue;
        }
        if (char === '\n') {
            const hard = buffer.endsWith('  ');
            if (hard) buffer = buffer.replace(/ +$/, '');
            flush(); html += hard ? '<br>' : ' ';
        } else {
            buffer += escapes[char] ?? char;
        }
        i++;
    }
    flush();
    return html + '</p>';
}

export function renderMarkdown(source) {
    if (typeof source !== 'string') throw new TypeError('Markdown must be a string.');
    const paragraphs = [];
    let lines = [];
    const flush = () => {
        if (lines.length) {
            paragraphs.push(renderParagraph(lines.join('\n')));
            lines = [];
        }
    };
    for (const line of source.split(/\r\n|\r|\n/)) {
        if (/^[ \t]*$/.test(line)) flush();
        else lines.push(line);
    }
    flush();
    return paragraphs.join('\n');
}
