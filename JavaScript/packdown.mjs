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
            if ('*_~\\#-=+.)[]>'.includes(next)) {
                buffer += escapes[next] ?? next; i += 2; continue;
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
    const marker = m[2] || m[3], ordered = m[1] != null, start = ordered ? +m[1] : 1;
    const rest = line.slice(i+m[0].length), markerEnd = indent + m[0].length;
    const [padding, paddingEnd] = indentation(rest,markerEnd);
    const empty = padding === rest.length, excess = paddingEnd - markerEnd > 4;
    return {marker,ordered,start,indent,empty,contentIndent:empty||excess?markerEnd+1:paddingEnd,
        content:rest.slice(excess&&!empty?1:padding)};
}
const atx = line => /^ {0,3}(#{1,6})(?:[ \t]+|$)([\s\S]*)$/.exec(line);
const setext = line => /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
const quote = line => {
    const m=/^ {0,3}>[ \t]?/.exec(line);
    if(!m||!/[\x80-\uffff]/.test(line.slice(0,m[0].length+2)))return m;
    const chars=graphemes(line),i=m[0].indexOf('>');
    if(chars[i]!=='>'||chars.slice(0,i).some(c=>c!==' '))return null;
    return [chars.slice(0,i+1+([' ','\t'].includes(chars[i+1])?1:0)).join('')];
};
const rule = line => /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line);
const nonblank = line => /[^ \t]/.test(line);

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
    const closeContainer = () => {
        if(top().quote){
            const frame=lists.pop(),body=frame.item.map(([html])=>html).join('\n');
            append('<blockquote>\n'+(body?body+'\n':'')+'</blockquote>');return;
        }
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
    const match = raw => {
        let line=raw,column=0,matched=0;
        for(const frame of lists){
            if(frame.quote){
                const q=quote(line);if(!q)break;
                line=line.slice(q[0].length);column=0;
            }else{
                const [i,width]=indentation(line,column,frame.contentIndent);
                if(width<frame.contentIndent)break;
                line=line.slice(i);column=width;
            }
            matched++;
        }
        return [line,column,matched];
    };
    const closeMissingQuote = matched => {
        const i=lists.findIndex((frame,i)=>i>=matched&&frame.quote);
        if(i>=0)while(lists.length>i)closeContainer();
    };
    const startBlock = raw => {
        let [line,column,matched]=match(raw),openedItem=false;
        if(!nonblank(line)){closeMissingQuote(matched);blank=true;return [line,true];}
        if(matched<lists.length){
            const f=lists[matched],m=markerAt(line,column);
            if(!f.quote&&m&&!rule(line)&&m.indent<f.contentIndent&&m.indent>=f.base&&m.indent<=f.base+3&&m.marker===f.marker&&m.ordered===f.ordered){
                while(lists.length>matched+1)closeContainer();
                if(blank)f.loose=true;
                endItem();f.contentIndent=m.contentIndent;
                line=m.content;column=m.contentIndent;openedItem=true;blank=false;
            }else while(lists.length>matched)closeContainer();
        }
        if(blank&&top()&&!top().quote)top().loose=true;
        blank=false;
        for(;;){
            if(!nonblank(line))return [line,true];
            const task=openedItem&&/^\[([ xX\t])\](?:[ \t]+|$)/.exec(line);
            if(task){top().checked=/[xX]/.test(task[1]);line=line.slice(task[0].length);taskParagraph=true;return [line,!nonblank(line)];}
            const q=quote(line);
            if(q){lists.push({quote:true,item:[]});line=line.slice(q[0].length);column=0;openedItem=false;continue;}
            const m=markerAt(line,column);
            if(m&&!rule(line)&&m.indent<=column+3){beginList(m,column);line=m.content;column=m.contentIndent;openedItem=true;continue;}
            return [line,false];
        }
    };
    for (const raw of source.split(/\r\n|\r|\n/)) {
        if (!nonblank(raw)) {flush();closeMissingQuote(0);blank=!!top();continue;}
        if(lines.length){
            const [adjusted,column,matched]=match(raw);
            const underline=matched===lists.length?setext(adjusted):null;
            if(underline&&!taskParagraph){flush(underline[1][0]==='='?1:2);continue;}
            const m=markerAt(adjusted,column);
            const interrupts=m&&m.indent<=column+3&&(lists.some(f=>!f.quote)||(!m.empty&&(!m.ordered||m.start===1)));
            if(nonblank(adjusted)&&!underline&&!atx(adjusted)&&!quote(adjusted)&&!rule(adjusted)&&!interrupts){lines.push(adjusted);continue;}
            flush();
        }
        taskParagraph=false;
        const [line,empty]=startBlock(raw);
        if(empty)continue;
        if(!taskParagraph&&rule(line)){append('<hr>');continue;}
        const heading=taskParagraph?null:atx(line);
        if(heading)append(renderBlock(heading[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/[ \t]+$/, ''),heading[1].length));
        else lines.push(line);
    }
    flush();
    while(top())closeContainer();
    return output.map(([html])=>html).join('\n');
}
