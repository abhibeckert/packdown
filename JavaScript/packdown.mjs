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
            if ('*_~\\#-=+.)[]'.includes(next)) {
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

// Columns, not UTF-16 offsets, determine list nesting.
function indentation(line, column = 0, target = Infinity) {
    let i = 0;
    while (column < target && (line[i] === ' ' || line[i] === '\t')) {
        column += line[i++] === '\t' ? 4 - column % 4 : 1;
    }
    return [i, column];
}
function markerAt(line, column = 0) {
    const [i, indent] = indentation(line,column);
    const m = /^(?:([0-9]{1,9})([.)])|([-+*]))(?=[ \t]|$)/.exec(line.slice(i));
    if (!m) return null;
    if (/^(?:-(?:[ \t]*-){2,}|\*(?:[ \t]*\*){2,})[ \t]*$/.test(line.slice(i))) return null;
    const marker = m[2] || m[3], ordered = m[1] != null, start = ordered ? +m[1] : 1;
    const rest = line.slice(i+m[0].length), markerEnd = indent + m[0].length;
    const [padding, paddingEnd] = indentation(rest,markerEnd);
    const empty = padding === rest.length, excess = paddingEnd - markerEnd > 4;
    return {marker,ordered,start,indent,empty,contentIndent:empty||excess?markerEnd+1:paddingEnd,
        content:rest.slice(excess&&!empty?1:padding)};
}
const atx = line => /^ {0,3}(#{1,6})(?:[ \t]+|$)([\s\S]*)$/.exec(line);
const setext = line => /^ {0,3}(=+|-+)[ \t]*$/.exec(line);

export function renderMarkdown(source) {
    if (typeof source !== 'string') throw new TypeError('Markdown must be a string.');
    const output = [], lists = [];
    let lines = [], blank = false, taskParagraph = false;
    const top = () => lists.at(-1);
    const append = (html,paragraph=false) => (top()?.item ?? output).push([html,paragraph]);
    const flush = (level = 0) => {
        if (lines.length) {
            const text = lines.join('\n');
            append(renderBlock(level ? text.replace(/^[ \t]+|[ \t]+$/g, '') : text, level),!level);
            lines = [];
        }
    };
    const endItem = () => { const frame=top(); frame.items.push([frame.item,frame.checked]); frame.item=[]; frame.checked=null; };
    const closeList = () => {
        endItem();
        const {ordered,start,loose,items} = lists.pop(), tag=ordered?'ol':'ul';
        let html='<'+tag+(ordered&&start!==1?' start="'+start+'"':'')+'>\n';
        for (const [item,checked] of items) {
            if(checked!=null){
                const box='<input type="checkbox" disabled'+(checked?' checked':'')+'>';
                if(item[0]?.[1])item[0][0]='<p>'+box+' '+item[0][0].slice(3);
                else item.unshift(['<p>'+box+'</p>',true]);
            }
            html+='<li>';
            if(item.length) {
                if(loose||!item[0][1])html+='\n';
                html+=item.map(([text,p])=>p&&!loose?text.slice(3,-4):text).join('\n');
                if(loose||!item.at(-1)[1])html+='\n';
            }
            html+='</li>\n';
        }
        append(html+'</'+tag+'>');
    };
    const beginList = (m,base) => lists.push({...m,base,loose:false,items:[],item:[]});
    const fitting = m => {
        for(let i=lists.length-1;i>=0;i--) {
            const f=lists[i];
            if(m.indent>=f.contentIndent)return m.indent<=f.contentIndent+3;
            if(m.indent>=f.base&&m.indent<=f.base+3)return true;
        }
        return m.indent<=3;
    };
    const interrupts = line => {
        const m=markerAt(line);
        return m&&fitting(m)&&(lists.length||(!m.empty&&(!m.ordered||m.start===1)));
    };
    const content = line => {
        if (!top()) return line;
        const [i,width]=indentation(line,0,top().contentIndent);
        return width>=top().contentIndent?line.slice(i):line;
    };
    const startBlock = raw => {
        let line=raw,column=0;taskParagraph=false;
        for(;;) {
            const m=markerAt(line,column), [,indent]=indentation(line,column);
            let opened=false;
            while(top()) {
                const f=top();
                if(m&&m.indent>=f.contentIndent&&m.indent<=f.contentIndent+3){
                    if(blank)f.loose=true;
                    beginList(m,f.contentIndent);opened=true;break;
                }
                if(m&&m.indent<f.contentIndent&&m.indent>=f.base&&m.indent<=f.base+3&&m.marker===f.marker&&m.ordered===f.ordered){
                    if(blank)f.loose=true;
                    endItem();f.contentIndent=m.contentIndent;opened=true;break;
                }
                if(indent>=f.contentIndent){
                    if(blank)f.loose=true;
                    blank=false;return [column?line:content(line),false];
                }
                closeList();
            }
            if(!opened&&!top()&&m&&m.indent<=3){beginList(m,0);opened=true;}
            blank=false;
            if(!opened)return [line,false];
            line=m.content;column=m.contentIndent;
            if(m.empty)return [line,true];
            const task=/^\[([ xX\t])\](?:[ \t]+|$)/.exec(line);
            if(task){top().checked=/[xX]/.test(task[1]);line=line.slice(task[0].length);taskParagraph=true;return [line,!line.length];}
            if(!markerAt(line,column))return [line,false];
        }
    };
    for (const raw of source.split(/\r\n|\r|\n/)) {
        if (/^[ \t]*$/.test(raw)) {flush();blank=!!top();continue;}
        if(lines.length){
            const adjusted=content(raw);
            const underline=top()&&adjusted===raw?null:setext(adjusted);
            if(underline&&!taskParagraph){flush(underline[1][0]==='='?1:2);continue;}
            if(!underline&&!atx(adjusted)&&!interrupts(raw)){lines.push(adjusted);continue;}
            flush();
        }
        const [line,empty]=startBlock(raw);
        if(empty)continue;
        const heading=taskParagraph?null:atx(line);
        if(heading)append(renderBlock(heading[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/[ \t]+$/, ''),heading[1].length));
        else lines.push(line);
    }
    flush();
    while(top())closeList();
    return output.map(([html])=>html).join('\n');
}
